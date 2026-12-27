import * as THREE from 'three';
import { BAY_WATER_Y, ROAD_HALF_WIDTH, STATIONS, TOWERS } from './constants.js';
import { mulberry32 } from './ProceduralTextures.js';

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

export class DestructionSystem {
  constructor(road, particles, suppliedSkywalkGltf = null) {
    this.road = road;
    this.particles = particles;
    this.group = new THREE.Group();
    this.group.name = 'destruction_system';

    this.cracks = [];
    this.fallingGlassPanes = [];
    this.roadSlabs = [];
    this.farCollapseSlabs = [];
    this.skywalk = null;
    this.leftTower = null;
    this.rightTower = null;

    this.lastBurstTime = -1;
    this._initMaterials();
    this._buildAsphaltCracks();
    this._buildFallingGlassTowers();
    this._buildSkywalk(suppliedSkywalkGltf);
    this._buildSBendCollapsingSlabs();
    this._buildWaterfrontTowers();
  }

  _initMaterials() {
    this.mats = {
      crackDark: new THREE.MeshBasicMaterial({
        color: 0x090a0d,
        transparent: true,
        opacity: 0.92,
        depthWrite: false
      }),
      asphalt: new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.78, metalness: 0.1 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0x5c6169, roughness: 0.9, metalness: 0.05 }),
      rebar: new THREE.MeshStandardMaterial({ color: 0x5a3425, roughness: 0.65, metalness: 0.72 }),
      steel: new THREE.MeshStandardMaterial({ color: 0x3b444e, roughness: 0.42, metalness: 0.85 }),
      skywalkGlass: new THREE.MeshPhysicalMaterial({
        color: 0x8dbad6,
        roughness: 0.08,
        metalness: 0.2,
        transparent: true,
        opacity: 0.62
      }),
      towerGlass: new THREE.MeshPhysicalMaterial({
        color: 0x2b4358,
        roughness: 0.12,
        metalness: 0.35,
        clearcoat: 0.9
      }),
      towerCore: new THREE.MeshStandardMaterial({ color: 0x3e4249, roughness: 0.88 }),
      glowCore: new THREE.MeshStandardMaterial({
        color: 0xff8d2b,
        emissive: 0xff5a12,
        emissiveIntensity: 2.2,
        roughness: 0.4
      })
    };
  }

  _buildAsphaltCracks() {
    // Shot 2 & 4 branching asphalt fracture ribbons along street surface
    const rng = mulberry32(2026);
    for (let s = 140; s <= 790; s += 26) {
      const sp = this.road.sampleAtStation(s);
      const grp = new THREE.Group();
      const lat = (rng() - 0.5) * 11.0;
      grp.position.set(sp.x + sp.rx * lat, sp.y + 0.024, sp.z + sp.rz * lat);
      grp.rotation.y = sp.yaw + (rng() - 0.5) * 0.9;

      const main = new THREE.Mesh(new THREE.PlaneGeometry(0.18 + rng() * 0.2, 6 + rng() * 7), this.mats.crackDark);
      main.rotation.x = -Math.PI * 0.5;
      grp.add(main);

      for (let b = 0; b < 2; b++) {
        const br = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 3 + rng() * 3.5), this.mats.crackDark);
        br.rotation.x = -Math.PI * 0.5;
        br.rotation.z = (b === 0 ? 0.55 : -0.62);
        br.position.set(b === 0 ? 0.8 : -0.8, 0, (rng() - 0.5) * 2.5);
        grp.add(br);
      }

      grp.scale.set(0.01, 1, 0.01);
      this.group.add(grp);
      this.cracks.push({ mesh: grp, triggerSim: 2.25 + ((s - 140) / 650) * 6.5 });
    }
  }

  _buildFallingGlassTowers() {
    // Shot 3: Glazing sheets along civic plaza & tall towers (stations 390..540) that shatter and fall!
    const rng = mulberry32(3030);
    const paneGeo = new THREE.BoxGeometry(2.6, 3.4, 0.08);
    const paneMat = this.mats.skywalkGlass;
    const count = 48;
    const mesh = new THREE.InstancedMesh(paneGeo, paneMat, count);
    mesh.name = 'falling_tower_glazing';
    mesh.frustumCulled = false;

    const items = [];
    for (let i = 0; i < count; i++) {
      const s = 395 + (i / count) * 145;
      const sp = this.road.sampleAtStation(s);
      const side = i % 2 === 0 ? -1 : 1;
      const lat = side * (ROAD_HALF_WIDTH + 6.5);
      items.push({
        x0: sp.x + sp.rx * lat,
        y0: sp.y + 14 + rng() * 26,
        z0: sp.z + sp.rz * lat,
        vx: -sp.rx * side * (1.2 + rng() * 2.4),
        vz: (rng() - 0.5) * 2.0,
        triggerSim: 5.4 + ((s - 395) / 145) * 3.4,
        rotSpeed: (rng() - 0.5) * 5.0
      });
    }
    this.group.add(mesh);
    this.fallingGlassPanes = { mesh, items, dummy: new THREE.Object3D() };
  }

  _buildSkywalk(suppliedGltf) {
    // Station 547 pedestrian skywalk: deck, left/right steel box supports, diagonal trusses, glass, connection joints
    const sp = this.road.sampleAtStation(STATIONS.SKYWALK);
    const root = new THREE.Group();
    root.name = 'skywalk_547';
    root.position.set(sp.x, sp.y, sp.z);
    root.rotation.y = sp.yaw;

    if (suppliedGltf && suppliedGltf.scene) {
      root.add(suppliedGltf.scene);
      this.group.add(root);
      this.skywalk = { root, spanPivot: root, leftLeg: null, trussBuckle: null, customGlb: true };
      return;
    }

    const spanWidth = 28.5;
    const deckClearance = 6.2;

    // Right support pier (remains pinned as the hinge connection!)
    const rightSupport = new THREE.Group();
    rightSupport.position.set(ROAD_HALF_WIDTH + 2.2, 0, 0);
    const rCol = new THREE.Mesh(new THREE.BoxGeometry(1.4, deckClearance + 2.4, 1.8), this.mats.steel);
    rCol.position.y = (deckClearance + 2.4) * 0.5;
    rCol.castShadow = true;
    const rJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.2, 12), this.mats.rebar);
    rJoint.rotation.x = Math.PI * 0.5;
    rJoint.position.y = deckClearance;
    rightSupport.add(rCol, rJoint);
    root.add(rightSupport);

    // Left support pier (tears free during Shot 3!)
    const leftSupport = new THREE.Group();
    leftSupport.position.set(-(ROAD_HALF_WIDTH + 2.2), 0, 0);
    const lCol = new THREE.Mesh(new THREE.BoxGeometry(1.4, deckClearance + 2.4, 1.8), this.mats.steel);
    lCol.position.y = (deckClearance + 2.4) * 0.5;
    lCol.castShadow = true;
    const lJoint = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 2.2), this.mats.concrete);
    lJoint.position.y = deckClearance;
    leftSupport.add(lCol, lJoint);
    root.add(leftSupport);

    // Articulated Skywalk Span pivoting around right connection joint [+(ROAD_HALF_WIDTH+2.2), deckClearance, 0]
    const spanPivot = new THREE.Group();
    spanPivot.position.set(ROAD_HALF_WIDTH + 2.2, deckClearance, 0);
    root.add(spanPivot);

    // Left half & Right half articulated around center truss splice so trusses visibly buckle!
    const rightHalf = new THREE.Group();
    spanPivot.add(rightHalf);

    const rDeck = new THREE.Mesh(new THREE.BoxGeometry(spanWidth * 0.52, 0.55, 4.4), this.mats.concrete);
    rDeck.position.set(-spanWidth * 0.26, 0, 0);
    rDeck.castShadow = true;
    rightHalf.add(rDeck);

    const rRoof = new THREE.Mesh(new THREE.BoxGeometry(spanWidth * 0.52, 0.32, 4.6), this.mats.steel);
    rRoof.position.set(-spanWidth * 0.26, 3.35, 0);
    rightHalf.add(rRoof);

    // Glazed side panels + steel diagonal trusses on right half
    for (const sz of [-2.05, 2.05]) {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(spanWidth * 0.5, 2.8, 0.1), this.mats.skywalkGlass);
      glass.position.set(-spanWidth * 0.26, 1.7, sz);
      rightHalf.add(glass);

      for (let t = 0; t < 5; t++) {
        const diag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.9, 0.18), this.mats.steel);
        diag.position.set(-2.5 - t * 2.6, 1.7, sz + (sz > 0 ? 0.12 : -0.12));
        diag.rotation.z = t % 2 === 0 ? 0.62 : -0.62;
        rightHalf.add(diag);
      }
    }

    // Left half hinges at the center truss buckle splice [-spanWidth*0.52, 0, 0]
    const leftHalf = new THREE.Group();
    leftHalf.position.set(-spanWidth * 0.52, 0, 0);
    spanPivot.add(leftHalf);

    const lDeck = new THREE.Mesh(new THREE.BoxGeometry(spanWidth * 0.52, 0.55, 4.4), this.mats.concrete);
    lDeck.position.set(-spanWidth * 0.26, 0, 0);
    lDeck.castShadow = true;
    leftHalf.add(lDeck);

    const lRoof = new THREE.Mesh(new THREE.BoxGeometry(spanWidth * 0.52, 0.32, 4.6), this.mats.steel);
    lRoof.position.set(-spanWidth * 0.26, 3.35, 0);
    leftHalf.add(lRoof);

    for (const sz of [-2.05, 2.05]) {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(spanWidth * 0.5, 2.8, 0.1), this.mats.skywalkGlass);
      glass.position.set(-spanWidth * 0.26, 1.7, sz);
      leftHalf.add(glass);

      for (let t = 0; t < 5; t++) {
        const diag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.9, 0.18), this.mats.steel);
        diag.position.set(-2.5 - t * 2.6, 1.7, sz + (sz > 0 ? 0.12 : -0.12));
        diag.rotation.z = t % 2 === 0 ? -0.62 : 0.62;
        leftHalf.add(diag);
      }
    }

    // Exposed bolted steel joint collar at center buckle point
    const buckleJoint = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.6, 4.7), this.mats.rebar);
    buckleJoint.position.set(0, 1.7, 0);
    leftHalf.add(buckleJoint);

    this.group.add(root);
    this.skywalk = {
      root,
      spanPivot,
      leftHalf,
      leftSupport,
      customGlb: false,
      station: STATIONS.SKYWALK,
      impactEmitted: false
    };
  }

  _buildSBendCollapsingSlabs() {
    // Shot 4: Individual outer road slabs (station 658..892) that crack, separate, tilt, and drop into the breach!
    const rng = mulberry32(4040);
    const slabLen = 8.4;
    const slabWidth = 8.6;

    for (let s = 660; s <= 890; s += 8.6) {
      const sp = this.road.sampleAtStation(s);
      const grp = new THREE.Group();

      // Position along the outer right half of the roadbed cutout
      const t = smoothstep(655, 760, s);
      const innerEdge = ROAD_HALF_WIDTH * (1 - t * 0.72);
      const slabCenterLat = innerEdge + slabWidth * 0.5 - 0.15;

      const baseX = sp.x + sp.rx * slabCenterLat;
      const baseY = sp.y - 0.35;
      const baseZ = sp.z + sp.rz * slabCenterLat;

      const topAsphalt = new THREE.Mesh(new THREE.BoxGeometry(slabWidth, 0.18, slabLen), this.mats.asphalt);
      topAsphalt.position.y = 0.28;
      topAsphalt.receiveShadow = true;
      grp.add(topAsphalt);

      const concreteBody = new THREE.Mesh(new THREE.BoxGeometry(slabWidth * 0.96, 0.7, slabLen * 0.95), this.mats.concrete);
      concreteBody.position.y = -0.15;
      concreteBody.castShadow = true;
      grp.add(concreteBody);

      // Bent exposed reinforcement bars on inner fracture face
      for (let r = -2.8; r <= 2.8; r += 1.4) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5), this.mats.rebar);
        bar.rotation.z = Math.PI * 0.5 + (rng() - 0.5) * 0.25;
        bar.position.set(-slabWidth * 0.5 - 0.25, 0.02, r);
        grp.add(bar);
      }

      grp.position.set(baseX, baseY, baseZ);
      grp.rotation.y = sp.yaw;
      this.group.add(grp);

      // Trigger progressively starting at t = 9.8s as the car enters Shot 4 S-bend
      const triggerSim = 9.6 + ((s - 660) / 230) * 4.4;
      this.roadSlabs.push({
        mesh: grp,
        baseX,
        baseY,
        baseZ,
        baseYaw: sp.yaw,
        triggerSim,
        tiltDir: rng() > 0.2 ? -1 : -0.6,
        twist: (rng() - 0.5) * 0.45,
        sepX: sp.rx * (1.2 + rng() * 2.2)
      });
    }

    // Far deck trailing slab edges (Shot 6: continue collapsing behind the car at 965..985)
    for (let s = 966; s <= 986; s += 7.0) {
      const sp = this.road.sampleAtStation(s);
      for (const side of [-1, 1]) {
        const grp = new THREE.Group();
        const block = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.9, 6.6), this.mats.concrete);
        const top = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 6.8), this.mats.asphalt);
        top.position.y = 0.5;
        grp.add(block, top);
        const lat = side * (ROAD_HALF_WIDTH + 2.2);
        const baseX = sp.x + sp.rx * lat;
        const baseY = sp.y - 0.45;
        const baseZ = sp.z + sp.rz * lat;
        grp.position.set(baseX, baseY, baseZ);
        grp.rotation.y = sp.yaw;
        this.group.add(grp);
        this.farCollapseSlabs.push({
          mesh: grp,
          baseX,
          baseY,
          baseZ,
          baseYaw: sp.yaw,
          side,
          triggerSim: 15.4 + ((s - 966) / 20) * 0.85
        });
      }
    }
  }

  _buildArticulatedWaterfrontTower(pos, isLeft) {
    // Multi-segment articulated waterfront tower centered on exact coordinates:
    // Left tower: [21.3, 16.5, -885], Right tower: [-48, 16.5, -886]
    const root = new THREE.Group();
    root.name = isLeft ? 'waterfront_tower_left' : 'waterfront_tower_right';
    root.position.set(pos.x, pos.y, pos.z);

    // Architectural waterfront podium (pier columns, glazed lobby bays, stepped steel fascia) reaching down to BAY_WATER_Y
    const podiumGlass = new THREE.Mesh(
      new THREE.BoxGeometry(20.6, 16.2, 20.6),
      this.mats.towerGlass
    );
    podiumGlass.position.y = -8.6;
    root.add(podiumGlass);

    const podiumPlinth = new THREE.Mesh(new THREE.BoxGeometry(22.4, 3.8, 22.4), this.mats.concrete);
    podiumPlinth.position.y = -17.2;
    root.add(podiumPlinth);

    const podiumCap = new THREE.Mesh(new THREE.BoxGeometry(21.6, 1.2, 21.6), this.mats.steel);
    podiumCap.position.y = -0.6;
    root.add(podiumCap);

    // Podium vertical structural columns + glowing interior fracture core
    for (const px of [-10.4, -3.5, 3.5, 10.4]) {
      for (const pz of [-10.4, 10.4]) {
        const pCol = new THREE.Mesh(new THREE.BoxGeometry(0.9, 17.0, 0.9), this.mats.concrete);
        pCol.position.set(px, -8.8, pz);
        root.add(pCol);
      }
    }
    const podiumEmber = new THREE.Mesh(new THREE.BoxGeometry(16.0, 4.2, 16.0), this.mats.glowCore);
    podiumEmber.position.y = -4.2;
    root.add(podiumEmber);

    // Exposed glowing structural core & steel ribs inside fracture zone
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 60, 10.5),
      this.mats.glowCore
    );
    core.position.y = 26;
    root.add(core);

    const brokenGlass = new THREE.MeshPhysicalMaterial({
      color: 0x3b5870,
      roughness: 0.14,
      metalness: 0.45,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.78
    });

    // 4 independent structural tower sections that shear, tilt, and crumple asymmetrically!
    const tiers = [];
    const tierHeights = [14, 15, 14, 13];
    let curY = 0;
    for (let i = 0; i < tierHeights.length; i++) {
      const h = tierHeights[i];
      const scale = 1 - i * 0.08;
      const w = 18.5 * scale;
      const d = 18.5 * scale;

      const pivot = new THREE.Group();
      pivot.position.set(0, curY, 0);

      const glassShell = new THREE.Mesh(new THREE.BoxGeometry(w, h - 0.8, d), brokenGlass);
      glassShell.position.y = h * 0.5;
      glassShell.castShadow = true;
      pivot.add(glassShell);

      // Glowing fire-lit interior floor bands visible between broken glass sections
      const emberBand = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 1.4, d * 0.92), this.mats.glowCore);
      emberBand.position.y = 1.1;
      pivot.add(emberBand);

      // Floor slab & exterior steel frame mullions
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.85, d + 1.0), this.mats.steel);
      slab.position.y = h - 0.35;
      pivot.add(slab);

      for (const sx of [-w * 0.48, -w * 0.16, w * 0.16, w * 0.48]) {
        for (const sz of [-d * 0.48, d * 0.48]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 0.55), this.mats.steel);
          col.position.set(sx, h * 0.5, sz);
          pivot.add(col);
        }
      }

      root.add(pivot);
      tiers.push({
        pivot,
        baseY: curY,
        h
      });
      curY += h;
    }

    this.group.add(root);
    return { root, core, tiers, isLeft };
  }

  _buildWaterfrontTowers() {
    this.leftTower = this._buildArticulatedWaterfrontTower(TOWERS.LEFT, true);
    this.rightTower = this._buildArticulatedWaterfrontTower(TOWERS.RIGHT, false);
  }

  update(simTime, filmTime, quakeIntensity) {
    // 1. Hairline & widening asphalt cracks (Shot 2+)
    for (let i = 0; i < this.cracks.length; i++) {
      const c = this.cracks[i];
      const u = clamp01((simTime - c.triggerSim) / 0.85);
      if (u <= 0) {
        c.mesh.visible = false;
      } else {
        c.mesh.visible = true;
        c.mesh.scale.set(0.25 + u * 1.15, 1, 0.25 + u * 0.85);
      }
    }

    // 2. Falling building glazing (Shot 3)
    const gp = this.fallingGlassPanes;
    let glassDirty = false;
    for (let i = 0; i < gp.items.length; i++) {
      const item = gp.items[i];
      const elapsed = simTime - item.triggerSim;
      if (elapsed < 0 || elapsed > 4.0) {
        gp.dummy.scale.set(0, 0, 0);
      } else {
        const y = item.y0 - 0.5 * 9.81 * elapsed * elapsed;
        if (y < 0) {
          gp.dummy.scale.set(0, 0, 0);
        } else {
          gp.dummy.position.set(
            item.x0 + item.vx * elapsed,
            y,
            item.z0 + item.vz * elapsed
          );
          gp.dummy.rotation.set(elapsed * item.rotSpeed, elapsed * 2.1, elapsed * 1.4);
          gp.dummy.scale.setScalar(1);
        }
      }
      gp.dummy.updateMatrix();
      gp.mesh.setMatrixAt(i, gp.dummy.matrix);
      glassDirty = true;
    }
    if (glassDirty) gp.mesh.instanceMatrix.needsUpdate = true;

    // 3. Skywalk at station 547 (Shot 3 failure — clears car around 9.05s, final street slam 9.28s)
    if (this.skywalk && !this.skywalk.customGlb) {
      const sw = this.skywalk;
      const failT = clamp01((simTime - 7.85) / 1.55); // 7.85s -> 9.40s
      if (failT <= 0) {
        sw.spanPivot.rotation.z = 0;
        sw.leftHalf.rotation.z = 0;
        sw.leftSupport.rotation.z = 0;
        sw.leftSupport.position.y = 0;
        sw.impactEmitted = false;
      } else {
        // Left pier tears away first & drops
        const pierDrop = smoothstep(0.0, 0.55, failT);
        sw.leftSupport.rotation.z = pierDrop * 0.42;
        sw.leftSupport.position.y = -pierDrop * pierDrop * 3.8;

        // Span rotates around right hinge connection; left half buckles downward!
        const hingeRot = Math.pow(failT, 1.85) * 0.34; // positive Z drops -X end!
        sw.spanPivot.rotation.z = hingeRot;
        sw.leftHalf.rotation.z = Math.pow(smoothstep(0.28, 1.0, failT), 1.4) * 0.24;

        // Emit sparks & concrete debris while scraping & on final street slam
        if (failT > 0.72 && failT < 0.96 && Math.abs(simTime - this.lastBurstTime) > 0.08) {
          this.lastBurstTime = simTime;
          const sp = this.road.sampleAtStation(STATIONS.SKYWALK);
          this.particles.emitSparks(sp.x - 4.5, sp.y + 0.5, sp.z, 18, 11);
          this.particles.emitExplosionCloud(sp.x - 3.5, sp.y + 1.2, sp.z);
        }
      }
    }

    // 4. Individual S-bend outer road slabs cracking, separating, tilting, falling into breach (Shot 4)
    for (let i = 0; i < this.roadSlabs.length; i++) {
      const sl = this.roadSlabs[i];
      const dt = simTime - sl.triggerSim;
      if (dt <= 0) {
        sl.mesh.position.set(sl.baseX, sl.baseY, sl.baseZ);
        sl.mesh.rotation.set(0, sl.baseYaw, 0);
      } else {
        const crackPhase = smoothstep(0, 0.38, dt);
        const dropT = Math.max(0, dt - 0.32);
        const fallY = -0.5 * 9.81 * dropT * dropT;
        sl.mesh.position.set(
          sl.baseX + sl.sepX * crackPhase + sl.sepX * dropT * 0.65,
          Math.max(BAY_WATER_Y - 8, sl.baseY - crackPhase * 0.22 + fallY),
          sl.baseZ
        );
        sl.mesh.rotation.set(
          sl.twist * dropT,
          sl.baseYaw,
          sl.tiltDir * (crackPhase * 0.14 + dropT * 0.72)
        );
      }
    }

    // Far deck trailing edges collapsing behind car (Shot 6)
    for (let i = 0; i < this.farCollapseSlabs.length; i++) {
      const fc = this.farCollapseSlabs[i];
      const dt = simTime - fc.triggerSim;
      if (dt <= 0) {
        fc.mesh.position.set(fc.baseX, fc.baseY, fc.baseZ);
        fc.mesh.rotation.set(0, fc.baseYaw, 0);
      } else {
        fc.mesh.position.set(
          fc.baseX + fc.side * dt * 1.6,
          Math.max(BAY_WATER_Y - 6, fc.baseY - 0.5 * 9.81 * dt * dt),
          fc.baseZ
        );
        fc.mesh.rotation.set(dt * 0.4, fc.baseYaw, -fc.side * dt * 0.65);
      }
    }

    // 5. Asymmetric Waterfront Towers Collapse (Shot 5 & Shot 6)
    // Left tower [21.3, 16.5, -885]: shears early (simTime 13.6s) & tilts toward breach with articulated tier breakup
    if (this.leftTower) {
      const dtL = Math.max(0, simTime - 13.65);
      const t0 = clamp01(dtL / 2.6);
      const coreDrop = Math.pow(t0, 1.5) * 14.0;
      this.leftTower.core.position.y = 26 - coreDrop * 0.65;
      for (let i = 0; i < this.leftTower.tiers.length; i++) {
        const tier = this.leftTower.tiers[i];
        const tierDelay = i * 0.14;
        const u = clamp01((dtL - tierDelay) / 2.1);
        tier.pivot.position.y = tier.baseY - Math.pow(u, 1.55) * (4.0 + i * 3.6);
        tier.pivot.position.x = -Math.pow(u, 1.25) * (2.5 + i * 3.8);
        tier.pivot.rotation.z = Math.pow(u, 1.2) * (0.14 + i * 0.12);
        tier.pivot.rotation.x = Math.pow(u, 1.35) * (0.06 + i * 0.08);
        tier.pivot.rotation.y = u * (i % 2 === 0 ? 0.14 : -0.16);
      }
    }

    // Right tower [-48, 16.5, -886]: distinct timing & telescoping shear failure
    if (this.rightTower) {
      const dtR = Math.max(0, simTime - 14.05);
      const t0 = clamp01(dtR / 2.4);
      this.rightTower.core.position.y = 26 - Math.pow(t0, 1.45) * 16.0;
      for (let i = 0; i < this.rightTower.tiers.length; i++) {
        const tier = this.rightTower.tiers[i];
        const tierDelay = (3 - i) * 0.11;
        const u = clamp01((dtR - tierDelay) / 2.0);
        tier.pivot.position.y = tier.baseY - Math.pow(u, 1.5) * (5.5 + (3 - i) * 2.5);
        tier.pivot.position.x = Math.pow(u, 1.3) * (2.0 + i * 3.2);
        tier.pivot.rotation.z = -Math.pow(u, 1.25) * (0.12 + i * 0.13);
        tier.pivot.rotation.x = -Math.pow(u, 1.3) * (0.08 + i * 0.06);
      }
    }

    // Periodic deterministic tower debris/glass bursts during Shot 5 (14.55 -> 18.23)
    if (filmTime > 14.5 && filmTime < 18.6 && Math.abs(simTime - this.lastBurstTime) > 0.11) {
      this.lastBurstTime = simTime;
      const rng = mulberry32(Math.floor(simTime * 100));
      // Left tower steel & concrete debris (kept clear of car's flight envelope!)
      for (let k = 0; k < 4; k++) {
        this.particles.spawnInstanced(
          k % 2 === 0 ? this.particles.steelPool : this.particles.debrisPool,
          TOWERS.LEFT.x + (rng() - 0.5) * 14,
          TOWERS.LEFT.y + 12 + rng() * 28,
          TOWERS.LEFT.z + (rng() - 0.5) * 12,
          (rng() - 0.6) * 9,
          2 + rng() * 7,
          (rng() - 0.5) * 9,
          1.2 + rng() * 1.4,
          1.4 + rng() * 1.8,
          1.1 + rng(),
          3.4
        );
      }
      // Right tower eruption fragments + dust
      for (let k = 0; k < 3; k++) {
        this.particles.spawnInstanced(
          this.particles.glassPool,
          TOWERS.RIGHT.x + (rng() - 0.5) * 14,
          TOWERS.RIGHT.y + 10 + rng() * 24,
          TOWERS.RIGHT.z + (rng() - 0.5) * 12,
          (rng() - 0.3) * 10,
          1 + rng() * 8,
          (rng() - 0.5) * 10,
          1.6, 2.2, 0.2,
          3.2
        );
      }
      this.particles.emitExplosionCloud(TOWERS.LEFT.x - 4, TOWERS.LEFT.y + 18, TOWERS.LEFT.z + 4, rng);
      this.particles.emitExplosionCloud(TOWERS.RIGHT.x + 4, TOWERS.RIGHT.y + 14, TOWERS.RIGHT.z + 4, rng);
    }
  }
}
