import {
  normalizeRoomCode,
  validateRoomOptions,
  createRoomChannelTopic,
  shouldAcceptRemoteSnapshot,
  interpolateRemoteSnapshot,
} from './MultiplayerProtocol.js';

export class MultiplayerRoomService {
  constructor(online) {
    this.online = online;
  }

  _assertOnline() {
    if (!this.online?.user || !this.online?.client) throw new Error('Sign in to use multiplayer rooms.');
  }

  async create(options = {}) {
    this._assertOnline();
    const clean = validateRoomOptions(options);
    const { data, error } = await this.online.client.rpc('bear_create_room', {
      p_name: clean.name,
      p_visibility: clean.visibility,
      p_capacity: clean.capacity,
      p_world_id: clean.worldId,
    });
    if (error) throw error;
    if (!data?.id || !data?.room_code) throw new Error('The room service returned an invalid room.');
    await this.online._startWorld(data.id, 'host', data.owner_id);
    this.online.worldRoom = data;
    await this.online.game.chat?.openRoom?.();
    this.online._notify();
    return data;
  }

  async join(code) {
    this._assertOnline();
    const roomCode = normalizeRoomCode(code);
    if (!roomCode) throw new Error('Enter a valid six-character room code.');
    const { data, error } = await this.online.client.rpc('bear_join_room', { p_room_code: roomCode });
    if (error) throw error;
    if (!data?.id) throw new Error('The room service returned an invalid room.');
    const role = data.role === 'owner' ? 'host' : 'guest';
    await this.online._startWorld(data.id, role, data.owner_id);
    this.online.worldRoom = data;
    await this.online.game.chat?.openRoom?.();
    this.online._notify();
    return data;
  }

  async leave() {
    this._assertOnline();
    const { error } = await this.online.client.rpc('bear_leave_room');
    if (error) throw error;
    this.online.worldRoom = null;
    await this.online.leaveWorld(true);
    this.online._notify();
  }

  async kick(userId) {
    this._assertOnline();
    const { data, error } = await this.online.client.rpc('bear_kick_room_member', { p_user_id: userId });
    if (error) throw error;
    return !!data;
  }

  async listPublic() {
    this._assertOnline();
    const { data, error } = await this.online.client.rpc('bear_list_public_rooms');
    if (error) throw error;
    return data || [];
  }

  async members() {
    this._assertOnline();
    const { data, error } = await this.online.client.rpc('bear_list_room_members');
    if (error) throw error;
    return data || [];
  }

  channelTopic(roomId) {
    return createRoomChannelTopic(roomId);
  }
}

export { shouldAcceptRemoteSnapshot, interpolateRemoteSnapshot };
