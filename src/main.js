import './style.css';
import { Game } from './core/Game.js';

// Entry point: create the game, start it, and tear it down on hot reload.
// All game logic lives in the modules under src/ (see README.md).

function showFatalError(err, message) {
  console.error(err);
  const el = document.getElementById('err');
  if (!el) return;
  el.textContent = message || 'Bear-Friend could not start. Your browser may not support WebGL; try another browser or reload.';
  el.style.display = 'flex';
}

let game = null;
try {
  game = new Game({ onFatalError: showFatalError });
  game.start();
} catch (err) {
  showFatalError(err);
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => { if (game) game.dispose(); });
}
