const installButton = document.getElementById('install-app');
const fullscreenButton = document.getElementById('fullscreen-toggle');
const statusLine = document.getElementById('app-status');
let installPrompt = null;
let statusTimer = null;

function showStatus(message) {
  if (!statusLine) return;
  statusLine.textContent = message;
  statusLine.hidden = false;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { statusLine.hidden = true; }, 5200);
}

function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: fullscreen)').matches
    || window.navigator.standalone === true;
}

function refreshDisplayButton() {
  if (!fullscreenButton) return;
  const active = !!document.fullscreenElement;
  fullscreenButton.querySelector('.app-action-label').textContent = active ? 'Exit full screen' : 'Full screen';
  fullscreenButton.setAttribute('aria-label', active ? 'Exit full screen' : 'Enter full screen');
  fullscreenButton.title = active ? 'Exit full screen' : 'Enter full screen';
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const appRoot = new URL('../', import.meta.url);
  navigator.serviceWorker.register(new URL('sw.js', appRoot), { scope: appRoot.pathname })
    .then((registration) => registration.update().catch(() => {}))
    .catch((error) => console.warn('Bear-Friend could not enable app caching.', error));
}

if (installButton) {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !isInstalled();
  if (ios || !isInstalled()) installButton.hidden = false;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
    installButton.querySelector('.app-action-label').textContent = 'Install';
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    installButton.hidden = true;
    showStatus('Bear-Friend has been added to your home screen.');
  });

  installButton.addEventListener('click', async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === 'accepted') showStatus('Installing Bear-Friend…');
      installPrompt = null;
      installButton.hidden = true;
      return;
    }
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
      showStatus('To install: tap Share in Safari, then choose “Add to Home Screen”.');
    } else {
      showStatus('Open your browser menu and choose “Install app” or “Add to Home screen”.');
    }
  });
}

fullscreenButton?.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      try {
        if (screen.orientation?.lock && matchMedia('(pointer: coarse)').matches) {
          await screen.orientation.lock('landscape');
        }
      } catch {
        // Orientation locking is optional and browser-dependent.
      }
    } else if (isInstalled()) {
      showStatus('The installed app is already using its app display mode.');
    } else {
      showStatus('Full-screen mode is not supported by this browser. Install Bear-Friend from the browser menu for an app-like view.');
    }
  } catch (error) {
    console.warn('Full-screen request was not accepted by the browser.', error);
    showStatus('Your browser did not allow full screen. Try the browser menu or install the app.');
  }
  refreshDisplayButton();
});

document.addEventListener('fullscreenchange', refreshDisplayButton);
window.addEventListener('pageshow', refreshDisplayButton);
window.matchMedia('(display-mode: standalone)').addEventListener?.('change', () => {
  if (isInstalled() && installButton) installButton.hidden = true;
});
refreshDisplayButton();
