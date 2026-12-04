import assert from 'node:assert/strict';
import {
  normalizeRoomCode,
  validateRoomOptions,
  createRoomChannelTopic,
  shouldAcceptRemoteSnapshot,
  interpolateRemoteSnapshot,
} from '../src/features/multiplayer/MultiplayerProtocol.js';

assert.equal(normalizeRoomCode(' ab12cd '), 'AB12CD');
assert.equal(normalizeRoomCode('ABC-123'), '');
assert.deepEqual(validateRoomOptions({ name: 'Meadow', visibility: 'private', capacity: 8, worldId: 'meadow' }), {
  name: 'Meadow', visibility: 'private', capacity: 8, worldId: 'meadow',
});
assert.throws(() => validateRoomOptions({ name: 'x'.repeat(33) }));
assert.throws(() => validateRoomOptions({ capacity: 99 }));
assert.equal(createRoomChannelTopic('room-id-1'), 'bear-friend-world:room-id-1');
assert.equal(shouldAcceptRemoteSnapshot({ seq: 3 }, { seq: 2 }), false);
assert.equal(shouldAcceptRemoteSnapshot({ seq: 3 }, { seq: 3 }), false);
assert.equal(shouldAcceptRemoteSnapshot({ seq: 3 }, { seq: 4 }), true);

const state = {
  position: { x: 0, y: 0, z: 0 },
  rotation: 0,
  receivedAt: 1000,
  target: { x: 10, y: 2, z: -4 },
  targetRotation: Math.PI / 2,
  velocity: { x: 2, y: 0, z: 0 },
  seq: 4,
};
const next = interpolateRemoteSnapshot(state, 0.1);
assert.ok(next.position.x > 0 && next.position.x < 10);
assert.ok(next.position.y > 0 && next.position.y < 2);
assert.ok(next.position.z < 0 && next.position.z > -4);
assert.ok(next.rotation > 0 && next.rotation < Math.PI / 2);
console.log('Multiplayer protocol tests passed.');
