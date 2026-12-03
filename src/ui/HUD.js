import * as THREE from 'three';
import { requireElement } from '../core/util.js';
import { EMOTES } from '../interactions/Emotes.js';

// Top-bar stats, floating reaction text, contextual prompt, cozy toast
// notifications, tool buttons, garden/room button and keyboard shortcuts.
export class HUD {
  constructor(game) {
    this.game = game;
    this.cp = requireElement('cp');
    this.lv = requireElement('lv');
    this.pname = requireElement('pname');
    this.qdot = requireElement('qdot');
    this.fdot = requireElement('fdot');
    this.modeButton = requireElement('mode');

    const byId = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
    this.berries = byId('berries');
    this.zonechip = byId('zonechip');
    this.lvbar = byId('lvbar');
    this.jdot = byId('jdot');
    this.promptEl = byId('prompt');
    this.toastEl = byId('toast');
    this.hudEl = byId('hud');
    this.hudToggle = byId('hud-toggle');

    this._proj = new THREE.Vector3();
    this._floaters = new Set();
    this._toastTimer = null;
    this._lastStatus = '';

    const disposer = game.disposer;
    disposer.add(() => {
      this._floaters.forEach((el) => el.remove());
      this._floaters.clear();
      if (this._toastTimer) { clearTimeout(this._toastTimer); this._toastTimer = null; }
    });

    disposer.on(requireElement('tools'), 'click', (e) => {
      const b = e.target.closest('[data-p]');
      if (!b) return;
      game.audio.tone(660, .06, .04);
      const k = b.dataset.p;
      if (k === 'emotes') game.emotes.toggleTray();
      else game.menus.current === k ? game.menus.close() : game.menus.open(k);
    });

    if (this.hudToggle && this.hudEl && this.hudEl.classList) {
      disposer.on(this.hudToggle, 'click', (e) => {
        e.stopPropagation();
        this._toggleTips();
      });
    }

    if (this.promptEl) {
      disposer.on(this.promptEl, 'click', (e) => {
        e.stopPropagation();
        if (game.interaction) game.interaction.interact();
      });
      disposer.on(this.promptEl, 'pointerdown', (e) => e.stopPropagation());
    }

    disposer.on(window, 'keydown', (e) => {
      if (/INPUT/.test(e.target.tagName || '')) return;
      if (e.code === 'Escape') game.menus.close();
      if (e.code === 'KeyE') game.emotes.toggleTray();
      if (e.code === 'KeyF' && game.interaction) { e.preventDefault(); game.interaction.interact(); }
      if (e.code === 'KeyH') this._toggleTips();
      if (e.code === 'KeyJ') game.menus.current === 'journal' ? game.menus.close() : game.menus.open('journal');
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= EMOTES.length) game.emotes.play(EMOTES[n - 1][0]);
    });

    disposer.on(this.modeButton, 'click', (e) => {
      e.stopPropagation();
      game.audio.tone(660, .06, .04);
      game.travel(game.terrain.mode === 'room' ? 'garden' : 'room');
    });
    disposer.on(this.modeButton, 'pointerdown', (e) => e.stopPropagation());
  }

  _toggleTips() {
    if (!this.hudEl || !this.hudEl.classList) return;
    this.hudEl.classList.toggle('min');
    if (this.hudToggle) {
      this.hudToggle.textContent = this.hudEl.classList.contains('min') ? '+' : '−';
    }
  }

  setModeLabel(mode) {
    const svgTree = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l-5 7h3l-4 6h12l-4-6h3z"/><line x1="12" y1="16" x2="12" y2="21"/></svg>';
    const svgHome = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/><path d="M9 21v-6h6v6"/></svg>';
    if ('innerHTML' in this.modeButton) {
      this.modeButton.innerHTML = mode === 'room' ? svgTree : svgHome;
    } else {
      this.modeButton.textContent = mode === 'room' ? '🌳' : '🏠';
    }
    this.modeButton.title = mode === 'room' ? 'Go outside (or walk out the door)' : 'Go home (or walk in the front door)';
  }

  setPrompt(label) {
    if (!this.promptEl) return;
    if (!label) {
      this.promptEl.hidden = true;
      return;
    }
    this.promptEl.textContent = '';
    if (typeof document.createElement === 'function') {
      const kbd = document.createElement('kbd');
      kbd.textContent = 'F';
      const span = document.createElement('span');
      span.textContent = label;
      this.promptEl.appendChild(kbd);
      this.promptEl.appendChild(span);
    } else {
      this.promptEl.textContent = `[F] ${label}`;
    }
    this.promptEl.hidden = false;
  }

  toast(title, subtitle = '', icon = '✨') {
    if (!this.toastEl) return;
    this.toastEl.textContent = '';
    if (typeof document.createElement === 'function') {
      const b = document.createElement('b');
      b.textContent = `${icon} ${title}`;
      this.toastEl.appendChild(b);
      if (subtitle) {
        const s = document.createElement('span');
        s.textContent = subtitle;
        this.toastEl.appendChild(s);
      }
    } else {
      this.toastEl.textContent = `${icon} ${title}${subtitle ? ' — ' + subtitle : ''}`;
    }
    this.toastEl.hidden = false;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.hidden = true;
      this._toastTimer = null;
    }, 3400);
  }

  updateStatus(mode, dayNight, weatherState, zoneLabel) {
    if (!this.zonechip) return;
    let sky = '☀️';
    if (mode === 'garden') {
      const t = dayNight.t;
      if (weatherState === 'rain') sky = '🌧️';
      else if (weatherState === 'drizzle') sky = '🌦️';
      else if (dayNight.night > .45) sky = '🌙';
      else if (t > .58 && t < .76) sky = '🌅';
      else if (t < .14 || t > .94) sky = '🌤️';
    }
    const text = mode === 'room' ? zoneLabel : `${zoneLabel} · ${sky}`;
    if (text !== this._lastStatus) {
      this._lastStatus = text;
      this.zonechip.textContent = text;
    }
  }

  refresh() {
    const g = this.game, Q = g.save.data;
    this.cp.textContent = Q.cp;
    this.lv.textContent = g.quests.level;
    this.pname.textContent = Q.name;
    this.qdot.style.display = g.quests.hasClaimable() ? 'block' : 'none';
    this.fdot.style.display = Q.rq.length ? 'block' : 'none';
    if (this.berries) this.berries.textContent = Q.berries || 0;
    if (this.lvbar && this.lvbar.firstElementChild) {
      this.lvbar.firstElementChild.style.width = Math.round(g.quests.levelProgress * 100) + '%';
    }
    if (this.jdot) {
      const today = new Date().toDateString();
      this.jdot.style.display = !(Q.mail && Q.mail[today]) ? 'block' : 'none';
    }
  }

  floatUp(text, dx = 0, worldPos = null) {
    const g = this.game, P = g.player.physics, vp = this._proj;
    const tx = worldPos ? worldPos.x : P.x;
    const ty = (worldPos ? worldPos.y : P.y) + 3.4;
    const tz = worldPos ? worldPos.z : P.z;
    vp.set(tx, ty, tz).project(g.camera);
    if (vp.z > 1) return;
    const el = document.createElement('div');
    el.className = 'fl';
    el.textContent = text;
    el.style.left = ((vp.x * .5 + .5) * innerWidth + dx) + 'px';
    el.style.top = ((-vp.y * .5 + .5) * innerHeight) + 'px';
    document.body.appendChild(el);
    this._floaters.add(el);
    g.disposer.timeout(() => { el.remove(); this._floaters.delete(el); }, 1500);
  }
}
