import * as THREE from 'three';
import {
  BAY_WATER_Y,
  ROAD_HALF_WIDTH,
  ROAD_WIDTH,
  STATIONS
} from './constants.js';

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smootherstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export class RoadSystem {
  constructor(textures) {
    this.textures = textures;
    this.group = new THREE.Group();
    this.group.name = 'road_system';
    this.quakeUniform = { value: 0 };
    this.timeUniform = { value: 0 };
    this.waterMainBurstUniform = { value: 0 };

    this.tunnelLights = [];
    this.trafficSignals = [];
    this.roadMaterial = null;
    this.sampleStep = 1.0;
    this.minStation = STATIONS.LEAD_IN;
    this.maxStation = STATIONS.ROAD_END;

    this._precomputeCenterline();
    this._buildRoadMeshes();
    this._buildCableCarTracksAndWires();
    this._buildTrafficSignalsAndLamps();
    this._buildBayTunnel();
  }

  // Parametric horizontal center X as a function of station_m (forward is -Z)
  evalCenterX(s) {
    // 0 -> 340: slight curve around Rincon / Financial District
    const c1 = smootherstep(150, 310, s) * 3.8 - smootherstep(330, 480, s) * 3.8;
    // 547 -> 897: Shot 4 S-bend sweeping past water main (666) to alignment (-13.5) between waterfront towers
    const sBendOut = smootherstep(555, 650, s) * 11.2;
    const sBendCross = smootherstep(675, 816, s) * -24.7;
    // 963 -> 1430: Waterfront Embarcadero curve opening to SF Bay & Ferry Terminal, aligning into Bay Tunnel (+26)
    const waterfrontSwing = smootherstep(970, 1210, s) * 39.5;
    return c1 + sBendOut + sBendCross + waterfrontSwing;
  }

  // Parametric vertical road grade Y as a function of station_m
  evalGradeY(s) {
    // Base SF waterfront arterial height above bay water (BAY_WATER_Y = -2.0)
    let y = 3.2;
    // Subtle city undulation before ramp
    if (s > 80 && s < 780) {
      y += Math.sin((s - 80) * 0.011) * 0.28 * smootherstep(80, 180, s) * (1 - smootherstep(680, 780, s));
    }
    // Launch ramp: exact +2.65m smooth rise over final 80.46m (816.53 -> 896.99)
    if (s > STATIONS.RAMP_START && s <= STATIONS.RAMP_END) {
      const u = clamp01((s - STATIONS.RAMP_START) / (STATIONS.RAMP_END - STATIONS.RAMP_START));
      y += STATIONS.RAMP_RISE * (1.4 * u * u - 0.4 * u * u * u);
    } else if (s > STATIONS.RAMP_END && s < STATIONS.FAR_DECK_START) {
      // Across breach (airborne clearance / nominal height)
      y += STATIONS.RAMP_RISE;
    } else if (s >= STATIONS.FAR_DECK_START) {
      // Far deck starts at +2.55m above base (5.75m), descends gently to waterfront promenade (2.6m), then climbs to Bay Tunnel (7.8m)
      const descend = smootherstep(STATIONS.FAR_DECK_START, 1210, s);
      const tunnelClimb = smootherstep(1235, STATIONS.SAFE_LINE, s);
      y = 5.75 - descend * 3.15 + tunnelClimb * 5.2;
    }
    return y;
  }

  // Returns whether road deck physically exists at (station, localLateralX)
  // Note: localLateralX > 0 is right (+X), < 0 is left (-X)
  getRoadSupport(s, localX = 0) {
    if (s < this.minStation || s > this.maxStation) {
      return { solid: false, y: BAY_WATER_Y, widthHalf: ROAD_HALF_WIDTH };
    }
    // Breach gap between launch ramp end and far deck start
    if (s > STATIONS.RAMP_END && s < STATIONS.FAR_DECK_START) {
      return { solid: false, y: BAY_WATER_Y, widthHalf: 0 };
    }
    // Shot 4 collapsed outer edge: between station 655 and 897, outer side (right side in S-bend, localX > +1.6) collapses!
    if (s > 655 && s <= STATIONS.RAMP_END) {
      const t = smootherstep(655, 760, s);
      const maxRight = ROAD_HALF_WIDTH * (1 - t * 0.72); // leaves ~12.8m navigable escape width
      if (localX > maxRight) {
        return { solid: false, y: BAY_WATER_Y, widthHalf: maxRight };
      }
      return { solid: true, y: this.evalGradeY(s), minLeft: -ROAD_HALF_WIDTH, maxRight };
    }
    return { solid: true, y: this.evalGradeY(s), minLeft: -ROAD_HALF_WIDTH, maxRight: ROAD_HALF_WIDTH };
  }

  sampleAtStation(s) {
    const eps = 0.25;
    const x0 = this.evalCenterX(s - eps);
    const x1 = this.evalCenterX(s + eps);
    const y0 = this.evalGradeY(s - eps);
    const y1 = this.evalGradeY(s + eps);
    const x = this.evalCenterX(s);
    const y = this.evalGradeY(s);
    const z = -s;

    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = -2 * eps;
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;

    // Horizontal right vector (tangent x +Y)
    const hLen = Math.hypot(tx, tz) || 1;
    const rx = -tz / hLen;
    const rz = tx / hLen;

    const yaw = Math.atan2(-tx, -tz);
    const pitch = Math.asin(Math.max(-0.5, Math.min(0.5, ty)));

    return {
      station: s,
      x,
      y,
      z,
      tx,
      ty,
      tz,
      rx,
      rz,
      yaw,
      pitch
    };
  }

  _precomputeCenterline() {
    this.samples = [];
    for (let s = this.minStation; s <= this.maxStation; s += this.sampleStep) {
      this.samples.push(this.sampleAtStation(s));
    }
  }

  findNearestStation(worldX, worldZ) {
    const approxS = -worldZ;
    let bestIdx = 0;
    let bestD2 = Infinity;
    const approxIdx = Math.max(0, Math.min(this.samples.length - 1, Math.round(approxS - this.minStation)));
    const start = Math.max(0, approxIdx - 45);
    const end = Math.min(this.samples.length - 1, approxIdx + 45);
    for (let i = start; i <= end; i++) {
      const sp = this.samples[i];
      const dx = worldX - sp.x;
      const dz = worldZ - sp.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    const sp = this.samples[bestIdx];
    const relX = worldX - sp.x;
    const relZ = worldZ - sp.z;
    // Project onto tangent & right
    const along = relX * sp.tx + relZ * sp.tz;
    const station = sp.station + along;
    const exact = this.sampleAtStation(station);
    const dx = worldX - exact.x;
    const dz = worldZ - exact.z;
    const lateral = dx * exact.rx + dz * exact.rz;
    return {
      ...exact,
      lateral
    };
  }

  _createRoadMaterial() {
    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.asphaltAlbedo,
      roughnessMap: this.textures.asphaltRoughness,
      roughness: 0.72,
      metalness: 0.14,
      envMapIntensity: 1.18
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.uniforms.uQuake = this.quakeUniform;
      shader.uniforms.uWaterBurst = this.waterMainBurstUniform;

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
varying vec3 vWorldPos;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 wp = modelMatrix * vec4(transformed, 1.0);
vWorldPos = wp.xyz;`);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uTime;
uniform float uQuake;
uniform float uWaterBurst;
varying vec3 vWorldPos;
float roadHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float roadNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(roadHash(i), roadHash(i + vec2(1.0, 0.0)), u.x),
    mix(roadHash(i + vec2(0.0, 1.0)), roadHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float evalWorldPuddle(vec2 xz) {
  float n = roadNoise(xz * 0.11) * 0.65 + roadNoise(xz * 0.34 + 4.2) * 0.35;
  return smoothstep(0.56, 0.78, n);
}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float worldPuddle = evalWorldPuddle(vWorldPos.xz);
float stationM = -vWorldPos.z;
float burstDist = abs(stationM - 672.0);
float burstSheet = smoothstep(34.0, 2.0, burstDist) * uWaterBurst;
float wetMix = clamp(worldPuddle * 0.72 + burstSheet * 0.9, 0.0, 0.92);
roughnessFactor = mix(roughnessFactor, 0.07, wetMix);
`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float pMask = evalWorldPuddle(vWorldPos.xz);
if (uQuake > 0.01 && pMask > 0.08) {
  float rippleA = sin(length(vWorldPos.xz * 2.1 - vec2(4.0, -280.0)) * 9.0 - uTime * 15.0);
  float rippleB = cos(vWorldPos.x * 16.0 + vWorldPos.z * 10.0 + uTime * 19.0);
  float amp = uQuake * pMask * 0.045;
  normal = normalize(normal + vec3((rippleA + rippleB) * amp, 0.0, (rippleA - rippleB) * amp));
}
`);
    };
    this.roadMaterial = mat;
    return mat;
  }

  _buildRibbonGeometry(sStart, sEnd, step, getBoundsFn, uvRepeatLen = 20) {
    const stations = [];
    for (let s = sStart; s < sEnd; s += step) stations.push(s);
    stations.push(sEnd);

    const cols = 7; // across width for smooth edge shaping
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let r = 0; r < stations.length; r++) {
      const s = stations[r];
      const sp = this.sampleAtStation(s);
      const { left, right } = getBoundsFn(s);
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        const lat = left + (right - left) * u;
        const wx = sp.x + sp.rx * lat;
        const wy = sp.y;
        const wz = sp.z + sp.rz * lat;
        positions.push(wx, wy, wz);
        normals.push(0, 1, 0);
        const mappedU = (lat + ROAD_HALF_WIDTH) / ROAD_WIDTH;
        uvs.push(Math.max(0.01, Math.min(0.99, mappedU)), s / uvRepeatLen);
      }
    }

    for (let r = 0; r < stations.length - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return geom;
  }

  _buildRoadMeshes() {
    const roadMat = this._createRoadMaterial();
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x62676f,
      roughness: 0.88,
      metalness: 0.06
    });
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x7c818a,
      roughness: 0.84,
      metalness: 0.05
    });
    const rebarMat = new THREE.MeshStandardMaterial({
      color: 0x5c3627,
      roughness: 0.62,
      metalness: 0.72
    });

    // Main approach & escape road (-220 to 896.99)
    // From -220 to 655: full 20m width. From 655 to 896.99: outer right shoulder narrows as slabs collapse.
    const nearRoadGeom = this._buildRibbonGeometry(
      this.minStation,
      STATIONS.RAMP_END,
      2.0,
      (s) => {
        if (s <= 655) return { left: -ROAD_HALF_WIDTH, right: ROAD_HALF_WIDTH };
        const t = smootherstep(655, 760, s);
        return { left: -ROAD_HALF_WIDTH, right: ROAD_HALF_WIDTH * (1 - t * 0.72) };
      }
    );
    const nearRoad = new THREE.Mesh(nearRoadGeom, roadMat);
    nearRoad.name = 'road_deck_near';
    nearRoad.receiveShadow = true;
    this.group.add(nearRoad);

    // Far deck from launch landing (963.32) through Bay Tunnel (1740)
    const farRoadGeom = this._buildRibbonGeometry(
      STATIONS.FAR_DECK_START,
      this.maxStation,
      2.0,
      () => ({ left: -ROAD_HALF_WIDTH, right: ROAD_HALF_WIDTH })
    );
    const farRoad = new THREE.Mesh(farRoadGeom, roadMat);
    farRoad.name = 'road_deck_far';
    farRoad.receiveShadow = true;
    this.group.add(farRoad);

    // Thick concrete roadbed fascia / deck underside + broken lip at 896.99 and far deck lip at 963.32
    const buildSidewalksAndDeck = (sStart, sEnd, sideSign) => {
      const geom = this._buildRibbonGeometry(
        sStart,
        sEnd,
        4.0,
        (s) => {
          const support = this.getRoadSupport(s, sideSign * 2);
          if (!support.solid) return { left: 0, right: 0 };
          if (sideSign < 0) {
            return { left: -ROAD_HALF_WIDTH - 3.8, right: -ROAD_HALF_WIDTH };
          }
          return { left: ROAD_HALF_WIDTH, right: ROAD_HALF_WIDTH + 3.8 };
        }
      );
      const pos = geom.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, pos.getY(i) + 0.16);
      }
      geom.computeVertexNormals();
      const mesh = new THREE.Mesh(geom, curbMat);
      mesh.receiveShadow = true;
      return mesh;
    };

    this.group.add(buildSidewalksAndDeck(this.minStation, STATIONS.RAMP_END, -1));
    this.group.add(buildSidewalksAndDeck(this.minStation, 650, 1));
    this.group.add(buildSidewalksAndDeck(STATIONS.FAR_DECK_START, 1430, -1));
    this.group.add(buildSidewalksAndDeck(STATIONS.FAR_DECK_START, 1430, 1));

    // Fractured launch ramp concrete lip at station 896.99 with jagged concrete & exposed bent rebar
    const lipSample = this.sampleAtStation(STATIONS.RAMP_END);
    const lipGroup = new THREE.Group();
    lipGroup.position.set(lipSample.x, lipSample.y, lipSample.z);
    lipGroup.rotation.y = lipSample.yaw;
    lipGroup.rotation.x = lipSample.pitch;

    const lipSlab = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.35, 3.2), concreteMat);
    lipSlab.position.set(-3.4, -0.7, 1.5);
    lipSlab.receiveShadow = true;
    lipSlab.castShadow = true;
    lipGroup.add(lipSlab);

    // Jagged broken edge blocks & protruding bent steel rebar
    for (let i = 0; i < 11; i++) {
      const lx = -9.6 + i * 1.2;
      const jag = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.75 + (i % 3) * 0.25, 0.95 + (i % 2) * 0.45),
        concreteMat
      );
      jag.position.set(lx, -0.42, -0.15 - (i % 3) * 0.15);
      jag.rotation.set((i % 2 ? 0.12 : -0.08), (i - 5) * 0.04, 0.03);
      lipGroup.add(jag);

      const rebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.25, 6), rebarMat);
      rebar.rotation.x = Math.PI * 0.5 + (i % 3 - 1) * 0.16;
      rebar.rotation.z = (i % 2 ? 0.15 : -0.14);
      rebar.position.set(lx, -0.18 - (i % 2) * 0.18, -0.65);
      lipGroup.add(rebar);
    }
    this.group.add(lipGroup);

    // Fractured far deck reception edge at station 963.32
    const farLip = this.sampleAtStation(STATIONS.FAR_DECK_START);
    const farLipGroup = new THREE.Group();
    farLipGroup.position.set(farLip.x, farLip.y, farLip.z);
    farLipGroup.rotation.y = farLip.yaw;
    const farBlock = new THREE.Mesh(new THREE.BoxGeometry(20.4, 2.8, 3.0), concreteMat);
    farBlock.position.set(0, -1.42, -1.3);
    farBlock.receiveShadow = true;
    farLipGroup.add(farBlock);
    for (let i = 0; i < 12; i++) {
      const lx = -9.4 + i * 1.7;
      const rebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 6), rebarMat);
      rebar.rotation.x = Math.PI * 0.52;
      rebar.position.set(lx, -0.22, 0.35);
      farLipGroup.add(rebar);
    }
    this.group.add(farLipGroup);

    // Waterfront seawall concrete barrier along right/bay edge from 963 to 1430
    const wallGeom = this._buildRibbonGeometry(
      STATIONS.FAR_DECK_START,
      1430,
      4.0,
      () => ({ left: ROAD_HALF_WIDTH + 3.4, right: ROAD_HALF_WIDTH + 4.1 })
    );
    const wPos = wallGeom.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      wPos.setY(i, i % 2 === 0 ? wPos.getY(i) + 0.72 : BAY_WATER_Y - 0.5);
    }
    wallGeom.computeVertexNormals();
    const seawall = new THREE.Mesh(wallGeom, concreteMat);
    seawall.name = 'waterfront_seawall';
    this.group.add(seawall);
  }

  _buildCableCarTracksAndWires() {
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xadb4be,
      roughness: 0.24,
      metalness: 0.88
    });
    const wireMat = new THREE.MeshStandardMaterial({
      color: 0x262930,
      roughness: 0.55,
      metalness: 0.65
    });

    // Dual steel cable-car rails + slot on both outbound (-4.2) and inbound (+4.2) lanes from -200 to 460
    const railOffsets = [-4.95, -4.2, -3.45, 3.45, 4.2, 4.95];
    for (const lat of railOffsets) {
      const width = Math.abs(Math.abs(lat) - 4.2) < 0.05 ? 0.05 : 0.09;
      const geom = this._buildRibbonGeometry(-200, 460, 4.0, () => ({
        left: lat - width * 0.5,
        right: lat + width * 0.5
      }));
      const pos = geom.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, pos.getY(i) + 0.015);
      }
      const mesh = new THREE.Mesh(geom, Math.abs(Math.abs(lat) - 4.2) < 0.05 ? wireMat : railMat);
      mesh.name = 'cable_car_rail';
      this.group.add(mesh);
    }

    // Overhead trolley wires (height +5.6m above grade)
    for (const wireX of [-4.2, 4.2]) {
      const pts = [];
      for (let s = -200; s <= 460; s += 10) {
        const sp = this.sampleAtStation(s);
        pts.push(new THREE.Vector3(sp.x + sp.rx * wireX, sp.y + 5.7, sp.z + sp.rz * wireX));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.024, 5, false), wireMat);
      wireMesh.name = 'overhead_wire';
      this.group.add(wireMesh);
    }

    // Wire hanger poles + cross-span wires every 34m
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.15, 7.2, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c333b, roughness: 0.45, metalness: 0.72 });
    const crossGeo = new THREE.CylinderGeometry(0.018, 0.018, ROAD_WIDTH + 3.2, 5);
    crossGeo.rotateZ(Math.PI * 0.5);

    const poleMatrices = [];
    const crossMatrices = [];
    const dummy = new THREE.Object3D();

    for (let s = -160; s <= 450; s += 36) {
      const sp = this.sampleAtStation(s);
      for (const side of [-1, 1]) {
        dummy.position.set(sp.x + sp.rx * side * (ROAD_HALF_WIDTH + 1.4), sp.y + 3.6, sp.z + sp.rz * side * (ROAD_HALF_WIDTH + 1.4));
        dummy.rotation.set(0, sp.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleMatrices.push(dummy.matrix.clone());
      }
      dummy.position.set(sp.x, sp.y + 5.95, sp.z);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.updateMatrix();
      crossMatrices.push(dummy.matrix.clone());
    }

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleMatrices.length);
    poleMatrices.forEach((m, i) => poles.setMatrixAt(i, m));
    poles.instanceMatrix.needsUpdate = true;

    const crosses = new THREE.InstancedMesh(crossGeo, wireMat, crossMatrices.length);
    crossMatrices.forEach((m, i) => crosses.setMatrixAt(i, m));
    crosses.instanceMatrix.needsUpdate = true;

    this.group.add(poles, crosses);
  }

  _buildTrafficSignalsAndLamps() {
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x272d34, roughness: 0.48, metalness: 0.75 });
    const lampBulb = new THREE.MeshStandardMaterial({
      color: 0xffdf9e,
      emissive: 0xffb85c,
      emissiveIntensity: 2.0,
      roughness: 0.2
    });
    const signalRed = new THREE.MeshStandardMaterial({ color: 0xff3b2f, emissive: 0xff2b1f, emissiveIntensity: 2.2 });
    const signalGreen = new THREE.MeshStandardMaterial({ color: 0x4be377, emissive: 0x28c758, emissiveIntensity: 2.0 });

    // Street lamps along avenue
    const lampPostGeo = new THREE.CylinderGeometry(0.11, 0.16, 8.2, 8);
    const armGeo = new THREE.BoxGeometry(2.8, 0.12, 0.12);
    const headGeo = new THREE.BoxGeometry(0.65, 0.14, 0.28);

    const lampPositions = [];
    for (let s = -120; s <= 1410; s += 44) {
      if (s > STATIONS.RAMP_END - 8 && s < STATIONS.FAR_DECK_START + 8) continue;
      const sp = this.sampleAtStation(s);
      for (const side of [-1, 1]) {
        if (side === 1 && s > 660 && s < STATIONS.RAMP_END + 5) continue;
        lampPositions.push({ sp, side });
      }
    }

    const postInst = new THREE.InstancedMesh(lampPostGeo, darkMetal, lampPositions.length);
    const armInst = new THREE.InstancedMesh(armGeo, darkMetal, lampPositions.length);
    const headInst = new THREE.InstancedMesh(headGeo, lampBulb, lampPositions.length);
    const dummy = new THREE.Object3D();

    lampPositions.forEach(({ sp, side }, i) => {
      const baseX = sp.x + sp.rx * side * (ROAD_HALF_WIDTH + 1.0);
      const baseZ = sp.z + sp.rz * side * (ROAD_HALF_WIDTH + 1.0);
      dummy.position.set(baseX, sp.y + 4.1, baseZ);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(baseX - sp.rx * side * 1.25, sp.y + 8.1, baseZ - sp.rz * side * 1.25);
      dummy.updateMatrix();
      armInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(baseX - sp.rx * side * 2.4, sp.y + 8.0, baseZ - sp.rz * side * 2.4);
      dummy.updateMatrix();
      headInst.setMatrixAt(i, dummy.matrix);
    });

    postInst.instanceMatrix.needsUpdate = true;
    armInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    this.group.add(postInst, armInst, headInst);

    // Swinging traffic signal gantries (Shot 2 visible tremor) at key intersections
    const signalStations = [145, 255, 370, 505];
    for (const s of signalStations) {
      const sp = this.sampleAtStation(s);
      const gantry = new THREE.Group();
      gantry.position.set(sp.x, sp.y, sp.z);
      gantry.rotation.y = sp.yaw;

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 6.8, 8), darkMetal);
      mast.position.set(ROAD_HALF_WIDTH + 0.9, 3.4, 0);
      gantry.add(mast);

      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 15.5, 8), darkMetal);
      boom.rotation.z = Math.PI * 0.5;
      boom.position.set(3.2, 6.55, 0);
      gantry.add(boom);

      const heads = [];
      for (const hx of [-2.4, 2.8]) {
        const pivot = new THREE.Group();
        pivot.position.set(hx, 6.5, 0);
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.25, 0.4), darkMetal);
        box.position.y = -0.75;
        pivot.add(box);
        const lens = new THREE.Mesh(
          new THREE.CircleGeometry(0.12, 10),
          s < 300 ? signalGreen : signalRed
        );
        lens.position.set(0, s < 300 ? -1.05 : -0.45, 0.21);
        pivot.add(lens);
        gantry.add(pivot);
        heads.push(pivot);
      }

      this.group.add(gantry);
      this.trafficSignals.push({ heads, station: s });
    }
  }

  _buildBayTunnel() {
    const tunnelGroup = new THREE.Group();
    tunnelGroup.name = 'bay_tunnel';
    const portalSample = this.sampleAtStation(STATIONS.SAFE_LINE);
    tunnelGroup.position.set(portalSample.x, portalSample.y, portalSample.z);
    tunnelGroup.rotation.y = portalSample.yaw;

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.85, metalness: 0.08 });
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x1d2128,
      roughness: 0.72,
      metalness: 0.12,
      side: THREE.BackSide
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xd9dce2,
      roughness: 0.45,
      metalness: 0.2
    });
    const signMat = new THREE.MeshStandardMaterial({
      color: 0x145338,
      emissive: 0x0b2c1d,
      emissiveIntensity: 0.9,
      roughness: 0.35
    });
    const amberGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd785,
      emissive: 0xffae3d,
      emissiveIntensity: 3.2,
      roughness: 0.2
    });

    // Portal facade wall & hillside embankment
    const facadeLeft = new THREE.Mesh(new THREE.BoxGeometry(22, 20, 8), concreteMat);
    facadeLeft.position.set(-21.2, 8.5, -4);
    const facadeRight = new THREE.Mesh(new THREE.BoxGeometry(22, 20, 8), concreteMat);
    facadeRight.position.set(21.2, 8.5, -4);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(64, 12, 8), concreteMat);
    lintel.position.set(0, 13.8, -4);
    tunnelGroup.add(facadeLeft, facadeRight, lintel);

    // Bright visible tunnel portal frame + illuminated safe-line sign
    const portalArch = new THREE.Mesh(
      new THREE.TorusGeometry(10.6, 0.55, 8, 28, Math.PI),
      collarMat
    );
    portalArch.position.set(0, 0.8, 0.2);
    tunnelGroup.add(portalArch);

    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.1, 0.35), signMat);
    signBoard.position.set(0, 9.6, 0.3);
    tunnelGroup.add(signBoard);

    const safeStrip = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.14, 0.6), amberGlowMat);
    safeStrip.position.set(0, 0.04, 0);
    tunnelGroup.add(safeStrip);

    // Glowing portal chevron beacons
    for (const sx of [-10.4, 10.4]) {
      const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 0.45), amberGlowMat);
      beacon.position.set(sx, 2.8, 0.35);
      tunnelGroup.add(beacon);
    }

    // 310m long ribbed tunnel shell extending from station 1430 to 1740 (local Z: 0 to -310)
    const tunnelLen = 310;
    const shellGeo = new THREE.CylinderGeometry(11.2, 11.2, tunnelLen, 24, 1, true, 0, Math.PI);
    shellGeo.rotateZ(-Math.PI * 0.5);
    shellGeo.rotateY(Math.PI * 0.5);
    const shell = new THREE.Mesh(shellGeo, innerMat);
    shell.position.set(0, 1.2, -tunnelLen * 0.5);
    tunnelGroup.add(shell);

    // Sequential ceiling lights every 16m inside tunnel
    const lightFixtureGeo = new THREE.BoxGeometry(3.4, 0.22, 1.3);
    const lightCount = 18;
    const lightInst = new THREE.InstancedMesh(lightFixtureGeo, amberGlowMat, lightCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < lightCount; i++) {
      dummy.position.set(0, 8.9, -8 - i * 16.5);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      lightInst.setMatrixAt(i, dummy.matrix);
    }
    lightInst.instanceMatrix.needsUpdate = true;
    tunnelGroup.add(lightInst);

    // Key point lights near portal and inside tunnel to cast real warm glow on car receding
    for (const lz of [-4, -36, -78]) {
      const pt = new THREE.PointLight(0xffbe6b, 65, 55, 1.6);
      pt.position.set(0, 7.6, lz);
      tunnelGroup.add(pt);
      this.tunnelLights.push(pt);
    }

    this.group.add(tunnelGroup);
  }

  update(filmTime, quakeIntensity, waterBurst) {
    this.timeUniform.value = filmTime;
    this.quakeUniform.value = quakeIntensity;
    this.waterMainBurstUniform.value = waterBurst;

    // Swing traffic signals during earthquake shear (Shot 2 -> Shot 4)
    for (let i = 0; i < this.trafficSignals.length; i++) {
      const sig = this.trafficSignals[i];
      const swing = quakeIntensity > 0.01
        ? Math.sin(filmTime * 9.5 + i * 1.4) * 0.34 * quakeIntensity
        : Math.sin(filmTime * 1.6 + i) * 0.025;
      for (let h = 0; h < sig.heads.length; h++) {
        sig.heads[h].rotation.z = swing;
        sig.heads[h].rotation.x = Math.cos(filmTime * 7.2 + h + i) * 0.14 * quakeIntensity;
      }
    }
  }
}
