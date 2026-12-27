import * as THREE from 'three';
import { BAY_WATER_Y, STATIONS } from './constants.js';

export class WaterSystem {
  constructor(road, sunDir) {
    this.road = road;
    this.group = new THREE.Group();
    this.group.name = 'sf_bay_water';
    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uFogColor: { value: new THREE.Color(0x2a3542) },
      uFogDensity: { value: 0.00145 },
      uBreachPos: { value: new THREE.Vector3(-13.5, BAY_WATER_Y, -930) },
      uMainPos: { value: new THREE.Vector3(0, 3.2, -STATIONS.WATER_MAIN) },
      uBurst: { value: 0 }
    };

    this._buildBayWater();
    this._buildBreachSpills();
    this._buildWaterMainGush();
  }

  _buildBayWater() {
    const geom = new THREE.PlaneGeometry(1600, 1800, 96, 96);
    geom.rotateX(-Math.PI * 0.5);
    geom.translate(380, BAY_WATER_Y, -1180);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: true,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uBreachPos;
        varying vec3 vWorldPos;
        varying float vWaveH;
        varying float vTurbulence;

        void main() {
          vec3 pos = position;
          float dBreach = length(pos.xz - uBreachPos.xz);
          float turb = exp(-dBreach * 0.055);

          float w1 = sin(pos.x * 0.045 + uTime * 1.65) * cos(pos.z * 0.038 - uTime * 1.35) * 0.42;
          float w2 = sin((pos.x * 0.11 - pos.z * 0.09) + uTime * 2.8) * 0.18;
          float w3 = sin(dBreach * 0.36 - uTime * 6.5) * 0.45 * turb;
          float h = w1 + w2 + w3;
          pos.y += h;

          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          vWaveH = h;
          vTurbulence = turb;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uBreachPos;
        varying vec3 vWorldPos;
        varying float vWaveH;
        varying float vTurbulence;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec2 p = vWorldPos.xz;

          // Multi-scale capillary wave normal perturbation
          float nx = (noise(p * 0.24 + vec2(uTime * 0.65, -uTime * 0.35)) - 0.5) * 0.42
                   + (noise(p * 0.85 - vec2(uTime * 1.1, uTime * 0.7)) - 0.5) * 0.22;
          float nz = (noise(p * 0.26 + vec2(-uTime * 0.45, uTime * 0.58)) - 0.5) * 0.42
                   + (noise(p * 0.88 + vec2(uTime * 0.8, -uTime * 0.9)) - 0.5) * 0.22;
          vec3 N = normalize(vec3(nx * (1.0 + vTurbulence * 1.6), 1.0, nz * (1.0 + vTurbulence * 1.6)));

          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.2);
          float shoreDist = clamp((vWorldPos.x + 15.0) * 0.012, 0.0, 1.0);

          vec3 shallowCol = vec3(0.04, 0.12, 0.15);
          vec3 deepCol = vec3(0.015, 0.05, 0.09);
          vec3 waterBase = mix(shallowCol, deepCol, shoreDist);

          // Sky + sunset break Fresnel reflection (dark storm slate with warm amber sun glint)
          vec3 R = reflect(-V, N);
          float sunRefl = pow(max(dot(R, uSunDir), 0.0), 54.0);
          float sunSheen = pow(max(dot(R, uSunDir), 0.0), 8.0);
          vec3 skyRefl = mix(vec3(0.09, 0.14, 0.21), vec3(0.88, 0.52, 0.24), sunSheen * 0.72);
          vec3 col = mix(waterBase, skyRefl, clamp(fresnel * 0.62 + 0.06, 0.0, 0.76));
          col += vec3(1.0, 0.84, 0.52) * sunRefl * 1.45;

          // Breach whitewater foam + wave crest foam
          float foamNoise = noise(p * 0.42 + vec2(uTime * 0.9, -uTime * 0.7));
          float breachFoam = smoothstep(0.32, 0.82, vTurbulence * 0.95 + foamNoise * 0.45) * vTurbulence;
          float crestFoam = smoothstep(0.45, 0.85, vWaveH + foamNoise * 0.35) * 0.28;
          float foam = clamp(breachFoam + crestFoam, 0.0, 0.9);
          col = mix(col, vec3(0.84, 0.89, 0.93), foam);

          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 0.97);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });

    this.bayMesh = new THREE.Mesh(geom, mat);
    this.bayMesh.name = 'bay_water_surface';
    this.bayMesh.frustumCulled = false;
    this.group.add(this.bayMesh);
  }

  _buildBreachSpills() {
    // Irregular cascading water tongues spilling over broken concrete edges into the breach
    const spillMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.x += sin(uv.y * 12.0 + uTime * 8.0) * 0.14 * uv.y;
          p.z += cos(uv.x * 16.0 - uTime * 9.0) * 0.12 * uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.1, 289.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1.,0.)), u.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), u.x), u.y);
        }
        void main() {
          // Different flow velocities and thickness variations across spill width
          float streak = noise(vec2(vUv.x * 9.0, vUv.y * 5.0 - uTime * (2.6 + sin(vUv.x * 6.0) * 0.8)));
          float edgeFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          float alpha = smoothstep(0.28, 0.85, streak) * edgeFade * (0.45 + 0.45 * vUv.y);
          vec3 col = mix(vec3(0.32, 0.50, 0.58), vec3(0.90, 0.94, 0.97), smoothstep(0.45, 0.85, streak));
          gl_FragColor = vec4(col, alpha * 0.78);
        }
      `
    });

    const configs = [
      { station: 882, lat: 3.5, width: 4.4, drop: 7.4, speed: 1.0 },
      { station: 896.8, lat: 0.4, width: 3.2, drop: 7.8, speed: 1.25 },
      { station: 963.5, lat: 6.2, width: 5.5, drop: 7.7, speed: 0.9 },
      { station: 745, lat: 6.0, width: 6.5, drop: 5.2, speed: 0.85 }
    ];

    for (const cfg of configs) {
      const sp = this.road.sampleAtStation(cfg.station);
      const geo = new THREE.PlaneGeometry(cfg.width, cfg.drop, 8, 12);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const down = (cfg.drop * 0.5 - y) / cfg.drop; // 0 at top -> 1 at water
        pos.setZ(i, down * down * 2.4);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, spillMat);
      mesh.position.set(sp.x + sp.rx * cfg.lat, sp.y - cfg.drop * 0.5, sp.z + sp.rz * cfg.lat);
      mesh.rotation.y = sp.yaw + (cfg.lat > 2 ? -Math.PI * 0.42 : 0);
      this.group.add(mesh);
    }
  }

  _buildWaterMainGush() {
    // Leaking water main at station 666m: broken street pipe + pressurized plume + flood puddle sheet
    const sp = this.road.sampleAtStation(STATIONS.WATER_MAIN);
    const grp = new THREE.Group();
    grp.name = 'leaking_water_main';
    grp.position.set(sp.x + sp.rx * 5.2, sp.y, sp.z + sp.rz * 5.2);
    grp.rotation.y = sp.yaw;

    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.65, metalness: 0.6 });
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 2.2, 12), pipeMat);
    pipe.rotation.z = Math.PI * 0.42;
    pipe.position.set(1.2, -0.05, 0);
    grp.add(pipe);

    const gushMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uBurst;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float arch = sin(uv.y * 3.14159);
          p.y += arch * 2.6 * uBurst;
          p.x -= uv.y * 4.5 * uBurst;
          p.z += sin(uv.y * 14.0 - uTime * 18.0) * 0.25 * uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uBurst;
        varying vec2 vUv;
        void main() {
          float pulse = 0.65 + 0.35 * sin(vUv.y * 20.0 - uTime * 22.0);
          float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
          float alpha = uBurst * pulse * edge * (1.0 - vUv.y * 0.65) * 0.85;
          gl_FragColor = vec4(0.84, 0.92, 0.97, alpha);
        }
      `
    });

    const plume = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 5.5, 6, 14), gushMat);
    plume.position.set(0.2, 0.8, 0);
    plume.rotation.z = 0.35;
    grp.add(plume);

    // Spreading surface sheet flood on road around station 666m
    const sheetMat = new THREE.MeshPhysicalMaterial({
      color: 0x263947,
      roughness: 0.05,
      metalness: 0.15,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.58
    });
    const sheet = new THREE.Mesh(new THREE.CircleGeometry(9.2, 24), sheetMat);
    sheet.rotation.x = -Math.PI * 0.5;
    sheet.position.set(-2.2, 0.04, -3.5);
    grp.add(sheet);

    this.waterMainGroup = grp;
    this.floodSheet = sheet;
    this.group.add(grp);
  }

  update(simTime, waterBurst) {
    this.uniforms.uTime.value = simTime;
    this.uniforms.uBurst.value = waterBurst;
    if (this.floodSheet) {
      const s = 0.35 + waterBurst * 0.78;
      this.floodSheet.scale.set(s, s * 1.45, 1);
      this.floodSheet.visible = waterBurst > 0.02;
    }
  }
}
