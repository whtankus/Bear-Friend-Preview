import { log, fmt, auto, LISTEN } from './trace.mjs';

// Fake browser: DOM elements, window events, virtual clock, timers, rAF, audio, localStorage.
export function installEnv({ seed } = {}) {
  const g = globalThis;
  g.window = g;
  g.innerWidth = 800; g.innerHeight = 600; g.devicePixelRatio = 1;
  let clock = 1000;
  Object.defineProperty(g, 'performance', { value: { now: () => clock }, configurable: true, writable: true });

  // ---- listeners (all targets share this registry so leaks are countable)
  const ACTIVE = [];
  const addL = (target, tid, type, fn, opts) => {
    ACTIVE.push({ target, type, fn, once: !!(opts && opts.once) });
    LISTEN.push('+ ' + tid + ' ' + type);
  };
  const removeL = (target, tid, type, fn) => {
    const i = ACTIVE.findIndex((l) => l.target === target && l.type === type && l.fn === fn);
    if (i >= 0) { ACTIVE.splice(i, 1); LISTEN.push('- ' + tid + ' ' + type); }
  };
  const dispatch = (target, type, evt) => {
    for (const l of ACTIVE.filter((x) => x.target === target && x.type === type)) {
      if (l.once) { const i = ACTIVE.indexOf(l); if (i >= 0) ACTIVE.splice(i, 1); }
      l.fn(evt);
    }
  };
  g.addEventListener = (type, fn, opts) => addL(g, 'window', type, fn, opts);
  g.removeEventListener = (type, fn) => removeL(g, 'window', type, fn);

  // ---- elements
  const body = { children: [] };
  function makeEl(id, init = {}) {
    const raw = { _id: id, children: [], dataset: {}, hidden: false, _on: init.cls ? new Set(init.cls) : new Set(), __mock: 'el#' + id };
    const style = new Proxy({}, { set(t, p, v) { log('el#' + id + '.style.' + p + ' = ' + fmt(v)); t[p] = v; return true; } });
    raw.style = style;
    raw.classList = { toggle(n) { if (raw._on.has(n)) raw._on.delete(n); else raw._on.add(n); log('el#' + id + '.classList.toggle(' + n + ')'); } };
    raw.addEventListener = (type, fn, opts) => addL(el, 'el#' + id, type, fn, opts);
    raw.removeEventListener = (type, fn) => removeL(el, 'el#' + id, type, fn);
    raw.getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 120 });
    raw.setPointerCapture = () => {};
    raw.closest = () => null;
    raw.appendChild = (c) => { raw.children.push(c); c._parent = raw; };
    raw.remove = () => { if (raw._parent) { const i = raw._parent.children.indexOf(el); if (i >= 0) raw._parent.children.splice(i, 1); } };
    raw.getContext = () => auto('ctx2d');
    const el = new Proxy(raw, {
      set(t, p, v) {
        if (p === 'onclick') { if (t._onclick) removeL(el, 'el#' + id, 'click', t._onclick); t._onclick = v; if (v) addL(el, 'el#' + id, 'click', v); return true; }
        if (typeof p === 'string' && !p.startsWith('_') && p !== 'children') log('el#' + id + '.' + p + ' = ' + fmt(v));
        t[p] = v; return true;
      },
    });
    return el;
  }
  const ids = ['c', 'hud', 'stick', 'knob', 'jump', 'top', 'pname', 'cp', 'lv', 'qdot', 'fdot', 'tools', 'tray', 'sheet', 'sh-h', 'sh-t', 'sh-x', 'sh-b', 'mode', 'hint', 'err', 'fs', 'fres'];
  const els = {};
  for (const id of ids) els[id] = makeEl(id, id === 'tray' ? { cls: ['on'] } : {});
  els.sheet.hidden = true; LOG_SKIP_FIRST_hidden();
  function LOG_SKIP_FIRST_hidden() {}
  g.document = {
    hidden: false, body,
    getElementById: (id) => els[id] || null,
    createElement: (tag) => makeEl(tag),
  };
  body.appendChild = (c) => { body.children.push(c); c._parent = body; };

  // ---- timers + rAF on a virtual clock
  let timers = [], tid = 1, rafCb = null, rafId = 0;
  g.setTimeout = (fn, ms = 0) => { const id = tid++; timers.push({ id, at: clock + ms, fn, every: 0 }); return id; };
  g.setInterval = (fn, ms) => { const id = tid++; timers.push({ id, at: clock + ms, fn, every: ms }); return id; };
  g.clearTimeout = g.clearInterval = (id) => { timers = timers.filter((t) => t.id !== id); };
  g.requestAnimationFrame = (cb) => { rafCb = cb; return ++rafId; };
  g.cancelAnimationFrame = () => { rafCb = null; };
  const advance = (ms) => {
    const target = clock + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= target).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      clock = due.at;
      if (due.every) due.at += due.every; else timers = timers.filter((t) => t !== due);
      due.fn();
    }
    clock = target;
  };

  // ---- audio + storage
  const audioContexts = [];
  const dest = auto('Dest');
  g.AudioContext = class {
    constructor() { this.state = 'running'; this.destination = dest; audioContexts.push(this); log('AudioContext()'); }
    get currentTime() { return clock / 1000; }
    createOscillator() { return auto('Osc', null, { frequency: auto('Osc.frequency') }); }
    createGain() { return auto('Gain', null, { gain: auto('Gain.gain') }); }
    resume() {}
    close() { this.state = 'closed'; return Promise.resolve(); }
  };
  const ls = new Map(Object.entries(seed || {}));
  g.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => { log('ls.set ' + k + ' ' + v); ls.set(k, v); }, removeItem: (k) => ls.delete(k) };

  return {
    els, body, ACTIVE, audioContexts, dispatch, ls,
    get clock() { return clock; },
    get pendingRaf() { return rafCb !== null; },
    get timerCount() { return timers.length; },
    win: (type, evt) => dispatch(g, type, evt),
    // advance virtual time, then run one animation frame
    frame(dtMs) { advance(dtMs); const cb = rafCb; rafCb = null; if (cb) cb(clock); },
  };
}
