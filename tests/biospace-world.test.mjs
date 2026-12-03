import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installEnv } from './verification/env.mjs';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src') + path.sep;
const env = installEnv();
const { Game } = await import(pathToFileURL(SRC + 'core/Game.js').href);

const game = new Game();
const { terrain, environment, meadowLife: life, extras, room } = game;

// 1. River channel & pond basins are genuinely carved below surrounding banks
terrain.mode = 'garden';
const riverMid = life.riverPath[20];
assert.ok(terrain.baseHeight(riverMid[0], riverMid[1]) < terrain.baseHeight(riverMid[0], riverMid[1] + 7),
  'riverbed is carved below the adjacent bank');
assert.ok(terrain.baseHeight(-39, 12) < terrain.baseHeight(-39, 19),
  'west woodland pond sits inside a carved terrain basin');
assert.ok(terrain.baseHeight(57, 39) < terrain.baseHeight(57, 46),
  'east woodland pond sits inside a carved terrain basin');
assert.ok(terrain.baseHeight(112, 0) > terrain.baseHeight(85, 0),
  'outer valley ridge rises beyond playable bounds');

// 2. Lush grass, trees, willows, horizon forest, and multi-lobed bushes
assert.ok(environment.meadowTufts && environment.meadowTufts.isInstancedMesh, 'dense meadow grass tufts created');
assert.ok(environment.treeRoots && environment.treeRoots.isInstancedMesh, 'tree root flares created');
assert.ok(extras.objects.some((o) => o.name === 'willow-fronds'), 'weeping willows created near water');
assert.ok(extras.objects.some((o) => o.name === 'rim-cones-1'), 'horizon perimeter forest ring created');
assert.ok(extras.objects.some((o) => o.name === 'meadow-bush-blossoms'), 'flowering bushes created');

// 3. Rich biospace insect species, pond frogs, and valley birds
const kinds = new Set(life.insects.map((i) => i.userData.kind));
assert.ok(kinds.has('dragonfly') && kinds.has('bee') && kinds.has('moth'),
  'insects include dragonflies, bees, and moths');
assert.ok(life.frogs.length >= 4, 'pond frogs are present');
assert.ok(life.birds.length >= 6, 'valley birds are present');
assert.ok(life.objects.some((o) => o.name === 'meadow-pond-inlet'), 'pond inlet stream connects to river');

// 4. Connected & matching house (interior LivingRoom + exterior Bear Home)
assert.ok(room.hearthFlames.length === 3, 'interior LivingRoom has glowing fireplace hearth');
assert.ok(room.swayTrees.length >= 10, 'connected 3D exterior trees visible outside LivingRoom windows');
assert.ok(room.group.children.some((c) => c.name === 'living-room-connected-exterior'),
  'LivingRoom includes connected 3D exterior yard and vista');
assert.ok(environment.details.cabin.children.length > 25,
  'exterior Bear Home cottage has matching windows, hearth, and open interior');

// 5. Indoor mode keeps clouds/stars visible for the connected window vista
game.setMode('room');
assert.equal(room.group.visible, true);
assert.equal(environment.stars.visible, true, 'stars remain visible outside room windows');
assert.ok(environment.clouds.every((c) => c.visible), 'clouds remain visible outside room windows');

for (let i = 0; i < 60; i++) env.frame(16);
game.dispose();
console.log('Biospace world tests passed: carved river/ponds, dense foliage, insects, frogs/birds, connected house');
