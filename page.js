// a10d classroom screen: pairing, polling and drawing. Logic lives in display.js.
import { backendFor, cleanPairingInput, ERROR_TEXT, pairingCodeFromHash, view } from './display.js';

const POLL_MS = 3000;
const TOKEN_KEY = 'a10d-display-token'; // sessionStorage: gone when this tab is closed

const $ = (id) => document.getElementById(id);
const backend = backendFor(window.location);

let token = sessionStorage.getItem(TOKEN_KEY);
let state = null; // last answer from the server
let offset = 0; // server clock − this computer's clock
let online = true;
let pollTimer = null;
let wakeLock = null;

async function call(body) {
  const headers = { 'Content-Type': 'application/json' };
  if (backend.key) headers.apikey = backend.key;
  const res = await fetch(`${backend.url}/functions/v1/classroom-display`, { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

// ---------------------------------------------------------------- pairing ---

function showPairing(message) {
  token = null;
  state = null;
  sessionStorage.removeItem(TOKEN_KEY);
  clearTimeout(pollTimer);
  releaseWakeLock();
  $('show').hidden = true;
  $('pair').hidden = false;
  $('pair-error').hidden = !message;
  $('pair-error').textContent = message || '';
  $('pair-code').value = '';
  $('pair-code').focus();
}

async function pair(code) {
  $('pair-button').disabled = true;
  $('pair-error').hidden = true;
  try {
    const { ok, data } = await call({ pairingCode: code });
    if (!ok) return showPairing(ERROR_TEXT[data.error] || ERROR_TEXT.pairing_code_invalid);
    token = data.token;
    sessionStorage.setItem(TOKEN_KEY, token);
    $('pair').hidden = true;
    $('show').hidden = false;
    requestWakeLock();
    await poll();
  } catch {
    showPairing(ERROR_TEXT.network);
  } finally {
    $('pair-button').disabled = false;
  }
}

$('pair-code').addEventListener('input', (e) => {
  e.target.value = cleanPairingInput(e.target.value);
});
$('pair-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = cleanPairingInput($('pair-code').value);
  if (code.length === 6) void pair(code);
});

// ---------------------------------------------------------------- showing ---

async function poll() {
  clearTimeout(pollTimer);
  if (!token) return;
  try {
    const sentAt = Date.now();
    const { ok, data } = await call({ token });
    if (!ok) {
      if (data.error === 'display_expired') return showPairing(ERROR_TEXT.display_expired);
      throw new Error(data.error || 'server');
    }
    offset = Date.parse(data.serverTime) - (sentAt + Date.now()) / 2;
    state = data;
    online = true;
  } catch {
    online = false;
  }
  draw();
  pollTimer = setTimeout(poll, POLL_MS);
}

function draw() {
  if (!state) return;
  const v = view(state, Date.now() + offset);
  $('heading').textContent = v.heading;
  for (const id of ['waiting', 'confirm', 'code-view', 'reconnecting']) $(id).hidden = true;
  $('closes').hidden = !v.closes;
  $('closes').textContent = v.closes || '';

  if (v.screen === 'waiting') $('waiting').hidden = false;
  if (v.screen === 'reconnecting') $('reconnecting').hidden = false;
  if (v.screen === 'confirm') {
    $('confirm').hidden = false;
    $('confirm-title').textContent = v.title;
  }
  if (v.screen === 'code') {
    $('code-view').hidden = false;
    $('code-title').textContent = v.title;
    if ($('code').textContent !== v.code) {
      $('code').textContent = v.code;
      $('qr').innerHTML = v.qrSvg || ''; // SVG made by our own server from the check-in link
    }
    $('bar-fill').style.width = `${(v.secondsLeft / 30) * 100}%`;
  }

  const until = new Date(state.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  $('connection').textContent = online ? `Connected · until ${until}` : 'Offline · retrying…';
}

// Redraw every second so the code switches exactly on time and countdowns tick.
setInterval(draw, 1000);

$('disconnect').addEventListener('click', () => showPairing(null));
$('fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
});

// Keep the computer from sleeping while it shows the code (where the browser allows it).
async function requestWakeLock() {
  try {
    wakeLock = await navigator.wakeLock?.request('screen');
  } catch {
    wakeLock = null;
  }
}
function releaseWakeLock() {
  void wakeLock?.release?.();
  wakeLock = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && token) void requestWakeLock();
});

// ------------------------------------------------------------------ start ---

const fromLink = pairingCodeFromHash(window.location.hash);
if (fromLink) {
  history.replaceState(null, '', window.location.pathname + window.location.search); // don't leave the code in the address bar
  $('pair').hidden = false;
  void pair(fromLink);
} else if (token) {
  $('show').hidden = false;
  requestWakeLock();
  void poll();
} else {
  showPairing(null);
}
