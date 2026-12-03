const PENTATONIC = [523, 587, 659, 784, 880, 1047];

// Small synthesised sound effects, a soft ambient music loop and a living soundscape
// (flowing water, wind, rain, birds, crickets, an owl, a clock indoors) plus footsteps
// that change with the surface. Everything is Web Audio; no audio files are needed.
// The AudioContext is created lazily on the first user gesture (browser autoplay
// rules) and closed again on dispose. Noise based layers are skipped quietly when the
// browser (or test harness) lacks buffer / filter nodes.
export class AudioManager {
  constructor({ disposer, rng }) {
    this.rng = rng;
    this.ctx = null;
    this.sfx = true;
    this.music = true;
    this.volume = .6;
    this._disposed = false;
    this._noise = null;
    this._layers = null;
    this._birdT = 2;
    this._cricketT = 0;
    this._owlT = 25;
    this._clockT = 0;
    this._fireT = 0;

    disposer.on(window, 'pointerdown', () => this.context(), { once: true });
    disposer.on(window, 'keydown', () => this.context(), { once: true });
    disposer.interval(() => this._musicTick(), 2800);
    disposer.add(() => this._close());
  }

  context() {
    if (this._disposed) return null;
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (err) { /* no audio */ }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  tone(f, d = .15, v = .05, type = 'sine', when = 0, slide = 0) {
    if (!this.sfx) return;
    const a = this.context();
    if (!a) return;
    const t = a.currentTime + when, o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + d);
    g.gain.setValueAtTime(Math.max(.0002, v * this.volume), t);
    g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g);
    g.connect(a.destination);
    o.start(t);
    o.stop(t + d + .03);
  }

  notes(freqs, d = .12, v = .05, type) {
    freqs.forEach((f, i) => this.tone(f, d * 1.7, v, type, i * d));
  }

  // ---- noise helpers -----------------------------------------------------------------
  _canNoise(a) {
    return !!(a && a.createBuffer && a.createBufferSource && a.createBiquadFilter && a.sampleRate);
  }

  _noiseBuffer(a) {
    if (this._noise) return this._noise;
    const len = Math.floor(a.sampleRate * 2), buf = a.createBuffer(1, len, a.sampleRate), data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + .02 * white) / 1.02;         // brown-ish noise: soft and natural
      data[i] = last * 3.5 + white * .25;
    }
    this._noise = buf;
    return buf;
  }

  // A short filtered noise puff (footstep on grass, splash, rustle).
  burst(type, freq, d, v, q = .8) {
    if (!this.sfx) return false;
    const a = this.context();
    if (!this._canNoise(a)) return false;
    const t = a.currentTime, src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = this._noiseBuffer(a);
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(Math.max(.0002, v * this.volume), t);
    g.gain.exponentialRampToValueAtTime(.0001, t + d);
    src.connect(f); f.connect(g); g.connect(a.destination);
    src.start(t, Math.random() * 1.5); src.stop(t + d + .03);
    return true;
  }

  // ---- surface sounds ----------------------------------------------------------------
  step(surface = 'grass') {
    const r = this.rng() * 40;
    switch (surface) {
      case 'floor': this.tone(170 + r, .06, .02, 'triangle'); this.tone(880 + r * 4, .018, .006, 'square'); break;
      case 'wood':
        this.tone(105 + r, .11, .05, 'triangle', 0, .6);
        this.burst('bandpass', 1700, .03, .02, 2);
        if (this.rng() < .1) this.creak();
        break;
      case 'stone': this.tone(360 + r * 3, .04, .03, 'square'); this.burst('highpass', 2400, .03, .02); break;
      case 'water':
        if (!this.burst('bandpass', 1100, .2, .06, .6)) this.tone(500, .1, .03, 'sine', 0, .6);
        this.tone(420 + r * 4, .09, .016, 'sine', .02, 1.5);
        break;
      case 'dirt':
        if (!this.burst('bandpass', 850, .07, .04, 1.2)) this.tone(130 + r, .05, .03, 'triangle');
        break;
      default:
        if (!this.burst('lowpass', 1500 + r * 20, .08, .045)) this.tone(150 + r, .05, .02, 'triangle');
    }
  }

  creak() {
    this.tone(210, .32, .014, 'sawtooth', 0, .72);
    this.tone(322, .25, .008, 'sawtooth', .04, .8);
  }

  splash(vol = 1) {
    if (!this.burst('bandpass', 1300, .35, .07 * vol, .5)) this.tone(520, .2, .04 * vol, 'sine', 0, .5);
    this.tone(700, .12, .02 * vol, 'sine', .03, .6);
  }

  quack(vol = 1) {
    this.tone(480, .09, .035 * vol, 'square', 0, .72);
    this.tone(430, .08, .03 * vol, 'square', .11, .75);
  }

  door() {
    this.tone(150, .5, .03, 'sawtooth', 0, 1.9);
    this.tone(110, .12, .05, 'triangle', .52, .6);
  }

  pet() {
    this.notes([523, 659, 784], .08, .045, 'sine');
  }

  berry() {
    this.tone(680, .07, .045, 'triangle', 0, 1.35);
    this.tone(920, .09, .035, 'sine', .06, 1.2);
  }

  sip() {
    this.tone(440, .12, .035, 'sine', 0, 1.3);
    this.notes([587, 784], .09, .035, 'sine');
  }

  mail() {
    this.notes([523, 659, 784, 1047], .07, .045, 'triangle');
  }

  discover() {
    this.notes([523, 659, 784, 988, 1319], .09, .05, 'sine');
  }

  // ---- ambience ---------------------------------------------------------------------
  _initLayers(a) {
    if (this._layers || !this._canNoise(a)) return;
    const buf = this._noiseBuffer(a), make = (type, freq, q) => {
      const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      src.buffer = buf; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(a.destination); src.start();
      return { src, g };
    };
    this._layers = {
      water: make('bandpass', 760, .55),
      wind: make('lowpass', 420, .4),
      rain: make('highpass', 2400, .3),
    };
  }

  _set(layer, value, now) {
    if (!layer) return;
    const g = layer.g.gain, v = Math.max(0, value * this.volume);
    if (g.setTargetAtTime) g.setTargetAtTime(v, now, .45); else g.value = v;
  }

  // Called every frame. s = { indoors, night, water (0..1 closeness to water), rain (0..1) }.
  ambient(dt, s) {
    if (this._disposed || !this.ctx || document.hidden) return;
    const a = this.ctx, now = a.currentTime;
    this._initLayers(a);
    const on = this.sfx;
    if (this._layers) {
      const out = on ? 1 : 0, muffle = s.indoors ? .3 : 1;
      this._set(this._layers.water, s.indoors ? 0 : .16 * s.water * out, now);
      this._set(this._layers.wind, (.05 + .05 * Math.sin(now * .21) ** 2 + s.rain * .09) * out * muffle, now);
      this._set(this._layers.rain, .05 * s.rain * out * muffle, now);
    }
    if (!on) return;
    if (s.indoors) {
      this._clockT -= dt;
      if (this._clockT <= 0) { this._clockT = 1; this.tone(1500, .014, .008, 'square'); this.tone(1180, .014, .005, 'square', .5); }
      return;
    }
    const day = 1 - s.night;
    this._birdT -= dt;
    if (this._birdT <= 0 && day > .4 && s.rain < .6) {
      this._birdT = 1.6 + this.rng() * 5.5;
      this._bird();
    }
    this._cricketT -= dt;
    if (this._cricketT <= 0 && s.night > .45) {
      this._cricketT = .55;
      for (let i = 0; i < 3; i++) this.tone(4200 + this.rng() * 250, .035, .006, 'sine', i * .06);
    }
    this._owlT -= dt;
    if (this._owlT <= 0 && s.night > .6) {
      this._owlT = 22 + this.rng() * 25;
      this.tone(360, .5, .02, 'sine', 0, .9); this.tone(310, .7, .02, 'sine', .65, .88);
    }
    this._fireT -= dt;
    if (this._fireT <= 0 && (s.fire || 0) > .15) {
      this._fireT = .18 + this.rng() * .35;
      this.burst('highpass', 2800 + this.rng() * 1400, .03, .02 * s.fire, 2.2);
    }
  }

  _bird() {
    const kind = (this.rng() * 3) | 0, base = 2100 + this.rng() * 1500, n = 2 + ((this.rng() * 3) | 0);
    for (let i = 0; i < n; i++) {
      if (kind === 0) this.tone(base + i * 120, .07, .014, 'sine', i * .1, 1.35);
      else if (kind === 1) this.tone(base * (i % 2 ? 1.18 : 1), .09, .012, 'triangle', i * .13, .9);
      else this.tone(base - i * 150, .1, .012, 'sine', i * .08, 1.6);
    }
  }

  _musicTick() {
    if (this.music && this.sfx && this.ctx && !document.hidden) {
      const rng = this.rng;
      this.tone(PENTATONIC[(rng() * 6) | 0] / 2, 2.2, .02);
      if (rng() < .5) this.tone(PENTATONIC[(rng() * 6) | 0], 1.6, .012, 'sine', .5);
    }
  }

  _close() {
    this._disposed = true;
    const c = this.ctx;
    this.ctx = null;
    this._layers = null;
    if (!c) return;
    try {
      const p = c.close();
      if (p && p.catch) p.catch(() => {});
    } catch (err) { /* already closed */ }
  }
}
