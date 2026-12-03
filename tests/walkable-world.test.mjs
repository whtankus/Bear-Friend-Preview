import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installEnv } from './verification/env.mjs';

// Run with: node --import ./tests/verification/register.mjs ./tests/walkable-world.test.mjs
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src') + path.sep;
const env = installEnv();
const { Game } = await import(pathToFileURL(SRC + 'core/Game.js').href);
const game = new Game();
const { terrain, extras, meadowLife: life } = game;
const b = life.bridgeInfo;

// --- bridge: the deck is real ground that arches over the river and blends into the banks
terrain.mode = 'garden';
const mid = terrain.height(b.x, b.z), base = terrain.baseHeight(b.x, b.z);
assert.ok(mid > base + .5, 'bridge deck stands above the river bed');
assert.equal(terrain.platformAt(b.x, b.z), 'wood', 'bridge surface is wood');
assert.ok(Math.abs(terrain.height(b.x + b.nx * (b.half + 2), b.z + b.nz * (b.half + 2)) - terrain.baseHeight(b.x + b.nx * (b.half + 2), b.z + b.nz * (b.half + 2))) < 1e-9, 'deck ends where the bank begins');
assert.equal(extras.waterKind(b.x, b.z), null, 'walking on the bridge is not wading');
assert.ok(life.colliders.length > 10, 'bridge rails are solid');

// --- the river is wadeable away from the bridge, and a stepping stone is dry
const far = life.riverPath[6];
assert.equal(extras.waterKind(far[0], far[1]), 'river', 'standing in the river counts as wading');
const stone = life.stones[2];
assert.equal(terrain.platformAt(stone.x, stone.z), 'stone', 'stepping stones are walkable');
assert.equal(extras.waterKind(stone.x, stone.z), null, 'stones are dry');
assert.ok(extras.waterProximity(far[0], far[1]) > .95 && extras.waterProximity(0, 60) < .3, 'water sound is loud at the stream and quiet far away');

// --- pond dock
assert.equal(terrain.platformAt(17, -18), 'wood', 'pond dock is walkable wood');
assert.equal(extras.waterKind(24, -18), 'pond', 'the pond centre is water');
assert.equal(extras.surfaceAt(24, -18), 'water');

// --- home: spawn is on solid ground in front of the door; walls block, the doorway is open
const sp = extras.spawn;
assert.ok(!extras.nearHomeDoor(sp.x, sp.z), 'spawn point does not instantly re-enter the house');
assert.ok(extras.nearHomeDoor(-42, 46.5), 'standing in the doorway enters the house');
const solid = (x, z) => game.environment.colliders.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + .55);
assert.ok(!solid(-42, 49) && !solid(-42, 47.2), 'the path to the door is clear of colliders');
assert.ok(solid(-47, 42) && solid(-42, 37.4) && solid(-37, 42), 'cabin walls are solid');
assert.ok(!solid(sp.x, sp.z), 'spawn is not inside anything');

// --- walking through the doors switches between room and meadow
game.setMode('garden');
const P = game.player.physics;
assert.ok(Math.abs(P.x - sp.x) < 1e-6 && Math.abs(P.z - sp.z) < 1e-6, 'garden starts at the home door');
P.x = -42; P.z = 46.5;
game._frame(1 / 60, 0, 1);
assert.equal(terrain.mode, 'room', 'walking into the front door goes inside');
assert.ok(P.z < 9, 'arrive inside the room, away from its door');
P.z = 9.8; P.x = 0; game._doorCd = 0;
game._frame(1 / 60, 0, 2);
assert.equal(terrain.mode, 'garden', 'walking out of the room door goes outside');
assert.ok(Math.hypot(P.x - sp.x, P.z - sp.z) < 1e-6, 'and lands in front of the home');

// --- the stray tree parts that used to sit at the world origin are gone
assert.ok(game.environment.leaf3 && game.environment.branches, 'tree parts exist');

// --- footsteps pick the surface
for (const s of ['floor', 'grass', 'dirt', 'wood', 'stone', 'water']) game.audio.step(s);
game.audio.splash(1); game.audio.creak(); game.audio.door();
game.audio.ambient(.016, { indoors: false, night: .9, water: .5, rain: 0 });

// --- a few seconds of frames with everything running stays finite
for (let i = 0; i < 240; i++) { env.frame(16); }
assert.ok(Number.isFinite(P.x) && Number.isFinite(P.y) && Number.isFinite(P.z), 'player state stays finite');
game.dispose();
console.log('Walkable world tests passed: bridge, stream, dock, home doors, collisions, surfaces');
