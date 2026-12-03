import { clamp } from '../core/util.js';

// The player's simulation state and fixed-step movement: camera-relative
// acceleration, room prop collisions, jump buffering + coyote time, gravity,
// ground snapping and facing. (A small built-in controller, not Rapier.)
export class PlayerPhysics {
  constructor(terrain) {
    this.terrain = terrain;
    this.x = 0; this.z = 6; this.y = terrain.height(0, 6);
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.ground = true;
    this.face = Math.PI;
    this.coy = 0;
    this.buf = 0;
    this.sq = 0;
    this.px = 0; this.py = 0; this.pz = 0; this.pf = 0;
    this.ev = null;
    this.speedScale = 1;   // < 1 while wading through water
  }

  bufferJump() { this.buf = .12; }
  snapshot() { this.px = this.x; this.py = this.y; this.pz = this.z; this.pf = this.face; }

  resetTo(x, z) {
    this.x = x; this.z = z; this.y = this.terrain.height(x, z);
    this.vx = this.vz = this.vy = 0;
    this.snapshot();
  }

  step(dt, input, yaw, colliders) {
    const mode = this.terrain.mode;
    const mx = input.mx, mz = input.mz, run = input.run;
    const len = Math.hypot(mx, mz), mag = Math.min(1, len);
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    let tx = 0, tz = 0;
    if (len > .05) {
      const wx = (cs * mx + sn * mz) / len, wz = (-sn * mx + cs * mz) / len, sp = (run ? 9 : 5.2) * mag * this.speedScale;
      tx = wx * sp;
      tz = wz * sp;
    }
    const ac = this.ground ? (len > .05 ? 40 : 48) : 14, dx = tx - this.vx, dz = tz - this.vz, d = Math.hypot(dx, dz), m = ac * dt;
    if (d <= m) { this.vx = tx; this.vz = tz; } else { this.vx += dx / d * m; this.vz += dz / d * m; }
    const bx = this.terrain.boundX, bz = this.terrain.boundZ;
    this.x = clamp(this.x + this.vx * dt, -bx, bx);
    this.z = clamp(this.z + this.vz * dt, -bz, bz);
    if (colliders && colliders.length) {
      for (const o of colliders) {
        const ox = this.x - o.x, oz = this.z - o.z, od = Math.hypot(ox, oz), mr = o.r + .55;
        if (od < mr && od > 0) { this.x = o.x + ox / od * mr; this.z = o.z + oz / od * mr; }
      }
    }
    this.buf = Math.max(0, this.buf - dt);
    if (this.buf > 0 && (this.ground || this.coy > 0)) {
      this.vy = 9.2; this.ground = false; this.coy = 0; this.buf = 0; this.ev = 'j';
    }
    this.vy -= 26 * dt;
    this.y += this.vy * dt;
    const g = this.terrain.height(this.x, this.z);
    if (this.y <= g || (this.ground && this.vy <= 0 && this.y - g < .3)) {
      if (!this.ground && this.vy < -5) { this.sq = Math.min(.35, -this.vy * .025); this.ev = 'l'; }
      this.y = g; this.vy = 0; this.ground = true; this.coy = .1;
    } else {
      this.ground = false;
      this.coy = Math.max(0, this.coy - dt);
    }
    if (Math.hypot(this.vx, this.vz) > .4) {
      const t = Math.atan2(this.vx, this.vz);
      let df = t - this.face;
      df = Math.atan2(Math.sin(df), Math.cos(df));
      this.face += df * (1 - Math.exp(-14 * dt));
    }
  }
}
