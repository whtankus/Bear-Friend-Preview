// Tracks every DOM listener, timer and teardown callback the game registers so
// Game.dispose() can release all of them (page teardown, Vite HMR, tests).
export class Disposer {
  constructor() {
    this.disposed = false;
    this._teardown = [];
    this._timeouts = new Set();
  }

  on(target, type, handler, options) {
    if (this.disposed) return;
    target.addEventListener(type, handler, options);
    this._teardown.push(() => target.removeEventListener(type, handler, options));
  }

  timeout(fn, ms) {
    if (this.disposed) return null;
    const id = setTimeout(() => {
      this._timeouts.delete(id);
      fn();
    }, ms);
    this._timeouts.add(id);
    return id;
  }

  interval(fn, ms) {
    if (this.disposed) return null;
    const id = setInterval(fn, ms);
    this._teardown.push(() => clearInterval(id));
    return id;
  }

  // Register any other cleanup (close an AudioContext, remove an element, ...).
  add(fn) {
    if (this.disposed) { fn(); return; }
    this._teardown.push(fn);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const id of this._timeouts) clearTimeout(id);
    this._timeouts.clear();
    for (let i = this._teardown.length - 1; i >= 0; i--) {
      try { this._teardown[i](); } catch (err) { console.error('[Disposer]', err); }
    }
    this._teardown.length = 0;
  }
}
