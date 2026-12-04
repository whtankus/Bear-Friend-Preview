import * as THREE from 'three';

export const QUICK_CHAT = [
  'Follow me!', 'Thank you!', "Let’s play!", 'Wait for me!', 'Hello, friend!', 'Great job!',
];

function functionError(error, data) {
  if (data?.error) return new Error(data.error);
  return new Error(error?.message || 'Chat is temporarily unavailable. Please try again.');
}

export class ChatSystem {
  constructor(game) {
    this.game = game;
    this.online = game.online;
    this.messages = [];
    this.roomMessages = [];
    this._roomMessageIds = new Set();
    this.activeFriend = null;
    this.muted = new Set();
    this.bubbles = new Map();
    this.lastTypingAt = 0;
    this.overlay = document.createElement('div');
    this.overlay.id = 'chat-bubbles';
    this.overlay.setAttribute?.('aria-hidden', 'true');
    document.body.appendChild(this.overlay);
    this.disposed = false;
  }

  async openRoom() {
    if (!this.online?.user || !this.online?.worldRoomId) {
      this.roomMessages = [];
      this._roomMessageIds.clear();
      return [];
    }
    const { data, error } = await this.online.client.rpc('bear_room_chat_history');
    if (error) throw error;
    const rows = (data || []).slice().reverse();
    this.roomMessages = rows.slice(-50).map((row) => ({
      id: row.id,
      sender_id: row.sender_id,
      username: row.username || 'Bear',
      message: String(row.message || '').slice(0, 240),
      created_at: row.created_at,
    }));
    this._roomMessageIds = new Set(this.roomMessages.map((row) => row.id));
    this.game.menus?.render();
    return this.roomMessages;
  }

  async sendRoom(text) {
    const message = String(text || '').trim();
    if (!this.online?.user || !this.online?.worldRoomId) throw new Error('Join a shared room before chatting.');
    if (!message || message.length > 240) throw new Error('Keep room messages between 1 and 240 characters.');
    const { data, error } = await this.online.client.rpc('bear_send_room_message', { p_message: message });
    if (error) throw error;
    this.receiveRoom({ record: data });
    this.game.menus?.render();
    return data;
  }

  receiveRoom(payload) {
    const row = payload?.record || payload?.new || payload;
    if (!row?.id || this._roomMessageIds.has(row.id)) return;
    const own = row.sender_id === this.online?.user?.id;
    const remote = this.online?.remotePlayers.get(row.sender_id);
    const item = {
      id: row.id,
      sender_id: row.sender_id,
      username: row.username || (own ? this.online?.profile?.username : remote?.remoteUsername) || 'Bear',
      message: String(row.message || '').slice(0, 240),
      created_at: row.created_at || new Date().toISOString(),
      me: own,
    };
    if (!item.message) return;
    this._roomMessageIds.add(item.id);
    this.roomMessages.push(item);
    if (this.roomMessages.length > 50) {
      const removed = this.roomMessages.shift();
      this._roomMessageIds.delete(removed.id);
    }
    if (!own) this.addBubble(row.sender_id, item.message);
    this.game.menus?.render();
  }

  isNear(friendId) {
    const bear = this.online.remotePlayers.get(friendId);
    if (!this.online.worldChannel || !bear || !this.online.user) return false;
    const dx = bear.root.position.x - this.game.player.ix;
    const dz = bear.root.position.z - this.game.player.iz;
    return Math.hypot(dx, dz) <= 18;
  }

  async _invoke(body) {
    const { data, error } = await this.online.client.functions.invoke('bear-chat', { body });
    if (error || data?.error) throw functionError(error, data);
    return data || {};
  }

  async open(friend) {
    if (!friend || !this.isNear(friend.id)) throw new Error('Your friend must be nearby in the same shared world to chat.');
    this.activeFriend = friend;
    this.messages = [];
    const data = await this._invoke({
      action: 'history',
      friend_id: friend.id,
      room_id: this.online.worldRoomId,
    });
    this.messages = (data.messages || []).slice(-30);
    return this.messages;
  }

  async send(text) {
    const friend = this.activeFriend;
    const message = String(text || '').trim();
    if (!friend) throw new Error('Open a friend chat first.');
    if (!this.isNear(friend.id)) throw new Error('Move closer to your friend before sending a message.');
    if (!message || message.length > 60) throw new Error('Keep messages between 1 and 60 characters.');
    const data = await this._invoke({
      action: 'send',
      friend_id: friend.id,
      room_id: this.online.worldRoomId,
      message,
    });
    const saved = data.message;
    this.messages.push(saved);
    this.messages = this.messages.slice(-30);
    this.addBubble(this.online.user.id, saved.message);
    this.game.menus?.render();
    return saved;
  }

  sendTyping() {
    const friend = this.activeFriend;
    if (!friend || !this.isNear(friend.id) || !this.online.worldChannel) return;
    const now = Date.now();
    if (now - this.lastTypingAt < 900) return;
    this.lastTypingAt = now;
    void this.online.worldChannel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { from: this.online.user.id, to: friend.id },
    });
  }

  receiveTyping(payload) {
    if (!payload || payload.to !== this.online.user?.id || payload.from === this.online.user?.id) return;
    if (this.muted.has(payload.from) || !this.online.remotePlayers.has(payload.from)) return;
    if (this.isNear(payload.from)) this.addBubble(payload.from, '🐾 typing…', 1.5);
  }

  receive(payload) {
    if (!payload || payload.to !== this.online.user?.id || payload.from === this.online.user?.id) return;
    if (this.muted.has(payload.from) || !this.online.remotePlayers.has(payload.from)) return;
    if (!this.isNear(payload.from)) return;
    const message = {
      id: payload.id,
      sender_id: payload.from,
      recipient_id: payload.to,
      message: String(payload.message || '').slice(0, 60),
      created_at: payload.created_at,
    };
    if (!message.message) return;
    if (this.activeFriend?.id === payload.from) {
      this.messages.push(message);
      this.messages = this.messages.slice(-30);
      this.game.menus?.render();
    }
    this.addBubble(payload.from, message.message);
  }

  addBubble(userId, text, duration = 6.5) {
    const old = this.bubbles.get(userId);
    if (old?.element) old.element.remove();
    const el = document.createElement('div');
    el.className = 'bear-chat-bubble';
    el.textContent = String(text).slice(0, 60);
    this.overlay.appendChild(el);
    this.bubbles.set(userId, { element: el, remaining: duration });
  }

  async block(friendId) {
    await this._invoke({ action: 'block', friend_id: friendId });
    this.muted.add(friendId);
    const bubble = this.bubbles.get(friendId);
    if (bubble) bubble.element.remove();
    this.bubbles.delete(friendId);
    this.activeFriend = null;
    this.messages = [];
  }

  async report(friendId, messageId) {
    await this._invoke({ action: 'report', friend_id: friendId, message_id: messageId });
  }

  toggleMute(friendId) {
    if (this.muted.has(friendId)) this.muted.delete(friendId);
    else this.muted.add(friendId);
    if (this.muted.has(friendId)) {
      const bubble = this.bubbles.get(friendId);
      if (bubble) bubble.element.remove();
      this.bubbles.delete(friendId);
    }
    return this.muted.has(friendId);
  }

  update(dt) {
    if (this.disposed) return;
    for (const [userId, bubble] of this.bubbles) {
      bubble.remaining -= dt;
      const bear = userId === this.online.user?.id
        ? this.game.playerBear
        : this.online.remotePlayers.get(userId);
      if (bubble.remaining <= 0 || !bear?.root || (userId !== this.online.user?.id && !this.isNear(userId))) {
        bubble.element.remove();
        this.bubbles.delete(userId);
        continue;
      }
      const point = new THREE.Vector3(0, 2.25, 0);
      bear.root.localToWorld(point);
      point.project(this.game.camera);
      const visible = point.z > -1 && point.z < 1 && point.x > -1.2 && point.x < 1.2 && point.y > -1.2 && point.y < 1.2;
      if (!visible) {
        bubble.element.style.display = 'none';
        continue;
      }
      bubble.element.style.display = 'block';
      bubble.element.style.left = ((point.x * .5 + .5) * innerWidth) + 'px';
      bubble.element.style.top = ((-point.y * .5 + .5) * innerHeight) + 'px';
    }
  }

  onWorldLeft() {
    this.activeFriend = null;
    this.messages = [];
    this.roomMessages = [];
    this._roomMessageIds.clear();
    for (const bubble of this.bubbles.values()) bubble.element.remove();
    this.bubbles.clear();
  }

  dispose() {
    this.disposed = true;
    for (const bubble of this.bubbles.values()) bubble.element.remove();
    this.bubbles.clear();
    this.overlay.remove();
    this.activeFriend = null;
  }
}
