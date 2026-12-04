const ROOM_CODE = /^[A-Z0-9]{6}$/;
const WORLDS = new Set(['meadow', 'living-room']);

export function normalizeRoomCode(value) {
  const code = String(value || '').trim().toUpperCase();
  return ROOM_CODE.test(code) ? code : '';
}

export function validateRoomOptions(options = {}) {
  const name = String(options.name || 'Bear Meadow').trim();
  const visibility = options.visibility === 'public' ? 'public' : 'private';
  const capacity = Number(options.capacity ?? 8);
  const worldId = String(options.worldId || 'meadow');
  if (!name || name.length > 32) throw new Error('Room name must be between 1 and 32 characters.');
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 16) throw new Error('Room capacity must be between 2 and 16 players.');
  if (!WORLDS.has(worldId)) throw new Error('Choose a supported world.');
  return { name, visibility, capacity, worldId };
}

export function createRoomChannelTopic(roomId) {
  if (typeof roomId !== 'string' || !roomId) throw new TypeError('A room ID is required.');
  return 'bear-friend-world:' + roomId;
}

export function shouldAcceptRemoteSnapshot(incoming, current) {
  return Number.isFinite(incoming?.seq)
    && (!Number.isFinite(current?.seq) || incoming.seq > current.seq);
}

export function interpolateRemoteSnapshot(state, alpha, maxAlpha = 1) {
  const t = Math.max(0, Math.min(maxAlpha, Number(alpha) || 0));
  const blend = (a, b) => a + (b - a) * t;
  let delta = (state.targetRotation - state.rotation + Math.PI) % (Math.PI * 2);
  if (delta < 0) delta += Math.PI * 2;
  delta -= Math.PI;
  return {
    ...state,
    position: {
      x: blend(state.position.x, state.target.x),
      y: blend(state.position.y, state.target.y),
      z: blend(state.position.z, state.target.z),
    },
    rotation: state.rotation + delta * t,
  };
}
