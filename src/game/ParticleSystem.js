import * as THREE from 'three';
import { mulberry32 } from './ProceduralTextures.js';

export class ParticleSystem {
  constructor(textures) {
    this.textures = textures;
    this.group = new THREE.Group();
    this.group.name = 'pooled_particles';
    this.densityScale = 1.0;

    // 1. Pooled instanced rigid debris (glass shards, concrete chunks, steel pieces)
    this.debrisPool = this._createInstancedPool({
      name: 'concrete_debris',
      count: 260,
      geometry: new THREE.DodecahedronGeometry(0.32, 0),
      material: new THREE.MeshStandardMaterial({ color: 0x6b6f76, roughness: 0.88, metalness: 0.1 })
    });

    this.glassPool = this._createInstancedPool({
      name: 'glass_shards',
      count: 320,
      geometry: new THREE.BoxGeometry(0.45, 0.55, 0.03),
      material: new THREE.MeshPhysicalMaterial({
        color: 0xb7dcf2,
        roughness: 0.06,
        metalness: 0.35,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.82
      })
    });

    this.steelPool = this._createInstancedPool({
      name: 'steel_pieces',
      count: 110,
      geometry: new THREE.BoxGeometry(0.24, 1.35, 0.24),
      material: new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.45, metalness: 0.82 })
    });

    // 2. Pooled point sprites (sparks, wet tyre water spray, dust/smoke, embers)
    this.sprayPool = this._createPointPool('water_spray', 420, textures.spraySprite, 0.95, 0.65, false);
    this.sparkPool = this._createPointPool('sparks', 300, textures.sparkSprite, 0.65, 0.95, true);
    this.smokePool = this._createPointPool('smoke_dust', 260, textures.smokeSprite, 7.5, 0.42, false);
    this.emberPool = this._createPointPool('embers', 220, textures.sparkSprite, 0.85, 0.9, true);

    this.dummy = new THREE.Object3D();
    this.lastSimTime = 0;
  }

  _createInstancedPool({ name, count, geometry, material }) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const items = new Array(count).fill(null).map(() => ({
      active: false,
      x: 0, y: -999, z: 0,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      vrx: 0, vry: 0, vrz: 0,
      sx: 1, sy: 1, sz: 1,
      life: 0, maxLife: 1,
      gravity: 9.81
    }));

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, zeroMat);
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);

    return { mesh, items, count, cursor: 0 };
  }

  _createPointPool(name, count, map, size, opacity, additive) {
    const positions = new Float32Array(count * 3);
    positions.fill(-9999);
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(positions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);

    const mat = new THREE.PointsMaterial({
      map,
      size,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      color: name === 'embers' ? 0xff9a2e : name === 'smoke_dust' ? 0x62676f : 0xffffff
    });
    const points = new THREE.Points(geo, mat);
    points.name = name;
    points.frustumCulled = false;
    this.group.add(points);

    const items = new Array(count).fill(null).map(() => ({
      active: false,
      x: 0, y: -9999, z: 0,
      vx: 0, vy: 0, vz: 0,
      life: 0, maxLife: 1,
      gravity: 9.81,
      drag: 0.4
    }));

    return { points, positions, attr, items, count, cursor: 0 };
  }

  setDensityScale(scale) {
    this.densityScale = Math.max(0.25, scale);
  }

  clear() {
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const pool of [this.debrisPool, this.glassPool, this.steelPool]) {
      for (let i = 0; i < pool.count; i++) {
        pool.items[i].active = false;
        pool.mesh.setMatrixAt(i, zeroMat);
      }
      pool.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const pool of [this.sprayPool, this.sparkPool, this.smokePool, this.emberPool]) {
      for (let i = 0; i < pool.count; i++) {
        pool.items[i].active = false;
        pool.positions[i * 3 + 1] = -9999;
      }
      pool.attr.needsUpdate = true;
    }
  }

  spawnInstanced(pool, x, y, z, vx, vy, vz, sx, sy, sz, maxLife, gravity = 9.81) {
    const p = pool.items[pool.cursor];
    pool.cursor = (pool.cursor + 1) % pool.count;
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.rx = (x * 1.7) % 6.28; p.ry = (z * 1.3) % 6.28; p.rz = 0;
    p.vrx = ((vx + 1) * 2.1) % 7 - 3.5;
    p.vry = ((vy + 2) * 1.9) % 7 - 3.5;
    p.vrz = ((vz + 3) * 2.3) % 7 - 3.5;
    p.sx = sx; p.sy = sy; p.sz = sz;
    p.life = 0;
    p.maxLife = maxLife;
    p.gravity = gravity;
  }

  spawnPoint(pool, x, y, z, vx, vy, vz, maxLife, gravity = 9.81, drag = 0.4) {
    const p = pool.items[pool.cursor];
    pool.cursor = (pool.cursor + 1) % pool.count;
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = 0;
    p.maxLife = maxLife;
    p.gravity = gravity;
    p.drag = drag;
  }

  // Deterministic burst helper for timeline seeking/scrubbing + live gameplay
  emitTyreSpray(carState, dSim, rng) {
    if (carState.airborne || carState.speedMps < 14 || dSim <= 0) return;
    const countPerFrame = Math.round(3 * this.densityScale);
    const fwdX = -Math.sin(carState.yaw);
    const fwdZ = -Math.cos(carState.yaw);
    const rightX = Math.cos(carState.yaw);
    const rightZ = -Math.sin(carState.yaw);

    // Emit behind rear tyres and front contact patches
    const corners = [
      { lx: -0.88, lz: 1.45 },
      { lx: 0.88, lz: 1.45 },
      { lx: -0.86, lz: -1.12 },
      { lx: 0.86, lz: -1.12 }
    ];
    for (let i = 0; i < countPerFrame; i++) {
      const c = corners[i % corners.length];
      const wx = carState.x + rightX * c.lx + fwdX * -c.lz;
      const wz = carState.z + rightZ * c.lx + fwdZ * -c.lz;
      const wy = carState.y + 0.14;
      const speedScale = Math.min(1.4, carState.speedMps / 65);
      this.spawnPoint(
        this.sprayPool,
        wx + (rng() - 0.5) * 0.25,
        wy,
        wz + (rng() - 0.5) * 0.25,
        -fwdX * (6 + rng() * 6) * speedScale + rightX * (c.lx > 0 ? 1.5 : -1.5) * rng(),
        1.4 + rng() * 2.4 * speedScale,
        -fwdZ * (6 + rng() * 6) * speedScale + rightZ * (c.lx > 0 ? 1.5 : -1.5) * rng(),
        0.55 + rng() * 0.35,
        8.2,
        1.4
      );
    }
  }

  emitSparks(x, y, z, count, spread = 8, rng = Math.random) {
    const n = Math.max(1, Math.round(count * this.densityScale));
    for (let i = 0; i < n; i++) {
      this.spawnPoint(
        this.sparkPool,
        x + (rng() - 0.5) * 0.8,
        y + rng() * 0.6,
        z + (rng() - 0.5) * 0.8,
        (rng() - 0.5) * spread * 2,
        2.5 + rng() * spread,
        (rng() - 0.5) * spread * 2,
        0.45 + rng() * 0.55,
        14.0,
        0.8
      );
    }
  }

  emitExplosionCloud(x, y, z, rng = Math.random) {
    const dustN = Math.round(8 * this.densityScale);
    for (let i = 0; i < dustN; i++) {
      this.spawnPoint(
        this.smokePool,
        x + (rng() - 0.5) * 14,
        y + rng() * 14,
        z + (rng() - 0.5) * 14,
        (rng() - 0.5) * 6,
        2.5 + rng() * 7.5,
        (rng() - 0.5) * 6,
        2.8 + rng() * 2.2,
        -0.8,
        0.5
      );
    }
    const emberN = Math.round(14 * this.densityScale);
    for (let i = 0; i < emberN; i++) {
      this.spawnPoint(
        this.emberPool,
        x + (rng() - 0.5) * 12,
        y + rng() * 18,
        z + (rng() - 0.5) * 12,
        (rng() - 0.5) * 9,
        6 + rng() * 14,
        (rng() - 0.5) * 9,
        1.8 + rng() * 1.4,
        2.2,
        0.4
      );
    }
  }

  update(dSim) {
    if (dSim <= 0) return;
    const step = Math.min(0.05, dSim);
    const d = this.dummy;

    for (const pool of [this.debrisPool, this.glassPool, this.steelPool]) {
      let dirty = false;
      for (let i = 0; i < pool.count; i++) {
        const p = pool.items[i];
        if (!p.active) continue;
        p.life += step;
        if (p.life >= p.maxLife || p.y < -6) {
          p.active = false;
          d.scale.set(0, 0, 0);
          d.updateMatrix();
          pool.mesh.setMatrixAt(i, d.matrix);
          dirty = true;
          continue;
        }
        p.vy -= p.gravity * step;
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.z += p.vz * step;
        p.rx += p.vrx * step;
        p.ry += p.vry * step;
        p.rz += p.vrz * step;

        d.position.set(p.x, p.y, p.z);
        d.rotation.set(p.rx, p.ry, p.rz);
        const fade = Math.min(1, (p.maxLife - p.life) * 2.5);
        d.scale.set(p.sx * fade, p.sy * fade, p.sz * fade);
        d.updateMatrix();
        pool.mesh.setMatrixAt(i, d.matrix);
        dirty = true;
      }
      if (dirty) pool.mesh.instanceMatrix.needsUpdate = true;
    }

    for (const pool of [this.sprayPool, this.sparkPool, this.smokePool, this.emberPool]) {
      let dirty = false;
      for (let i = 0; i < pool.count; i++) {
        const p = pool.items[i];
        if (!p.active) continue;
        p.life += step;
        if (p.life >= p.maxLife || p.y < -4) {
          p.active = false;
          pool.positions[i * 3 + 1] = -9999;
          dirty = true;
          continue;
        }
        p.vx *= Math.max(0, 1 - p.drag * step);
        p.vz *= Math.max(0, 1 - p.drag * step);
        p.vy -= p.gravity * step;
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.z += p.vz * step;

        pool.positions[i * 3] = p.x;
        pool.positions[i * 3 + 1] = p.y;
        pool.positions[i * 3 + 2] = p.z;
        dirty = true;
      }
      if (dirty) pool.attr.needsUpdate = true;
    }
  }
}
