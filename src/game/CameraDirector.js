import * as THREE from 'three';
import {
  HERO_CUT_FRAME,
  PRE_LANDING_CUT_FRAME,
  SHOT_DEFS,
  STATIONS
} from './constants.js';

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export class CameraDirector {
  constructor(camera, road) {
    this.camera = camera;
    this.road = road;
    this.mode = 'auto'; // auto | rear | front | side | hood | low | orbit
    this.lastCutKey = '';

    this.orbitYaw = 0.35;
    this.orbitPitch = 0.22;
    this.orbitDist = 7.2;

    this.smoothPos = new THREE.Vector3();
    this.smoothTarget = new THREE.Vector3();
    this.tmpPos = new THREE.Vector3();
    this.tmpTarget = new THREE.Vector3();
    this.initialized = false;
  }

  setMode(mode) {
    this.mode = mode;
    this.initialized = false;
  }

  addOrbitDelta(dx, dy, sensitivity = 1.0) {
    this.orbitYaw -= dx * 0.0055 * sensitivity;
    this.orbitPitch = Math.max(-0.1, Math.min(1.15, this.orbitPitch + dy * 0.0045 * sensitivity));
  }

  adjustOrbitZoom(delta) {
    this.orbitDist = Math.max(4.2, Math.min(16.0, this.orbitDist + delta * 0.01));
  }

  _getDirectedShotSpec(car, filmTime, frame) {
    const fwdX = -Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    const rightX = Math.cos(car.yaw);
    const rightZ = -Math.sin(car.yaw);

    // Shot 1 (0.00 - 2.28): Low rear 3/4 showcasing yellow haunch, wet tyres, diffuser, tail optics, reflections, cable car
    if (filmTime < SHOT_DEFS[0].end) {
      const u = filmTime / SHOT_DEFS[0].end;
      const latOff = lerp(2.15, 1.85, u);
      const backOff = lerp(5.1, 4.7, u);
      return {
        cutKey: 'shot-1',
        fov: 44,
        pos: [car.x - fwdX * backOff + rightX * latOff, car.y + 1.05, car.z - fwdZ * backOff + rightZ * latOff],
        target: [car.x + fwdX * 6.5 - rightX * 0.7, car.y + 0.78, car.z + fwdZ * 6.5 - rightZ * 0.7],
        shake: 0.005
      };
    }

    // Shot 2 (2.28 - 5.52): First shear — low rear-left angle highlighting front-wheel steering & wet tyre spray
    if (filmTime < SHOT_DEFS[1].end) {
      const u = (filmTime - SHOT_DEFS[1].start) / (SHOT_DEFS[1].end - SHOT_DEFS[1].start);
      const latOff = lerp(-2.35, -1.75, u);
      const backOff = lerp(4.8, 5.2, u);
      return {
        cutKey: 'shot-2',
        fov: 46,
        pos: [car.x - fwdX * backOff + rightX * latOff, car.y + 1.12, car.z - fwdZ * backOff + rightZ * latOff],
        target: [car.x + fwdX * 7.0 + rightX * 0.3, car.y + 0.8, car.z + fwdZ * 7.0 + rightZ * 0.3],
        shake: 0.025 * Math.sin(u * Math.PI)
      };
    }

    // Shot 3 (5.52 - 9.54): Falling glass, civic plaza, landmark sculpture & Skywalk clearance at 547m
    if (filmTime < SHOT_DEFS[2].end) {
      const u = (filmTime - SHOT_DEFS[2].start) / (SHOT_DEFS[2].end - SHOT_DEFS[2].start);
      // Side-front tracking arc shifting cleanly to rear-quarter past Skywalk so impact behind car is framed
      const fwdBias = lerp(4.2, -5.8, clamp01((u - 0.55) / 0.35));
      const latOff = lerp(-4.2, 3.4, clamp01((u - 0.45) / 0.4));
      return {
        cutKey: 'shot-3',
        fov: 48,
        pos: [car.x + fwdX * fwdBias + rightX * latOff, car.y + 1.65, car.z + fwdZ * fwdBias + rightZ * latOff],
        target: [car.x + fwdX * 1.5, car.y + 1.15, car.z + fwdZ * 1.5],
        shake: 0.022
      };
    }

    // Shot 4 (9.54 - 14.55): The Escape Line — S-bend, leaking water main (666), sinking slabs, charging launch ramp
    if (filmTime < SHOT_DEFS[3].end) {
      const u = (filmTime - SHOT_DEFS[3].start) / (SHOT_DEFS[3].end - SHOT_DEFS[3].start);
      const backOff = lerp(5.4, 4.9, u);
      const latOff = lerp(-1.4, 1.1, u);
      return {
        cutKey: 'shot-4',
        fov: lerp(49, 54, u),
        pos: [car.x - fwdX * backOff + rightX * latOff, car.y + 1.52, car.z - fwdZ * backOff + rightZ * latOff],
        target: [car.x + fwdX * 12.0 + rightX * 0.6, car.y + 1.0, car.z + fwdZ * 12.0 + rightZ * 0.6],
        shake: 0.028
      };
    }

    // Shot 5 (14.55 - 18.23): THE JUMP — ramp launch -> Frame 910 Hero Front Cut -> 17.707s Signature Cover -> Frame 1084 Pre-Landing Cut
    if (filmTime < SHOT_DEFS[4].end) {
      if (frame < HERO_CUT_FRAME) {
        const u = (frame - 873) / Math.max(1, HERO_CUT_FRAME - 873);
        return {
          cutKey: 'shot-5a-launch',
          fov: 52,
          pos: [car.x - fwdX * (5.2 + u * 1.8) + rightX * 1.6, car.y + 1.35, car.z - fwdZ * (5.2 + u * 1.8) + rightZ * 1.6],
          target: [car.x + fwdX * 7.0, car.y + 0.85, car.z + fwdZ * 7.0],
          shake: 0.015
        };
      }

      if (frame < PRE_LANDING_CUT_FRAME) {
        // HERO FRONT TRACKING CAMERA (Frames 910..1083)
        // Tracks backward ahead of the flying hypercar, placing the complete car in lower-middle-to-right
        // while BOTH blazing Left tower [21.3, 16.5, -885] and Right tower [-48, 16.5, -886] collapse behind it!
        const u = (frame - HERO_CUT_FRAME) / Math.max(1, PRE_LANDING_CUT_FRAME - HERO_CUT_FRAME);
        const leadDist = lerp(8.8, 9.5, u);
        const screenLeftPush = lerp(-2.1, -2.5, u);
        const camY = car.y + lerp(1.35, 1.55, u);

        return {
          cutKey: 'shot-5b-hero-front',
          fov: 50,
          pos: [
            car.x + fwdX * leadDist - rightX * screenLeftPush,
            camY,
            car.z + fwdZ * leadDist - rightZ * screenLeftPush
          ],
          target: [
            car.x + rightX * 1.05,
            car.y + 1.38,
            car.z + 2.2
          ],
          shake: 0.01
        };
      }

      // Frame 1084..1094: Cut back to low rear tracking camera right before touchdown!
      return {
        cutKey: 'shot-5c-prelanding',
        fov: 48,
        pos: [car.x - fwdX * 5.2 + rightX * 1.55, car.y + 1.05, car.z - fwdZ * 5.2 + rightZ * 1.55],
        target: [car.x + fwdX * 8.0, car.y + 0.65, car.z + fwdZ * 8.0],
        shake: 0.01
      };
    }

    // Shot 6 (18.23 - 21.65): Landing compression, splash, rebound & waterfront acceleration
    if (filmTime < SHOT_DEFS[5].end) {
      const u = (filmTime - SHOT_DEFS[5].start) / (SHOT_DEFS[5].end - SHOT_DEFS[5].start);
      const latOff = lerp(1.75, -2.2, u);
      const backOff = lerp(5.4, 6.0, u);
      return {
        cutKey: 'shot-6',
        fov: 49,
        pos: [car.x - fwdX * backOff + rightX * latOff, car.y + 1.25, car.z - fwdZ * backOff + rightZ * latOff],
        target: [car.x + fwdX * 9.0, car.y + 0.85, car.z + fwdZ * 9.0],
        shake: 0.032 * Math.exp(-u * 3.8)
      };
    }

    // Shot 7 (21.65 - 26.00): Open Bay vista -> camera settles near Bay Tunnel entrance while car recedes under lights
    const u = clamp01((filmTime - SHOT_DEFS[6].start) / (SHOT_DEFS[6].end - SHOT_DEFS[6].start));
    if (filmTime < 24.42) {
      const v = clamp01((filmTime - 21.65) / (24.42 - 21.65));
      return {
        cutKey: 'shot-7a-vista',
        fov: 50,
        pos: [
          car.x - fwdX * lerp(6.2, 5.4, v) - rightX * lerp(2.6, 1.4, v),
          car.y + lerp(2.1, 1.65, v),
          car.z - fwdZ * lerp(6.2, 5.4, v) - rightZ * lerp(2.6, 1.4, v)
        ],
        target: [
          car.x + fwdX * 14.0 + rightX * lerp(4.5, 0.5, v),
          car.y + 1.35,
          car.z + fwdZ * 14.0 + rightZ * lerp(4.5, 0.5, v)
        ],
        shake: 0.008
      };
    }

    // Camera settles near Bay Tunnel entrance (~station 1412m) and watches tail lights recede into glowing tunnel!
    const settleSp = this.road.sampleAtStation(STATIONS.SAFE_LINE - 18);
    const settleU = clamp01((filmTime - 24.42) / 1.58);
    return {
      cutKey: 'shot-7b-tunnel-settle',
      fov: lerp(48, 38, settleU),
      pos: [settleSp.x + settleSp.rx * 1.4, settleSp.y + 1.85, settleSp.z + settleSp.rz * 1.4],
      target: [car.x, car.y + 0.72, car.z],
      shake: 0.002
    };
  }

  _getPresetSpec(car, mode) {
    const fwdX = -Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    const rightX = Math.cos(car.yaw);
    const rightZ = -Math.sin(car.yaw);

    switch (mode) {
      case 'front':
        return {
          cutKey: 'preset-front',
          fov: 44,
          pos: [car.x + fwdX * 8.2 + rightX * 2.4, car.y + 1.45, car.z + fwdZ * 8.2 + rightZ * 2.4],
          target: [car.x + rightX * 0.6, car.y + 0.95, car.z],
          shake: 0
        };
      case 'side':
        return {
          cutKey: 'preset-side',
          fov: 46,
          pos: [car.x - rightX * 7.2 + fwdX * 1.8, car.y + 1.35, car.z - rightZ * 7.2 + fwdZ * 1.8],
          target: [car.x + fwdX * 1.4, car.y + 0.8, car.z + fwdZ * 1.4],
          shake: 0
        };
      case 'hood':
        return {
          cutKey: 'preset-hood',
          fov: 58,
          pos: [car.x + fwdX * 0.35, car.y + 1.24, car.z + fwdZ * 0.35],
          target: [car.x + fwdX * 24.0, car.y + 0.9 + Math.sin(car.pitch || 0) * 18, car.z + fwdZ * 24.0],
          shake: 0
        };
      case 'low':
        return {
          cutKey: 'preset-low',
          fov: 45,
          pos: [car.x - fwdX * 4.4 + rightX * 1.9, car.y + 0.72, car.z - fwdZ * 4.4 + rightZ * 1.9],
          target: [car.x + fwdX * 8.0, car.y + 0.65, car.z + fwdZ * 8.0],
          shake: 0
        };
      case 'orbit': {
        const horiz = Math.cos(this.orbitPitch) * this.orbitDist;
        const vert = Math.sin(this.orbitPitch) * this.orbitDist;
        const ox = Math.sin(this.orbitYaw + car.yaw) * horiz;
        const oz = Math.cos(this.orbitYaw + car.yaw) * horiz;
        return {
          cutKey: 'preset-orbit',
          fov: 48,
          pos: [car.x + ox, car.y + 1.0 + vert, car.z + oz],
          target: [car.x, car.y + 0.75, car.z],
          shake: 0
        };
      }
      case 'rear':
      default:
        return {
          cutKey: 'preset-rear',
          fov: 52,
          pos: [car.x - fwdX * 6.0, car.y + 1.95, car.z - fwdZ * 6.0],
          target: [car.x + fwdX * 12.0, car.y + 1.05, car.z + fwdZ * 12.0],
          shake: 0
        };
    }
  }

  update(carState, { isCinematic, filmTime = 0, frame = 0, dt = 1 / 60, snap = false, quake = 0 }) {
    const spec = (isCinematic && this.mode === 'auto')
      ? this._getDirectedShotSpec(carState, filmTime, frame)
      : this._getPresetSpec(carState, this.mode === 'auto' ? 'rear' : this.mode);

    const isCut = spec.cutKey !== this.lastCutKey;
    this.lastCutKey = spec.cutKey;

    this.tmpPos.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    this.tmpTarget.set(spec.target[0], spec.target[1], spec.target[2]);

    // Never interpolate across a shot cut!
    if (snap || isCut || !this.initialized || isCinematic) {
      this.smoothPos.copy(this.tmpPos);
      this.smoothTarget.copy(this.tmpTarget);
      this.initialized = true;
    } else {
      const followRate = this.mode === 'hood' ? 1.0 : Math.min(1, dt * 13.5);
      this.smoothPos.lerp(this.tmpPos, followRate);
      this.smoothTarget.lerp(this.tmpTarget, Math.min(1, dt * 16.0));
    }

    // Subtle deterministic seismic/engine micro-vibration (never excessive)
    const shakeAmp = (spec.shake || 0) * (0.4 + quake * 0.8);
    const sx = shakeAmp * Math.sin(filmTime * 47.0);
    const sy = shakeAmp * Math.cos(filmTime * 59.0);

    this.camera.position.set(this.smoothPos.x + sx, this.smoothPos.y + sy, this.smoothPos.z);
    const aspect = this.camera.aspect || 1.777;
    const effectiveFov = aspect < 1.0
      ? Math.min(84, spec.fov / Math.max(0.56, Math.pow(aspect, 0.65)))
      : spec.fov;
    if (Math.abs(this.camera.fov - effectiveFov) > 0.05) {
      this.camera.fov = effectiveFov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.smoothTarget);
    return spec;
  }
}
