import { clamp } from '../core/util.js';

// Procedural animation state selection and pose blending for the legacy bear rig.
// The same contract can later be driven by GLB AnimationMixer clips while the
// player physics controller remains authoritative.
export function poseBear(b, dt, sp, air, sq, vy, tm, options = {}) {
  const grounded = options.grounded !== undefined ? options.grounded : !air;
  const running = options.run !== undefined ? options.run : sp > 6.2;
  const landing = clamp(options.landing || 0, 0, 1);
  const sitting = !!options.sit;
  const moving = sp > .2;

  let state = 'idle';
  if (!grounded) state = vy > .55 ? 'jump' : 'fall';
  else if (sitting) state = 'sit';
  else if (landing > .02) state = 'land';
  else if (moving) state = running ? 'run' : 'walk';
  b.animationState = state;

  const gaitRate = state === 'run' ? 12.5 : state === 'walk' ? 8.2 : state === 'idle' ? 2.3 : 5.5;
  b.ph += dt * gaitRate;
  const gaitAmount = state === 'run' ? clamp(sp / 7.5, 0, 1) : state === 'walk' ? clamp(sp / 4.8, 0, 1) : 0;
  const swing = Math.sin(b.ph) * gaitAmount;
  const idleBreath = Math.sin(tm * 2.1 + b.ph0) * .012;

  // Target poses are blended toward the current pose each frame, avoiding
  // abrupt arm/leg changes when the player starts, stops or leaves the ground.
  let armLX = -swing * .85, armRX = swing * .85;
  let armLZ = 0, armRZ = 0;
  let legLX = swing * (state === 'run' ? 1.05 : .72);
  let legRX = -legLX;
  let bodyY = Math.abs(Math.sin(b.ph)) * .055 * gaitAmount;
  let bodyLean = state === 'run' ? -.12 : state === 'walk' ? -.035 : 0;
  let headX = Math.sin(b.ph * 2) * .025 * gaitAmount;
  let headZ = Math.sin(tm * .7 + b.ph0) * .018;

  if (state === 'idle') {
    armLX = -.035 + Math.sin(tm * 1.4 + b.ph0) * .025;
    armRX = armLX;
    bodyY = idleBreath;
  } else if (state === 'sit') {
    armLX = -.42 + Math.sin(tm * 1.2 + b.ph0) * .03;
    armRX = -.42 + Math.sin(tm * 1.2 + b.ph0) * .03;
    armLZ = .1;
    armRZ = -.1;
    legLX = -1.32;
    legRX = -1.32;
    bodyY = -.32 + idleBreath * .7;
    bodyLean = -.06;
    headX = Math.sin(tm * .9 + b.ph0) * .04;
  } else if (state === 'jump') {
    armLX = -2.35; armRX = -2.35;
    armLZ = .12; armRZ = -.12;
    legLX = -.48; legRX = -.48;
    bodyY += .025;
    headX = -.12;
  } else if (state === 'fall') {
    armLX = -1.55; armRX = -1.55;
    armLZ = .28; armRZ = -.28;
    legLX = .35; legRX = .35;
    headX = .12;
  } else if (state === 'land') {
    const impact = landing;
    armLX = -.65 * impact; armRX = -.65 * impact;
    legLX = .32 * impact; legRX = .32 * impact;
    bodyY = -.12 * impact;
    bodyLean = .06 * impact;
    headX = .12 * impact;
  }

  const smooth = 1 - Math.exp(-18 * Math.max(0, dt));
  const approach = (obj, key, target) => { obj[key] += (target - obj[key]) * smooth; };
  approach(b.armL.rotation, 'x', armLX);
  approach(b.armR.rotation, 'x', armRX);
  approach(b.armL.rotation, 'z', armLZ);
  approach(b.armR.rotation, 'z', armRZ);
  approach(b.legL.rotation, 'x', legLX);
  approach(b.legR.rotation, 'x', legRX);
  approach(b.body.rotation, 'x', bodyLean);
  approach(b.body.rotation, 'z', state === 'run' ? Math.sin(b.ph * .5) * .035 : 0);
  approach(b.head.rotation, 'x', headX);
  approach(b.head.rotation, 'z', headZ);

  const squash = clamp(sq, 0, .35);
  const targetScaleX = 1 + squash * .42 + (state === 'run' ? .015 : 0);
  const targetScaleY = 1 - squash + bodyY * .12;
  const targetScaleZ = 1 + squash * .42;
  approach(b.body.scale, 'x', targetScaleX);
  approach(b.body.scale, 'y', targetScaleY);
  approach(b.body.scale, 'z', targetScaleZ);
  approach(b.body.position, 'y', bodyY);

  // Subtle natural eye blink every ~3.5 seconds.
  if (b.eyeL && b.eyeR) {
    const blink = Math.pow(Math.max(0, Math.cos(tm * .88 + b.ph0 * 2.1)), 38);
    const ey = .085 * (1 - .86 * blink);
    b.eyeL.scale.y = ey;
    b.eyeR.scale.y = ey;
    if (b.shineL && b.shineR) {
      const showShine = blink < .4;
      b.shineL.visible = showShine;
      b.shineR.visible = showShine;
    }
  }
}

// Layer an emote on top of the locomotion pose (called after poseBear).
export function applyEmote(b, id, t) {
  const s = Math.sin;
  if (id === 'wave') { b.armR.rotation.x = -2.7; b.armR.rotation.z = .4 + s(t * 11) * .45; }
  else if (id === 'hug') { b.armL.rotation.x = b.armR.rotation.x = -1.4; b.armL.rotation.z = .55; b.armR.rotation.z = -.55; b.body.scale.y *= 1 - .04 * s(t * 6); }
  else if (id === 'dance') { b.body.position.y = Math.abs(s(t * 8)) * .3; b.body.rotation.z = s(t * 4) * .22; b.armL.rotation.x = -2.4 + s(t * 8) * .6; b.armR.rotation.x = -2.4 - s(t * 8) * .6; b.legL.rotation.x = s(t * 8) * .7; b.legR.rotation.x = -s(t * 8) * .7; }
  else if (id === 'clap') { b.armL.rotation.x = b.armR.rotation.x = -1.35; b.armL.rotation.z = .35 + s(t * 16) * .2; b.armR.rotation.z = -.35 - s(t * 16) * .2; }
  else if (id === 'sleep') {
    b.head.rotation.x = .5; b.body.scale.y *= 1 + .03 * s(t * 2); b.body.rotation.x = .08 * s(t * 1.5);
    if (b.eyeL && b.eyeR) { b.eyeL.scale.y = b.eyeR.scale.y = .012; }
    if (b.shineL && b.shineR) { b.shineL.visible = b.shineR.visible = false; }
  }
  else if (id === 'peekaboo') { const o = t < 1.4; b.armL.rotation.x = b.armR.rotation.x = o ? -2.6 : -1; b.armL.rotation.z = o ? .75 : .3; b.armR.rotation.z = o ? -.75 : -.3; }
  else if (id === 'kiss' || id === 'flykiss') { b.head.rotation.x = -.2; b.armR.rotation.x = -2.2 + (id === 'flykiss' ? s(t * 6) * .3 : 0); b.armR.rotation.z = -.2; }
  else if (id === 'feed') { b.armR.rotation.x = -2 + s(t * 6) * .2; b.armR.rotation.z = -.3; }
  else if (id === 'hands') { b.armL.rotation.z = -.9; b.armR.rotation.z = .9; b.armL.rotation.x = b.armR.rotation.x = -.4; }
}

// Layer a natural hand-holding arm pose on top of the locomotion pose.
export function applyHoldHands(b, side, tm = 0) {
  if (!b || !side) return;
  const sway = Math.sin(tm * 3.2) * .045;
  if (side === 'right') {
    b.armR.rotation.x = -.42 + sway;
    b.armR.rotation.z = .58;
  } else if (side === 'left') {
    b.armL.rotation.x = -.42 + sway;
    b.armL.rotation.z = -.58;
  }
}
