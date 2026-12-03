import assert from 'node:assert/strict';
import { MeadowLife } from '../src/world/MeadowLife.js';

// Drives the real duck-swimming logic with plain stand-in objects (no WebGL needed):
// whatever the player does, a duck must stay on the pond and out of the dock.
const life = Object.create(MeadowLife.prototype);
life.pond = { x: 24, z: -18, r: 6.3, y: 1.4 };
life.seed = 12345;
life.rippleHook = () => {};

const mk = (x, z, phase) => ({
  position: { x, y: 0, z }, rotation: { y: 0 },
  userData: { phase, speed: 0, friendlyT: 0, hopT: 0, wp: { x, z }, wpT: 0, pause: 0, ripT: 0, turn: 0,
    bodyRig: { rotation: { x: 0, z: 0 }, scale: { y: 1 } }, head: { rotation: { x: 0, z: 0 } }, eyes: [{ scale: { y: 1 } }],
    wings: [{ rotation: { z: 0 } }, { rotation: { z: 0 } }], tail: { rotation: { x: 0 } } },
});
const ducks = [mk(26.8, -16.1, 0), mk(22.7, -14.1, 1), mk(22.6, -22.6, 2)];

let maxR = 0, moved = 0, inDock = 0;
for (let step = 0; step < 20000; step++) {
  const tm = step / 60;
  // the player wanders everywhere: across the pond, the meadow and right next to the ducks
  const px = 24 + Math.cos(tm * .37) * 14, pz = -18 + Math.sin(tm * .53) * 11;
  for (const d of ducks) {
    if (step === 9000) d.userData.friendlyT = 30;          // befriend: they swim to the player
    const before = d.position.x;
    life._updateDuck(d, d.userData, 1 / 60, tm, px, pz, step % 600 < 120);
    maxR = Math.max(maxR, Math.hypot(d.position.x - 24, d.position.z + 18));
    if (d.position.x < 22.5 && Math.abs(d.position.z + 18) < 1.6) inDock++;   // the real dock: x 13.4-21.9, z within 1.35
    if (Math.abs(d.position.x - before) > 1e-4) moved++;
    assert.ok(Number.isFinite(d.position.x) && Number.isFinite(d.position.z), 'duck position stays finite');
    assert.ok(Math.abs(d.position.y - (1.4 - .3)) < .25, 'duck floats at the water surface');
  }
}
assert.ok(maxR <= 6.3 + 1e-6, `duck left the pond: ${maxR.toFixed(2)} > 6.3`);
assert.ok(moved > 1000, 'ducks actually swim around');
assert.equal(inDock, 0, 'ducks stay out of the dock');
console.log(`Duck pond test passed: max distance from pond centre ${maxR.toFixed(2)} (limit 6.3), ducks never on land or the dock`);
