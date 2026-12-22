// a10d classroom screen: pure helpers (no DOM), shared by the page and its tests.

/** The hosted backend. Public values: they are inside every app build too. */
export const HOSTED = {
  url: 'https://ksmvlxcqyqwsxwtrzosq.supabase.co',
  key: 'sb_publishable_lzUdql5maNV0cZs6urhbKA_ZBFh2lI6',
};

/**
 * Which backend to talk to. `?api=` is honoured only when the page itself runs on
 * this computer (testing against a local Supabase): a link can't point a classroom
 * screen at someone else's server.
 */
export function backendFor(location) {
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const api = new URLSearchParams(location.search).get('api');
  if (local && api && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api)) return { url: api, key: null };
  return HOSTED;
}

/** "#pair=K7Q4PX" (a link shared from the teacher's phone) → "K7Q4PX". */
export function pairingCodeFromHash(hash) {
  const m = /^#pair=([A-Za-z0-9-]{6,8})$/.exec(hash || '');
  return m ? m[1].toUpperCase().replace(/-/g, '') : null;
}

/** "k7q 4px" → "K7Q4PX" as the teacher types. */
export const cleanPairingInput = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

export const formatCode = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;

export function formatCountdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The code valid at `now` (server time): the current one, then the next, never an expired one. */
export function pickCode(session, now) {
  for (const c of [session.current, session.next]) {
    if (c && now >= Date.parse(c.validFrom) && now < Date.parse(c.validUntil)) return c;
  }
  return null;
}

export const ERROR_TEXT = {
  pairing_code_invalid: 'That pairing code didn’t work. It may be mistyped, already used, or older than 10 minutes. Get a new one on your phone.',
  display_expired: 'This screen was disconnected. Pair it again from your phone.',
  network: 'Can’t reach a10d. Check this computer’s internet connection.',
};

/**
 * What to show, from the last server answer and the current server time.
 * Returns one of:
 *   { screen: 'waiting', heading }
 *   { screen: 'confirm', heading, title, closes }                    Bluetooth: no code
 *   { screen: 'code', heading, title, closes, code, qrSvg, secondsLeft }
 *   { screen: 'reconnecting', heading }                               code expired, no fresh answer
 */
export function view(state, now) {
  const heading = `${state.class.courseCode} · ${state.class.name}`;
  const s = state.session;
  if (!s) return { screen: 'waiting', heading };
  const planned = Date.parse(s.plannedEndAt) - now;
  const closes = planned > 0 ? `Closes in ${formatCountdown(planned)}` : 'Closing soon';
  if (!s.needsCode) {
    return {
      screen: 'confirm',
      heading,
      title: s.isCheck ? 'Still in class? Open a10d and tap “Yes, I’m here”' : 'Open a10d and tap “Yes, I’m here”',
      closes,
    };
  }
  const c = pickCode(s, now);
  if (!c) return { screen: 'reconnecting', heading };
  return {
    screen: 'code',
    heading,
    title: s.isCheck ? 'Still in class? Confirm with this code' : 'Check in with this code',
    closes,
    code: formatCode(c.code),
    qrSvg: c.qrSvg,
    secondsLeft: Math.max(0, Math.ceil((Date.parse(c.validUntil) - now) / 1000)),
  };
}
