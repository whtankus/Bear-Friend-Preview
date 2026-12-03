import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LOG } from './trace.mjs';
import { installEnv } from './env.mjs';
import { runScenario } from './scenario.mjs';
import { REGISTRY } from './mock-three.mjs';
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src') + path.sep;
const url = (p) => pathToFileURL(SRC + p).href;
const { Game } = await import(url('core/Game.js'));
const { GameLoop } = await import(url('core/GameLoop.js'));
const { sanitizeSave } = await import(url('systems/SaveManager.js'));
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  PASS', msg); } else { fail++; console.log('  FAIL', msg); } };
const quiet = console.error; const silence = () => { console.error = () => {}; }; const unsilence = () => { console.error = quiet; };

console.log('T1 dispose releases everything');
{
  const env = installEnv(); const r0 = REGISTRY.length;
  const game = new Game(); game.start();
  runScenario(env, 160);
  env.win('keydown', { type: 'keydown', code: 'Digit2', key: '2', target: { tagName: 'BODY' }, preventDefault() {} }); // emote -> floating text timers
  env.frame(16);
  const before = { listeners: env.ACTIVE.length, timers: env.timerCount, floaters: env.body.children.length, ctx: env.audioContexts.length };
  console.log('   before dispose:', JSON.stringify(before));
  ok(before.listeners > 10 && before.timers > 0 && before.floaters > 0 && before.ctx === 1, 'test setup has live listeners/timers/floaters/audio');
  game.dispose();
  ok(env.ACTIVE.length === 0, 'all DOM/window listeners removed (' + env.ACTIVE.length + ' left)');
  ok(env.timerCount === 0, 'all timeouts/intervals cleared (' + env.timerCount + ' left)');
  ok(!env.pendingRaf, 'requestAnimationFrame cancelled');
  ok(env.audioContexts.every((c) => c.state === 'closed'), 'AudioContext closed');
  ok(env.body.children.length === 0, 'floating emoji elements removed');
  const mine = REGISTRY.slice(r0), und = mine.filter((x) => !x.store.__disposed);
  ok(und.length === 0, 'all ' + mine.length + ' geometries/materials/textures/renderer disposed' + (und.length ? ' — undisposed: ' + und.map((x) => x.name).join(',') : ''));
  const n = LOG.length; env.win('keydown', { type: 'keydown', code: 'KeyW', key: 'w', target: { tagName: 'BODY' }, preventDefault() {} }); env.frame(16);
  ok(LOG.length === n, 'no input or frame work happens after dispose');
  let threw = false; try { game.dispose(); } catch (e) { threw = true; } ok(!threw, 'dispose() is idempotent');
}

console.log('T2 failure part-way through construction cleans up');
{
  const env = installEnv(); const r0 = REGISTRY.length; delete env.els['sh-x'];
  let err = null; try { new Game(); } catch (e) { err = e; }
  ok(err && /sh-x/.test(err.message), 'constructor throws a clear error: ' + (err && err.message));
  ok(env.ACTIVE.length === 0 && env.timerCount === 0, 'listeners/timers registered before the failure were released');
  ok(REGISTRY.slice(r0).filter((x) => x.kind === 'renderer').every((x) => x.store.__disposed), 'renderer disposed');
}

console.log('T3 WebGL failure shows the #err message instead of a blank page');
{
  const env = installEnv(); globalThis.__FAIL_WEBGL = true; silence();
  await import(url('main.js') + '?webgl-fail'); unsilence(); globalThis.__FAIL_WEBGL = false;
  ok(env.els.err.style.display === 'flex' && /WebGL/.test(env.els.err.textContent), '#err visible: "' + env.els.err.textContent + '"');
  ok(env.ACTIVE.length === 0 && env.timerCount === 0, 'nothing left running');
}

console.log('T4 loop error handling');
{
  const env = installEnv(); const game = new Game({ onFatalError: (e, m) => { game.fatal = m; } }); game.start(); silence();
  let n = 0; game.renderer.render = () => { if (n++ < 3) throw new Error('transient'); };
  for (let i = 0; i < 10; i++) env.frame(16);
  ok(game.loop.running, 'loop survives 3 isolated frame errors and keeps rendering (' + (n - 3) + ' good frames after)');
  game.renderer.render = () => { throw new Error('persistent'); };
  for (let i = 0; i < 40; i++) env.frame(16);
  unsilence();
  ok(!game.loop.running && !env.pendingRaf, 'loop stops after 30 consecutive errors');
  ok(game.fatal === 'Something went wrong. Please reload the page.', 'onFatalError called with a player-facing message');
  game.dispose();
}

console.log('T5 GameLoop timing');
{
  const env = installEnv(); let steps = 0, frames = 0, lastAlpha = -1;
  const loop = new GameLoop({ step: () => steps++, frame: (dt, a) => { frames++; lastAlpha = a; } });
  loop.start(); loop.start();
  env.frame(16.6667); ok(frames === 1 && steps === 1, 'one 60 Hz step for a 16.7 ms frame');
  steps = 0; env.frame(250); ok(steps === 5 && lastAlpha === 0, 'long frame: dt clamped to 0.1 s, max 5 steps, accumulator dropped');
  loop.stop(); const f = frames; env.frame(16); ok(frames === f && !env.pendingRaf, 'stop() cancels the loop');
  const env2 = installEnv(); let f2 = 0; const l2 = new GameLoop({ step() {}, frame: (dt) => { f2++; if (dt < 0) throw new Error('negative dt'); } });
  l2.start(); env2.frame(-5); ok(f2 === 1, 'negative first-frame delta is clamped to 0');
}

console.log('T6 save validation');
{
  const raw = JSON.parse('{"__proto__":{"polluted":1},"cp":"abc","fr":"x","p":null,"c":{"__proto__":1,"hug":1},"name":"\\"><img src=x onerror=alert(1)>","fur":-3,"day":5,"set":{"vol":99,"tod":-4,"sens":"a","snd":0}}');
  const q = sanitizeSave(raw);
  ok(Object.getPrototypeOf(q) === Object.prototype && q.polluted === undefined && ({}).polluted === undefined, '__proto__ key in save cannot pollute');
  ok(q.cp === 0 && Array.isArray(q.fr) && q.fr[0] === 'Mochi' && typeof q.p === 'object' && q.p !== null, 'wrong-typed fields fall back to defaults (no later crash)');
  ok(q.set.vol === 1 && q.set.tod === 0 && q.set.sens === 1 && q.set.snd === 0, 'settings clamped to range / defaults, valid 0 kept');
  ok(q.fur === 0 && q.name.length <= 12 && Object.keys(q.c).join() === 'hug', 'bad colour index reset, name capped at 12, prototype key dropped');
  const good = { p: { jump: 4 }, c: { hug: 1 }, cp: 120, day: new Date().toDateString(), name: 'Bruno', fr: ['Mochi', 'Pip'], rq: [], sent: { Pip: 1 }, fur: 2, set: { snd: 1, mus: 0, vol: .3, sens: 1.5, sh: 0, hq: 1, cyc: 0, tod: .7 } };
  ok(JSON.stringify(sanitizeSave(JSON.parse(JSON.stringify(good)))) === JSON.stringify(good), 'a valid save round-trips unchanged');
  const yesterday = sanitizeSave({ ...good, day: 'Mon Jan 01 2001' });
  ok(Object.keys(yesterday.p).length === 0 && yesterday.cp === 120, 'daily quest progress still resets on a new day, care points kept');
}
console.log('\\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
