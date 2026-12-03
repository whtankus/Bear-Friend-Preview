import { clamp } from '../core/util.js';

const STORAGE_KEY = 'bfg-v1';
export const DEFAULT_SETTINGS = { snd: 1, mus: 1, vol: .6, sens: 1, sh: 1, hq: 1, cyc: 1, tod: .2 };

const today = () => new Date().toDateString();
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function cleanStrings(v, fallback) {
  if (!Array.isArray(v)) return fallback;
  return v.filter((s) => typeof s === 'string').map((s) => s.slice(0, 40)).slice(0, 100);
}

// Copy a { key: value } map, keeping only sane keys and mapping each value.
function cleanMap(v, mapValue) {
  const out = {};
  if (!isObject(v)) return out;
  for (const k of Object.keys(v).slice(0, 64)) {
    if (k === '__proto__' || k.length > 32) continue;
    out[k] = mapValue(v[k]);
  }
  return out;
}

// Turn whatever was in localStorage into a well-formed save. Valid saves load
// exactly as before; wrong types, NaN, out-of-range values and prototype keys
// are replaced by defaults instead of crashing the UI later.
export function sanitizeSave(raw) {
  const q = {
    p: {}, c: {}, cp: 0, day: today(), name: 'Honey', fr: ['Mochi'], rq: ['Honey Bear'], sent: {}, fur: 0,
    set: { ...DEFAULT_SETTINGS },
  };
  if (!isObject(raw)) return q;
  q.p = cleanMap(raw.p, (x) => Math.max(0, num(x, 0)));
  q.c = cleanMap(raw.c, (x) => (x ? 1 : 0));
  q.cp = Math.max(0, num(raw.cp, 0));
  if (typeof raw.day === 'string') q.day = raw.day;
  if (typeof raw.name === 'string' && raw.name.length) q.name = raw.name.slice(0, 12);
  q.fr = cleanStrings(raw.fr, q.fr);
  q.rq = cleanStrings(raw.rq, q.rq);
  q.sent = cleanMap(raw.sent, (x) => (x ? 1 : 0));
  q.fur = Number.isInteger(raw.fur) && raw.fur >= 0 ? raw.fur : 0;
  if ('acc' in raw) q.acc = Number.isInteger(raw.acc) && raw.acc >= 0 ? raw.acc : 0;
  if ('bond' in raw) q.bond = Math.max(0, num(raw.bond, 0));
  if ('berries' in raw) q.berries = Math.max(0, Math.floor(num(raw.berries, 0)));
  if ('disc' in raw) q.disc = cleanMap(raw.disc, (x) => (x ? 1 : 0));
  if ('mail' in raw) q.mail = cleanMap(raw.mail, (x) => (x ? 1 : 0));
  if (isObject(raw.set)) {
    const s = raw.set, d = DEFAULT_SETTINGS;
    for (const k of ['snd', 'mus', 'sh', 'hq', 'cyc']) if (k in s) q.set[k] = s[k] ? 1 : 0;
    q.set.vol = clamp(num(s.vol, d.vol), 0, 1);
    q.set.sens = clamp(num(s.sens, d.sens), .5, 2);
    q.set.tod = clamp(num(s.tod, d.tod), 0, 1);
  }
  // Daily quests reset when the date changes.
  if (q.day !== today()) { q.p = {}; q.c = {}; q.day = today(); }
  return q;
}

// Progress, quests, care points, friends and settings, kept in localStorage.
// `data` is the single live object the rest of the game reads and mutates.
export class SaveManager {
  constructor() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (err) { /* corrupt or blocked */ }
    this.data = sanitizeSave(raw);
  }
  save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data)); } catch (err) { /* quota or blocked */ }
  }
}
