import './style.css';
import { needsAgeGate, renderAgeGate } from './drink/gate';
import { codeFromHash } from './net';
import { App } from './shell/app';

const root = document.getElementById('ui')!;
const app = new App(root);

/** Invite links look like .../#join=ABC123 (online room). */
function handleHash(): void {
  if (needsAgeGate()) return;
  const code = codeFromHash(location.hash);
  if (!code) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (app.prefs.name.trim()) void app.joinOnline(code);
  else app.joinDialog(code);
}

function startApp(): void {
  app.home();
  handleHash();
}

if (needsAgeGate()) {
  renderAgeGate(root, startApp);
} else {
  startApp();
}

window.addEventListener('hashchange', handleHash);

// Fade out the boot splash once the first screen is in place. rAF does not run in background tabs, so a timer backs it up.
const hideBoot = () => {
  const boot = document.getElementById('boot');
  if (!boot || boot.classList.contains('done')) return;
  boot.classList.add('done');
  setTimeout(() => boot.remove(), 400);
};
requestAnimationFrame(hideBoot);
setTimeout(hideBoot, 300);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    /* offline support is optional */
  });
}
