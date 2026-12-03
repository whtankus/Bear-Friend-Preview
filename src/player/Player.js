import { PlayerPhysics } from './PlayerPhysics.js';
import { poseBear, applyHoldHands } from '../characters/CharacterAnimation.js';

// Ties the physics state to the bear mesh: fixed-step update, per-frame
// interpolation, locomotion pose, emote layering, footstep / jump / landing
// sounds, splash/dust particles and quest tracking. Physics stays authoritative.
export class Player {
  constructor(game, bear) {
    this.game = game;
    this.bear = bear;
    this.physics = new PlayerPhysics(game.terrain);
    this.ix = 0; this.iy = 0; this.iz = 0;
    this._axes = { mx: 0, mz: 0, run: false };
    this._wasGrounded = true;
    this._landTimer = 0;
  }

  fixedUpdate(dt) {
    const g = this.game;
    this.physics.snapshot();
    g.input.read(this._axes);
    if (g.interaction && g.interaction.sitting) {
      if (Math.hypot(this._axes.mx, this._axes.mz) > .25 || this.physics.buf > 0) {
        g.interaction.standUp();
      } else {
        return;
      }
    }
    if (g.holdHands?.role === 'follower') {
      if (this.physics.buf > 0) {
        this.physics.buf = 0;
        g.holdHands.release('Let go of hands');
      } else {
        return;
      }
    }
    this.physics.speedScale = g.terrain.mode === 'garden' && g.extras && g.extras.water ? .62 : 1;
    this.physics.step(dt, this._axes, g.cameraRig.yaw, g.terrain.mode === 'room' ? g.room.colliders : g.environment.colliders);
  }

  update(dt, alpha, tm) {
    const g = this.game, P = this.physics, bear = this.bear;
    const ix = P.px + (P.x - P.px) * alpha, iy = P.py + (P.y - P.py) * alpha, iz = P.pz + (P.z - P.pz) * alpha;
    this.ix = ix; this.iy = iy; this.iz = iz;
    const sp = Math.hypot(P.vx, P.vz), air = !P.ground;
    const sitting = !!(g.interaction && g.interaction.sitting);

    // Detect the airborne-to-ground transition for a short landing pose.
    if (!P.ground) this._wasGrounded = false;
    else if (!this._wasGrounded) {
      this._wasGrounded = true;
      this._landTimer = .22;
    }
    this._landTimer = Math.max(0, this._landTimer - dt);

    bear.root.position.set(ix, iy, iz);
    bear.root.rotation.y = P.pf + Math.atan2(Math.sin(P.face - P.pf), Math.cos(P.face - P.pf)) * alpha;
    P.sq = Math.max(0, P.sq - dt * 1.6);
    const running = this._axes.run && sp > 5.4;
    poseBear(bear, dt, sp, air, P.sq, P.vy, tm, {
      grounded: P.ground,
      run: running,
      landing: this._landTimer / .22,
      sit: sitting,
    });
    if (g.holdHands?.isHolding) applyHoldHands(bear, g.holdHands.side, tm);
    g.emotes.updatePlayer(dt, bear, sp, air);
    {
      const sg = Math.sin(bear.ph) > 0;
      if (sg !== bear.sg) {
        bear.sg = sg;
        if (P.ground && sp > 1.5 && !sitting) {
          const surf = g.surfaceAt(ix, iz);
          g.audio.step(surf);
          if (g.particles) {
            if (surf === 'water') g.particles.burst(ix, iy + .25, iz, 0xcff4ff, 4, 1.8, 9, .65);
            else if (running && surf !== 'floor') g.particles.spawn(ix, iy + .12, iz, { color: 0xe6dcc8, vy: .9, gravity: 3, life: .38, scale: .8 });
          }
        }
      }
    }
    if (P.ev) {
      const inWater = g.terrain.mode === 'garden' && g.extras && g.extras.water;
      if (P.ev === 'l' && inWater) {
        g.audio.splash(.6);
        if (g.particles) g.particles.burst(ix, iy + .3, iz, 0xcff4ff, 9, 2.7, 9, .85);
      } else if (P.ev === 'l' && g.particles) {
        g.particles.burst(ix, iy + .12, iz, 0xeae2d0, 5, 1.5, 5, .7);
      }
      if (P.ev === 'j') { g.audio.tone(420, .18, .05, 'sine', 0, 1.7); g.quests.track('jump'); }
      else g.audio.tone(170, .09, .04, 'triangle', 0, .6);
      P.ev = null;
    }
  }
}
