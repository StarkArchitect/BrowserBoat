import * as THREE from 'three';
import { VEHICLE_SPECS } from './constants.js';

export class HypercarVehicle {
  constructor(textures, suppliedGltf = null) {
    this.textures = textures;
    this.root = new THREE.Group();
    this.root.name = 'hypercar_root';

    this.chassisPivot = new THREE.Group();
    this.chassisPivot.name = 'hypercar_chassis';
    this.root.add(this.chassisPivot);

    this.wheels = {};
    this.tailOpticsMat = null;
    this.headlightSpotL = null;
    this.headlightSpotR = null;

    if (suppliedGltf && suppliedGltf.scene) {
      this._mountSuppliedModel(suppliedGltf.scene);
    } else {
      this._buildProceduralHypercar();
    }
  }

  _buildMaterials() {
    const paint = new THREE.MeshPhysicalMaterial({
      color: 0xf4bc0e,
      roughness: 0.16,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.75
    });

    const blackRoof = new THREE.MeshPhysicalMaterial({
      color: 0x0b0d11,
      roughness: 0.09,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.9
    });

    const carbon = new THREE.MeshPhysicalMaterial({
      color: 0x1a1d22,
      map: this.textures.carbon,
      roughness: 0.34,
      metalness: 0.28,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.2
    });

    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x0d141c,
      roughness: 0.05,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 1.95
    });

    const grilleMat = new THREE.MeshStandardMaterial({
      color: 0x0c0e12,
      roughness: 0.62,
      metalness: 0.55
    });

    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff5dc,
      emissiveIntensity: 3.4,
      roughness: 0.12
    });

    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xff2218,
      emissive: 0xff1c12,
      emissiveIntensity: 2.2,
      roughness: 0.15
    });

    const tyreMat = new THREE.MeshStandardMaterial({
      color: 0x17191d,
      roughness: 0.28,
      metalness: 0.08,
      envMapIntensity: 1.15
    });

    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x262a31,
      roughness: 0.26,
      metalness: 0.9,
      envMapIntensity: 1.5
    });

    const rotorMat = new THREE.MeshStandardMaterial({
      color: 0x7b828d,
      roughness: 0.32,
      metalness: 0.88
    });

    const caliperMat = new THREE.MeshStandardMaterial({
      color: 0xf7c61d,
      roughness: 0.24,
      metalness: 0.45
    });

    const exhaustMat = new THREE.MeshStandardMaterial({
      color: 0xaab4c0,
      roughness: 0.22,
      metalness: 0.92
    });

    this.tailOpticsMat = tailMat;
    return {
      paint,
      blackRoof,
      carbon,
      glass,
      grilleMat,
      headlightMat,
      tailMat,
      tyreMat,
      rimMat,
      rotorMat,
      caliperMat,
      exhaustMat
    };
  }

  _buildWheelAssembly(key, spec, mats) {
    const mount = new THREE.Group();
    mount.name = `wheel_mount_${key}`;
    mount.position.set(spec.x, spec.y, spec.z);

    const steerPivot = new THREE.Group();
    steerPivot.name = `wheel_steer_${key}`;
    mount.add(steerPivot);

    // Non-rotating brake caliper attached to steering knuckle
    const caliperGroup = new THREE.Group();
    caliperGroup.name = `wheel_caliper_${key}`;
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.22, 0.14),
      mats.caliperMat
    );
    const caliperSide = spec.left ? -0.02 : 0.02;
    caliper.position.set(caliperSide, 0.06, spec.front ? 0.14 : -0.14);
    caliperGroup.add(caliper);
    steerPivot.add(caliperGroup);

    // Rotating wheel spin node (tyre + forged multi-spoke rim + brake rotor)
    const spinNode = new THREE.Group();
    spinNode.name = `wheel_spin_${key}`;
    steerPivot.add(spinNode);

    const r = spec.radius;
    const w = spec.width;

    // Tyre carcass (outer cylinder + chamfered sidewalls)
    const tyreGeo = new THREE.CylinderGeometry(r, r, w, 28, 1, false);
    tyreGeo.rotateZ(Math.PI * 0.5);
    const tyre = new THREE.Mesh(tyreGeo, mats.tyreMat);
    tyre.castShadow = true;
    spinNode.add(tyre);

    // Sidewall shoulder ring so wheel reads crisply in side & cover shots
    const sidewallGeo = new THREE.TorusGeometry(r * 0.78, w * 0.16, 10, 28);
    sidewallGeo.rotateY(Math.PI * 0.5);
    const sidewall = new THREE.Mesh(sidewallGeo, mats.tyreMat);
    sidewall.position.x = spec.left ? -w * 0.34 : w * 0.34;
    spinNode.add(sidewall);

    // Forged alloy barrel + outer lip
    const rimRadius = r * 0.68;
    const barrelGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, w * 0.86, 22, 1, true);
    barrelGeo.rotateZ(Math.PI * 0.5);
    const barrel = new THREE.Mesh(barrelGeo, mats.rimMat);
    spinNode.add(barrel);

    // 10-spoke Y-split forged wheel face (clearly visible rotation!)
    const spokeSign = spec.left ? -1 : 1;
    const faceX = spokeSign * (w * 0.42);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      for (const delta of [-0.14, 0.14]) {
        const sp = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, rimRadius * 0.94, 0.036),
          mats.rimMat
        );
        sp.position.set(
          faceX,
          Math.cos(a + delta) * (rimRadius * 0.49),
          Math.sin(a + delta) * (rimRadius * 0.49)
        );
        sp.rotation.x = -(a + delta);
        spinNode.add(sp);
      }
    }

    // Center lock hub cap (yellow accent ring)
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.06, 14), mats.caliperMat);
    hub.rotation.z = Math.PI * 0.5;
    hub.position.x = faceX + spokeSign * 0.015;
    spinNode.add(hub);

    // Ventilated steel brake disc spinning inside caliper
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.56, r * 0.56, 0.032, 20),
      mats.rotorMat
    );
    rotor.rotation.z = Math.PI * 0.5;
    rotor.position.x = -spokeSign * 0.02;
    spinNode.add(rotor);

    this.root.add(mount);
    this.wheels[key] = {
      spec,
      mount,
      steerPivot,
      spinNode,
      baseY: spec.y
    };
  }

  _buildProceduralHypercar() {
    const mats = this._buildMaterials();
    const c = this.chassisPivot;

    // 1. Carbon underbody floor & aggressive front splitter + rear diffuser (4.76m total length: z -2.38 to +2.38)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.07, 4.62), mats.carbon);
    floor.position.set(0, 0.14, 0.02);
    floor.castShadow = true;
    c.add(floor);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.055, 0.48), mats.carbon);
    splitter.position.set(0, 0.125, -2.18);
    c.add(splitter);

    // Side carbon aero skirts
    for (const sx of [-0.97, 0.97]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 2.25), mats.carbon);
      skirt.position.set(sx, 0.145, 0.06);
      c.add(skirt);
    }

    // Rear carbon diffuser + 4 vertical strakes
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.24, 0.42), mats.carbon);
    diffuser.position.set(0, 0.24, 2.2);
    diffuser.rotation.x = -0.22;
    c.add(diffuser);
    for (const dx of [-0.62, -0.22, 0.22, 0.62]) {
      const strake = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.46), mats.carbon);
      strake.position.set(dx, 0.22, 2.24);
      c.add(strake);
    }

    // 2. Sculpted mid-engine yellow bodywork (tapered supercar side profile + flared haunches)
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-2.36, 0.22);
    bodyShape.lineTo(-2.34, 0.36);
    bodyShape.lineTo(-1.45, 0.57);
    bodyShape.lineTo(-0.55, 0.67);
    bodyShape.lineTo(0.85, 0.72);
    bodyShape.lineTo(2.28, 0.68);
    bodyShape.lineTo(2.35, 0.44);
    bodyShape.lineTo(2.15, 0.22);
    bodyShape.closePath();
    const tubGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.72,
      bevelEnabled: true,
      bevelSize: 0.07,
      bevelThickness: 0.07,
      bevelSegments: 2
    });
    tubGeo.rotateY(-Math.PI * 0.5);
    tubGeo.translate(0.86, 0, 0);
    const tub = new THREE.Mesh(tubGeo, mats.paint);
    tub.castShadow = true;
    tub.receiveShadow = true;
    c.add(tub);

    // Front black hood extractor vent
    const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.44), mats.grilleMat);
    hoodVent.position.set(0, 0.56, -1.52);
    hoodVent.rotation.x = 0.2;
    c.add(hoodVent);

    // Front grille intake mouth (proud of 0.07m bevel)
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.19, 0.14), mats.grilleMat);
    grille.position.set(0, 0.26, -2.40);
    c.add(grille);

    // Sculpted front fenders & muscular curved rear haunches
    for (const side of [-1, 1]) {
      const fenderGeo = new THREE.CylinderGeometry(0.22, 0.27, 1.32, 12);
      fenderGeo.rotateX(Math.PI * 0.5);
      fenderGeo.scale(0.86, 0.42, 1);
      const frontFender = new THREE.Mesh(fenderGeo, mats.paint);
      frontFender.position.set(side * 0.8, 0.43, -1.26);
      frontFender.rotation.x = 0.11;
      frontFender.castShadow = true;
      c.add(frontFender);

      const haunchGeo = new THREE.CylinderGeometry(0.25, 0.34, 1.62, 14);
      haunchGeo.rotateX(Math.PI * 0.5);
      haunchGeo.scale(0.88, 0.62, 1);
      const rearHaunch = new THREE.Mesh(haunchGeo, mats.paint);
      rearHaunch.position.set(side * 0.78, 0.59, 1.32);
      rearHaunch.castShadow = true;
      c.add(rearHaunch);

      // Sculpted side air intake pocket
      const intakeScoop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.78), mats.carbon);
      intakeScoop.position.set(side * 0.94, 0.45, 0.52);
      intakeScoop.rotation.y = side * 0.06;
      c.add(intakeScoop);

      // Sleek aero wing mirrors on A-pillars
      const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.05), mats.carbon);
      mirrorArm.position.set(side * 0.85, 0.76, -0.45);
      const mirrorPod = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.14), mats.carbon);
      mirrorPod.position.set(side * 0.95, 0.79, -0.43);
      c.add(mirrorArm, mirrorPod);
    }

    // 3. Sleek Teardrop Cockpit Greenhouse with FLUSH GLOSS BLACK ROOF
    const cabinShape = new THREE.Shape();
    cabinShape.moveTo(-0.88, 0.62);
    cabinShape.lineTo(-0.24, 1.07);
    cabinShape.lineTo(0.45, 1.11);
    cabinShape.lineTo(1.54, 0.74);
    cabinShape.lineTo(1.54, 0.58);
    cabinShape.lineTo(-0.88, 0.58);
    cabinShape.closePath();

    const cabinGlassGeo = new THREE.ExtrudeGeometry(cabinShape, {
      depth: 1.18,
      bevelEnabled: true,
      bevelSize: 0.06,
      bevelThickness: 0.06,
      bevelSegments: 3
    });
    cabinGlassGeo.rotateY(-Math.PI * 0.5);
    cabinGlassGeo.translate(0.59, 0, 0);
    const cabinGlass = new THREE.Mesh(cabinGlassGeo, mats.glass);
    cabinGlass.castShadow = true;
    c.add(cabinGlass);

    // Flush curved black roof canopy
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-0.26, 1.04);
    roofShape.lineTo(0.46, 1.09);
    roofShape.lineTo(1.42, 0.76);
    roofShape.lineTo(1.22, 0.75);
    roofShape.lineTo(0.42, 1.02);
    roofShape.lineTo(-0.2, 0.99);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
      depth: 1.02,
      bevelEnabled: true,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      bevelSegments: 2
    });
    roofGeo.rotateY(-Math.PI * 0.5);
    roofGeo.translate(0.51, 0, 0);
    const roofCap = new THREE.Mesh(roofGeo, mats.blackRoof);
    roofCap.castShadow = true;
    c.add(roofCap);

    // Yellow rear fastback flying buttresses flanking engine cover
    for (const side of [-1, 1]) {
      const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 1.24), mats.paint);
      buttress.position.set(side * 0.52, 0.81, 1.48);
      buttress.rotation.x = -0.22;
      buttress.rotation.y = side * -0.05;
      c.add(buttress);
    }

    // Louvered rear engine deck + visible V10 intake detail
    const engineDeck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 1.12), mats.glass);
    engineDeck.position.set(0, 0.8, 1.44);
    engineDeck.rotation.x = -0.18;
    c.add(engineDeck);

    const plenum = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.76), mats.caliperMat);
    plenum.position.set(0, 0.7, 1.42);
    c.add(plenum);

    // Sleek swan-neck carbon rear wing
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.04, 0.24), mats.carbon);
    wingBlade.position.set(0, 0.94, 2.24);
    wingBlade.rotation.x = 0.09;
    wingBlade.castShadow = true;
    c.add(wingBlade);
    for (const sx of [-0.42, 0.42]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.12), mats.carbon);
      pylon.position.set(sx, 0.82, 2.2);
      c.add(pylon);
    }

    // Dark recessed rear fascia mask around red LED tail optics
    const rearMask = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.22, 0.12), mats.grilleMat);
    rearMask.position.set(0, 0.56, 2.38);
    c.add(rearMask);

    // 4. Sharp LED Headlights + DRL blades + Red Tail Optics + Quad Exhausts
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.048, 0.22), mats.headlightMat);
      hl.position.set(side * 0.64, 0.42, -2.28);
      hl.rotation.y = side * -0.26;
      hl.rotation.z = side * -0.12;
      c.add(hl);

      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.022, 0.24), mats.headlightMat);
      drl.position.set(side * 0.66, 0.385, -2.31);
      drl.rotation.y = side * -0.26;
      c.add(drl);

      // Tail light blade
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.07, 0.08), mats.tailMat);
      tl.position.set(side * 0.62, 0.60, 2.42);
      c.add(tl);

      // Dual exhaust tips per side
      for (const ex of [-0.1, 0.1]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.14, 12), mats.exhaustMat);
        pipe.rotation.x = Math.PI * 0.5;
        pipe.position.set(side * 0.36 + ex, 0.38, 2.42);
        c.add(pipe);
      }
    }

    // Full-width subtle center red LED optic bar
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.034, 0.07), mats.tailMat);
    tailBar.position.set(0, 0.60, 2.43);
    c.add(tailBar);

    // Real front headlight SpotLights (softened for mobile performance)
    this.headlightSpotL = new THREE.SpotLight(0xfff1d2, 26, 75, 0.48, 0.65, 1.5);
    this.headlightSpotL.position.set(-0.68, 0.55, -2.25);
    this.headlightSpotL.target.position.set(-0.9, 0.1, -24);
    c.add(this.headlightSpotL, this.headlightSpotL.target);

    this.headlightSpotR = new THREE.SpotLight(0xfff1d2, 26, 75, 0.48, 0.65, 1.5);
    this.headlightSpotR.position.set(0.68, 0.55, -2.25);
    this.headlightSpotR.target.position.set(0.9, 0.1, -24);
    c.add(this.headlightSpotR, this.headlightSpotR.target);

    // 5. Four separate wheel assemblies at exact prompt coordinates
    for (const [key, spec] of Object.entries(VEHICLE_SPECS.wheels)) {
      this._buildWheelAssembly(key, spec, mats);
    }
  }

  _mountSuppliedModel(scene) {
    // Node-mapping path when original Models/Hypercar.glb is supplied:
    // Inspect nodes by name and bounding box rather than duplicating existing wheel meshes.
    const mats = this._buildMaterials();
    const bodyRoot = new THREE.Group();
    bodyRoot.add(scene);

    const foundWheels = [];
    scene.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        const n = node.name.toLowerCase();
        if (n.includes('wheel') || n.includes('tire') || n.includes('tyre')) {
          foundWheels.push(node);
        }
        if (n.includes('brake') && n.includes('tail')) {
          this.tailOpticsMat = node.material;
        }
      }
    });

    this.chassisPivot.add(bodyRoot);

    for (const [key, spec] of Object.entries(VEHICLE_SPECS.wheels)) {
      const mount = new THREE.Group();
      mount.position.set(spec.x, spec.y, spec.z);
      const steerPivot = new THREE.Group();
      mount.add(steerPivot);
      const spinNode = new THREE.Group();
      steerPivot.add(spinNode);

      // Match nearest wheel mesh from GLB if found, otherwise attach procedural wheel cleanly
      let matched = null;
      let bestDist = 0.65;
      for (const fw of foundWheels) {
        const wp = new THREE.Vector3();
        fw.getWorldPosition(wp);
        const d = Math.hypot(wp.x - spec.x, wp.z - spec.z);
        if (d < bestDist) {
          bestDist = d;
          matched = fw;
        }
      }

      if (matched) {
        matched.removeFromParent();
        matched.position.set(0, 0, 0);
        spinNode.add(matched);
      } else {
        this._buildWheelAssembly(key, spec, mats);
        continue;
      }

      this.root.add(mount);
      this.wheels[key] = { spec, mount, steerPivot, spinNode, baseY: spec.y };
    }
  }

  setHeadlightsEnabled(enabled) {
    if (this.headlightSpotL) this.headlightSpotL.visible = enabled;
    if (this.headlightSpotR) this.headlightSpotR.visible = enabled;
  }

  syncState(state) {
    this.root.position.set(state.x, state.y, state.z);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = state.yaw;
    this.root.rotation.x = state.pitch || 0;
    this.root.rotation.z = state.roll || 0;

    // Chassis subtle suspension heave relative to wheel contact plane
    const avgSusp = (state.suspTravel.fl + state.suspTravel.fr + state.suspTravel.rl + state.suspTravel.rr) * 0.25;
    this.chassisPivot.position.y = avgSusp * 0.55;

    // Brake light brightness boost
    if (this.tailOpticsMat && 'emissiveIntensity' in this.tailOpticsMat) {
      this.tailOpticsMat.emissiveIntensity = 1.9 + (state.brake || 0) * 5.2;
    }

    // Individual 4-wheel steering (Ackermann), suspension travel, and unwrapped rolling spin
    const ack = state.ackermann || { left: 0, right: 0 };
    for (const key of ['fl', 'fr', 'rl', 'rr']) {
      const w = this.wheels[key];
      if (!w) continue;
      const susp = state.suspTravel ? (state.suspTravel[key] || 0) : 0;
      w.mount.position.y = w.baseY - susp;
      if (w.spec.front) {
        w.steerPivot.rotation.y = w.spec.left ? ack.left : ack.right;
      }
      w.spinNode.rotation.x = state.wheelRot ? (state.wheelRot[key] || 0) : 0;
    }
  }
}
