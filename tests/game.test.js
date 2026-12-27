import { describe, expect, it } from 'vitest';
import {
  CINEMATIC_DURATION,
  CINEMATIC_FPS,
  CINEMATIC_TOTAL_FRAMES,
  SAFE_LINE_TIME,
  SIGNATURE_COVER_TIME,
  STATIONS,
  TOWERS,
  VEHICLE_SPECS
} from '../src/game/constants.js';
import { CinematicTimeline, computeAckermannAngles } from '../src/game/CinematicTimeline.js';
import { VehiclePhysics } from '../src/game/VehiclePhysics.js';

// Lightweight Road stub compatible with RoadSystem math for headless unit tests
import { RoadSystem } from '../src/game/RoadSystem.js';

function makeDummyTextures() {
  const dummy = { dispose() {} };
  return {
    asphaltAlbedo: dummy,
    asphaltRoughness: dummy,
    carbon: dummy
  };
}

describe('World & Road Specifications', () => {
  const road = new RoadSystem(makeDummyTextures());

  it('has exact ramp rise +2.65m over final 80.46m ending at 896.99m', () => {
    const startY = road.evalGradeY(STATIONS.RAMP_START);
    const endY = road.evalGradeY(STATIONS.RAMP_END);
    expect(STATIONS.RAMP_END - STATIONS.RAMP_START).toBeCloseTo(80.46, 2);
    expect(endY - startY).toBeCloseTo(2.65, 2);
  });

  it('has launch breach gap from 896.99m to 963.32m and >= 250m road beyond safe line', () => {
    expect(road.getRoadSupport(930, 0).solid).toBe(false);
    expect(road.getRoadSupport(STATIONS.FAR_DECK_START + 2, 0).solid).toBe(true);
    expect(STATIONS.ROAD_END - STATIONS.SAFE_LINE).toBeGreaterThanOrEqual(250);
  });

  it('positions left and right waterfront towers clear of the road alignment', () => {
    const sp = road.sampleAtStation(885);
    expect(TOWERS.LEFT.x).toBeGreaterThan(sp.x + 12);
    expect(TOWERS.RIGHT.x).toBeLessThan(sp.x - 12);
    expect(TOWERS.LEFT).toEqual({ x: 21.3, y: 16.5, z: -885 });
    expect(TOWERS.RIGHT).toEqual({ x: -48.0, y: 16.5, z: -886 });
  });
});

describe('Vehicle Dimensions & Ackermann Steering', () => {
  it('matches exact 4.76m length and 2.634m wheelbase', () => {
    expect(VEHICLE_SPECS.length).toBe(4.76);
    expect(VEHICLE_SPECS.wheels.rl.z - VEHICLE_SPECS.wheels.fl.z).toBeCloseTo(2.634, 3);
  });

  it('produces sharper inside front angle than outside front angle (Ackermann)', () => {
    const leftTurn = computeAckermannAngles(0.28);
    expect(leftTurn.left).toBeGreaterThan(leftTurn.right);
    expect(leftTurn.left).toBeGreaterThan(0);

    const rightTurn = computeAckermannAngles(-0.28);
    expect(Math.abs(rightTurn.right)).toBeGreaterThan(Math.abs(rightTurn.left));
    expect(rightTurn.right).toBeLessThan(0);
  });
});

describe('26-Second Deterministic Cinematic Timeline', () => {
  const road = new RoadSystem(makeDummyTextures());
  const timeline = new CinematicTimeline(road, null);

  it('covers exactly 26.00 seconds and 1560 frames at 60fps', () => {
    expect(CINEMATIC_DURATION).toBe(26.0);
    expect(CINEMATIC_FPS).toBe(60);
    expect(CINEMATIC_TOTAL_FRAMES).toBe(1560);
    expect(timeline.frames.length).toBe(1561);
    expect(timeline.source).toBe('procedural-authored');
  });

  it('hits exact jump launch (14.55s @ 896.99m), 0.84s airborne slow-mo, landing (18.23s @ 963.32m), and safe line (24.81s @ 1430m)', () => {
    const launch = timeline.sampleAtTime(14.55);
    const land = timeline.sampleAtTime(18.23);
    const cover = timeline.sampleAtTime(SIGNATURE_COVER_TIME);
    const safe = timeline.sampleAtTime(SAFE_LINE_TIME);

    expect(launch.station).toBeCloseTo(STATIONS.RAMP_END, 0);
    expect(launch.speedKmh).toBeGreaterThan(260);
    expect(land.station).toBeCloseTo(STATIONS.FAR_DECK_START, 0);
    expect(land.simTime - launch.simTime).toBeCloseTo(0.84, 2);
    expect(cover.airborne).toBe(true);
    expect(safe.station).toBeCloseTo(STATIONS.SAFE_LINE, 0);
  });

  it('integrates unwrapped monotonic wheel rotations across seeking and airborne flight', () => {
    const a = timeline.sampleAtTime(5.0);
    const b = timeline.sampleAtTime(16.0); // mid-jump
    const c = timeline.sampleAtTime(17.707);
    const d = timeline.sampleAtTime(25.0);

    // Forward travel moves negative rotation around +X
    expect(b.wheelRot.fl).toBeLessThan(a.wheelRot.fl);
    expect(c.wheelRot.fl).toBeLessThan(b.wheelRot.fl);
    expect(d.wheelRot.rl).toBeLessThan(c.wheelRot.rl);

    // Seeking backwards is 100% deterministic
    expect(timeline.sampleAtTime(5.0).wheelRot.fl).toBeCloseTo(a.wheelRot.fl, 6);
  });
});

describe('Manual Drive Physics', () => {
  const road = new RoadSystem(makeDummyTextures());

  it('accelerates, steers left/right, brakes, reverses, and recovers cleanly', () => {
    const phys = new VehiclePhysics(road);
    for (let i = 0; i < 150; i++) {
      phys.step({ throttle: 1, brake: 0, steer: 0, handbrake: false }, 1 / 60);
    }
    expect(phys.state.speedKmh).toBeGreaterThan(100);
    expect(phys.state.station).toBeGreaterThan(45);
    expect(phys.state.wheelRot.rl).toBeLessThan(0);

    // Steer left and verify Ackermann inside > outside
    for (let i = 0; i < 15; i++) {
      phys.step({ throttle: 0.6, brake: 0, steer: 0.5, handbrake: false }, 1 / 60);
    }
    expect(phys.state.ackermann.left).toBeGreaterThan(phys.state.ackermann.right);
    expect(phys.state.yaw).toBeGreaterThan(0);

    // Steer right, brake to stop, and verify reverse gear engages
    const speedBeforeBrake = phys.state.speedKmh;
    for (let i = 0; i < 180; i++) {
      phys.step({ throttle: 0, brake: 1, steer: -0.5, handbrake: false }, 1 / 60);
    }
    expect(phys.state.ackermann.right).toBeLessThan(phys.state.ackermann.left);
    expect(phys.state.speedKmh).toBeLessThan(speedBeforeBrake);
    expect(phys.state.gear).toBe('R');
  });
});
