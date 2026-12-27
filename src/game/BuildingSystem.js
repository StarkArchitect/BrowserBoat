import * as THREE from 'three';
import { BAY_WATER_Y, ROAD_HALF_WIDTH, STATIONS } from './constants.js';
import { mulberry32 } from './ProceduralTextures.js';

export class BuildingSystem {
  constructor(road, textures) {
    this.road = road;
    this.textures = textures;
    this.group = new THREE.Group();
    this.group.name = 'san_francisco_architecture';

    this.swayingBuildings = [];
    this.flashingWindowPanels = [];
    this.bayBoats = [];
    this.streetBoundaries = [];

    this._initMaterials();
    this._buildCityCorridor();
    this._buildCurvedCivicPlazaAndSculpture();
    this._buildWaterfrontFerryAndPiers();
    this._buildSuspensionBridgeAndHills();
    this._buildMovingBayBoats();
  }

  _initMaterials() {
    this.mats = {
      glassCurtain: new THREE.MeshPhysicalMaterial({
        color: 0x3b5973,
        map: this.textures.glassFacade,
        roughness: 0.12,
        metalness: 0.35,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.5,
        transparent: true,
        opacity: 0.86
      }),
      glassDark: new THREE.MeshPhysicalMaterial({
        color: 0x1a2836,
        roughness: 0.1,
        metalness: 0.45,
        clearcoat: 0.85,
        envMapIntensity: 1.35
      }),
      glassFlash: new THREE.MeshStandardMaterial({
        color: 0x26384a,
        map: this.textures.glassFacade,
        emissive: 0xffba6b,
        emissiveIntensity: 0.0,
        roughness: 0.1,
        metalness: 0.55
      }),
      mullion: new THREE.MeshStandardMaterial({
        color: 0x8d99a6,
        roughness: 0.35,
        metalness: 0.82
      }),
      concreteCore: new THREE.MeshStandardMaterial({
        color: 0x454a52,
        roughness: 0.88,
        metalness: 0.08
      }),
      artDecoStone: new THREE.MeshStandardMaterial({
        color: 0xc2b8a8,
        map: this.textures.artDeco,
        roughness: 0.78,
        metalness: 0.06
      }),
      limestone: new THREE.MeshStandardMaterial({
        color: 0xb0a594,
        roughness: 0.82,
        metalness: 0.05
      }),
      brick: new THREE.MeshStandardMaterial({
        color: 0x8c5546,
        map: this.textures.brick,
        roughness: 0.86,
        metalness: 0.04
      }),
      terracotta: new THREE.MeshStandardMaterial({
        color: 0xa46d57,
        roughness: 0.76,
        metalness: 0.06
      }),
      hotelWall: new THREE.MeshStandardMaterial({
        color: 0xc8c0b4,
        roughness: 0.72,
        metalness: 0.08
      }),
      fireEscape: new THREE.MeshStandardMaterial({
        color: 0x1d2126,
        roughness: 0.55,
        metalness: 0.78
      }),
      ferryCream: new THREE.MeshStandardMaterial({
        color: 0xd6cdb9,
        roughness: 0.72,
        metalness: 0.05
      }),
      clockGlow: new THREE.MeshStandardMaterial({
        color: 0xfff0c8,
        emissive: 0xffc86b,
        emissiveIntensity: 2.2,
        roughness: 0.25
      }),
      bridgeSteel: new THREE.MeshStandardMaterial({
        color: 0x9ea7b2,
        roughness: 0.42,
        metalness: 0.78
      }),
      sculptureSteel: new THREE.MeshStandardMaterial({
        color: 0xd6dbe2,
        roughness: 0.22,
        metalness: 0.92,
        envMapIntensity: 1.5
      }),
      woodPier: new THREE.MeshStandardMaterial({
        color: 0x4c3d32,
        roughness: 0.92,
        metalness: 0.02
      }),
      palmTrunk: new THREE.MeshStandardMaterial({ color: 0x5c4a3a, roughness: 0.9 }),
      palmFrond: new THREE.MeshStandardMaterial({
        color: 0x2f5a33,
        roughness: 0.72,
        side: THREE.DoubleSide
      }),
      hills: new THREE.MeshStandardMaterial({
        color: 0x26313d,
        roughness: 0.95,
        metalness: 0.0
      }),
      storeWarm: new THREE.MeshStandardMaterial({
        color: 0xffe0a8,
        emissive: 0xffb357,
        emissiveIntensity: 1.15,
        roughness: 0.3
      })
    };
  }

  _buildRoundedGlassTower(w, h, d, rng) {
    const grp = new THREE.Group();
    const radius = Math.min(w, d) * 0.48;
    const floors = Math.max(6, Math.floor(h / 4.2));

    // Inner concrete core & columns (visible behind glass!)
    const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, h * 0.98, d * 0.42), this.mats.concreteCore);
    core.position.y = h * 0.5;
    grp.add(core);

    // Interior floor plates
    const plateGeo = new THREE.CylinderGeometry(radius * 0.94, radius * 0.94, 0.28, 16);
    const plates = new THREE.InstancedMesh(plateGeo, this.mats.concreteCore, floors);
    const dummy = new THREE.Object3D();
    for (let f = 0; f < floors; f++) {
      dummy.position.set(0, 3.2 + f * (h / floors), 0);
      dummy.scale.set(w / (radius * 2), 1, d / (radius * 2));
      dummy.updateMatrix();
      plates.setMatrixAt(f, dummy.matrix);
    }
    plates.instanceMatrix.needsUpdate = true;
    grp.add(plates);

    // Rounded glass curtain wall shell
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, h, 20, 1, false), this.mats.glassCurtain);
    shell.position.y = h * 0.5;
    shell.scale.set(w / (radius * 2), 1, d / (radius * 2));
    shell.castShadow = true;
    shell.receiveShadow = true;
    grp.add(shell);

    // Exterior vertical aluminium mullions
    const mullionCount = 12;
    const mulGeo = new THREE.BoxGeometry(0.24, h, 0.26);
    const mulInst = new THREE.InstancedMesh(mulGeo, this.mats.mullion, mullionCount);
    for (let m = 0; m < mullionCount; m++) {
      const ang = (m / mullionCount) * Math.PI * 2;
      dummy.position.set(Math.cos(ang) * (w * 0.49), h * 0.5, Math.sin(ang) * (d * 0.49));
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mulInst.setMatrixAt(m, dummy.matrix);
    }
    mulInst.instanceMatrix.needsUpdate = true;
    grp.add(mulInst);

    // Roof mechanical penthouse & glowing beacon
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.52, 2.8, d * 0.52), this.mats.mullion);
    roof.position.y = h + 1.4;
    grp.add(roof);

    // Ground storefront glow band
    const lobby = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 4.2, 16), this.mats.storeWarm);
    lobby.position.y = 2.1;
    lobby.scale.set(w / (radius * 2), 1, d / (radius * 2));
    grp.add(lobby);

    // Flashing window panels for Shot 2
    if (rng() > 0.35) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, h * 0.28, 0.25), this.mats.glassFlash);
      panel.position.set(0, h * (0.35 + rng() * 0.35), d * 0.5);
      grp.add(panel);
      this.flashingWindowPanels.push(panel);
    }

    return grp;
  }

  _buildArtDecoSkyscraper(w, h, d) {
    const grp = new THREE.Group();
    const t1 = h * 0.54;
    const t2 = h * 0.3;
    const t3 = h * 0.16;

    const base = new THREE.Mesh(new THREE.BoxGeometry(w, t1, d), this.mats.artDecoStone);
    base.position.y = t1 * 0.5;
    base.castShadow = true;
    base.receiveShadow = true;
    grp.add(base);

    const mid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, t2, d * 0.78), this.mats.artDecoStone);
    mid.position.y = t1 + t2 * 0.5;
    mid.castShadow = true;
    grp.add(mid);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.54, t3, d * 0.54), this.mats.limestone);
    crown.position.y = t1 + t2 + t3 * 0.5;
    grp.add(crown);

    // Fluted vertical stone piers & cornices
    const pierGeo = new THREE.BoxGeometry(0.95, t1 + 0.8, 0.85);
    const pierCount = 4;
    const piers = new THREE.InstancedMesh(pierGeo, this.mats.limestone, pierCount * 2);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const sz of [-d * 0.5, d * 0.5]) {
      for (let i = 0; i < pierCount; i++) {
        const px = -w * 0.38 + (i / (pierCount - 1)) * w * 0.76;
        dummy.position.set(px, t1 * 0.5, sz);
        dummy.updateMatrix();
        piers.setMatrixAt(idx++, dummy.matrix);
      }
    }
    piers.instanceMatrix.needsUpdate = true;
    grp.add(piers);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, 0.85, d * 1.05), this.mats.limestone);
    cornice.position.y = t1;
    grp.add(cornice);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.1, 7.5, 6), this.mats.mullion);
    spire.position.y = h + 3.6;
    grp.add(spire);

    return grp;
  }

  _buildMasonryBuilding(w, h, d, rng) {
    const grp = new THREE.Group();
    const mat = rng() > 0.45 ? this.mats.brick : this.mats.terracotta;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    // Projecting classical cornice at roofline
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, 1.1, d + 1.1), this.mats.limestone);
    cornice.position.y = h - 0.3;
    grp.add(cornice);

    // Arched storefronts along ground floor
    const archCount = Math.max(2, Math.floor(w / 5.5));
    for (let i = 0; i < archCount; i++) {
      const ax = -w * 0.36 + (i / Math.max(1, archCount - 1)) * w * 0.72;
      const storeWin = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.6, 0.35), this.mats.storeWarm);
      storeWin.position.set(ax, 2.1, d * 0.5 + 0.08);
      grp.add(storeWin);
      const storeWinBack = storeWin.clone();
      storeWinBack.position.z = -d * 0.5 - 0.08;
      grp.add(storeWinBack);
    }

    // Iron fire-escape balconies + diagonal ladders
    const tiers = Math.max(2, Math.floor((h - 5) / 4.4));
    for (let t = 0; t < tiers; t++) {
      const by = 5.4 + t * 4.2;
      const balc = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.22, 1.35), this.mats.fireEscape);
      balc.position.set(w * 0.18, by, d * 0.5 + 0.65);
      grp.add(balc);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 0.1), this.mats.fireEscape);
      rail.position.set(w * 0.18, by + 0.45, d * 0.5 + 1.3);
      grp.add(rail);
      if (t < tiers - 1) {
        const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.7, 0.14), this.mats.fireEscape);
        ladder.position.set(w * 0.18 + (t % 2 ? 0.9 : -0.9), by + 2.1, d * 0.5 + 0.85);
        ladder.rotation.z = t % 2 ? 0.32 : -0.32;
        grp.add(ladder);
      }
    }

    return grp;
  }

  _buildTwistingGlassTower(w, h, d) {
    const grp = new THREE.Group();
    const tiers = 14;
    const tierH = h / tiers;

    const core = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.24, w * 0.28, h, 10), this.mats.concreteCore);
    core.position.y = h * 0.5;
    grp.add(core);

    const floorGeo = new THREE.BoxGeometry(w, tierH * 0.86, d);
    const slabGeo = new THREE.BoxGeometry(w * 1.03, 0.32, d * 1.03);
    const glassInst = new THREE.InstancedMesh(floorGeo, this.mats.glassCurtain, tiers);
    const slabInst = new THREE.InstancedMesh(slabGeo, this.mats.mullion, tiers);
    glassInst.castShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < tiers; i++) {
      const u = i / (tiers - 1);
      const twist = u * 0.68;
      const taper = 1 - u * 0.22;
      dummy.position.set(0, (i + 0.5) * tierH, 0);
      dummy.rotation.set(0, twist, 0);
      dummy.scale.set(taper, 1, taper);
      dummy.updateMatrix();
      glassInst.setMatrixAt(i, dummy.matrix);

      dummy.position.y = (i + 1) * tierH;
      dummy.updateMatrix();
      slabInst.setMatrixAt(i, dummy.matrix);
    }
    glassInst.instanceMatrix.needsUpdate = true;
    slabInst.instanceMatrix.needsUpdate = true;
    grp.add(glassInst, slabInst);
    return grp;
  }

  _buildTerracedHotel(w, h, d) {
    const grp = new THREE.Group();
    const baseH = h * 0.48;
    const midH = h * 0.32;
    const topH = h * 0.2;

    const b1 = new THREE.Mesh(new THREE.BoxGeometry(w, baseH, d), this.mats.hotelWall);
    b1.position.y = baseH * 0.5;
    b1.castShadow = true;
    b1.receiveShadow = true;
    grp.add(b1);

    const b2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, midH, d * 0.82), this.mats.hotelWall);
    b2.position.set(0, baseH + midH * 0.5, -d * 0.06);
    b2.castShadow = true;
    grp.add(b2);

    const b3 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, topH, d * 0.64), this.mats.hotelWall);
    b3.position.set(0, baseH + midH + topH * 0.5, -d * 0.12);
    grp.add(b3);

    // Repeating balcony slabs & glass railings on street facade
    const balcRows = Math.max(4, Math.floor((baseH - 4) / 3.6));
    const balcGeo = new THREE.BoxGeometry(w * 0.94, 0.25, 1.45);
    const railGeo = new THREE.BoxGeometry(w * 0.94, 0.92, 0.1);
    const balcInst = new THREE.InstancedMesh(balcGeo, this.mats.limestone, balcRows);
    const railInst = new THREE.InstancedMesh(railGeo, this.mats.glassDark, balcRows);
    const dummy = new THREE.Object3D();
    for (let r = 0; r < balcRows; r++) {
      const y = 4.5 + r * 3.5;
      dummy.position.set(0, y, d * 0.5 + 0.68);
      dummy.updateMatrix();
      balcInst.setMatrixAt(r, dummy.matrix);
      dummy.position.set(0, y + 0.55, d * 0.5 + 1.38);
      dummy.updateMatrix();
      railInst.setMatrixAt(r, dummy.matrix);
    }
    balcInst.instanceMatrix.needsUpdate = true;
    railInst.instanceMatrix.needsUpdate = true;
    grp.add(balcInst, railInst);

    // Rooftop HVAC units
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(w * 0.35, 2.2, d * 0.28), this.mats.mullion);
    hvac.position.set(0, h + 1.1, -d * 0.12);
    grp.add(hvac);

    return grp;
  }

  _buildCityCorridor() {
    const rng = mulberry32(41501);

    // Build continuous realistic SF city blocks from -200 to 840m
    // Leave Civic Plaza open on -X side around stations 415..520, and open waterfront right-side past 720
    const families = ['roundedGlass', 'artDeco', 'masonry', 'twistingGlass', 'terracedHotel'];

    for (let s = -180; s <= 835; s += 30) {
      const sp = this.road.sampleAtStation(s);

      for (const side of [-1, 1]) {
        // Leave Civic Plaza open on left side between 415 and 522
        if (side === -1 && s >= 412 && s <= 520) continue;
        // Leave space clear around Skywalk anchors at 547 (we place Skywalk anchor towers there)
        if (Math.abs(s - STATIONS.SKYWALK) < 16) continue;
        // Leave open breach view around Waterfront Collapse Towers (850..970)
        if (s >= 840) continue;
        // On right/bay side past 690, lower/open buildings so Bay breach opens up
        if (side === 1 && s > 680) continue;

        const w = 19 + rng() * 11;
        const d = 20 + rng() * 14;
        const h = s > 180 && s < 650 ? 28 + rng() * 54 : 18 + rng() * 34;

        const fam = families[Math.floor(rng() * families.length)];
        let bldg;
        if (fam === 'roundedGlass') bldg = this._buildRoundedGlassTower(w, h, d, rng);
        else if (fam === 'artDeco') bldg = this._buildArtDecoSkyscraper(w, h, d);
        else if (fam === 'masonry') bldg = this._buildMasonryBuilding(w, Math.min(34, h), d, rng);
        else if (fam === 'twistingGlass') bldg = this._buildTwistingGlassTower(w, h * 1.15, d);
        else bldg = this._buildTerracedHotel(w, h * 0.9, d);

        const setback = ROAD_HALF_WIDTH + 5.2 + d * 0.5 + rng() * 2.5;
        bldg.position.set(sp.x + sp.rx * side * setback, sp.y - 0.1, sp.z + sp.rz * side * setback);
        bldg.rotation.y = sp.yaw + (side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5);
        this.group.add(bldg);

        if (h > 26 && s > 120) {
          this.swayingBuildings.push({
            mesh: bldg,
            baseRotZ: bldg.rotation.z,
            baseRotX: bldg.rotation.x,
            station: s,
            phase: rng() * Math.PI * 2,
            amp: 0.012 + (h / 80) * 0.014
          });
        }

        // Second-row background skyscrapers for genuine SF skyline depth
        if (s > -60 && s < 780 && rng() > 0.25) {
          const bh = 45 + rng() * 75;
          const bw = 24 + rng() * 14;
          const bd = 24 + rng() * 14;
          const backFam = rng() > 0.5 ? this._buildArtDecoSkyscraper(bw, bh, bd) : this._buildRoundedGlassTower(bw, bh, bd, rng);
          const backDist = setback + d * 0.75 + 24 + rng() * 26;
          backFam.position.set(sp.x + sp.rx * side * backDist, sp.y - 2, sp.z + sp.rz * side * backDist);
          backFam.rotation.y = sp.yaw + rng() * 0.4 - 0.2;
          this.group.add(backFam);
        }
      }
    }

    // Skywalk anchor buildings at station 547 on left and right sides
    const skySp = this.road.sampleAtStation(STATIONS.SKYWALK);
    const leftAnchor = this._buildRoundedGlassTower(24, 58, 22, mulberry32(5471));
    leftAnchor.position.set(skySp.x - skySp.rx * (ROAD_HALF_WIDTH + 16), skySp.y, skySp.z - skySp.rz * (ROAD_HALF_WIDTH + 16));
    leftAnchor.rotation.y = skySp.yaw + Math.PI * 0.5;

    const rightAnchor = this._buildArtDecoSkyscraper(24, 52, 22);
    rightAnchor.position.set(skySp.x + skySp.rx * (ROAD_HALF_WIDTH + 16), skySp.y, skySp.z + skySp.rz * (ROAD_HALF_WIDTH + 16));
    rightAnchor.rotation.y = skySp.yaw - Math.PI * 0.5;
    this.group.add(leftAnchor, rightAnchor);
  }

  _buildCurvedCivicPlazaAndSculpture() {
    const plazaSp = this.road.sampleAtStation(STATIONS.CIVIC_PLAZA);
    const plazaGrp = new THREE.Group();
    plazaGrp.name = 'civic_plaza';
    plazaGrp.position.set(plazaSp.x - plazaSp.rx * (ROAD_HALF_WIDTH + 34), plazaSp.y, plazaSp.z - plazaSp.rz * (ROAD_HALF_WIDTH + 34));
    plazaGrp.rotation.y = plazaSp.yaw;

    // Granite plaza terrace
    const terrace = new THREE.Mesh(new THREE.CylinderGeometry(38, 40, 0.5, 28), this.mats.limestone);
    terrace.position.y = 0.15;
    terrace.receiveShadow = true;
    plazaGrp.add(terrace);

    // Curved retail buildings framing the open civic plaza
    for (let i = -2; i <= 2; i++) {
      const ang = i * 0.36;
      const arcR = 34;
      const retail = new THREE.Mesh(new THREE.BoxGeometry(15, 11 + Math.abs(i) * 2.5, 12), this.mats.glassCurtain);
      retail.position.set(-Math.cos(ang) * arcR + 10, 5.5, Math.sin(ang) * arcR);
      retail.rotation.y = ang;
      retail.castShadow = true;
      plazaGrp.add(retail);

      const canopy = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.4, 3.2), this.mats.mullion);
      canopy.position.set(-Math.cos(ang) * (arcR - 6) + 10, 4.2, Math.sin(ang) * (arcR - 6));
      canopy.rotation.y = ang;
      plazaGrp.add(canopy);
    }

    // Landmark steel sculpture (sweeping intertwined brushed-steel Mobius/arch monument)
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.2, 1.4, 18), this.mats.concreteCore);
    plinth.position.set(8, 0.85, 0);
    plazaGrp.add(plinth);

    const arch1 = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.65, 14, 40, Math.PI * 1.35), this.mats.sculptureSteel);
    arch1.position.set(8, 5.4, 0);
    arch1.rotation.set(0.2, 0.5, -0.35);
    arch1.castShadow = true;
    plazaGrp.add(arch1);

    const arch2 = new THREE.Mesh(new THREE.TorusGeometry(5.0, 0.48, 12, 36, Math.PI * 1.5), this.mats.sculptureSteel);
    arch2.position.set(8, 7.6, -1.2);
    arch2.rotation.set(-0.45, -0.7, 0.55);
    arch2.castShadow = true;
    plazaGrp.add(arch2);

    this.group.add(plazaGrp);
  }

  _buildWaterfrontFerryAndPiers() {
    // Inland city edge buildings along left side of waterfront curve (985..1390)
    const rng = mulberry32(88812);
    for (let s = 1005; s <= 1385; s += 42) {
      const sp = this.road.sampleAtStation(s);
      const w = 24 + rng() * 10;
      const d = 22 + rng() * 10;
      const h = 16 + rng() * 26;
      const b = s % 84 === 0 ? this._buildTerracedHotel(w, h, d) : this._buildMasonryBuilding(w, h, d, rng);
      const dist = ROAD_HALF_WIDTH + 18 + d * 0.5;
      b.position.set(sp.x - sp.rx * dist, sp.y - 0.5, sp.z - sp.rz * dist);
      b.rotation.y = sp.yaw + Math.PI * 0.5;
      this.group.add(b);
    }

    // Palm-lined Embarcadero promenade along both left & bay-side curbs (985..1405)
    const palmSamples = [];
    for (let s = 985; s <= 1405; s += 19) {
      const sp = this.road.sampleAtStation(s);
      palmSamples.push({ sp, side: 1 });
      if (s > 1030) palmSamples.push({ sp, side: -1 });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 9.2, 7);
    trunkGeo.translate(0, 4.6, 0);
    const frondCluster = new THREE.Group();
    const frondGeo = new THREE.ConeGeometry(0.65, 3.8, 4);
    frondGeo.scale(1, 1, 0.14);
    frondGeo.rotateX(Math.PI * 0.38);

    const trunks = new THREE.InstancedMesh(trunkGeo, this.mats.palmTrunk, palmSamples.length);
    const frondsPerTree = 7;
    const fronds = new THREE.InstancedMesh(frondGeo, this.mats.palmFrond, palmSamples.length * frondsPerTree);
    const dummy = new THREE.Object3D();
    let fIdx = 0;

    palmSamples.forEach(({ sp, side }, i) => {
      const lat = side * (ROAD_HALF_WIDTH + 2.2);
      const px = sp.x + sp.rx * lat;
      const pz = sp.z + sp.rz * lat;
      const scale = 0.85 + (i % 4) * 0.1;
      dummy.position.set(px, sp.y, pz);
      dummy.rotation.set((i % 3 - 1) * 0.04, (i * 1.1) % (Math.PI * 2), (i % 2 ? 0.05 : -0.05));
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      for (let f = 0; f < frondsPerTree; f++) {
        dummy.position.set(px, sp.y + 8.9 * scale, pz);
        dummy.rotation.set(0.25, (f / frondsPerTree) * Math.PI * 2 + i * 0.4, 0.15);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        fronds.setMatrixAt(fIdx++, dummy.matrix);
      }
    });
    trunks.instanceMatrix.needsUpdate = true;
    fronds.instanceMatrix.needsUpdate = true;
    this.group.add(trunks, fronds);

    // SF Ferry Terminal & Clock Tower along bay side around station 1185
    const ferrySp = this.road.sampleAtStation(1185);
    const ferry = new THREE.Group();
    ferry.name = 'ferry_terminal';
    ferry.position.set(
      ferrySp.x + ferrySp.rx * (ROAD_HALF_WIDTH + 24),
      ferrySp.y - 0.8,
      ferrySp.z + ferrySp.rz * (ROAD_HALF_WIDTH + 24)
    );
    ferry.rotation.y = ferrySp.yaw;

    // Long arched Ferry Building hall
    const hall = new THREE.Mesh(new THREE.BoxGeometry(18, 12.5, 92), this.mats.ferryCream);
    hall.position.y = 6.25;
    hall.castShadow = true;
    ferry.add(hall);

    // Arched bays along road-facing side
    for (let z = -38; z <= 38; z += 9.5) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7.2, 5.2), this.mats.storeWarm);
      bay.position.set(-9.1, 3.8, z);
      ferry.add(bay);
    }

    // Iconic tall Ferry Building Clock Tower
    const towerShaft = new THREE.Mesh(new THREE.BoxGeometry(11.5, 34, 11.5), this.mats.ferryCream);
    towerShaft.position.set(0, 26, 0);
    towerShaft.castShadow = true;
    ferry.add(towerShaft);

    const belfry = new THREE.Mesh(new THREE.BoxGeometry(9.2, 9.5, 9.2), this.mats.limestone);
    belfry.position.set(0, 47.5, 0);
    ferry.add(belfry);

    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3.6, 11, 8), this.mats.mullion);
    lantern.position.set(0, 57.5, 0);
    ferry.add(lantern);

    // Four illuminated clock faces
    for (const [cx, cz, ry] of [[-5.85, 0, -Math.PI * 0.5], [5.85, 0, Math.PI * 0.5], [0, 5.85, 0], [0, -5.85, Math.PI]]) {
      const dial = new THREE.Mesh(new THREE.CircleGeometry(2.6, 20), this.mats.clockGlow);
      dial.position.set(cx, 35.5, cz);
      dial.rotation.y = ry;
      ferry.add(dial);
    }
    this.group.add(ferry);

    // Timber Pier Pilings & Pier Sheds extending out over the Bay water
    const pilingGeo = new THREE.CylinderGeometry(0.28, 0.34, 6.2, 7);
    const pilings = [];
    const pierStations = [1045, 1110, 1280, 1345];
    for (const ps of pierStations) {
      const sp = this.road.sampleAtStation(ps);
      const pierGrp = new THREE.Group();
      pierGrp.position.set(sp.x + sp.rx * (ROAD_HALF_WIDTH + 6), BAY_WATER_Y + 2.4, sp.z + sp.rz * (ROAD_HALF_WIDTH + 6));
      pierGrp.rotation.y = sp.yaw;

      const deck = new THREE.Mesh(new THREE.BoxGeometry(58, 0.55, 18), this.mats.woodPier);
      deck.position.set(29, 0, 0);
      pierGrp.add(deck);

      const shed = new THREE.Mesh(new THREE.BoxGeometry(36, 7.2, 13.5), ps > 1200 ? this.mats.ferryCream : this.mats.concreteCore);
      shed.position.set(24, 3.8, 0);
      pierGrp.add(shed);

      this.group.add(pierGrp);

      for (let px = 4; px <= 54; px += 6.5) {
        for (const pz of [-7.5, 0, 7.5]) {
          const wx = pierGrp.position.x + Math.cos(sp.yaw) * px + Math.sin(sp.yaw) * pz;
          const wz = pierGrp.position.z - Math.sin(sp.yaw) * px + Math.cos(sp.yaw) * pz;
          pilings.push({ x: wx, y: BAY_WATER_Y - 0.3, z: wz });
        }
      }
    }

    const pilingInst = new THREE.InstancedMesh(pilingGeo, this.mats.woodPier, pilings.length);
    const dummyP = new THREE.Object3D();
    pilings.forEach((p, idx) => {
      dummyP.position.set(p.x, p.y, p.z);
      dummyP.updateMatrix();
      pilingInst.setMatrixAt(idx, dummyP.matrix);
    });
    pilingInst.instanceMatrix.needsUpdate = true;
    this.group.add(pilingInst);
  }

  _buildSuspensionBridgeAndHills() {
    // Iconic SF Suspension Bridge spanning the Bay east/northeast of Embarcadero (visible in Shot 7)
    const bridge = new THREE.Group();
    bridge.name = 'san_francisco_suspension_bridge';
    bridge.position.set(290, BAY_WATER_Y, -1380);
    bridge.rotation.y = -0.35;

    const towerSpan = 210;
    const deckLen = 580;
    const deckY = 38;

    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 3.2, 18), this.mats.bridgeSteel);
    deck.position.y = deckY;
    bridge.add(deck);

    // Warm highway lights along bridge deck
    const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(deckLen * 0.96, 0.45, 0.9), this.mats.clockGlow);
    lightStrip.position.y = deckY + 2.1;
    bridge.add(lightStrip);

    // Twin suspension bridge towers + cross-bracing
    for (const tx of [-towerSpan * 0.5, towerSpan * 0.5]) {
      for (const tz of [-7.5, 7.5]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(4.4, 96, 4.4), this.mats.bridgeSteel);
        leg.position.set(tx, 48, tz);
        bridge.add(leg);
      }
      for (const cy of [24, 58, 88]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.8, 17.5), this.mats.bridgeSteel);
        strut.position.set(tx, cy, 0);
        bridge.add(strut);
      }
      const pier = new THREE.Mesh(new THREE.BoxGeometry(16, 12, 24), this.mats.concreteCore);
      pier.position.set(tx, 4, 0);
      bridge.add(pier);
    }

    // Sweeping catenary main cables + vertical suspenders
    for (const cz of [-7.5, 7.5]) {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const x = -deckLen * 0.5 + (i / 40) * deckLen;
        let y;
        if (Math.abs(x) <= towerSpan * 0.5) {
          const u = x / (towerSpan * 0.5);
          y = 42 + 52 * u * u;
        } else {
          const u = (Math.abs(x) - towerSpan * 0.5) / (deckLen * 0.5 - towerSpan * 0.5);
          y = 94 * (1 - u) + deckY * u - Math.sin(u * Math.PI) * 14;
        }
        pts.push(new THREE.Vector3(x, y, cz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.52, 6, false), this.mats.bridgeSteel);
      bridge.add(cable);
    }
    this.group.add(bridge);

    // Distant Marin / East Bay rolling hills silhouette across the Bay
    const hillConfigs = [
      { x: 520, z: -1580, rx: 460, ry: 98, rz: 190 },
      { x: 360, z: -1950, rx: 620, ry: 135, rz: 240 },
      { x: 70, z: -1820, rx: 390, ry: 112, rz: 210 },
      { x: -160, z: -1680, rx: 280, ry: 76, rz: 170 }
    ];
    for (const hc of hillConfigs) {
      const hillGeo = new THREE.ConeGeometry(1, 1, 20);
      const hill = new THREE.Mesh(hillGeo, this.mats.hills);
      hill.position.set(hc.x, BAY_WATER_Y + hc.ry * 0.36, hc.z);
      hill.scale.set(hc.rx, hc.ry, hc.rz);
      this.group.add(hill);
    }
  }

  _buildMovingBayBoats() {
    const boatDefs = [
      { x: 185, z: -1120, vx: -2.2, vz: -4.8, scale: 1.4, sail: false },
      { x: 260, z: -1290, vx: 1.5, vz: 5.5, scale: 1.0, sail: true },
      { x: 145, z: -1360, vx: 3.1, vz: -2.6, scale: 1.15, sail: true }
    ];

    for (const def of boatDefs) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 11.5), this.mats.ferryCream);
      hull.position.y = 0.4;
      boat.add(hull);
      if (def.sail) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 11, 6), this.mats.mullion);
        mast.position.y = 6.0;
        const sail = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8.8, 3), this.mats.ferryCream);
        sail.position.set(0, 6.2, 0.8);
        sail.scale.set(0.1, 1, 1);
        boat.add(mast, sail);
      } else {
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 6.2), this.mats.glassDark);
        cabin.position.y = 2.0;
        const navLight = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), this.mats.clockGlow);
        navLight.position.set(0, 3.4, 0);
        boat.add(cabin, navLight);
      }
      boat.scale.setScalar(def.scale);
      boat.rotation.y = Math.atan2(-def.vx, -def.vz);
      boat.position.set(def.x, BAY_WATER_Y + 0.1, def.z);
      this.group.add(boat);
      this.bayBoats.push({ mesh: boat, base: def });
    }
  }

  update(filmTime, simTime, quakeIntensity) {
    // Shot 2 & 3: building structural flex + flashing curtain-wall window reflections
    for (let i = 0; i < this.swayingBuildings.length; i++) {
      const b = this.swayingBuildings[i];
      if (quakeIntensity > 0.01) {
        const sway = Math.sin(simTime * 7.5 + b.phase) * b.amp * quakeIntensity;
        const swayZ = Math.cos(simTime * 6.2 + b.phase * 1.3) * b.amp * 0.7 * quakeIntensity;
        b.mesh.rotation.z = b.baseRotZ + sway;
        b.mesh.rotation.x = b.baseRotX + swayZ;
      } else {
        b.mesh.rotation.z = b.baseRotZ;
        b.mesh.rotation.x = b.baseRotX;
      }
    }

    const flash = quakeIntensity > 0.05
      ? Math.max(0, Math.sin(filmTime * 19.0) * 0.5 + 0.5) * quakeIntensity * 1.65
      : 0;
    this.mats.glassFlash.emissiveIntensity = flash;

    // Move bay boats deterministically across San Francisco Bay
    for (let i = 0; i < this.bayBoats.length; i++) {
      const { mesh, base } = this.bayBoats[i];
      mesh.position.x = base.x + base.vx * simTime;
      mesh.position.z = base.z + base.vz * simTime;
      mesh.position.y = BAY_WATER_Y + 0.12 + Math.sin(simTime * 2.2 + i) * 0.18;
      mesh.rotation.z = Math.sin(simTime * 1.7 + i) * 0.035;
    }
  }
}
