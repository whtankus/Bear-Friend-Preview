import * as THREE from 'three';
import { applyEmote } from '../characters/CharacterAnimation.js';
import { requireElement } from '../core/util.js';

// id, icon, label, sound arpeggio
export const EMOTES = [
  ['wave', '👋', 'Wave', [659, 784]], ['hug', '🤗', 'Hug', [392, 523, 659]], ['kiss', '💋', 'Kiss', [880, 1047]],
  ['flykiss', '😘', 'Blow kiss', [1047, 1319, 1568]], ['hands', '🫶', 'Open arms', [523, 659]],
  ['dance', '💃', 'Dance', [523, 659, 784, 659, 880, 784]], ['clap', '👏', 'Clap', [880, 880, 988]],
  ['peekaboo', '🙈', 'Peekaboo', [659, 523, 784]], ['feed', '🍓', 'Snack', [784, 988]], ['sleep', '💤', 'Sleep', [392, 330, 262]],
];
// Floating emoji shown above the player for each emote.
const FLOATERS = {
  hug: ['💗', '💕', '💖'], kiss: ['💋', '💗'], flykiss: ['😘', '💗', '✨'], dance: ['♪', '♫', '✨'], clap: ['👏', '✨'],
  peekaboo: ['🙈', '👀'], feed: ['🍓', '😋'], sleep: ['💤', '💤', '💤'],
};

// Emote state, the emote tray, clicking bears in 3D to greet/pet, and
// applying the active emote to the player and (slightly delayed) companion bear.
export class Emotes {
  constructor(game) {
    this.game = game;
    this.id = null;   // active emote
    this.t = 0;
    this.dur = 2.4;
    this.pairId = null;
    this.pairT = 0;
    this.selectedBear = 'player';
    this._raycaster = null;
    this._pointer = null;
    this._down = null;
    this.canvas = typeof document !== 'undefined' ? document.getElementById('c') : null;
    this.tray = requireElement('tray');
    this.tray.innerHTML = EMOTES.map((x) => '<button data-e="' + x[0] + '" title="' + x[2] + '">' + x[1] + '<small>' + x[2] + '</small></button>').join('');
    if (this.canvas && typeof this.canvas.addEventListener === 'function') {
      game.disposer.on(this.canvas, 'pointerdown', (e) => { this._down = { x: e.clientX, y: e.clientY }; });
      game.disposer.on(this.canvas, 'pointerup', (e) => this._pickBear(e));
    }
    game.disposer.on(this.tray, 'click', (e) => {
      const b = e.target.closest('[data-e]');
      if (b) this.play(b.dataset.e);
    });
  }

  _pickBear(event) {
    if (!this._down || Math.hypot(event.clientX - this._down.x, event.clientY - this._down.y) > 7) return;
    this._down = null;
    if (!this._raycaster) this._raycaster = new THREE.Raycaster();
    if (!this._pointer) this._pointer = new THREE.Vector2();
    const rect = this.canvas.getBoundingClientRect();
    this._pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this._raycaster.setFromCamera(this._pointer, this.game.camera);
    const roots = [this.game.playerBear.root, this.game.companionBear.root];
    const hits = this._raycaster.intersectObjects(roots, true);
    if (!hits.length) return;
    let node = hits[0].object;
    while (node.parent && node !== roots[0] && node !== roots[1]) node = node.parent;
    this.selectedBear = node === roots[1] ? 'companion' : 'player';
    if (this.selectedBear === 'companion' && this.game.interaction) {
      this.game.interaction.interact('companion');
    } else {
      this.play(this.id === 'wave' ? 'dance' : 'wave');
    }
  }

  toggleTray() {
    this.tray.classList.toggle('on');
  }

  play(id) {
    const g = this.game, d = EMOTES.find((x) => x[0] === id);
    if (!d) return;
    if (id === 'dance' && g.interaction && g.interaction.sitting) g.interaction.standUp();
    this.id = id;
    this.t = 0;
    this.pairId = id;
    this.pairT = 0;
    this.dur = id === 'sleep' ? 4 : 2.4;
    g.audio.notes(d[3], .12, .05);
    (FLOATERS[id] || [d[1]]).forEach((e, i) => g.disposer.timeout(() => g.hud.floatUp(e, (i - 1) * 26), i * 220));
    g.quests.track(id);
    if (id === 'kiss' || id === 'flykiss') g.quests.track('kiss');
  }

  // Advance the active emote and apply it to the player's bear; it ends on
  // timeout, or as soon as the player moves or leaves the ground.
  updatePlayer(dt, bear, speed, air) {
    if (!this.id) return;
    this.t += dt;
    this.pairT += dt;
    if (this.t > this.dur || speed > 1.5 || air) { this.id = null; this.pairId = null; }
    else {
      applyEmote(bear, this.id, this.t);
      if (this.pairId && this.game.companionBear) applyEmote(this.game.companionBear, this.pairId, this.pairT + .12);
    }
  }

  applyDelayed(bear) {
    if (this.id) applyEmote(bear, this.id, this.t + .3);
  }
}
