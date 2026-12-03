import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installEnv } from '../verification/env.mjs';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src') + path.sep;
const url = (p) => pathToFileURL(SRC + p).href;

const env = installEnv();
const { Game } = await import(url('core/Game.js'));
const { LANDMARKS } = await import(url('systems/QuestManager.js'));

// Build an in-memory multi-client Supabase mock that relays presence & broadcast messages
// between two real Game instances so we can verify two-player sync and Hold Hands.
function createNetworkHub() {
  const channelsByName = new Map();
  const makeClient = (userId, username) => {
    const authListeners = [];
    const client = {
      auth: {
        onAuthStateChange(cb) { authListeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
        async getSession() { return { data: { session: { user: { id: userId } } }, error: null }; },
      },
      from(table) {
        const query = {
          _filters: [],
          select() { return query; },
          eq(k, v) { query._filters.push([k, v]); return query; },
          in() { return query; },
          or() { return query; },
          order() { return query; },
          limit() { return query; },
          async maybeSingle() {
            if (table === 'profiles') return { data: { id: userId, username, display_name: username }, error: null };
            return { data: null, error: null };
          },
          then(resolve) {
            resolve({ data: [], error: null });
          },
        };
        return query;
      },
      channel(name) {
        if (!channelsByName.has(name)) channelsByName.set(name, new Set());
        const peers = channelsByName.get(name);
        const handlers = [];
        let presenceData = null;
        const ch = {
          name,
          userId,
          _handlers: handlers,
          _presence: () => presenceData,
          on(type, filter, cb) {
            handlers.push({ type, filter, cb });
            return ch;
          },
          presenceState() {
            const out = {};
            for (const peer of peers) {
              const p = peer._presence();
              if (p) out[peer.userId] = [p];
            }
            return out;
          },
          async track(data) {
            presenceData = data;
            for (const peer of peers) {
              peer._handlers.filter((h) => h.type === 'presence' && h.filter.event === 'sync').forEach((h) => h.cb());
            }
          },
          async send({ type, event, payload }) {
            for (const peer of peers) {
              if (peer === ch) continue;
              peer._handlers
                .filter((h) => h.type === type && h.filter.event === event)
                .forEach((h) => h.cb({ payload }));
            }
          },
          subscribe(cb) {
            peers.add(ch);
            if (cb) cb('SUBSCRIBED');
            return ch;
          },
        };
        return ch;
      },
      async removeChannel(ch) {
        const peers = channelsByName.get(ch.name);
        if (peers) {
          peers.delete(ch);
          for (const peer of peers) {
            peer._handlers.filter((h) => h.type === 'presence' && h.filter.event === 'sync').forEach((h) => h.cb());
          }
        }
      },
    };
    return client;
  };
  return { makeClient };
}

const hub = createNetworkHub();
const gameA = new Game({ onlineClient: hub.makeClient('user-a', 'Mochi') });
const gameB = new Game({ onlineClient: hub.makeClient('user-b', 'Pip') });

await gameA.online.ready;
await gameB.online.ready;

// 1. World expansion verification
gameA.setMode('garden', { x: 0, z: 0, face: 0 });
gameB.setMode('garden', { x: 8, z: 8, face: 0 });
assert.equal(gameA.terrain.boundX, 148, 'expanded playable X bounds');
assert.equal(gameA.terrain.boundZ, 148, 'expanded playable Z bounds');
assert.ok(LANDMARKS.length >= 11, 'includes 4 new explorable landmarks');
assert.ok(gameA.extras.zoneAt(-92, -88).includes('Moonlit Fern Glade'));
assert.ok(gameA.extras.zoneAt(96, -86).includes('Starlight Shrine'));
assert.ok(gameA.extras.zoneAt(102, 72).includes('Lavender Lookout'));
assert.ok(gameA.extras.zoneAt(-108, 62).includes('Secret Willow Hollow'));

// 2. Effortless hosting & joining via presence
const roomId = await gameA.online.hostWorld();
assert.ok(roomId, 'hostWorld returns a room id');
assert.ok(gameB.online.onlineWorlds.has('user-a'), 'friend B sees host A in onlineWorlds');

await gameB.online.joinFriendWorld('user-a');
assert.equal(gameB.online.worldRoomId, roomId, 'guest B joined host A room');
assert.ok(gameA.online.remotePlayers.has('user-b'), 'host A sees guest B remote bear');
assert.ok(gameB.online.remotePlayers.has('user-a'), 'guest B sees host A remote bear');

// 3. Movement & animation sync
gameA.player.physics.vx = 4.2;
gameA.player.physics.vz = 0;
gameA.online.sendWorldStateNow();
for (let i = 0; i < 10; i++) {
  gameB.online.update(1 / 60, i * 0.016);
}
const remoteA = gameB.online.remotePlayers.get('user-a');
assert.equal(remoteA.animationState, 'walk', 'remote bear animates walking from synced velocity');

// Mode visibility: when A goes indoors, B in garden hides A's bear
gameA.setMode('room');
gameA.online.sendWorldStateNow();
gameB.online.update(1 / 60, 0.2);
assert.equal(remoteA.root.visible, false, 'remote bear hidden when in different mode');
gameA.setMode('garden', { x: 0, z: 0, face: 0 });
gameB.player.physics.resetTo(1.5, 0);
gameA.online.sendWorldStateNow();
gameB.online.sendWorldStateNow();
for (let i = 0; i < 15; i++) {
  gameA.online.update(1 / 60, 0.3 + i * 0.016);
  gameB.online.update(1 / 60, 0.3 + i * 0.016);
}
assert.equal(remoteA.root.visible, true, 'remote bear visible again in same mode');

// 4. Mutual-consent Hold Hands workflow
const reqOk = gameA.holdHands.request('user-b', 'Pip');
assert.equal(reqOk, true, 'Player A sends hold hands request');
assert.equal(gameA.holdHands.isHolding, false, 'not holding until Player B accepts');
assert.equal(gameB.holdHands.pendingIncoming?.from, 'user-a', 'Player B receives pending request');

const accOk = gameB.holdHands.acceptIncoming();
assert.equal(accOk, true, 'Player B accepts hold hands request');
assert.equal(gameA.holdHands.isHolding, true, 'Player A is now holding hands');
assert.equal(gameB.holdHands.isHolding, true, 'Player B is now holding hands');
assert.equal(gameA.holdHands.side, 'right', 'leader holds with right hand');
assert.equal(gameB.holdHands.side, 'left', 'follower holds with left hand');

// Leader walks & turns, follower follows side-by-side
gameA.player.physics.x = 12;
gameA.player.physics.z = -5;
gameA.player.physics.face = 0.7;
gameA.online.sendWorldStateNow();
for (let i = 0; i < 30; i++) {
  gameB.online.update(1 / 60, 1 + i * 0.016);
  gameB.holdHands.update(1 / 60);
}
const distBetween = Math.hypot(
  gameB.player.physics.x - gameA.player.physics.x,
  gameB.player.physics.z - gameA.player.physics.z,
);
assert.ok(distBetween < 1.6, `follower moves side-by-side with leader (dist=${distBetween.toFixed(2)})`);

// Release hands cleanly
gameB.holdHands.release('Let go of hands');
assert.equal(gameB.holdHands.isHolding, false, 'follower released hands');
assert.equal(gameA.holdHands.isHolding, false, 'leader also released hands');

// 5. Disconnect handling during hold hands
gameA.holdHands.request('user-b', 'Pip');
gameB.holdHands.acceptIncoming();
assert.equal(gameA.holdHands.isHolding, true);
await gameB.online.leaveWorld(false);
assert.equal(gameA.holdHands.isHolding, false, 'disconnecting cleanly releases hold hands');

gameA.dispose();
gameB.dispose();
console.log('Multiplayer, Hold Hands & World Expansion tests passed.');
