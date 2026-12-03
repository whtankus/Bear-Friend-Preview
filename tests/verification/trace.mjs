// Shared trace log + generic recording mocks used by the harness.
export const LOG = [];
export const LISTEN = [];
export const log = (s) => LOG.push(s);

export function fmt(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? String(+v.toFixed(5)) : String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === null || v === undefined || typeof v === 'boolean') return String(v);
  if (v.__vec) return '(' + [v.x, v.y, v.z].map(fmt).join(',') + ')';
  if (v.__mock) return '<' + v.__mock + '>';
  if (typeof v === 'function') return 'fn';
  if (ArrayBuffer.isView(v)) {
    let s = 0;
    for (let i = 0; i < v.length; i++) s += v[i] * ((i % 7) + 1);
    return v.constructor.name + '(' + v.length + ',' + (+s.toFixed(4)) + ')';
  }
  if (Array.isArray(v)) return '[' + v.map(fmt).join(',') + ']';
  if (typeof v === 'object') return '{' + Object.keys(v).map((k) => k + ':' + fmt(v[k])).join(',') + '}';
  return String(v);
}
const fa = (args) => args.map(fmt).join(',');

// Callable recording proxy: unknown properties become sub-mocks, calls are logged
// and return the owner (so chained calls like color.set(..).lerp(..) work), property
// writes are logged and remembered, reads of unset numbers coerce to 0.
export function auto(label, parent = null, store = {}) {
  const proxy = new Proxy(function () {}, {
    get(t, p) {
      if (p === Symbol.toPrimitive) return () => 0;
      if (typeof p === 'symbol') return undefined;
      if (p === '__mock') return label;
      if (p.startsWith('__')) return store[p];
      if (p === 'then') return undefined;
      if (p in store) return store[p];
      const sub = auto(label + '.' + p, proxy);
      store[p] = sub;
      return sub;
    },
    set(t, p, v) {
      if (typeof p !== 'symbol') {
        log(label + '.' + p + ' = ' + fmt(v) + (p === 'needsUpdate' && store.array ? ' sum=' + fmt(store.array) : ''));
        store[p] = v;
      }
      return true;
    },
    has(t, p) { return p in store; },
    apply(t, self, args) { log(label + '(' + fa(args) + ')'); return parent || proxy; },
  });
  return proxy;
}

// Real-valued 3-vector (so positions flow through the simulation) with logging.
export function vec(label, x = 0, y = 0, z = 0) {
  const raw = { x, y, z, __vec: true };
  const api = {
    set(a, b, c) { log(label + '.set(' + fa([a, b, c]) + ')'); raw.x = a; raw.y = b; raw.z = c; return proxy; },
    setScalar(s) { log(label + '.setScalar(' + fa([s]) + ')'); raw.x = raw.y = raw.z = s; return proxy; },
    copy(v) { log(label + '.copy(' + fa([v]) + ')'); raw.x = v.x; raw.y = v.y; raw.z = v.z; return proxy; },
    lerp(v, a) { log(label + '.lerp(' + fa([v, a]) + ')'); raw.x += (v.x - raw.x) * a; raw.y += (v.y - raw.y) * a; raw.z += (v.z - raw.z) * a; return proxy; },
    project() { log(label + '.project()'); raw.x = .1; raw.y = .2; raw.z = .3; return proxy; },
  };
  const proxy = new Proxy(raw, {
    get(t, p) { if (p in api) return api[p]; if (p === Symbol.toPrimitive) return () => 0; return t[p]; },
    set(t, p, v) { if (typeof p !== 'symbol') log(label + '.' + p + ' = ' + fmt(v)); t[p] = v; return true; },
  });
  return proxy;
}
