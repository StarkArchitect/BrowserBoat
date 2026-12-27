import { STATIONS, VEHICLE_SPECS } from './constants.js';
import { computeAckermannAngles } from './CinematicTimeline.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class VehiclePhysics {
  constructor(road) {
    this.road = road;
    this.state = this.createInitialState();
    this.wheelDist = { fl: 0, fr: 0, rl: 0, rr: 0 };
  }

  createInitialState() {
    const sp = this.road.sampleAtStation(8);
    return {
      x: sp.x + sp.rx * 2.5,
      y: sp.y,
      z: sp.z + sp.rz * 2.5,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: sp.yaw,
      pitch: sp.pitch,
      roll: 0,
      yawRate: 0,
      speedMps: 0,
      speedKmh: 0,
      steerAngle: 0,
      ackermann: { left: 0, right: 0 },
      throttle: 0,
      brake: 0,
      handbrake: false,
      gear: 1,
      rpm: 1100,
      station: 8,
      lateral: 2.5,
      airborne: false,
      airStartStation: 0,
      airDistance: 0,
      bestAirDistance: 0,
      impactStrength: 0,
      justLanded: false,
      fellInBreach: false,
      finished: false,
      suspTravel: { fl: 0, fr: 0, rl: 0, rr: 0 },
      wheelRot: { fl: 0, fr: 0, rl: 0, rr: 0 },
      lastSafeStation: 8,
      lastLandingImpulse: 0
    };
  }

  reset(station = 8, initialSpeedMps = 0) {
    const sp = this.road.sampleAtStation(station);
    const lat = station > 650 && station < 900 ? -3.0 : 2.5;
    this.state = this.createInitialState();
    this.state.station = station;
    this.state.lateral = lat;
    this.state.x = sp.x + sp.rx * lat;
    this.state.y = sp.y;
    this.state.z = sp.z + sp.rz * lat;
    this.state.yaw = sp.yaw;
    this.state.pitch = sp.pitch;
    this.state.vx = sp.tx * initialSpeedMps;
    this.state.vy = sp.ty * initialSpeedMps;
    this.state.vz = sp.tz * initialSpeedMps;
    this.state.speedMps = initialSpeedMps;
    this.state.speedKmh = initialSpeedMps * 3.6;
    this.state.lastSafeStation = station;
    this.wheelDist = { fl: 0, fr: 0, rl: 0, rr: 0 };
    return this.state;
  }

  recoverToLastSafe() {
    const safeS = this.state.station > STATIONS.FAR_DECK_START
      ? Math.max(STATIONS.FAR_DECK_START + 12, this.state.lastSafeStation)
      : Math.min(STATIONS.RAMP_START - 20, Math.max(8, this.state.lastSafeStation));
    return this.reset(safeS, 24);
  }

  step(input, dt) {
    const s = this.state;
    const h = clamp(dt, 0.001, 0.05);
    s.justLanded = false;
    s.impactStrength = 0;

    if (s.fellInBreach) {
      return s;
    }

    const throttleCmd = clamp(input.throttle || 0, 0, 1);
    const brakeCmd = clamp(input.brake || 0, 0, 1);
    const steerCmd = clamp(input.steer || 0, -1, 1);
    const handbrake = Boolean(input.handbrake);

    s.handbrake = handbrake;

    // Car local axes (forward = -Z in local, right = +X in local)
    const fwdX = -Math.sin(s.yaw);
    const fwdZ = -Math.cos(s.yaw);
    const rightX = Math.cos(s.yaw);
    const rightZ = -Math.sin(s.yaw);

    let vFwd = s.vx * fwdX + s.vz * fwdZ;
    let vLat = s.vx * rightX + s.vz * rightZ;

    // Speed-dependent steering authority & Ackermann calculation
    const speedNorm = clamp(Math.abs(vFwd) / 78, 0, 1);
    const maxSteer = 0.44 - speedNorm * 0.25; // tight low speed, stable at 285 km/h
    const targetSteer = steerCmd * maxSteer;
    s.steerAngle += (targetSteer - s.steerAngle) * Math.min(1, h * 11.5);
    s.ackermann = computeAckermannAngles(s.steerAngle);

    // Check road support beneath current position
    const nearest = this.road.findNearestStation(s.x, s.z);
    s.station = nearest.station;
    s.lateral = nearest.lateral;
    const support = this.road.getRoadSupport(nearest.station, nearest.lateral);

    if (!s.airborne && (!support.solid || s.y > support.y + 0.45)) {
      s.airborne = true;
      s.airStartStation = nearest.station;
      // Ramp upward kick based on current road slope
      s.vy = Math.max(s.vy, vFwd * nearest.ty);
    }

    let accelFwd = 0;
    if (!s.airborne) {
      // Save safe recovery point before breach
      if (nearest.station > 10 && nearest.station < STATIONS.RAMP_START - 12 && support.solid) {
        s.lastSafeStation = nearest.station;
      } else if (nearest.station > STATIONS.FAR_DECK_START + 15 && nearest.station < STATIONS.SAFE_LINE) {
        s.lastSafeStation = nearest.station;
      }

      // Longitudinal propulsion, braking, and reverse
      const maxSpeed = 86.0; // ~310 km/h top speed so player can comfortably hit 285 km/h ramp launch
      const maxRev = -15.0;

      if (throttleCmd > 0.02) {
        const powerCurve = 1.0 - Math.pow(clamp(vFwd / maxSpeed, 0, 1), 1.45) * 0.72;
        accelFwd += throttleCmd * 18.8 * powerCurve;
        s.throttle = throttleCmd;
      } else {
        s.throttle = 0;
      }

      if (brakeCmd > 0.02) {
        if (vFwd > 1.2) {
          accelFwd -= brakeCmd * 32.0; // strong carbon-ceramic braking
          s.brake = brakeCmd;
        } else {
          // Reverse gear when stopped/moving backwards
          const revCurve = clamp(1 - Math.abs(vFwd / maxRev), 0, 1);
          accelFwd -= brakeCmd * 12.5 * revCurve;
          s.brake = brakeCmd * 0.5;
        }
      } else {
        s.brake = handbrake ? 0.85 : 0;
      }

      if (handbrake) {
        accelFwd -= Math.sign(vFwd) * Math.min(Math.abs(vFwd) * 5, 16.0);
      }

      // Aerodynamic drag & rolling resistance
      const drag = 0.0011 * vFwd * Math.abs(vFwd) + 0.24 * vFwd;
      accelFwd -= drag;
      vFwd = clamp(vFwd + accelFwd * h, maxRev, maxSpeed);

      // Lateral tyre grip (handbrake loosens rear grip for controlled drifts)
      const grip = handbrake ? 3.2 : 9.4;
      vLat -= vLat * Math.min(1, h * grip);

      // Steering yaw dynamics (Ackermann bicycle turning rate)
      if (Math.abs(vFwd) > 0.3) {
        const dirSign = vFwd >= 0 ? 1 : -1;
        const turnGain = (vFwd / 2.634) * Math.tan(s.steerAngle);
        const speedGrip = clamp(1.05 - speedNorm * 0.25, 0.68, 1.05);
        const targetYawRate = turnGain * speedGrip * dirSign * (handbrake ? 1.28 : 1.0);
        s.yawRate += (targetYawRate - s.yawRate) * Math.min(1, h * 11.0);
        s.yaw += s.yawRate * h;
      } else {
        s.yawRate *= Math.max(0, 1 - h * 10);
      }

      // Recompute world velocity on road tangent plane
      const nFwdX = -Math.sin(s.yaw);
      const nFwdZ = -Math.cos(s.yaw);
      const nRightX = Math.cos(s.yaw);
      const nRightZ = -Math.sin(s.yaw);
      s.vx = nFwdX * vFwd + nRightX * vLat;
      s.vz = nFwdZ * vFwd + nRightZ * vLat;
      s.x += s.vx * h;
      s.z += s.vz * h;

      // Vertical alignment to road grade + suspension dynamics
      const nextNear = this.road.findNearestStation(s.x, s.z);
      const nextSup = this.road.getRoadSupport(nextNear.station, nextNear.lateral);
      if (nextSup.solid) {
        s.y = nextSup.y;
        s.vy = vFwd * nextNear.ty;
        s.pitch += (nextNear.pitch - s.pitch) * Math.min(1, h * 12);
      } else {
        s.airborne = true;
        s.airStartStation = nextNear.station;
        s.vy = vFwd * nextNear.ty;
      }

      // Side curb / barrier collision bounds (keeps car on SF corridor without getting stuck)
      const leftBound = nextSup.minLeft !== undefined ? nextSup.minLeft + 1.2 : -9.0;
      const rightBound = nextSup.maxRight !== undefined ? nextSup.maxRight - 1.2 : 9.0;
      if (nextNear.station <= STATIONS.ROAD_END && nextSup.solid) {
        if (nextNear.lateral < leftBound) {
          const push = leftBound - nextNear.lateral;
          s.x += nextNear.rx * push;
          s.z += nextNear.rz * push;
          const vWall = s.vx * nextNear.rx + s.vz * nextNear.rz;
          if (vWall < 0) {
            s.impactStrength = clamp(-vWall / 15, 0, 1);
            s.vx -= nextNear.rx * vWall * 1.12;
            s.vz -= nextNear.rz * vWall * 1.12;
            s.vx *= 0.96;
            s.vz *= 0.96;
            let dYaw = ((nextNear.yaw - s.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
            if (dYaw < -Math.PI) dYaw += Math.PI * 2;
            s.yaw += dYaw * 0.16;
          }
        } else if (nextNear.lateral > rightBound) {
          const push = nextNear.lateral - rightBound;
          // At Shot 4 collapsed outer edge (655..897), warn/push back softly unless far off
          if (nextNear.station > 655 && nextNear.station < STATIONS.RAMP_END && push > 2.2) {
            // Fell off collapsed S-bend outer rim!
            s.airborne = true;
            s.airStartStation = nextNear.station;
          } else {
            s.x -= nextNear.rx * push;
            s.z -= nextNear.rz * push;
            const vWall = s.vx * nextNear.rx + s.vz * nextNear.rz;
            if (vWall > 0) {
              s.impactStrength = clamp(vWall / 15, 0, 1);
              s.vx -= nextNear.rx * vWall * 1.12;
              s.vz -= nextNear.rz * vWall * 1.12;
              s.vx *= 0.96;
              s.vz *= 0.96;
              let dYaw = ((nextNear.yaw - s.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
              if (dYaw < -Math.PI) dYaw += Math.PI * 2;
              s.yaw += dYaw * 0.16;
            }
          }
        }
      }
    } else {
      // Ballistic airborne integration with real gravity
      s.vy -= 9.81 * h;
      s.x += s.vx * h;
      s.y += s.vy * h;
      s.z += s.vz * h;
      s.airDistance = Math.max(0, nearest.station - s.airStartStation);
      s.bestAirDistance = Math.max(s.bestAirDistance, s.airDistance);
      // Natural nose settling during flight
      s.pitch = clamp(s.pitch - 0.14 * h, -0.18, 0.25);

      const nextNear = this.road.findNearestStation(s.x, s.z);
      const nextSup = this.road.getRoadSupport(nextNear.station, nextNear.lateral);
      if (nextSup.solid && s.y <= nextSup.y + 0.08 && s.vy <= 0.8) {
        s.airborne = false;
        s.justLanded = true;
        s.lastLandingImpulse = clamp(-s.vy / 8.0, 0.2, 1.0);
        s.impactStrength = s.lastLandingImpulse;
        s.y = nextSup.y;
        s.vy = 0;
        s.pitch = nextNear.pitch - 0.025;
      } else if (s.y < -2.4) {
        // Missed jump or fell into SF Bay breach -> trigger recovery modal!
        s.fellInBreach = true;
      }
    }

    // Suspension squat / dive / roll & landing rebound
    const squat = s.airborne ? 0 : clamp(-accelFwd * 0.0018, -0.04, 0.04);
    const pitchSusp = s.airborne ? 0 : clamp(-accelFwd * 0.0022, -0.032, 0.032);
    if (s.justLanded) {
      s.lastLandingImpulse = Math.max(s.lastLandingImpulse, 0.55);
    } else {
      s.lastLandingImpulse = Math.max(0, s.lastLandingImpulse - h * 2.8);
    }

    const landingCompress = -s.lastLandingImpulse * 0.09;
    const rollTarget = s.airborne ? 0 : clamp(-s.yawRate * vFwd * 0.0016, -0.068, 0.068);
    s.roll += (rollTarget - s.roll) * Math.min(1, h * 10);

    const baseTravel = s.airborne ? 0.085 : (squat + landingCompress);
    s.suspTravel = {
      fl: clamp(baseTravel - s.roll * 0.6 + pitchSusp, -0.11, 0.095),
      fr: clamp(baseTravel + s.roll * 0.6 + pitchSusp, -0.11, 0.095),
      rl: clamp(baseTravel - s.roll * 0.6 - pitchSusp, -0.11, 0.095),
      rr: clamp(baseTravel + s.roll * 0.6 - pitchSusp, -0.11, 0.095)
    };

    // Unwrapped deterministic wheel travel integration (per corner)
    const keys = ['fl', 'fr', 'rl', 'rr'];
    for (const k of keys) {
      const w = VEHICLE_SPECS.wheels[k];
      const cornerFwd = vFwd + s.yawRate * w.x;
      this.wheelDist[k] += cornerFwd * h;
      s.wheelRot[k] = -this.wheelDist[k] / w.radius;
    }

    s.speedMps = Math.hypot(s.vx, s.vz);
    s.speedKmh = s.speedMps * 3.6;

    // Gear & RPM calculation
    if (vFwd < -0.5) {
      s.gear = 'R';
      s.rpm = Math.round(1400 + Math.abs(vFwd) * 320);
    } else {
      const maxes = [65, 112, 160, 208, 252, 294, 345];
      let g = 1;
      for (let i = 0; i < maxes.length; i++) {
        if (s.speedKmh > maxes[i] && g < 7) g++;
      }
      s.gear = g;
      const prevTop = g === 1 ? 0 : maxes[g - 2] * 0.72;
      const ratio = clamp((s.speedKmh - prevTop) / Math.max(15, maxes[g - 1] - prevTop), 0, 1);
      s.rpm = Math.round(1050 + ratio * 7400 + throttleCmd * 350);
    }

    if (nearest.station >= STATIONS.SAFE_LINE) {
      s.finished = true;
    }

    return s;
  }
}
