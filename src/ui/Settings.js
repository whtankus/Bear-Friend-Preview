// Push the saved settings into the live game (sound, music, volume, camera
// speed, day/night mode, shadows, pixel ratio). Called on load and on every change.
export function applySettings(game) {
  const s = game.save.data.set;
  const cycle = game.dayNight, audio = game.audio;
  cycle.auto = !!s.cyc;
  if (!cycle.auto) cycle.t = +s.tod;
  audio.sfx = !!s.snd;
  audio.music = !!s.mus;
  audio.volume = +s.vol;
  game.cameraRig.sens = +s.sens;
  game.lights.sun.castShadow = !!s.sh;
  const isTouch = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  game.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, s.hq ? (isTouch ? 1.5 : 2) : 1));
  game.resize();
}
