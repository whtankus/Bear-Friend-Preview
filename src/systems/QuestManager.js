import { BEAR_ACCESSORIES } from '../characters/Bear.js';

// Daily quest definitions: id, title, goal count (n), reward (r), progress key (k).
export const QUESTS = [
  { id: 'hug', t: 'Give 3 hugs', n: 3, r: 5, k: 'hug' },
  { id: 'dance', t: 'Dance twice', n: 2, r: 5, k: 'dance' },
  { id: 'kiss', t: 'Blow a kiss', n: 1, r: 3, k: 'kiss' },
  { id: 'bl', t: 'Collect 8 blossoms', n: 8, r: 6, k: 'collect' },
  { id: 'jp', t: 'Jump 10 times', n: 10, r: 4, k: 'jump' },
  { id: 'vs', t: 'Visit the garden', n: 1, r: 3, k: 'visit' },
  { id: 'pet', t: 'Pet Mochi or Bunny twice', n: 2, r: 5, k: 'pet' },
  { id: 'ber', t: 'Forage 3 meadow berries', n: 3, r: 5, k: 'berry' },
  { id: 'sit', t: 'Rest on a bench or cushion', n: 1, r: 4, k: 'sit' },
  { id: 'coc', t: 'Sip warm cocoa indoors', n: 1, r: 4, k: 'cocoa' },
  { id: 'ml', t: 'Check the Bear Home mailbox', n: 1, r: 4, k: 'mail' },
  { id: 'dk', t: 'Feed a duck on the pond', n: 1, r: 5, k: 'duck' },
  { id: 'bt', t: 'Float a flower boat down the river', n: 1, r: 4, k: 'boat' },
  { id: 'sk', t: 'Skip 3 pebbles on the pond', n: 3, r: 4, k: 'pebble' },
];

export const LANDMARKS = [
  { id: 'home', name: 'Bear Home', icon: '🏡', x: -42, z: 42, r: 14, reward: 4, hint: 'Southwest of the meadow clearing' },
  { id: 'meadow', name: 'Sunlit Meadow', icon: '🌸', x: 0, z: 0, r: 11, reward: 4, hint: 'Center of the open meadow' },
  { id: 'camp', name: 'Campfire Clearing', icon: '🔥', x: -18, z: 4, r: 8.5, reward: 5, hint: 'West of the central meadow' },
  { id: 'bridge', name: 'Timber Bridge', icon: '🌉', x: 3, z: -23, r: 9, reward: 5, hint: 'Follow the dirt trail south across the stream' },
  { id: 'dock', name: 'Pond Dock', icon: '🪷', x: 18, z: -18, r: 8, reward: 5, hint: 'East of the trail at the large pond' },
  { id: 'stones', name: 'Stepping Stones', icon: '🪨', x: -46, z: -30, r: 8.5, reward: 5, hint: 'Cross the river downstream to the southwest' },
  { id: 'woods', name: 'Whispering Woods', icon: '🌲', x: 14, z: -48, r: 12, reward: 6, hint: 'Follow the path south over the timber bridge' },
  { id: 'garden', name: 'Flower Garden', icon: '🌺', x: 42, z: 24, r: 10, reward: 5, hint: 'Follow the eastern meadow path to the pergola' },
  { id: 'tea', name: 'Woodland Tea Cabin', icon: '🍵', x: 16, z: -54, r: 9, reward: 6, hint: 'Deep in the Whispering Woods beyond the bridge' },
  { id: 'viewpoint', name: 'Mountain Viewpoint', icon: '⛰️', x: 64, z: -56, r: 10, reward: 7, hint: 'Climb the northeast ridge trail past the Tea Cabin' },
  { id: 'mushrooms', name: 'Mushroom Grove', icon: '🍄', x: -56, z: -54, r: 9, reward: 6, hint: 'Follow the hidden western forest path in Whispering Woods' },
];

export const BOND_RANKS = [
  { min: 0, label: 'New Pals' },
  { min: 15, label: 'Warm Companions' },
  { min: 40, label: 'Close Friends' },
  { min: 80, label: 'Best Bears Forever' },
  { min: 140, label: 'Meadow Soulmates' },
];

// Care points, levels, landmark discoveries, companion bond and daily-quest progress.
export class QuestManager {
  constructor(game) { this.game = game; }
  get level() { return Math.floor(this.game.save.data.cp / 50) + 1; }
  get levelProgress() { return (this.game.save.data.cp % 50) / 50; }

  hasClaimable() {
    const Q = this.game.save.data;
    return QUESTS.some((q) => (Q.p[q.k] || 0) >= q.n && !Q.c[q.id]);
  }

  bondRank() {
    const bond = this.game.save.data.bond || 0;
    let rank = BOND_RANKS[0];
    for (const r of BOND_RANKS) if (bond >= r.min) rank = r;
    return rank;
  }

  addBond(amount) {
    const g = this.game, Q = g.save.data;
    const before = this.bondRank().label;
    Q.bond = (Q.bond || 0) + amount;
    g.save.save();
    const after = this.bondRank().label;
    if (after !== before && g.hud.toast) {
      g.hud.toast('Friendship Grew!', `You & Mochi are now: ${after}`, '💗');
    }
    if (g.menus.current === 'journal') g.menus.render();
  }

  gain(n, reason) {
    const g = this.game, Q = g.save.data;
    const prevCp = Q.cp;
    const before = this.level;
    Q.cp += n;
    g.save.save();
    if (this.level > before) {
      g.audio.notes([523, 659, 784, 1047], .1, .06);
      if (g.hud.toast) g.hud.toast(`Level ${this.level}!`, 'Your cosy spirit shines brighter', '🌟');
    } else if (reason && g.hud.toast) {
      g.hud.toast(reason, `+${n} Care Points`, '🍯');
    }
    for (const acc of BEAR_ACCESSORIES) {
      if (acc.req > 0 && prevCp < acc.req && Q.cp >= acc.req && g.hud.toast) {
        g.hud.toast('Accessory Unlocked!', `${acc.icon} ${acc.name} is now in Settings`, acc.icon);
      }
    }
    g.hud.refresh();
  }

  track(key, n = 1) {
    const g = this.game, Q = g.save.data;
    const prev = Q.p[key] || 0;
    Q.p[key] = prev + n;
    for (const q of QUESTS) {
      if (q.k === key && prev < q.n && Q.p[key] >= q.n && !Q.c[q.id] && g.hud.toast) {
        g.hud.toast('Quest Ready!', `${q.t} (+${q.r} 🌸)`, '📜');
      }
    }
    g.save.save();
    g.hud.refresh();
    if (g.menus.current === 'quests') g.menus.render();
  }

  claim(id) {
    const g = this.game, Q = g.save.data, q = QUESTS.find((x) => x.id === id);
    if (q && !Q.c[q.id]) {
      Q.c[q.id] = 1;
      this.gain(q.r);
      g.audio.notes([784, 988, 1319], .08, .06);
    }
  }

  checkLandmarks(x, z, mode) {
    if (mode !== 'garden') return;
    const g = this.game, Q = g.save.data;
    if (!Q.disc) Q.disc = {};
    for (const lm of LANDMARKS) {
      if (Q.disc[lm.id]) continue;
      if (Math.hypot(x - lm.x, z - lm.z) <= lm.r) {
        Q.disc[lm.id] = 1;
        g.audio.discover();
        if (g.hud.toast) g.hud.toast(`Discovered: ${lm.name}`, `+${lm.reward} 🌸 added to your Care Points`, lm.icon);
        this.gain(lm.reward);
        if (g.menus.current === 'journal') g.menus.render();
        break;
      }
    }
  }
}
