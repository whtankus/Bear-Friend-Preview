import assert from 'node:assert/strict';
import { GameLoop } from '../src/core/GameLoop.js';

// A tiny deterministic browser lifecycle harness for the fixed-step loop.
let now = 1000;
let raf = null;
let nextId = 1;
const listeners = new Map();
globalThis.performance = { now: () => now };
globalThis.requestAnimationFrame = (fn) => { raf = fn; return nextId++; };
globalThis.cancelAnimationFrame = () => { raf = null; };
globalThis.document = {
  hidden: false,
  addEventListener(type, fn) { listeners.set(type, fn); },
  removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
};
const frame = (ms) => { now += ms; const fn = raf; raf = null; if (fn) fn(now); };

let steps = 0, renders = 0;
const loop = new GameLoop({ step: () => steps++, frame: () => renders++ });
loop.start();
frame(16.667);
assert.equal(steps, 1, 'normal 60 Hz frame advances one fixed step');
assert.equal(renders, 1, 'normal frame renders once');

// Simulate a hidden tab with a long pause: no simulation or render should run.
document.hidden = true;
listeners.get('visibilitychange')();
assert.equal(raf, null, 'hidden tab cancels the scheduled frame');
frame(60_000);
assert.equal(steps, 1, 'hidden tab does not advance simulation');
assert.equal(renders, 1, 'hidden tab does not render');

// Returning to the page should resume from a fresh time baseline.
document.hidden = false;
listeners.get('visibilitychange')();
frame(16.667);
assert.equal(steps, 2, 'resume advances only one normal fixed step');
assert.equal(renders, 2, 'resume renders normally');

loop.dispose();
assert.equal(raf, null, 'dispose cancels animation frame');
assert.equal(listeners.has('visibilitychange'), false, 'dispose removes visibility listener');
assert.equal(loop.running, false, 'dispose stops the loop');
console.log('GameLoop visibility tests passed');
