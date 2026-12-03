const REQUEST_TTL_MS = 15000;
const HOLD_DISTANCE = 1.06;

// Mutual-consent Hold Hands interaction between connected players.
// Both players must accept before holding hands; walking, turning, stopping,
// and releasing stay synchronized across the shared world channel.
export class HoldHandsSystem {
  constructor(game) {
    this.game = game;
    this.partnerId = null;
    this.partnerName = null;
    this.role = null; // 'leader' | 'follower' | null
    this.side = null; // 'right' | 'left' | null
    this.pendingOutgoing = null; // { to, name, expiresAt }
    this.pendingIncoming = null; // { from, name, expiresAt }
    this._heartT = 0;
  }

  get isHolding() {
    return !!this.partnerId;
  }

  _send(payload) {
    const channel = this.game.online?.worldChannel;
    if (!channel) return;
    void channel.send({ type: 'broadcast', event: 'hold_hands', payload });
  }

  _localName() {
    return this.game.online?.profile?.username || this.game.save?.data?.name || 'Bear';
  }

  findPrompt() {
    const online = this.game.online;
    if (!online?.worldChannel || !online?.user) return null;

    const now = Date.now();
    if (this.pendingIncoming && this.pendingIncoming.expiresAt > now) {
      return {
        id: 'hold-accept',
        label: `Accept @${this.pendingIncoming.name}’s hand`,
        icon: '🤝',
        d: .1,
      };
    }
    if (this.partnerId) {
      return {
        id: 'hold-release',
        label: `Release @${this.partnerName}’s hand`,
        icon: '🤝',
        d: 99, // lower priority than benches/mail/berries unless nothing else is closer
      };
    }
    if (this.game.interaction?.sitting) return null;

    const P = this.game.player.physics;
    const mode = this.game.terrain.mode;
    let best = null;
    for (const [uid, bear] of online.remotePlayers.entries()) {
      const s = bear.remoteState;
      if (!s || s.mode !== mode || s.holdWith) continue;
      const d = Math.hypot(P.x - bear.root.position.x, P.z - bear.root.position.z);
      if (d <= 3.4 && (!best || d < best.d)) {
        best = {
          id: 'hold-request',
          label: `Hold hands with @${bear.remoteUsername || 'Bear'}`,
          icon: '🤝',
          x: bear.root.position.x,
          z: bear.root.position.z,
          d,
          data: { uid, username: bear.remoteUsername || 'Bear' },
        };
      }
    }
    return best;
  }

  request(targetId, targetName = 'Bear') {
    const online = this.game.online;
    if (!online?.worldChannel || !online?.user || this.partnerId) return false;
    const bear = online.remotePlayers.get(targetId);
    if (!bear || bear.remoteState?.mode !== this.game.terrain.mode) return false;

    this.pendingOutgoing = { to: targetId, name: targetName, expiresAt: Date.now() + REQUEST_TTL_MS };
    this._send({
      type: 'request',
      from: online.user.id,
      fromName: this._localName(),
      to: targetId,
    });
    this.game.hud?.toast?.('Hold Hands', `Asked @${targetName} to hold hands`, '🤝');
    return true;
  }

  acceptIncoming() {
    const online = this.game.online;
    if (!this.pendingIncoming || !online?.worldChannel || !online?.user) return false;
    const { from, name } = this.pendingIncoming;
    this.pendingIncoming = null;
    const bear = online.remotePlayers.get(from);
    if (!bear || bear.remoteState?.mode !== this.game.terrain.mode) {
      this.game.hud?.toast?.('Hold Hands', `@${name} is no longer nearby`, '🤝');
      return false;
    }

    this.partnerId = from;
    this.partnerName = name;
    this.role = 'follower';
    this.side = 'left';
    this._heartT = .5;

    this._send({
      type: 'accept',
      from: online.user.id,
      fromName: this._localName(),
      to: from,
    });
    this.game.audio?.notes?.([523, 659, 784], .1, .05);
    this.game.hud?.toast?.('Holding Hands!', `Walking together with @${name}`, '🤝');
    online.sendWorldStateNow();
    return true;
  }

  declineIncoming() {
    const online = this.game.online;
    if (!this.pendingIncoming) return false;
    const { from } = this.pendingIncoming;
    this.pendingIncoming = null;
    if (online?.user) {
      this._send({ type: 'decline', from: online.user.id, to: from });
    }
    return true;
  }

  release(reason = 'Let go of hands', broadcast = true) {
    if (!this.partnerId && !this.pendingOutgoing && !this.pendingIncoming) return;
    const prevPartner = this.partnerId;
    if (broadcast && prevPartner && this.game.online?.user) {
      this._send({ type: 'release', from: this.game.online.user.id, to: prevPartner });
    }
    this.partnerId = null;
    this.partnerName = null;
    this.role = null;
    this.side = null;
    this.pendingOutgoing = null;
    this.pendingIncoming = null;
    if (reason) this.game.hud?.toast?.('Hold Hands', reason, '🤝');
    this.game.online?.sendWorldStateNow();
  }

  forceRelease(reason = null) {
    this.release(reason, false);
  }

  onWorldLeft() {
    this.forceRelease(null);
  }

  receive(payload) {
    const online = this.game.online;
    const uid = online?.user?.id;
    if (!payload || !uid || payload.to !== uid || payload.from === uid) return;
    const fromName = String(payload.fromName || online.remotePlayers.get(payload.from)?.remoteUsername || 'Bear').slice(0, 20);

    if (payload.type === 'request') {
      if (this.partnerId || this.game.interaction?.sitting) {
        this._send({ type: 'decline', from: uid, to: payload.from });
        return;
      }
      this.pendingIncoming = { from: payload.from, name: fromName, expiresAt: Date.now() + REQUEST_TTL_MS };
      this.game.audio?.tone?.(659, .1, .04, 'sine');
      this.game.hud?.toast?.('Hold Hands Request', `@${fromName} wants to hold hands! Press F to accept`, '🤝');
    } else if (payload.type === 'accept') {
      if (!this.pendingOutgoing || this.pendingOutgoing.to !== payload.from) return;
      this.pendingOutgoing = null;
      this.partnerId = payload.from;
      this.partnerName = fromName;
      this.role = 'leader';
      this.side = 'right';
      this._heartT = .5;
      this.game.audio?.notes?.([523, 659, 784], .1, .05);
      this.game.hud?.toast?.('Holding Hands!', `Walking together with @${fromName}`, '🤝');
      online.sendWorldStateNow();
    } else if (payload.type === 'decline') {
      if (this.pendingOutgoing?.to === payload.from) {
        this.pendingOutgoing = null;
        this.game.hud?.toast?.('Hold Hands', `@${fromName} declined right now`, '🤝');
      }
    } else if (payload.type === 'release') {
      if (this.partnerId === payload.from) {
        this.forceRelease(`@${fromName} let go of your hand`);
      }
    }
  }

  update(dt) {
    const now = Date.now();
    if (this.pendingOutgoing && this.pendingOutgoing.expiresAt <= now) {
      this.pendingOutgoing = null;
    }
    if (this.pendingIncoming && this.pendingIncoming.expiresAt <= now) {
      this.pendingIncoming = null;
    }
    if (!this.partnerId) return;

    const online = this.game.online;
    const bear = online?.remotePlayers.get(this.partnerId);
    const s = bear?.remoteState;
    if (!bear || !s || s.mode !== this.game.terrain.mode) {
      this.forceRelease('Stopped holding hands');
      return;
    }

    // Follower smoothly walks, turns, and stops side-by-side with the leader.
    if (this.role === 'follower') {
      const P = this.game.player.physics;
      const leaderFace = bear.root.rotation.y;
      const rx = Math.cos(leaderFace);
      const rz = -Math.sin(leaderFace);
      const targetX = bear.root.position.x + rx * HOLD_DISTANCE;
      const targetZ = bear.root.position.z + rz * HOLD_DISTANCE;
      const blend = 1 - Math.exp(-14 * dt);

      P.px = P.x; P.py = P.y; P.pz = P.z; P.pf = P.face;
      P.x += (targetX - P.x) * blend;
      P.z += (targetZ - P.z) * blend;
      const targetY = Math.max(this.game.terrain.height(P.x, P.z), bear.root.position.y);
      P.y += (targetY - P.y) * blend;
      P.vx = s.vx;
      P.vz = s.vz;
      P.vy = s.vy;
      P.ground = s.ground;

      const angDiff = Math.atan2(Math.sin(leaderFace - P.face), Math.cos(leaderFace - P.face));
      P.face += angDiff * blend;
    }

    // Subtle floating heart particle between the two bears while holding hands.
    this._heartT -= dt;
    if (this._heartT <= 0 && this.game.particles) {
      this._heartT = 2.4;
      const P = this.game.player.physics;
      const mx = (P.x + bear.root.position.x) * .5;
      const my = (P.y + bear.root.position.y) * .5 + 1.35;
      const mz = (P.z + bear.root.position.z) * .5;
      this.game.particles.spawn(mx, my, mz, { color: 0xff9ec0, vy: .85, gravity: -.15, life: .95, scale: .7 });
    }
  }
}
