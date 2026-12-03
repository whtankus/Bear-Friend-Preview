// Small shared helpers.

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Seeded PRNG (mulberry32). The world layout depends on the exact sequence of
// calls, so the game creates ONE instance (seed 7) and every system draws from
// it in the same order the original main.js did.
export function createRng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// Escape text before it is placed inside an innerHTML template or attribute.
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

export function requireElement(id) {
  const el = document.getElementById(id);
  if (!el) throw new Error('Missing required element #' + id);
  return el;
}
