import { log } from './trace.mjs';

const key = (type, code) => ({ type, code, key: code.replace('Digit', ''), repeat: false, target: { tagName: 'BODY' }, preventDefault() { log('preventDefault'); } });
const ptr = (id, x, y) => ({ pointerId: id, clientX: x, clientY: y, preventDefault() {}, stopPropagation() { log('stopPropagation'); } });
const pick = (sel, attrs) => ({ target: { closest: (s) => (s === sel ? { dataset: attrs } : null) } });

// Same scripted play-through for both versions; touches only DOM-level surfaces.
export function runScenario(env, frames = 900) {
  const { els, win, dispatch } = env;
  const k = (t, c) => win(t, key(t, c));
  const tools = (p) => dispatch(els.tools, 'click', pick('[data-p]', { p }));
  const sheetClick = (attrs) => dispatch(els.sheet, 'click', pick('[data-a]', attrs));
  const sheetInput = (target) => dispatch(els.sheet, 'input', { target: { dataset: {}, ...target } });
  const mode = () => { dispatch(els.mode, 'pointerdown', ptr(1, 0, 0)); dispatch(els.mode, 'click', ptr(1, 0, 0)); };
  const look = (id, x0, y0, x1, y1) => { dispatch(els.c, 'pointerdown', ptr(id, x0, y0)); dispatch(els.c, 'pointermove', ptr(id, (x0 + x1) / 2, (y0 + y1) / 2)); dispatch(els.c, 'pointermove', ptr(id, x1, y1)); dispatch(els.c, 'pointerup', ptr(id, x1, y1)); };
  const A = {
    3: () => k('keydown', 'KeyW'), 10: () => k('keydown', 'Space'), 11: () => k('keyup', 'Space'),
    15: () => look(1, 100, 100, 180, 90), 20: () => dispatch(els.c, 'wheel', { deltaY: 300, preventDefault() {} }),
    25: () => { dispatch(els.stick, 'pointerdown', ptr(5, 100, 80)); dispatch(els.stick, 'pointermove', ptr(5, 110, 40)); },
    26: () => dispatch(els.stick, 'pointermove', ptr(9, 0, 0)), 40: () => dispatch(els.stick, 'pointerup', ptr(5, 0, 0)),
    45: () => k('keydown', 'ShiftLeft'), 60: () => k('keyup', 'ShiftLeft'), 65: () => k('keyup', 'KeyW'),
    70: () => tools('emotes'), 71: () => tools('emotes'),
    75: () => dispatch(els.tray, 'click', pick('[data-e]', { e: 'kiss' })),
    80: () => tools('quests'), 82: () => sheetClick({ a: 'claim', id: 'kiss' }), 83: () => sheetClick({ a: 'claim', id: 'hug' }), 85: () => tools('quests'),
    90: () => k('keydown', 'Digit2'), 95: () => k('keydown', 'Digit6'), 99: () => k('keydown', 'Digit4'),
    100: () => tools('friends'), 101: () => sheetClick({ a: 'add', n: 'Pip' }), 102: () => sheetInput({ id: 'fs', value: 'lu' }),
    103: () => sheetClick({ a: 'acc', n: 'Honey Bear' }),
    110: () => tools('settings'), 111: () => sheetInput({ dataset: { name: '' }, type: 'text', value: 'Bruno' }),
    112: () => sheetClick({ a: 'fur', i: '2' }), 113: () => sheetInput({ dataset: { s: 'snd' }, type: 'checkbox', checked: false }),
    114: () => sheetInput({ dataset: { s: 'snd' }, type: 'checkbox', checked: true }), 115: () => sheetInput({ dataset: { s: 'vol' }, type: 'range', value: '0.3' }),
    116: () => sheetInput({ dataset: { s: 'sens' }, type: 'range', value: '1.5' }), 117: () => sheetInput({ dataset: { s: 'sh' }, type: 'checkbox', checked: false }),
    118: () => sheetInput({ dataset: { s: 'hq' }, type: 'checkbox', checked: false }), 120: () => k('keydown', 'Escape'),
    125: () => mode(),
    130: () => k('keydown', 'KeyD'), 131: () => k('keydown', 'KeyW'), 140: () => k('keydown', 'Space'), 141: () => k('keyup', 'Space'),
    150: () => look(2, 200, 100, 120, 130), 180: () => k('keydown', 'Space'), 181: () => k('keyup', 'Space'),
    200: () => tools('settings'), 201: () => sheetInput({ dataset: { s: 'cyc' }, type: 'checkbox', checked: false }),
    202: () => sheetInput({ dataset: { s: 'tod' }, type: 'range', value: '0.85' }), 210: () => k('keydown', 'Escape'),
    220: () => { k('keyup', 'KeyD'); k('keydown', 'KeyA'); }, 221: () => k('keydown', 'Space'), 222: () => k('keyup', 'Space'),
    260: () => tools('settings'), 261: () => sheetInput({ dataset: { s: 'tod' }, type: 'range', value: '0.5' }),
    262: () => sheetInput({ dataset: { s: 'cyc' }, type: 'checkbox', checked: true }), 263: () => tools('settings'),
    300: () => k('keydown', 'Digit3'), 301: () => k('keydown', 'Digit9'), 340: () => win('blur', {}),
    350: () => mode(), 360: () => k('keydown', 'KeyE'), 365: () => k('keydown', 'KeyS'), 366: () => k('keyup', 'KeyA'), 367: () => k('keyup', 'KeyW'),
    420: () => look(3, 100, 100, 260, 60), 430: () => k('keydown', 'ArrowLeft'), 431: () => k('keydown', 'ArrowUp'),
    470: () => k('keyup', 'ArrowLeft'), 520: () => k('keydown', 'Space'), 521: () => k('keyup', 'Space'),
    600: () => tools('quests'), 650: () => mode(), 700: () => k('keyup', 'ArrowUp'), 720: () => k('keydown', 'KeyW'), 780: () => k('keyup', 'KeyW'),
  };
  const dtFor = (i) => (i % 97 === 50 ? 250 : i % 53 === 10 ? 100 : i % 11 === 0 ? 33.4 : i % 17 === 3 ? 8 : 16.667);
  for (let i = 0; i < frames; i++) {
    if (A[i]) A[i]();
    log('--- frame ' + i);
    env.frame(dtFor(i));
  }
}
