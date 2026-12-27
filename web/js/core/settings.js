// Player settings, kept in the browser. Defaults can come from the server.
const KEY = 'warthog.settings.v1', PROG = 'warthog.progress.v1';
export const KEYS = { // action: default key codes
  pull: ['ArrowDown'], push: ['ArrowUp'], left: ['ArrowLeft'], right: ['ArrowRight'], yawL: ['KeyA'], yawR: ['KeyD'], thrUp: ['KeyW', 'PageUp'], thrDn: ['KeyS', 'PageDown'], brake: ['KeyB'],
  gun: ['Space'], fire: ['Enter', 'KeyF'], next: ['KeyE'], prev: ['KeyR'], target: ['KeyT', 'Tab'], flare: ['KeyC'], zoom: ['KeyZ'], camera: ['KeyV'], nvg: ['KeyN'], map: ['KeyM'],
  lookL: ['KeyJ'], lookR: ['KeyL'], lookU: ['KeyI'], lookD: ['KeyK'], w1: ['Digit1'], w2: ['Digit2'], w3: ['Digit3'], w4: ['Digit4'], w5: ['Digit5'], eject: ['KeyX'], pause: ['Escape', 'KeyP'], help: ['F1', 'KeyH'],
};
export const DEFAULTS = { lang: '', theme: 'hud', text: 1, hud: '#5dff8f', hudScale: 1, quality: 'auto', difficulty: 'normal', country: 'us', master: 0.8, music: 0.55, sfx: 0.9, voice: 0.8, speech: true, mouse: 'aim', sens: 1, invert: false, assist: 'auto', fov: 64, shake: 1, units: 'metric', films: true, motion: true, vibrate: true, touch: 'auto', lefty: false, name: '', keys: {}, fps: false, subtitles: true };
const read = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return { ...d }; } };
export const settings = read(KEY, DEFAULTS);
export const progress = read(PROG, { medals: {}, best: {}, flown: 0, kills: 0, last: '' });
const subs = new Set();
export const onSettings = (f) => { subs.add(f); return () => subs.delete(f); };
export function save(o = {}) { Object.assign(settings, o); try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window */ } for (const f of subs) f(o); }
export function saveProgress() { try { localStorage.setItem(PROG, JSON.stringify(progress)); } catch { /* private window */ } }
export function resetSettings() { const keep = { name: settings.name }; for (const k of Object.keys(settings)) delete settings[k]; save({ ...DEFAULTS, ...keep, lang: '' }); }
export const keysOf = (a) => settings.keys[a] || KEYS[a];
// server configuration: used where the player has not chosen
export const server = { version: '', unlockAll: false, demo: false, demoAfter: 60 };
export async function loadServer() {
  let had = {}; try { had = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* corrupt */ }
  try { const c = await fetch('api/config').then((r) => (r.ok ? r.json() : {})); Object.assign(server, c); for (const [a, b] of [['theme', 'theme'], ['difficulty', 'difficulty'], ['quality', 'quality']]) if (c[a] && had[b] === undefined) settings[b] = c[a]; } catch { /* offline */ }
  if (!had.lang) { const l = server.language && server.language !== 'auto' ? server.language : navigator.language || 'en'; settings.lang = l.toLowerCase().startsWith('sv') ? 'sv' : 'en'; }
}
