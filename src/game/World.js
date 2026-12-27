import * as THREE from 'three';
import { STATIONS } from './constants.js';
import { mulberry32 } from './ProceduralTextures.js';
import { RoadSystem } from './RoadSystem.js';
import { BuildingSystem } from './BuildingSystem.js';
import { CableCar } from './CableCar.js';
import { WaterSystem } from './WaterSystem.js';
import { FireSystem } from './FireSystem.js';
import { ParticleSystem } from './ParticleSystem.js';
import { WeatherSystem } from './WeatherSystem.js';
import { DestructionSystem } from './DestructionSystem.js';

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

export class World {
  constructor(renderer, textures, assets) {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x2a3542, 0.00145);

    this.sunDir = new THREE.Vector3(-0.68, 0.24, -0.69).normalize();

    // Lighting: warm golden late sunlight breaking beneath dark blue-grey storm clouds
    this.hemiLight = new THREE.HemisphereLight(0x7c97b8, 0x262930, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffcb84, 3.1);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(110);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.035;
    const sc = this.sunLight.shadow.camera;
    sc.near = 10;
    sc.far = 260;
    sc.left = -65;
    sc.right = 65;
    sc.top = 65;
    sc.bottom = -65;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.weather = new WeatherSystem(this.sunDir);
    this.scene.add(this.weather.group);

    this.envTexture = this.weather.bakeEnvironment(renderer);
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.95;

    this.road = new RoadSystem(textures);
    this.scene.add(this.road.group);

    this.buildings = new BuildingSystem(this.road, textures);
    this.scene.add(this.buildings.group);

    this.cableCar = new CableCar(this.road, assets?.models?.cableCar || null);
    this.scene.add(this.cableCar.group);

    this.water = new WaterSystem(this.road, this.sunDir);
    this.scene.add(this.water.group);

    this.fire = new FireSystem();
    this.scene.add(this.fire.group);

    this.particles = new ParticleSystem(textures);
    this.scene.add(this.particles.group);

    this.destruction = new DestructionSystem(
      this.road,
      this.particles,
      assets?.models?.skywalk || null
    );
    this.scene.add(this.destruction.group);

    this.rng = mulberry32(777);
  }

  getIntensityProfile(simTime, carState) {
    // Quake wave ramps up at 2.28s, peaks through Shot 3 & 4 & 5, tapers cleanly as car reaches Bay Tunnel
    const quakeRamp = clamp01((simTime - 2.15) / 1.4);
    const quakeFade = 1 - clamp01((simTime - 18.5) / 4.2);
    const quakeIntensity = quakeRamp * quakeFade;

    // Water main at station 666 erupts right before Shot 4 (simTime >= 9.0s) or when driving past station 580
    const waterBurst = Math.max(
      clamp01((simTime - 8.6) / 1.2),
      clamp01(((carState.station || 0) - 560) / 80)
    );

    // Fire intensities on Left [21.3, 16.5, -885] and Right [-48, 16.5, -886] waterfront towers
    const fireLeft = Math.max(
      clamp01((simTime - 13.8) / 1.15),
      clamp01(((carState.station || 0) - 790) / 70)
    );
    const fireRight = Math.max(
      clamp01((simTime - 14.4) / 1.2),
      clamp01(((carState.station || 0) - 825) / 70)
    );

    return { quakeIntensity, waterBurst, fireLeft, fireRight };
  }

  update(filmTime, simTime, dSim, carState) {
    const { quakeIntensity, waterBurst, fireLeft, fireRight } = this.getIntensityProfile(simTime, carState);

    // Keep shadow frustum anchored tightly around car so shadows remain razor sharp everywhere!
    this.sunLight.position.set(
      carState.x + this.sunDir.x * 110,
      carState.y + this.sunDir.y * 110,
      carState.z + this.sunDir.z * 110
    );
    this.sunLight.target.position.set(carState.x, carState.y, carState.z - 12);
    this.sunLight.target.updateMatrixWorld();

    this.weather.update(simTime, carState);
    this.road.update(filmTime, quakeIntensity, waterBurst);
    this.buildings.update(filmTime, simTime, quakeIntensity);
    this.cableCar.update(simTime);
    this.water.update(simTime, waterBurst);
    this.fire.update(simTime, fireLeft, fireRight);
    this.destruction.update(simTime, filmTime, quakeIntensity);

    if (dSim > 0) {
      this.particles.emitTyreSpray(carState, dSim, this.rng);
      if (carState.justLanded) {
        this.particles.emitSparks(carState.x, carState.y + 0.15, carState.z, 16, 8, this.rng);
        this.particles.emitTyreSpray({ ...carState, speedMps: 65, airborne: false }, 0.05, this.rng);
      }
      this.particles.update(dSim);
    }

    return { quakeIntensity, waterBurst, fireLeft, fireRight };
  }

  // Deterministic particle pre-warm for instant seeking / signature cover frame / 4K frame export
  prewarmParticlesForTime(targetFilmTime, timeline) {
    this.particles.clear();
    this.destruction.lastBurstTime = -1;
    const step = 1 / 30;
    const startT = Math.max(0, targetFilmTime - 2.6);
    let prevSim = timeline.sampleAtTime(startT).simTime;
    for (let t = startT; t <= targetFilmTime; t += step) {
      const st = timeline.sampleAtTime(t);
      const dSim = Math.max(0.001, st.simTime - prevSim);
      prevSim = st.simTime;
      this.update(t, st.simTime, dSim, st);
    }
  }

  dispose() {
    this.envTexture?.dispose();
  }
}
