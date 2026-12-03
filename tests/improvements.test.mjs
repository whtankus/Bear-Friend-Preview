import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installEnv } from './verification/env.mjs';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src') + path.sep;
const url = (p) => pathToFileURL(SRC + p).href;

const env = installEnv();
const { Game } = await import(url('core/Game.js'));
const { BEAR_ACCESSORIES, applyBearAccessory } = await import(url('characters/Bear.js'));
const { poseBear } = await import(url('characters/CharacterAnimation.js'));
const { sanitizeSave } = await import(url('systems/SaveManager.js'));

// 1. Save sanitization for new fields
const dirty = sanitizeSave({
  acc: -4, bond: 'nope', berries: 3.9,
  disc: { __proto__: 1, home: 1, bridge: 0 },
  mail: { __proto__: 1, today: 1 },
});
assert.equal(dirty.acc, 0);
assert.equal(dirty.bond, 0);
assert.equal(dirty.berries, 3);
assert.deepEqual(Object.keys(dirty.disc), ['home', 'bridge']);
assert.equal(dirty.disc.home, 1);
assert.equal(dirty.disc.bridge, 0);
assert.deepEqual(Object.keys(dirty.mail), ['today']);

const game = new Game();
const { playerBear, player, interaction, quests, extras, meadowLife, save, particles } = game;
const P = player.physics;

// 2. Bear accessories & sit pose
assert.equal(BEAR_ACCESSORIES.length, 6, 'six wardrobe slots (none + 5 accessories)');
applyBearAccessory(playerBear, 2);
assert.equal(playerBear.accessories[2].visible, true, 'selected accessory becomes visible');
assert.equal(playerBear.accessories[1].visible, false, 'other accessories remain hidden');
poseBear(playerBear, 1 / 60, 0, false, 0, 0, 2, { grounded: true, sit: true });
assert.equal(playerBear.animationState, 'sit', 'poseBear supports sitting state');

// 3. Indoor interactions: cocoa + cushion sitting + stand on move
game.setMode('room');
P.x = -4; P.z = 6;
game._frame(1 / 60, 0, 1);
assert.equal(interaction.activeTarget?.id, 'cocoa', 'detects cocoa mug indoors');
assert.equal(interaction.interact(), true, 'sips warm cocoa');
assert.ok(save.data.p.cocoa >= 1, 'tracks cocoa quest');
assert.ok(save.data.cp >= 2, 'grants care points for cocoa');

P.x = 6; P.z = 5;
game._frame(1 / 60, 0, 2);
assert.equal(interaction.activeTarget?.id, 'seat', 'detects cushions indoors');
interaction.interact();
assert.ok(interaction.sitting, 'player sits on cushions');
game.input.keys.KeyD = 1;
player.fixedUpdate(1 / 60);
game.input.keys.KeyD = 0;
assert.equal(interaction.sitting, null, 'moving stands the bear up from sitting');

// 4. Outdoor interactions: landmark discovery, mailbox, campfire, berry foraging, feeding Mochi & Deer
game.setMode('garden');
P.x = -42; P.z = 42;
game._frame(1 / 60, 0, 3);
assert.equal(save.data.disc.home, 1, 'discovers Bear Home landmark');

P.x = extras.mailboxPos.x; P.z = extras.mailboxPos.z;
game._frame(1 / 60, 0, 4);
assert.equal(interaction.activeTarget?.id, 'mail', 'detects Bear Home mailbox');
interaction.interact();
assert.ok(save.data.p.mail >= 1, 'tracks mail quest');

assert.ok(extras.berryBushes.length > 0, 'berry bushes are registered for foraging');
const bush = extras.berryBushes[0];
P.x = bush.x; P.z = bush.z;
game._frame(1 / 60, 0, 5);
assert.equal(interaction.activeTarget?.id, 'bush', 'detects berry bush when standing beside it');
assert.equal(interaction.interact(), true, 'forages berries from bush');
assert.equal(save.data.berries, 1, 'adds berry to basket');
assert.equal(extras.forageBush(bush, 5), false, 'cannot re-forage same bush immediately');

// Feed berry to the remaining white bunny companion.
const bp = game.bunny.group.position;
P.x = bp.x; P.z = bp.z;
game._frame(1 / 60, 0, 6);
assert.equal(interaction.activeTarget?.id, 'bunny', 'detects Bunny beside the player');
assert.equal(interaction.interact(), true, 'feeds berry to Bunny');
assert.equal(save.data.berries, 0, 'consumes berry when feeding');
assert.ok(save.data.bond >= 3, 'increases friendship bond with Bunny');

// Befriend deer
const deer = meadowLife.animals.find((a) => a.userData.kind === 'deer');
P.x = deer.position.x + 1.5; P.z = deer.position.z;
interaction.interact('animal');
meadowLife.befriend(deer);
assert.ok(deer.userData.friendlyT > 20, 'deer becomes friendly');

// Campfire clearing zone & particles
P.x = -18; P.z = 4;
assert.ok(extras.campfireProximity(P.x, P.z) > .9, 'campfire proximity peaks at clearing');
assert.ok(extras.zoneAt(P.x, P.z).includes('Campfire'), 'zoneAt identifies Campfire Clearing');
particles.burst(P.x, 1, P.z, 0xffd25a, 6);
particles.update(.05);
assert.ok(particles.particles.some((p) => p.mesh.visible), 'particles spawn and animate');

// Journal & Settings menus render without crashing
game.menus.open('journal');
assert.ok(env.els['sh-b'].innerHTML.includes('Companion Bond'), 'journal panel renders bond and landmarks');
game.menus.open('settings');
assert.ok(env.els['sh-b'].innerHTML.includes('Bear accessory'), 'settings panel renders wardrobe accessories');

game.dispose();
console.log('Improvements tests passed: accessories, sit pose, bunny feeding, interactions, berries, bond, landmarks, campfire, particles');
