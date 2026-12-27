import {
  CINEMATIC_DURATION,
  CINEMATIC_FPS,
  CINEMATIC_TOTAL_FRAMES,
  SAFE_LINE_TIME,
  SHOT_DEFS,
  STATIONS,
  VEHICLE_SPECS
} from './constants.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Compute Ackermann front wheel steer angles from center steering angle delta (rad)
export function computeAckermannAngles(centerSteerRad) {
  if (Math.abs(centerSteerRad) < 1e-5) {
    return { left: 0, right: 0 };
  }
  const L = VEHICLE_SPECS.wheelbase; // 2.634 m
  const track = Math.abs(VEHICLE_SPECS.wheels.fl.x) * 2; // 1.720 m
  const R = L / Math.tan(Math.abs(centerSteerRad));
  const inner = Math.atan2(L, Math.max(0.6, R - track * 0.5));
  const outer = Math.atan2(L, R + track * 0.5);
  return centerSteerRad > 0
    ? { left: inner, right: outer } // turning left (+Y yaw)
    : { left: -outer, right: -inner }; // turning right (-Y yaw)
}

function computeGearAndRpm(speedMps, airborne, throttle) {
  const kmh = speedMps * 3.6;
  const maxes = [68, 114, 162, 210, 254, 294, 345];
  let gear = 1;
  for (let i = 0; i < maxes.length; i++) {
    if (kmh > maxes[i] && gear < 7) gear++;
  }
  const prevTop = gear === 1 ? 0 : maxes[gear - 2] * 0.72;
  const top = maxes[gear - 1];
  const ratio = clamp((kmh - prevTop) / Math.max(15, top - prevTop), 0, 1);
  let rpm = 2600 + ratio * 5750 + (throttle > 0.2 ? 220 : 0);
  if (airborne) rpm = Math.min(8650, rpm + 450);
  return { gear, rpm: Math.round(clamp(rpm, 1100, 8800)) };
}

export class CinematicTimeline {
  constructor(roadSystem, csvText = null) {
    this.road = roadSystem;
    this.duration = CINEMATIC_DURATION;
    this.fps = CINEMATIC_FPS;
    this.totalFrames = CINEMATIC_TOTAL_FRAMES;
    this.frames = [];
    this.source = 'procedural-authored';

    if (csvText && this._tryParseCsv(csvText)) {
      this.source = 'reference-csv';
    } else {
      this._buildProceduralPath();
    }
  }

  _tryParseCsv(csvText) {
    const lines = csvText.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 10) return false;
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const idx = (names) => {
      for (const n of names) {
        const k = headers.indexOf(n);
        if (k !== -1) return k;
      }
      return -1;
    };

    const iFilm = idx(['film_time', 'filmtime', 't', 'time']);
    const iSim = idx(['sim_time', 'simtime']);
    const iX = idx(['car_x', 'x', 'pos_x']);
    const iY = idx(['car_y', 'y', 'pos_y']);
    const iZ = idx(['car_z', 'z', 'pos_z']);
    const iYaw = idx(['yaw', 'heading']);
    const iPitch = idx(['pitch']);
    const iRoll = idx(['roll']);
    const iSpeed = idx(['speed_mps', 'speed', 'speed_kmh']);
    const iGear = idx(['gear']);
    const iShot = idx(['shot', 'shot_id']);

    if (iX === -1 || iZ === -1) return false;

    const parsed = [];
    const speedIsKmh = headers[iSpeed]?.includes('kmh') || false;

    for (let r = 1; r < lines.length; r++) {
      const cols = lines[r].split(',').map((c) => Number(c.trim()));
      if (cols.length < headers.length) continue;
      const filmTime = iFilm !== -1 ? cols[iFilm] : (r - 1) / CINEMATIC_FPS;
      const simTime = iSim !== -1 ? cols[iSim] : filmTime;
      const x = cols[iX];
      const z = cols[iZ];
      const station = -z;
      const y = iY !== -1 ? cols[iY] : this.road.evalGradeY(station);
      const yaw = iYaw !== -1 ? cols[iYaw] : 0;
      const pitch = iPitch !== -1 ? cols[iPitch] : 0;
      const roll = iRoll !== -1 ? cols[iRoll] : 0;
      const rawSpeed = iSpeed !== -1 ? cols[iSpeed] : 50;
      const speedMps = speedIsKmh ? rawSpeed / 3.6 : rawSpeed;
      const gear = iGear !== -1 ? cols[iGear] : computeGearAndRpm(speedMps, false, 0.8).gear;
      const shotId = iShot !== -1 ? cols[iShot] : this.getShotForTime(filmTime).id;

      parsed.push({
        frame: r - 1,
        filmTime,
        simTime,
        simRate: 1,
        station,
        x,
        y,
        z,
        yaw,
        pitch,
        roll,
        speedMps,
        speedKmh: speedMps * 3.6,
        gear,
        rpm: computeGearAndRpm(speedMps, false, 0.8).rpm,
        shotId,
        steerAngle: 0,
        ackermann: { left: 0, right: 0 },
        throttle: 0.85,
        brake: 0,
        airborne: station > STATIONS.RAMP_END && station < STATIONS.FAR_DECK_START,
        suspTravel: { fl: 0, fr: 0, rl: 0, rr: 0 },
        wheelRot: { fl: 0, fr: 0, rl: 0, rr: 0 }
      });
    }

    if (parsed.length < 60) return false;
    this._accumulateWheelRotations(parsed);
    this.frames = parsed;
    this.totalFrames = parsed.length;
    this.duration = parsed[parsed.length - 1].filmTime;
    return true;
  }

  _buildProceduralPath() {
    const N = CINEMATIC_TOTAL_FRAMES; // 1560 frames (0..1559 plus terminal 1560)
    const dtFilm = 1 / CINEMATIC_FPS;

    // Step 1: Compute exact simulation clock mapping simTime(t)
    // Slow-mo spans 14.55 -> 18.23 (3.68s film time -> 0.84s physical airborne time)
    const rawRates = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const t = i * dtFilm;
      if (t >= 14.55 && t <= 18.23) {
        const u = (t - 14.55) / 3.68;
        // Dramatic slow-mo dip in mid-air (covering frame 910 & cover 17.707s) while keeping continuity at edges
        const edgeIn = Math.exp(-u * 13.5);
        const edgeOut = Math.exp(-(1 - u) * 11.0);
        rawRates[i] = 0.135 + 0.865 * edgeIn + 0.56 * edgeOut;
      } else {
        rawRates[i] = 1.0;
      }
    }

    // Normalize slow-mo window integral so airborne physical time = 0.8400s exactly
    let rawJumpSim = 0;
    const jStart = Math.round(14.55 * CINEMATIC_FPS);
    const jEnd = Math.round(18.23 * CINEMATIC_FPS);
    for (let i = jStart; i < jEnd; i++) {
      rawJumpSim += 0.5 * (rawRates[i] + rawRates[i + 1]) * dtFilm;
    }
    const normFactor = 0.84 / rawJumpSim;
    for (let i = jStart; i <= jEnd; i++) {
      rawRates[i] *= normFactor;
    }

    const simTimes = new Float64Array(N + 1);
    simTimes[0] = 0;
    for (let i = 1; i <= N; i++) {
      simTimes[i] = simTimes[i - 1] + 0.5 * (rawRates[i - 1] + rawRates[i]) * dtFilm;
    }

    // Step 2: Author speed profile vs simulation time so every station milestone hits cleanly
    const evalTargetSpeedMps = (filmT) => {
      if (filmT <= 2.28) {
        // Shot 1: 135 -> 222 km/h
        const u = filmT / 2.28;
        return lerp(37.5, 61.67, smoothstep(0, 1, u));
      }
      if (filmT <= 5.52) {
        // Shot 2: 222 -> 236 -> feather under shear -> 224 km/h
        const u = (filmT - 2.28) / (5.52 - 2.28);
        return 61.67 + Math.sin(u * Math.PI) * 3.8 + u * 0.6;
      }
      if (filmT <= 9.54) {
        // Shot 3: 224 -> 252 km/h past Skywalk (547m)
        const u = (filmT - 5.52) / (9.54 - 5.52);
        return lerp(62.27, 70.0, smoothstep(0, 1, u));
      }
      if (filmT <= 14.55) {
        // Shot 4: S-bend scrub slightly around 666m water main then floor up ramp to 285 km/h (79.17 m/s)
        const u = (filmT - 9.54) / (14.55 - 9.54);
        const dip = -11.5 * Math.exp(-Math.pow((u - 0.34) / 0.24, 2));
        const rampCharge = lerp(66.0, 79.17, Math.pow(u, 1.35));
        return rampCharge + dip;
      }
      if (filmT <= 18.23) {
        // Shot 5: Airborne horizontal speed (~78.96 m/s across 66.33m in 0.84s)
        return (STATIONS.FAR_DECK_START - STATIONS.RAMP_END) / 0.84;
      }
      if (filmT <= 21.65) {
        // Shot 6: Touchdown scrub + brief corrective brake then hard exit acceleration
        const u = (filmT - 18.23) / (21.65 - 18.23);
        const landingDip = -14.5 * Math.exp(-Math.pow((u - 0.16) / 0.16, 2));
        return lerp(72.0, 71.5, u) + landingDip;
      }
      // Shot 7: Climb to Bay Tunnel crossing safe line (1430m) at 24.81s, receding inside tunnel
      const u = (filmT - 21.65) / (26.0 - 21.65);
      return lerp(71.5, 79.0, smoothstep(0, 0.72, u));
    };

    // Integrate distance per segment and scale gently per chapter so exact station milestones land on frame!
    const rawSpeeds = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      rawSpeeds[i] = evalTargetSpeedMps(i * dtFilm);
    }

    const integrateSegment = (i0, i1, targetDeltaS) => {
      let sSum = 0;
      for (let i = i0; i < i1; i++) {
        const dSim = simTimes[i + 1] - simTimes[i];
        sSum += 0.5 * (rawSpeeds[i] + rawSpeeds[i + 1]) * dSim;
      }
      const scale = targetDeltaS / (sSum || 1);
      for (let i = i0; i < i1; i++) {
        rawSpeeds[i] *= scale;
      }
      if (i1 === N) rawSpeeds[N] *= scale;
    };

    const idxShot1End = Math.round(2.28 * CINEMATIC_FPS);
    const idxShot3End = Math.round(9.54 * CINEMATIC_FPS);
    const idxJumpStart = Math.round(14.55 * CINEMATIC_FPS);
    const idxJumpEnd = Math.round(18.23 * CINEMATIC_FPS);
    const idxSafeLine = Math.floor(SAFE_LINE_TIME * CINEMATIC_FPS);
    const fracSafe = SAFE_LINE_TIME * CINEMATIC_FPS - idxSafeLine;

    // Calibrate key milestone stations to exact prompt locations:
    // Start s=0 -> 14.55s at RAMP_END (896.99m) -> 18.23s at FAR_DECK_START (963.32m) -> 24.81s at SAFE_LINE (1430m)
    integrateSegment(0, idxShot1End, 113.05);
    integrateSegment(idxShot1End, idxShot3End, 468.95); // Shot 2+3 reaches 582m (passes Skywalk 547m cleanly inside Shot 3!)
    integrateSegment(idxShot3End, idxJumpStart, STATIONS.RAMP_END - 582.0);
    integrateSegment(idxJumpStart, idxJumpEnd, STATIONS.FAR_DECK_START - STATIONS.RAMP_END);
    integrateSegment(idxJumpEnd, idxSafeLine + 1, (STATIONS.SAFE_LINE - STATIONS.FAR_DECK_START) + (1 - fracSafe) * 1.28);
    // Keep last segment continuous speed
    const safeSpeed = rawSpeeds[idxSafeLine];
    for (let i = idxSafeLine + 1; i <= N; i++) {
      rawSpeeds[i] = lerp(safeSpeed, safeSpeed * 0.96, (i - idxSafeLine) / Math.max(1, N - idxSafeLine));
    }

    const stations = new Float64Array(N + 1);
    stations[0] = 0;
    for (let i = 1; i <= N; i++) {
      const dSim = simTimes[i] - simTimes[i - 1];
      stations[i] = stations[i - 1] + 0.5 * (rawSpeeds[i - 1] + rawSpeeds[i]) * dSim;
    }

    // Lateral escape offset relative to road center:
    // Shot 1: right lane (+3.2m)
    // Shot 2: dodges early shear crack (+3.2 -> -2.0 -> +1.8)
    // Shot 3: threads Skywalk opening (+1.8 -> +2.8 -> -0.6)
    // Shot 4: steers onto inner surviving escape line (-3.8m) past water main (666m) & collapsed outer slabs, then centers up launch ramp (-1.2m)
    // Shot 5: flies straight along launch alignment (-1.2m)
    // Shot 6: touches down on far deck, brief corrective weave, settles into waterfront lane (+2.2m)
    // Shot 7: sweeps smoothly into Bay Tunnel center (+0.6m)
    const evalLateral = (t) => {
      if (t <= 2.28) return 3.2;
      if (t <= 5.52) {
        const u = (t - 2.28) / 3.24;
        return 3.2 - Math.sin(u * Math.PI * 1.15) * 4.6 + smoothstep(0.6, 1.0, u) * 1.2;
      }
      if (t <= 9.54) {
        const u = (t - 5.52) / 4.02;
        return lerp(1.6, -1.8, smoothstep(0.25, 0.95, u)) + Math.sin(u * Math.PI) * 2.1;
      }
      if (t <= 14.55) {
        const u = (t - 9.54) / 5.01;
        return lerp(-1.8, -3.6, smoothstep(0.05, 0.45, u)) + smoothstep(0.55, 0.96, u) * 2.4;
      }
      if (t <= 18.23) {
        return -1.2;
      }
      if (t <= 21.65) {
        const u = (t - 18.23) / 3.42;
        const recovery = Math.sin(u * Math.PI * 2.0) * Math.exp(-u * 3.5) * 1.3;
        return lerp(-1.2, 2.2, smoothstep(0.15, 0.92, u)) + recovery;
      }
      const u = (t - 21.65) / 4.35;
      return lerp(2.2, 0.4, smoothstep(0.0, 0.7, u));
    };

    const yLaunch = this.road.evalGradeY(STATIONS.RAMP_END);
    const yLand = this.road.evalGradeY(STATIONS.FAR_DECK_START);
    const tAir = 0.84;
    const g = 9.81;
    const vy0 = (yLand - yLaunch + 0.5 * g * tAir * tAir) / tAir;
    const simJumpStart = simTimes[idxJumpStart];

    const frames = [];
    for (let i = 0; i <= N; i++) {
      const filmTime = i * dtFilm;
      const simTime = simTimes[i];
      const simRate = rawRates[i];
      const s = stations[i];
      const sp = this.road.sampleAtStation(s);
      const lat = evalLateral(filmTime);

      const x = sp.x + sp.rx * lat;
      const z = sp.z + sp.rz * lat;
      let y = sp.y;
      let pitch = sp.pitch;
      let airborne = false;

      if (filmTime > 14.55 && filmTime < 18.23) {
        airborne = true;
        const tau = clamp(simTime - simJumpStart, 0, tAir);
        y = yLaunch + vy0 * tau - 0.5 * g * tau * tau;
        // Natural pitch transition from launch angle (+0.053 rad) settling nose-down (-0.024 rad)
        const airU = tau / tAir;
        pitch = lerp(0.053, -0.024, smoothstep(0.05, 0.95, airU));
      }

      // Compute yaw from path tangent + lateral velocity
      const latNext = evalLateral(Math.min(CINEMATIC_DURATION, filmTime + dtFilm));
      const dLatDt = (latNext - lat) / (dtFilm * Math.max(0.15, simRate));
      const speedMps = rawSpeeds[i];
      const slipAngle = airborne ? 0 : Math.atan2(dLatDt, Math.max(12, speedMps));
      const yaw = sp.yaw - slipAngle;

      // Steering, throttle, brake & suspension dynamics
      const prevLat = evalLateral(Math.max(0, filmTime - dtFilm));
      const dLatPrev = (lat - prevLat) / (dtFilm * Math.max(0.15, simRate));
      const steerRaw = airborne ? 0 : clamp(-(dLatDt - dLatPrev) * 0.45 - slipAngle * 1.4, -0.42, 0.42);

      const prevSpd = i > 0 ? rawSpeeds[i - 1] : speedMps;
      const accel = (speedMps - prevSpd) / Math.max(1e-4, i > 0 ? simTime - simTimes[i - 1] : dtFilm);
      const brake = (!airborne && (accel < -2.2 || (filmTime > 18.35 && filmTime < 18.88)))
        ? clamp((-accel) / 14 + (filmTime > 18.35 && filmTime < 18.88 ? 0.55 : 0), 0, 1)
        : 0;
      const throttle = airborne ? 0.15 : (brake > 0.1 ? 0 : clamp(0.45 + accel / 10, 0.25, 1.0));

      // Suspension travel (positive = droop/extended, negative = compressed)
      let heave = clamp(-accel * 0.0022, -0.035, 0.035);
      let pitchSusp = clamp(-accel * 0.0038, -0.032, 0.028);
      if (airborne) {
        const airU = clamp((simTime - simJumpStart) / tAir, 0, 1);
        const ext = Math.sin(Math.min(1, airU * 2.2) * Math.PI * 0.5) * 0.088;
        heave = ext;
        pitchSusp = 0;
      } else if (filmTime >= 18.23 && filmTime < 19.15) {
        // Touchdown compression + single controlled rebound
        const lU = (filmTime - 18.23) / 0.92;
        const compress = -0.105 * Math.exp(-lU * 4.2) * Math.cos(lU * Math.PI * 1.85);
        heave += compress;
        pitchSusp += -0.028 * Math.exp(-lU * 5.0) * Math.sin(lU * Math.PI * 1.5);
      }

      const roll = airborne ? 0 : clamp(-steerRaw * speedMps * 0.0024, -0.065, 0.065);
      const bodyPitch = pitch + pitchSusp;

      const suspTravel = {
        fl: clamp(heave - roll * 0.65 + pitchSusp * 0.9, -0.11, 0.095),
        fr: clamp(heave + roll * 0.65 + pitchSusp * 0.9, -0.11, 0.095),
        rl: clamp(heave - roll * 0.65 - pitchSusp * 0.9, -0.11, 0.095),
        rr: clamp(heave + roll * 0.65 - pitchSusp * 0.9, -0.11, 0.095)
      };

      const { gear, rpm } = computeGearAndRpm(speedMps, airborne, throttle);
      const shot = this.getShotForTime(filmTime);

      frames.push({
        frame: i,
        filmTime,
        simTime,
        simRate,
        station: s,
        x,
        y: y + (airborne ? 0 : heave * 0.35),
        z,
        yaw,
        pitch: bodyPitch,
        roll,
        speedMps,
        speedKmh: speedMps * 3.6,
        gear,
        rpm,
        shotId: shot.id,
        shotName: shot.name,
        steerAngle: steerRaw,
        ackermann: computeAckermannAngles(steerRaw),
        throttle,
        brake,
        airborne,
        suspTravel,
        wheelRot: { fl: 0, fr: 0, rl: 0, rr: 0 }
      });
    }

    this._accumulateWheelRotations(frames);
    this.frames = frames;
  }

  _accumulateWheelRotations(frames) {
    if (frames.length === 0) return;
    const keys = ['fl', 'fr', 'rl', 'rr'];
    const dist = { fl: 0, fr: 0, rl: 0, rr: 0 };
    const wheelAirOmega = { fl: 0, fr: 0, rl: 0, rr: 0 };

    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (i > 0) {
        const prev = frames[i - 1];
        const dSim = Math.max(0, f.simTime - prev.simTime);
        const dx = f.x - prev.x;
        const dz = f.z - prev.z;
        const fwdX = -Math.sin(f.yaw);
        const fwdZ = -Math.cos(f.yaw);
        const signedTravel = dx * fwdX + dz * fwdZ;
        const dYaw = f.yaw - prev.yaw;
        const yawRate = dSim > 1e-6 ? dYaw / dSim : 0;

        for (const k of keys) {
          const w = VEHICLE_SPECS.wheels[k];
          // Per-wheel local forward velocity: v_center - yawRate * w.x (right=+X, fwd=-Z)
          const cornerStep = signedTravel + yawRate * w.x * dSim;
          if (f.airborne) {
            if (!prev.airborne) {
              wheelAirOmega[k] = (cornerStep / Math.max(1e-5, dSim)) / w.radius;
            } else {
              // Rear driven wheels stay lively, fronts coast smoothly
              wheelAirOmega[k] *= w.front ? (1 - dSim * 0.25) : (1 + dSim * 0.08);
            }
            dist[k] += wheelAirOmega[k] * w.radius * dSim;
          } else {
            dist[k] += cornerStep;
          }
        }
      }

      f.wheelRot = {
        fl: -dist.fl / VEHICLE_SPECS.wheels.fl.radius,
        fr: -dist.fr / VEHICLE_SPECS.wheels.fr.radius,
        rl: -dist.rl / VEHICLE_SPECS.wheels.rl.radius,
        rr: -dist.rr / VEHICLE_SPECS.wheels.rr.radius
      };
    }
  }

  getShotForTime(t) {
    for (let i = 0; i < SHOT_DEFS.length; i++) {
      const s = SHOT_DEFS[i];
      if (t < s.end || i === SHOT_DEFS.length - 1) return s;
    }
    return SHOT_DEFS[0];
  }

  sampleAtTime(filmTime) {
    const t = clamp(filmTime, 0, this.duration);
    const exactIdx = t * this.fps;
    const i0 = clamp(Math.floor(exactIdx), 0, this.frames.length - 2);
    const i1 = i0 + 1;
    const alpha = clamp(exactIdx - i0, 0, 1);

    const a = this.frames[i0];
    const b = this.frames[i1];

    const lerpAngle = (angA, angB, u) => {
      let diff = ((angB - angA + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      return angA + diff * u;
    };

    const steerAngle = lerp(a.steerAngle, b.steerAngle, alpha);
    const speedMps = lerp(a.speedMps, b.speedMps, alpha);

    return {
      frame: Math.round(exactIdx),
      filmTime: t,
      simTime: lerp(a.simTime, b.simTime, alpha),
      simRate: lerp(a.simRate, b.simRate, alpha),
      station: lerp(a.station, b.station, alpha),
      x: lerp(a.x, b.x, alpha),
      y: lerp(a.y, b.y, alpha),
      z: lerp(a.z, b.z, alpha),
      yaw: lerpAngle(a.yaw, b.yaw, alpha),
      pitch: lerp(a.pitch, b.pitch, alpha),
      roll: lerp(a.roll, b.roll, alpha),
      speedMps,
      speedKmh: speedMps * 3.6,
      gear: alpha < 0.5 ? a.gear : b.gear,
      rpm: Math.round(lerp(a.rpm, b.rpm, alpha)),
      shotId: a.shotId,
      shotName: a.shotName,
      steerAngle,
      ackermann: computeAckermannAngles(steerAngle),
      throttle: lerp(a.throttle, b.throttle, alpha),
      brake: lerp(a.brake, b.brake, alpha),
      airborne: a.airborne || b.airborne,
      suspTravel: {
        fl: lerp(a.suspTravel.fl, b.suspTravel.fl, alpha),
        fr: lerp(a.suspTravel.fr, b.suspTravel.fr, alpha),
        rl: lerp(a.suspTravel.rl, b.suspTravel.rl, alpha),
        rr: lerp(a.suspTravel.rr, b.suspTravel.rr, alpha)
      },
      wheelRot: {
        fl: lerp(a.wheelRot.fl, b.wheelRot.fl, alpha),
        fr: lerp(a.wheelRot.fr, b.wheelRot.fr, alpha),
        rl: lerp(a.wheelRot.rl, b.wheelRot.rl, alpha),
        rr: lerp(a.wheelRot.rr, b.wheelRot.rr, alpha)
      }
    };
  }

  sampleAtFrame(frameIdx) {
    const idx = clamp(Math.round(frameIdx), 0, this.frames.length - 1);
    return this.frames[idx];
  }
}
