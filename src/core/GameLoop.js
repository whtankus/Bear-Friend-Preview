// Fixed-step simulation + variable-rate render loop.
// A visibility change resets the time baseline so returning from a background
// tab never injects a large catch-up delta into player/world simulation.
export class GameLoop {
  constructor({ step, frame, onError, fixedStep = 1 / 60, maxSteps = 5, maxDelta = 0.1, maxConsecutiveErrors = 30 }) {
    this.step = step;
    this.frame = frame;
    this.onError = onError;
    this.fixedStep = fixedStep;
    this.maxSteps = maxSteps;
    this.maxDelta = maxDelta;
    this.maxConsecutiveErrors = maxConsecutiveErrors;
    this.time = 0;
    this._acc = 0;
    this._last = 0;
    this._raf = 0;
    this._running = false;
    this._errors = 0;
    this._hidden = typeof document !== 'undefined' && document.hidden;
    this._onVisibility = this._onVisibility.bind(this);
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', this._onVisibility);
    }
    this._tick = this._tick.bind(this);
  }

  get running() { return this._running; }

  _onVisibility() {
    this._hidden = !!document.hidden;
    this._last = performance.now();
    this._acc = 0;
    if (this._hidden) {
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = 0;
    } else if (this._running && !this._raf) {
      this._raf = requestAnimationFrame(this._tick);
    }
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._last = performance.now();
    if (!this._hidden) this._raf = requestAnimationFrame(this._tick);
  }

  stop() {
    this._running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
  }

  dispose() {
    this.stop();
    if (typeof document !== 'undefined' && document.removeEventListener) {
      document.removeEventListener('visibilitychange', this._onVisibility);
    }
  }

  _tick(now) {
    this._raf = 0;
    if (!this._running || this._hidden) return;
    this._raf = requestAnimationFrame(this._tick);
    try {
      this._advance(now);
      this._errors = 0;
    } catch (err) {
      this._errors++;
      console.error('[GameLoop] frame error', err);
      if (this._errors >= this.maxConsecutiveErrors) {
        this.stop();
        if (this.onError) this.onError(err);
      }
    }
  }

  _advance(now) {
    const dt = Math.min(this.maxDelta, Math.max(0, (now - this._last) / 1000));
    this._last = now;
    this._acc += dt;
    this.time += dt;
    let n = 0;
    while (this._acc >= this.fixedStep && n < this.maxSteps) {
      this.step(this.fixedStep);
      this._acc -= this.fixedStep;
      n++;
    }
    if (n === this.maxSteps) this._acc = 0;
    this.frame(dt, this._acc / this.fixedStep, this.time);
  }
}
