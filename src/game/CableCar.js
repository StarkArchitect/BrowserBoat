import * as THREE from 'three';

export class CableCar {
  constructor(road, suppliedGltf = null) {
    this.road = road;
    this.group = new THREE.Group();
    this.group.name = 'cable_car';

    if (suppliedGltf && suppliedGltf.scene) {
      this.group.add(suppliedGltf.scene);
    } else {
      this._buildProceduralCableCar();
    }
  }

  _buildProceduralCableCar() {
    const burgundy = new THREE.MeshPhysicalMaterial({
      color: 0x6c1824,
      roughness: 0.28,
      metalness: 0.14,
      clearcoat: 0.72
    });
    const cream = new THREE.MeshStandardMaterial({
      color: 0xe9dec8,
      roughness: 0.52,
      metalness: 0.05
    });
    const wood = new THREE.MeshStandardMaterial({
      color: 0x734427,
      roughness: 0.65,
      metalness: 0.04
    });
    const brass = new THREE.MeshStandardMaterial({
      color: 0xd8b159,
      roughness: 0.24,
      metalness: 0.88
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x202429,
      roughness: 0.55,
      metalness: 0.75
    });
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x9fc2d6,
      roughness: 0.08,
      transparent: true,
      opacity: 0.45,
      envMapIntensity: 1.4
    });
    const warmInterior = new THREE.MeshStandardMaterial({
      color: 0xffd79b,
      emissive: 0xffad4c,
      emissiveIntensity: 1.6
    });

    // Undercarriage bogie trucks & steel wheels
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 8.2), darkMetal);
    chassis.position.y = 0.42;
    this.group.add(chassis);

    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.1, 14);
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (const wz of [-2.5, -1.6, 1.6, 2.5]) {
      for (const wx of [-0.74, 0.74]) {
        const w = new THREE.Mesh(wheelGeo, darkMetal);
        w.position.set(wx, 0.28, wz);
        this.group.add(w);
      }
    }

    // Lower burgundy body hull + gold stripe
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.92, 8.4), burgundy);
    lowerBody.position.y = 1.05;
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    this.group.add(lowerBody);

    const trimStripe = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.09, 8.44), brass);
    trimStripe.position.y = 1.5;
    this.group.add(trimStripe);

    // Enclosed center cabin window posts + glazing + warm interior benches
    const centerCabin = new THREE.Mesh(new THREE.BoxGeometry(2.24, 1.15, 4.3), glass);
    centerCabin.position.y = 2.08;
    this.group.add(centerCabin);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 3.8), wood);
    bench.position.y = 1.65;
    this.group.add(bench);

    const interiorLight = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 3.4), warmInterior);
    interiorLight.position.y = 2.58;
    this.group.add(interiorLight);

    // Cream window pillars & open-end brass grab stanchions
    for (const pz of [-4.05, -2.15, -1.1, 0, 1.1, 2.15, 4.05]) {
      for (const px of [-1.08, 1.08]) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.055, 1.25, 8),
          Math.abs(pz) > 2.3 ? brass : cream
        );
        post.position.set(px, 2.1, pz);
        this.group.add(post);
      }
    }

    // Wooden roof + elevated clerestory monitor roof with glowing transom windows
    const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.16, 8.7), wood);
    mainRoof.position.y = 2.75;
    mainRoof.castShadow = true;
    this.group.add(mainRoof);

    const clerestory = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.34, 6.2), burgundy);
    clerestory.position.y = 3.0;
    this.group.add(clerestory);

    const clerestoryGlow = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.16, 5.8), warmInterior);
    clerestoryGlow.position.y = 2.98;
    this.group.add(clerestoryGlow);

    const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 6.4), wood);
    topCap.position.y = 3.2;
    this.group.add(topCap);

    // Overhead trolley pole + roof bell
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), brass);
    bell.position.set(0, 3.3, 2.7);
    this.group.add(bell);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 2.55, 6), brass);
    pole.position.set(0, 4.35, -0.5);
    pole.rotation.x = 0.42;
    this.group.add(pole);

    // Front brass headlamp (facing +Z since cable car drives towards +Z / oncoming!)
    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.24, 14), brass);
    lampHousing.rotation.x = Math.PI * 0.5;
    lampHousing.position.set(0, 1.38, 4.26);
    this.group.add(lampHousing);

    const lampLens = new THREE.Mesh(new THREE.CircleGeometry(0.15, 14), warmInterior);
    lampLens.position.set(0, 1.38, 4.39);
    this.group.add(lampLens);
  }

  update(simTime) {
    // Runs south (+Z, decreasing station) in the opposing lane (lateral = -4.2m)
    // Passes the hypercar right around Shot 1 (t ~ 1.35s at station ~56m)
    const speedMps = 13.5;
    const startStation = 74.0;
    const s = startStation - speedMps * simTime;
    const clampedS = Math.max(-180, Math.min(455, s));
    const sp = this.road.sampleAtStation(clampedS);

    const lateral = -4.2;
    this.group.position.set(
      sp.x + sp.rx * lateral,
      sp.y + 0.02,
      sp.z + sp.rz * lateral
    );
    // Facing +Z (towards approaching hypercar)
    this.group.rotation.y = sp.yaw;
    this.group.visible = s > -170 && s < 455;
  }
}
