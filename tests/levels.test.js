import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS, pathLength } from "../src/levels.js";

test("contains six uniquely named experiments", () => {
  assert.equal(LEVELS.length, 6);
  assert.equal(new Set(LEVELS.map(x => x.name)).size, LEVELS.length);
});

test("each experiment has a valid route and a reaction finish", () => {
  for (const level of LEVELS) {
    assert.ok(level.path.length >= 3, level.name);
    assert.ok(pathLength(level.path) > level.length * .85, level.name);
    assert.ok(level.hazards.length >= 5, level.name);
    assert.ok(level.atoms.length >= 5, level.name);
    assert.ok(level.path.every(p => p.length === 2 && p.every(Number.isFinite)));
  }
});

test("all hazard types used by the renderer are supported", () => {
  const supported = new Set(["ice","slush","sand","ion","gate","heat","steam","gear","electric"]);
  for (const level of LEVELS) for (const hazard of level.hazards) {
    assert.ok(supported.has(hazard.type), level.name + ": " + hazard.type);
  }
});