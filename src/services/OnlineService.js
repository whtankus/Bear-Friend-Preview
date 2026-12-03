import * as THREE from 'three';
import { BEAR_COLORS, applyBearAccessory, applyBearColor } from '../characters/Bear.js';
import { poseBear, applyEmote, applyHoldHands } from '../characters/CharacterAnimation.js';

const SUPABASE_URL = 'https://cxnbpdhcahayjwbpbtaz.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KLRRzvV7K3s9d3QXJMLd-w_g5dpsB86';
const hex = (value) => Number.parseInt(String(value).replace('#', ''), 16);

export function createOnlineClient() {
  const createClient = globalThis.createBearFriendSupabaseClient;
  if (typeof createClient !== 'function') throw new Error('Online services could not load. Check your internet connection and reload.');
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
}

export class OnlineService {
  constructor(game, client) {
    this.game = game;
    this.enabled = !!client;
    if (!this.enabled) { this.client = null; this.ready = Promise.resolve(); return; }
    this.client = client;
    this.user = null;
    this.profile = null;
    this.friends = [];
    this.onlineIds = new Set();
    this.incoming = [];
    this.outgoing = [];
    this.invites = [];
    this.searchResults = [];
    this.relationshipIds = new Set();
    this.message = '';
    this.onChange = null;
    this.socialChannel = null;
    this.presenceChannel = null;
    this.onlineIds = new Set();
    this.onlineWorlds = new Map();
    this.worldChannel = null;
    this.worldRoomId = null;
    this.worldRole = null;
    this.worldHostId = null;
    this.worldHostSeen = false;
    this.worldElapsed = 0;
    this._idleElapsed = 0;
    this._lastStateSig = '';
    this._seenInviteIds = new Set();
    this._reconnectTimer = null;
    this._reconnectAttempts = 0;
    this.remotePlayers = new Map();
    this.joinedAsGuest = false;
    this.returnPoint = null;
    this.disposed = false;
    this._proj = null;
    this._nameplateLayer = null;
    this.ready = this._initialise();
  }

  async _initialise() {
    this.client.auth.onAuthStateChange((_event, session) => {
      if (this.disposed) return;
      if (session?.user) {
        void this._setUser(session.user).catch((error) => { this.message = error.message; this._notify(); });
      } else {
        this._clearUser();
        this._notify();
      }
    });
    try {
      const { data, error } = await this.client.auth.getSession();
      if (error) throw error;
      if (data.session) await this._setUser(data.session.user);
    } catch (error) {
      this.message = error?.message || 'Could not connect to the online service.';
      this._notify();
    }
  }

  _notify() { if (typeof this.onChange === 'function') this.onChange(); }

  async _setUser(user) {
    if (this.user?.id === user.id && this.profile) return;
    this.user = user;
    const { data, error } = await this.client.from('profiles')
      .select('id, username, display_name, avatar_url')
      .eq('id', user.id).maybeSingle();
    if (error) this.message = error.message;
    this.profile = data || null;
    await this._watchSocial();
    await this._watchPresence();
    await this.refreshSocial();
    this._notify();
  }

  _clearUser() {
    this.user = null;
    this.profile = null;
    this.friends = [];
    this.incoming = [];
    this.outgoing = [];
    this.invites = [];
    this.searchResults = [];
    if (this.socialChannel && this.client) this.client.removeChannel(this.socialChannel);
    if (this.presenceChannel && this.client) this.client.removeChannel(this.presenceChannel);
    this.socialChannel = null;
    this.presenceChannel = null;
    this.leaveWorld(false);
  }

  async signUp({ password, username }) {
    const clean = String(username || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) throw new Error('Username must be 3–20 characters: letters, numbers or underscores.');
    if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters.');
    const { data, error } = await this.client.functions.invoke('username-auth', {
      body: { action: 'signup', username: clean, password },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return this.signIn({ username: clean, password });
  }

  async signIn({ username, password }) {
    const clean = String(username || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) throw new Error('Enter a valid username.');
    const { data, error } = await this.client.functions.invoke('username-auth', {
      body: { action: 'login', username: clean, password },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    const { data: sessionData, error: sessionError } = await this.client.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    });
    if (sessionError) throw sessionError;
    await this._setUser(sessionData.user);
    return sessionData;
  }

  async signOut() {
    const { error } = await this.client.auth.signOut();
    if (error) throw error;
    this._clearUser();
    this._notify();
  }

  async updateUsername(username) {
    if (!this.user) throw new Error('Sign in first.');
    const clean = String(username || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) throw new Error('Username must be 3–20 characters.');
    const { data, error } = await this.client.from('profiles')
      .update({ username: clean, display_name: clean })
      .eq('id', this.user.id).select('id, username, display_name').single();
    if (error) throw error;
    this.profile = data;
    this._notify();
  }

  async search(query) {
    this.searchResults = [];
    if (!this.user || String(query).trim().length < 2) {
      return [];
    }
    const { data, error } = await this.client.from('profiles')
      .select('id, username, display_name')
      .ilike('username', '%' + String(query).trim().replace(/[%_]/g, '\\$&') + '%')
      .neq('id', this.user.id).order('username').limit(12);
    if (error) throw error;
    const ids = this.relationshipIds;
    this.searchResults = (data || []).filter((p) => !ids.has(p.id));
    return this.searchResults;
  }

  async sendFriendRequest(receiverId) {
    if (!this.user) throw new Error('Sign in first.');
    const { error } = await this.client.from('friend_requests')
      .insert({ sender_id: this.user.id, receiver_id: receiverId });
    if (error) {
      if (error.code === '23505') throw new Error('A request or friendship already exists with this player.');
      throw error;
    }
    await this.refreshSocial();
    this.message = 'Friend request sent.';
    this._notify();
  }

  async respondFriendRequest(requestId, status) {
    if (!['accepted', 'declined'].includes(status)) throw new Error('Invalid response.');
    const { error } = await this.client.from('friend_requests')
      .update({ status }).eq('id', requestId).eq('status', 'pending');
    if (error) throw error;
    await this.refreshSocial();
    this.message = status === 'accepted' ? 'Friend added.' : 'Request declined.';
    this._notify();
  }

  async inviteToWorld(guestId) {
    if (!this.user) throw new Error('Sign in first.');
    const roomId = this.worldRole === 'host' ? this.worldRoomId : null;
    const inviteRow = { host_id: this.user.id, guest_id: guestId, ...(roomId ? { room_id: roomId } : {}) };
    const { data, error } = await this.client.from('world_invites')
      .insert(inviteRow)
      .select('id, host_id, guest_id, room_id, status, expires_at').single();
    if (error) throw error;
    await this._startWorld(data.room_id, 'host');
    await this.refreshSocial();
    this.message = 'World invitation sent. Your friend has five minutes to accept.';
    this._notify();
    return data;
  }

  async respondWorldInvite(invite, status) {
    if (!['accepted', 'declined'].includes(status)) throw new Error('Invalid response.');
    const { error } = await this.client.from('world_invites')
      .update({ status }).eq('id', invite.id).eq('status', 'pending');
    if (error) throw error;
    if (status === 'accepted') await this._startWorld(invite.room_id, 'guest', invite.host_id);
    await this.refreshSocial();
    this.message = status === 'accepted' ? 'Joining your friend’s world…' : 'Invitation declined.';
    this._notify();
  }

  async _watchPresence() {
    if (!this.user) return;
    if (this.presenceChannel) await this.client.removeChannel(this.presenceChannel);
    this.presenceChannel = this.client.channel('bear-friend-online', {
      config: { presence: { key: this.user.id } },
    });
    this.presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = this.presenceChannel.presenceState();
        const items = Object.values(state).flat().filter((item) => item && item.userId);
        this.onlineIds = new Set(items.map((item) => item.userId));
        this.onlineWorlds.clear();
        for (const item of items) {
          if (item.worldRoomId && item.worldRole === 'host') {
            this.onlineWorlds.set(item.userId, { roomId: item.worldRoomId, username: item.username || 'Bear' });
          }
        }
        this._notify();
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await this._trackPresence();
        }
      });
  }

  async _trackPresence() {
    if (!this.presenceChannel || !this.user) return;
    try {
      await this.presenceChannel.track({
        userId: this.user.id,
        username: this.profile?.username || 'Bear',
        worldRoomId: this.worldRole === 'host' ? this.worldRoomId : null,
        worldRole: this.worldRole || null,
      });
    } catch {
      // ignore transient presence track errors
    }
  }

  async hostWorld() {
    if (!this.user) throw new Error('Sign in first.');
    if (this.worldChannel && this.worldRole === 'host') return this.worldRoomId;
    const roomId = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `room-${this.user.id}-${Date.now()}`;
    await this._startWorld(roomId, 'host', this.user.id);
    this.message = 'Your world is now open for friends to join!';
    this._notify();
    return roomId;
  }

  async joinFriendWorld(friendId) {
    if (!this.user) throw new Error('Sign in first.');
    const info = this.onlineWorlds.get(friendId);
    if (!info) throw new Error('Your friend is not currently hosting a shared world.');
    await this._startWorld(info.roomId, 'guest', friendId);
    this.message = `Joining @${info.username}’s world…`;
    this._notify();
  }

  async _watchSocial() {
    if (!this.user) return;
    if (this.socialChannel) await this.client.removeChannel(this.socialChannel);
    this.socialChannel = this.client.channel('bear-friend-social:' + this.user.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, () => {
        void this.refreshSocial().catch((error) => { this.message = error.message; this._notify(); });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'world_invites' }, () => {
        void this.refreshSocial().catch((error) => { this.message = error.message; this._notify(); });
      })
      .subscribe();
  }

  async refreshSocial() {
    if (!this.user) return;
    const uid = this.user.id;
    const [requests, invitations] = await Promise.all([
      this.client.from('friend_requests').select('id, sender_id, receiver_id, status, created_at')
        .or('sender_id.eq.' + uid + ',receiver_id.eq.' + uid),
      this.client.from('world_invites').select('id, host_id, guest_id, room_id, status, created_at, expires_at')
        .or('host_id.eq.' + uid + ',guest_id.eq.' + uid).order('created_at', { ascending: false }).limit(30),
    ]);
    if (requests.error) throw requests.error;
    if (invitations.error) throw invitations.error;
    const rows = requests.data || [];
    this.relationshipIds = new Set(rows.map((r) => r.sender_id === uid ? r.receiver_id : r.sender_id));
    this.incoming = rows.filter((r) => r.receiver_id === uid && r.status === 'pending');
    this.outgoing = rows.filter((r) => r.sender_id === uid && r.status === 'pending');
    const requestIds = [...new Set([...this.incoming.map((r) => r.sender_id), ...this.outgoing.map((r) => r.receiver_id)])];
    if (requestIds.length) {
      const { data: requestProfiles, error: requestError } = await this.client.from('profiles').select('id, username').in('id', requestIds);
      if (requestError) throw requestError;
      this.requestProfiles = requestProfiles || [];
    } else this.requestProfiles = [];
    const accepted = rows.filter((r) => r.status === 'accepted');
    const friendIds = [...new Set(accepted.map((r) => r.sender_id === uid ? r.receiver_id : r.sender_id))];
    if (friendIds.length) {
      const { data, error } = await this.client.from('profiles')
        .select('id, username, display_name').in('id', friendIds).order('username');
      if (error) throw error;
      this.friends = data || [];
    } else this.friends = [];
    this.invites = invitations.data || [];
    for (const inv of this.invites) {
      if (inv.guest_id === uid && inv.status === 'pending' && Date.parse(inv.expires_at) > Date.now() && !this._seenInviteIds.has(inv.id)) {
        this._seenInviteIds.add(inv.id);
        const friend = this.friends.find((f) => f.id === inv.host_id);
        const name = friend?.username ? `@${friend.username}` : 'A friend';
        this.game.hud?.toast?.('World Invitation!', `${name} invited you — open Friends to join`, '🏡');
      }
    }
    this._notify();
  }

  async _startWorld(roomId, role, hostId = this.user?.id) {
    if (!this.user || (this.worldRoomId === roomId && this.worldChannel)) return;
    await this.leaveWorld(false);
    this.worldRoomId = roomId;
    this.worldRole = role;
    this.worldHostId = hostId;
    this.worldHostSeen = role === 'host';
    this.joinedAsGuest = role === 'guest';
    this._reconnectAttempts = 0;
    if (this.joinedAsGuest) {
      const p = this.game.player.physics;
      this.returnPoint = { mode: this.game.terrain.mode, x: p.x, z: p.z, face: p.face };
    }
    this._connectWorldChannel(roomId);
    void this._trackPresence();
  }

  _connectWorldChannel(roomId) {
    if (!this.user || !this.client || this.disposed) return;
    if (this.worldChannel) {
      void this.client.removeChannel(this.worldChannel);
      this.worldChannel = null;
    }
    this.worldChannel = this.client.channel('bear-friend-world:' + roomId, {
      config: { private: true, broadcast: { self: false }, presence: { key: this.user.id } },
    });
    this.worldChannel
      .on('broadcast', { event: 'state' }, ({ payload }) => this._receiveWorldState(payload))
      .on('broadcast', { event: 'chat' }, ({ payload }) => this.game.chat?.receive(payload))
      .on('broadcast', { event: 'typing' }, ({ payload }) => this.game.chat?.receiveTyping(payload))
      .on('broadcast', { event: 'hold_hands' }, ({ payload }) => this.game.holdHands?.receive(payload))
      .on('presence', { event: 'sync' }, () => {
        if (!this.worldChannel) return;
        const state = this.worldChannel.presenceState();
        const ids = Object.values(state).flat().map((item) => item.userId).filter(Boolean);
        const presentSet = new Set(ids);
        if (presentSet.has(this.worldHostId)) this.worldHostSeen = true;
        else if (this.joinedAsGuest && this.worldHostSeen) {
          this.message = 'The host left the shared world.';
          this.game.hud?.toast?.('World Closed', 'The host left the shared world.', '🏡');
          void this.leaveWorld(true);
          this._notify();
          return;
        }
        for (const [uid, bear] of this.remotePlayers.entries()) {
          if (!presentSet.has(uid)) {
            if (this.game.holdHands?.partnerId === uid) {
              this.game.holdHands.forceRelease(`${bear.remoteUsername ? '@' + bear.remoteUsername : 'Your friend'} left the world.`);
            }
            if (performance.now() - (bear._lastPacketAt || 0) > 4000) {
              this._removeRemotePlayer(uid);
            }
          }
        }
        // Immediately share our latest state when a new friend enters the room
        for (const uid of presentSet) {
          if (uid !== this.user.id && !this.remotePlayers.has(uid)) {
            this.sendWorldStateNow();
            break;
          }
        }
        this._notify();
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          this._reconnectAttempts = 0;
          await this.worldChannel.track({
            userId: this.user.id,
            username: this.profile?.username || 'Bear',
            joinedAt: new Date().toISOString(),
          });
          this.sendWorldStateNow();
        } else if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !this.disposed && this.worldRoomId === roomId) {
          this._scheduleReconnect(roomId);
        }
      });
  }

  _scheduleReconnect(roomId) {
    if (this._reconnectTimer || this._reconnectAttempts >= 3 || this.disposed) return;
    this._reconnectAttempts++;
    const delay = 1000 * Math.pow(2, this._reconnectAttempts - 1);
    this.game.hud?.toast?.('Reconnecting…', 'Restoring shared world connection', '🔄');
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (!this.disposed && this.worldRoomId === roomId) {
        this._connectWorldChannel(roomId);
      }
    }, delay);
  }

  _receiveWorldState(payload) {
    if (!payload || payload.userId === this.user?.id || !this.worldChannel) return;
    if (this.joinedAsGuest && payload.mode && !this._guestSpawned) {
      this._guestSpawned = true;
      this.game.setMode(payload.mode, {
        x: Number(payload.x) + 2.2,
        z: Number(payload.z),
        face: Number(payload.face) || 0,
      });
    }
    let bear = this.remotePlayers.get(payload.userId);
    const furIdx = Number(payload.fur) || 0;
    const accIdx = Number(payload.acc) || 0;
    if (!bear) {
      const color = BEAR_COLORS[furIdx] || BEAR_COLORS[0];
      bear = this.game.bearFactory.makeBear(hex(color[0]), hex(color[1]), false, Math.random() * 10, hex(color[1]));
      applyBearAccessory(bear, accIdx);
      bear.root.name = 'remote-bear-' + payload.userId;
      bear._fur = furIdx;
      bear._acc = accIdx;
      this.remotePlayers.set(payload.userId, bear);
    } else {
      if (bear._fur !== furIdx) { bear._fur = furIdx; applyBearColor(bear, furIdx); }
      if (bear._acc !== accIdx) { bear._acc = accIdx; applyBearAccessory(bear, accIdx); }
    }

    const px = Number(payload.x) || 0;
    const py = Number(payload.y) || 0;
    const pz = Number(payload.z) || 0;
    const face = Number(payload.face) || 0;
    const mode = payload.mode || 'garden';
    const jumpDist = Math.hypot(bear.root.position.x - px, bear.root.position.z - pz);

    bear.remoteState = {
      x: px, y: py, z: pz,
      vx: Number(payload.vx) || 0,
      vy: Number(payload.vy) || 0,
      vz: Number(payload.vz) || 0,
      face,
      mode,
      ground: payload.ground !== false,
      run: !!payload.run,
      sit: !!payload.sit,
      emote: payload.emote || null,
      emoteT: Number(payload.emoteT) || 0,
      holdWith: payload.holdWith || null,
      holdSide: payload.holdSide || null,
      receivedAt: performance.now(),
    };
    bear._lastPacketAt = bear.remoteState.receivedAt;
    bear.remoteUsername = String(payload.username || 'Bear').slice(0, 20);
    bear.root.visible = mode === this.game.terrain.mode;

    if (!bear._positioned || bear._lastMode !== mode || jumpDist > 14) {
      bear.root.position.set(px, py, pz);
      bear.root.rotation.y = face;
      bear._positioned = true;
      bear._lastMode = mode;
      this._notify();
    }
  }

  _buildStatePayload() {
    const g = this.game, p = g.player.physics;
    const sitting = !!(g.interaction && g.interaction.sitting);
    const sp = Math.hypot(p.vx, p.vz);
    const running = !sitting && g.player._axes?.run && sp > 5.4;
    const hh = g.holdHands;
    return {
      userId: this.user.id,
      username: this.profile?.username || 'Bear',
      x: Number(p.x.toFixed(3)),
      y: Number(p.y.toFixed(3)),
      z: Number(p.z.toFixed(3)),
      vx: Number(p.vx.toFixed(2)),
      vy: Number(p.vy.toFixed(2)),
      vz: Number(p.vz.toFixed(2)),
      face: Number(p.face.toFixed(3)),
      mode: g.terrain.mode,
      fur: g.save.data.fur || 0,
      acc: g.save.data.acc || 0,
      ground: !!p.ground,
      run: !!running,
      sit: sitting,
      emote: g.emotes?.id || null,
      emoteT: Number((g.emotes?.t || 0).toFixed(2)),
      holdWith: hh?.partnerId || null,
      holdSide: hh?.side || null,
    };
  }

  sendWorldStateNow() {
    if (!this.worldChannel || !this.user) return;
    const payload = this._buildStatePayload();
    this.worldElapsed = 0;
    this._idleElapsed = 0;
    void this.worldChannel.send({ type: 'broadcast', event: 'state', payload });
  }

  update(dt, tm = 0) {
    if (!this.enabled) return;
    const now = performance.now();
    const localMode = this.game.terrain.mode;

    for (const [uid, bear] of this.remotePlayers.entries()) {
      const s = bear.remoteState;
      if (!s) continue;
      if (now - s.receivedAt > 15000) {
        this._removeRemotePlayer(uid);
        continue;
      }
      bear.root.visible = s.mode === localMode;
      const age = Math.min(.12, Math.max(0, (now - s.receivedAt) / 1000));
      const tx = s.x + s.vx * age;
      const ty = s.y + s.vy * age * .4;
      const tz = s.z + s.vz * age;

      const posBlend = 1 - Math.exp(-16 * dt);
      bear.root.position.x += (tx - bear.root.position.x) * posBlend;
      bear.root.position.y += (ty - bear.root.position.y) * posBlend;
      bear.root.position.z += (tz - bear.root.position.z) * posBlend;

      const angDiff = Math.atan2(Math.sin(s.face - bear.root.rotation.y), Math.cos(s.face - bear.root.rotation.y));
      bear.root.rotation.y += angDiff * (1 - Math.exp(-16 * dt));

      const sp = Math.hypot(s.vx, s.vz);
      poseBear(bear, dt, sp, !s.ground, 0, s.vy, tm, {
        grounded: s.ground,
        run: s.run,
        sit: s.sit,
        holdSide: s.holdWith ? s.holdSide : null,
      });
      if (s.holdWith && s.holdSide) {
        applyHoldHands(bear, s.holdSide, tm);
      } else if (s.emote) {
        applyEmote(bear, s.emote, s.emoteT + age);
      }
    }

    this._updateNameplates();

    if (!this.worldChannel || !this.user) return;
    const p = this.game.player.physics;
    const moving = Math.hypot(p.vx, p.vz) > .15 || !p.ground || !!this.game.emotes?.id || !!this.game.holdHands?.partnerId;
    const sig = `${this.game.terrain.mode}|${this.game.interaction?.sitting ? 1 : 0}|${this.game.emotes?.id || ''}|${this.game.holdHands?.partnerId || ''}|${this.game.save.data.fur || 0}|${this.game.save.data.acc || 0}`;

    this.worldElapsed += dt;
    this._idleElapsed += dt;
    const changed = sig !== this._lastStateSig;
    if (changed || (moving && this.worldElapsed >= .05) || (!moving && this._idleElapsed >= .45)) {
      this._lastStateSig = sig;
      this.sendWorldStateNow();
    }
  }

  _updateNameplates() {
    if (typeof document === 'undefined' || !document.body) return;
    if (!this.remotePlayers.size) {
      if (this._nameplateLayer) this._nameplateLayer.innerHTML = '';
      return;
    }
    if (!this._nameplateLayer && typeof document.createElement === 'function') {
      const layer = document.createElement('div');
      layer.id = 'bear-nameplates';
      layer.setAttribute?.('aria-hidden', 'true');
      document.body.appendChild(layer);
      this._nameplateLayer = layer;
    }
    if (!this._nameplateLayer) return;
    if (!this._proj) this._proj = new THREE.Vector3();

    const w = globalThis.innerWidth || 900, h = globalThis.innerHeight || 600;
    const localMode = this.game.terrain.mode;
    const activeIds = new Set();

    for (const [uid, bear] of this.remotePlayers.entries()) {
      const s = bear.remoteState;
      if (!s || s.mode !== localMode || !bear.root.visible) continue;
      this._proj.set(bear.root.position.x, bear.root.position.y + 2.95, bear.root.position.z).project(this.game.camera);
      if (this._proj.z > 1) continue;
      activeIds.add(uid);
      let el = this._nameplateLayer.querySelector?.(`[data-uid="${uid}"]`);
      if (!el && typeof document.createElement === 'function') {
        el = document.createElement('div');
        el.className = 'bear-nameplate';
        el.dataset.uid = uid;
        this._nameplateLayer.appendChild(el);
      }
      if (!el) continue;
      el.textContent = `@${bear.remoteUsername || 'Bear'}`;
      el.style.left = `${(this._proj.x * .5 + .5) * w}px`;
      el.style.top = `${(-this._proj.y * .5 + .5) * h}px`;
    }
    if (this._nameplateLayer.children) {
      for (const child of [...this._nameplateLayer.children]) {
        if (!activeIds.has(child.dataset?.uid)) child.remove();
      }
    }
  }

  _removeRemotePlayer(uid) {
    const bear = this.remotePlayers.get(uid);
    if (!bear) return;
    if (this.game.holdHands?.partnerId === uid) {
      this.game.holdHands.forceRelease(`${bear.remoteUsername ? '@' + bear.remoteUsername : 'Your friend'} disconnected.`);
    }
    this.game.scene.remove(bear.root);
    bear.root.traverse((obj) => {
      if (obj.geometry && obj.geometry !== this.game.bearFactory.sphere) obj.geometry.dispose();
      const shared = this.game.bearFactory;
      const sharedMaterials = new Set([shared.nose, shared.eye, shared.inner, shared.cheek, shared.pad, shared.white, shared.bowMat]);
      const materials = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      materials.forEach((material) => { if (!sharedMaterials.has(material)) material.dispose(); });
    });
    this.remotePlayers.delete(uid);
    this._notify();
  }

  async leaveWorld(restore = true) {
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    this._reconnectAttempts = 0;
    this.game.holdHands?.release(null, true);
    this.game.chat?.onWorldLeft();
    if (this.worldChannel && this.client) await this.client.removeChannel(this.worldChannel);
    this.worldChannel = null;
    this.worldRoomId = null;
    this.worldRole = null;
    this.worldElapsed = 0;
    this._idleElapsed = 0;
    this._guestSpawned = false;
    for (const uid of [...this.remotePlayers.keys()]) {
      this._removeRemotePlayer(uid);
    }
    if (this._nameplateLayer) this._nameplateLayer.innerHTML = '';
    if (restore && this.returnPoint) {
      const point = this.returnPoint;
      this.returnPoint = null;
      this.game.setMode(point.mode, point);
    }
    this.joinedAsGuest = false;
    void this._trackPresence();
  }

  dispose() {
    this.disposed = true;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    if (this._nameplateLayer) { this._nameplateLayer.remove(); this._nameplateLayer = null; }
    if (this.socialChannel && this.client) this.client.removeChannel(this.socialChannel);
    if (this.presenceChannel && this.client) this.client.removeChannel(this.presenceChannel);
    this.socialChannel = null;
    this.presenceChannel = null;
    if (this.client) void this.leaveWorld(false);
  }
}
