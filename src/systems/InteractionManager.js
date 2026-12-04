// Postcards waiting in the Bear Home mailbox, rotated by day/visit.
export const POSTCARDS = [
  { from: 'Mochi', text: 'I packed extra honey biscuits for our meadow walk today! 🍯' },
  { from: 'Pip', text: 'Saw three ducks splashing near the stepping stones this morning! 🦆' },
  { from: 'Luna', text: 'The fireflies look magical by the pond dock after sunset. ✨' },
  { from: 'Clover', text: 'Found the sweetest red berries hiding near the birch grove! 🍓' },
  { from: 'Biscuit', text: 'Warm cocoa by the window always makes rainy afternoons cosy. ☕' },
];

// Handles contextual [F] / tap interactions with companions, wildlife,
// berries, mailbox, cocoa mug, campfire and seating benches/cushions.
export class InteractionManager {
  constructor(game) {
    this.game = game;
    this.sitting = null;
    this.activeTarget = null;
    this._petCd = 0;
    this._cocoaCd = 0;
    this._fireCd = 0;
    this._boatCd = 0;
    this._pebbleCd = 0;
    this._time = 0;
  }

  standUp() {
    if (!this.sitting) return;
    this.sitting = null;
    this.game.hud.setPrompt(null);
  }

  todayPostcard() {
    const dayIndex = Math.floor(Date.now() / 86400000);
    return POSTCARDS[dayIndex % POSTCARDS.length];
  }

  _hasBerries() {
    return (this.game.save.data.berries || 0) > 0;
  }

  findNearest() {
    if (this.sitting) return { id: 'stand', label: 'Stand up', icon: '🐾' };
    const g = this.game, P = g.player.physics, mode = g.terrain.mode;
    const candidates = [];
    const push = (id, label, icon, x, z, maxD, data = null) => {
      const d = Math.hypot(P.x - x, P.z - z);
      if (d <= maxD) candidates.push({ id, label, icon, x, z, d, data });
    };

    if (g.companionBear) {
      const mp = g.companionBear.root.position;
      push('companion', this._hasBerries() ? 'Give berry to Mochi' : 'Pet Mochi', this._hasBerries() ? '🍓' : '💗', mp.x, mp.z, 2.7);
    }
    const bp = g.bunny.group.position;
    push('bunny', this._hasBerries() ? 'Give berry to Bunny' : 'Pet Bunny', this._hasBerries() ? '🍓' : '🐰', bp.x, bp.z, 2.6);

    if (mode === 'room') {
      const r = g.room;
      push('cocoa', 'Sip warm cocoa', '☕', r.cocoaPos.x, r.cocoaPos.z, 2.6);
      push('seat', 'Sit on cushions', '🛋️', r.cushionSeat.x, r.cushionSeat.z, 2.7, {
        x: r.cushionSeat.x, y: .45, z: r.cushionSeat.z, face: r.cushionSeat.face, label: 'Cozy Cushions',
      });
      push('window', 'Look out window', '🪟', r.windowPos.x, r.windowPos.z, 2.8);
    } else {
      const ex = g.extras;
      push('mail', 'Check mailbox', '📬', ex.mailboxPos.x, ex.mailboxPos.z, 2.8);
      for (const s of ex.seats) push('seat', `Sit on ${s.label}`, '🪑', s.x, s.z, 2.4, s);
      push('fire', 'Warm paws by fire', '🔥', -18, 4, 3.1);

      for (const b of ex.berryBushes) {
        if (this._time - b.pickedAt >= 40) {
          push('bush', 'Pick meadow berries', '🍓', b.x, b.z, 2.5, b);
        }
      }
      // water play: float a flower boat on the river, skip a pebble across a pond
      const shore = ex.shoreSpot(P.x, P.z, 3);
      if (shore) {
        const river = shore.kind === 'river';
        candidates.push({
          id: river ? 'boat' : 'pebble', label: river ? 'Float a flower boat' : 'Skip a pebble',
          icon: river ? '🌸' : '🪨', x: shore.x, z: shore.z, d: Math.hypot(P.x - shore.x, P.z - shore.z) + .9, data: shore,
        });
      }
      for (const a of g.meadowLife.animals) {
        const d = Math.hypot(P.x - a.position.x, P.z - a.position.z);
        if (d <= 4.3) {
          const kind = a.userData.kind;
          const cap = kind.charAt(0).toUpperCase() + kind.slice(1);
          candidates.push({
            id: 'animal',
            label: this._hasBerries() ? (kind === 'duck' ? 'Feed berry to Duck' : `Offer berry to ${cap}`) : `Greet ${cap} softly`,
            icon: this._hasBerries() ? '🍓' : '👋',
            x: a.position.x,
            z: a.position.z,
            d,
            data: a,
          });
        }
      }
    }

    const social = g.holdHands?.findPrompt?.();
    if (social) candidates.push(social);
    if (!candidates.length) return null;
    candidates.sort((a, b) => a.d - b.d);
    return candidates[0];
  }

  update(dt, tm) {
    this._time = tm;
    this._petCd = Math.max(0, this._petCd - dt);
    this._cocoaCd = Math.max(0, this._cocoaCd - dt);
    this._fireCd = Math.max(0, this._fireCd - dt);
    this._boatCd = Math.max(0, this._boatCd - dt);
    this._pebbleCd = Math.max(0, this._pebbleCd - dt);

    if (this.sitting) {
      const P = this.game.player.physics;
      P.x = this.sitting.x;
      P.z = this.sitting.z;
      P.y = this.sitting.y;
      P.vx = P.vz = P.vy = 0;
      P.face = this.sitting.face;
      P.ground = true;
    }

    const best = this.findNearest();
    const prevKey = this.activeTarget ? `${this.activeTarget.id}:${this.activeTarget.label}` : '';
    const nextKey = best ? `${best.id}:${best.label}` : '';
    this.activeTarget = best;
    if (prevKey !== nextKey) {
      this.game.hud.setPrompt(best ? `${best.icon} ${best.label}` : null);
    }
  }

  interact(forcedId = null) {
    if (this.sitting && !forcedId) {
      this.standUp();
      return true;
    }
    const target = forcedId ? { id: forcedId } : this.findNearest();
    if (!target) return false;
    const g = this.game, Q = g.save.data, P = g.player.physics;

    if (target.id === 'stand') {
      this.standUp();
      return true;
    }
    if (target.id === 'hold-request') return !!g.holdHands?.request(target.data.uid, target.data.username);
    if (target.id === 'hold-accept') { g.holdHands?.acceptIncoming(); return true; }
    if (target.id === 'hold-release') { g.holdHands?.release(); return true; }

    if (target.id === 'companion') {
      const fed = this._hasBerries();
      if (fed) {
        Q.berries = Math.max(0, (Q.berries || 0) - 1);
        g.companion.greet('feed', 2.0);
      } else {
        g.companion.greet('hug', 1.8);
      }
      g.audio.pet();
      const pos = g.companionBear.root.position;
      if (g.particles) g.particles.burst(pos.x, pos.y + 1.8, pos.z, 0xff8fb5, 10, 2.4, 4, 1);
      g.hud.floatUp(fed ? '🍓💗' : '💗', 0, pos);
      g.quests.addBond(fed ? 5 : 2);
      g.quests.track('pet');
      if (this._petCd <= 0) {
        this._petCd = 8;
        g.quests.gain(fed ? 3 : 2);
      }
      g.save.save();
      g.hud.refresh();
      return true;
    }

    if (target.id === 'bunny') {
      const fed = this._hasBerries();
      if (fed) Q.berries = Math.max(0, (Q.berries || 0) - 1);
      g.bunny.celebrate(P.x, P.z);
      g.audio.pet();
      const pos = g.bunny.group.position;
      if (g.particles) g.particles.burst(pos.x, pos.y + .7, pos.z, 0xffb3c8, 9, 2.3, 4.5, .85);
      g.hud.floatUp(fed ? '🍓🐰' : '💗', 0, pos);
      g.quests.addBond(fed ? 3 : 1);
      g.quests.track('pet');
      if (this._petCd <= 0) {
        this._petCd = 8;
        g.quests.gain(fed ? 2 : 1);
      }
      g.save.save();
      g.hud.refresh();
      return true;
    }

    if (target.id === 'animal' && target.data) {
      const animal = target.data;
      const fed = this._hasBerries();
      if (fed) Q.berries = Math.max(0, (Q.berries || 0) - 1);
      g.meadowLife.befriend(animal);
      g.audio.pet();
      if (animal.userData.kind === 'duck') {
        g.audio.quack();
        g.audio.splash(.25);
        g.extras.ring(animal.position.x, animal.position.y + .34, animal.position.z, 1.3);
        if (fed) g.quests.track('duck');
      }
      if (g.particles) g.particles.burst(animal.position.x, animal.position.y + 1.1, animal.position.z, 0xffe08a, 9, 2.2, 4.5, .9);
      g.hud.floatUp(fed ? '🍓✨' : '💛', 0, animal.position);
      g.quests.gain(fed ? 3 : 1);
      g.quests.addBond(1);
      g.save.save();
      g.hud.refresh();
      return true;
    }

    if (target.id === 'boat' && target.data) {
      const start = g.meadowLife.launchBoat(target.data.x, target.data.z);
      if (!start) return false;
      g.audio.splash(.3);
      g.audio.notes([659, 784], .09, .04, 'sine');
      g.extras.ring(start.x, start.y, start.z, 1.2);
      if (g.particles) g.particles.burst(start.x, start.y + .3, start.z, 0xffb3c8, 8, 1.8, 3.5, .8);
      g.hud.floatUp('🌸⛵');
      g.quests.track('boat');
      if (this._boatCd <= 0) { this._boatCd = 8; g.quests.gain(1); }
      return true;
    }

    if (target.id === 'pebble' && target.data) {
      const s = target.data, len = Math.hypot(s.dx, s.dz) || 1;
      for (let i = 0; i < 4; i++) {
        const hop = 1 + i * 1.15, hx = s.x + s.dx / len * (hop - 1) * 1.1, hz = s.z + s.dz / len * (hop - 1) * 1.1;
        g.disposer.timeout(() => {
          if (g.terrain.mode !== 'garden') return;
          g.extras.ring(hx, s.y, hz, 1.1 - i * .12);
          g.audio.splash(.22 - i * .04);
        }, 140 + i * 210);
      }
      g.quests.track('pebble');
      if (this._pebbleCd <= 0) { this._pebbleCd = 6; g.quests.gain(1); }
      return true;
    }

    if (target.id === 'bush' && target.data) {
      if (!g.extras.forageBush(target.data, this._time)) return false;
      Q.berries = (Q.berries || 0) + 1;
      g.audio.berry();
      if (g.particles) g.particles.burst(target.data.x, target.data.y + .7, target.data.z, 0xd8434f, 8, 2.2, 6, .75);
      g.hud.floatUp('🍓+1');
      g.quests.track('berry');
      g.save.save();
      g.hud.refresh();
      return true;
    }

    if (target.id === 'cocoa') {
      g.audio.sip();
      g.emotes.play('feed');
      g.hud.floatUp('☕✨');
      g.quests.track('cocoa');
      if (this._cocoaCd <= 0) {
        this._cocoaCd = 20;
        g.quests.gain(2, 'Warm Cocoa!');
      }
      return true;
    }

    if (target.id === 'seat' && target.data) {
      this.sitting = target.data;
      P.x = target.data.x;
      P.z = target.data.z;
      P.y = target.data.y;
      P.vx = P.vz = P.vy = 0;
      P.face = P.pf = target.data.face;
      P.snapshot();
      g.audio.tone(440, .08, .035, 'sine');
      g.quests.track('sit');
      return true;
    }

    if (target.id === 'window') {
      const t = g.save.data.set.cyc ? g.dayNight.t : g.save.data.set.tod;
      const phase = t < .22 ? 'Soft Dawn' : t < .55 ? 'Sunny Meadow Day' : t < .75 ? 'Rosy Sunset' : 'Starry Night';
      const w = g.environment.weather.state;
      const wLabel = w === 'rain' ? 'Gentle Rain' : w === 'drizzle' ? 'Light Drizzle' : 'Clear Skies';
      g.audio.tone(659, .1, .03, 'sine');
      g.hud.toast('Outside the Window', `${phase} · ${wLabel}`, '🪟');
      return true;
    }

    if (target.id === 'mail') {
      const today = new Date().toDateString();
      if (!Q.mail) Q.mail = {};
      const card = this.todayPostcard();
      g.audio.mail();
      g.hud.toast(`Postcard from ${card.from}`, card.text, '💌');
      g.quests.track('mail');
      if (!Q.mail[today]) {
        Q.mail[today] = 1;
        g.quests.gain(3);
      } else {
        g.save.save();
      }
      if (g.menus.current === 'journal') g.menus.render();
      return true;
    }

    if (target.id === 'fire') {
      g.audio.tone(330, .14, .04, 'triangle');
      g.emotes.play('hands');
      if (g.particles) g.particles.burst(-18, g.terrain.baseHeight(-18, 4) + .9, 4, 0xffb347, 10, 2.2, -1.2, .7);
      if (this._fireCd <= 0) {
        this._fireCd = 20;
        g.quests.gain(2, 'Toasty Paws!');
      }
      return true;
    }

    return false;
  }
}
