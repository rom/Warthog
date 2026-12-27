// Keyboard, mouse, gamepad and touch, merged into one set of actions.
import { settings, KEYS, keysOf } from './settings.js';

const clamp = (v, a = -1, b = 1) => Math.min(b, Math.max(a, v));
const PAD = { 0: 'fire', 1: 'flare', 2: 'next', 3: 'target', 4: 'yawL', 5: 'yawR', 7: 'gun', 6: 'zoom', 8: 'map', 9: 'pause', 10: 'nvg', 11: 'camera', 12: 'thrUp', 13: 'thrDn', 14: 'prev', 15: 'brake' };
export class Input {
  constructor() {
    this.down = new Set(); this.hits = []; this.mouse = { dx: 0, dy: 0, gun: false, locked: false, wheel: 0 }; this.touch = { x: 0, y: 0, thr: null, on: new Set() }; this.pad = { x: 0, y: 0, lx: 0, ly: 0, on: new Set() }; this.active = false; this.capture = null; this.kind = 'keys'; this.dead = { x: 0, y: 0 };
    addEventListener('keydown', (e) => { if (this.capture) { e.preventDefault(); e.stopImmediatePropagation(); const f = this.capture; this.capture = null; f(e.code); return; } if (!this.active) return; const a = this.action(e.code); if (!a) return; e.preventDefault(); this.kind = 'keys'; if (e.repeat) return; this.down.add(a); this.hits.push(a); }, true);
    addEventListener('keyup', (e) => { const a = this.action(e.code); if (a) this.down.delete(a); }, true);
    addEventListener('blur', () => this.clear());
    addEventListener('mousemove', (e) => { if (!this.active || !(this.mouse.locked || this.mouse.free)) return; this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) this.kind = 'mouse'; });
    document.addEventListener('pointerlockchange', () => { const l = !!document.pointerLockElement; if (this.mouse.locked && !l) { this.mouse.gun = false; this.onUnlock?.(); } this.mouse.locked = l; if (l) this.mouse.free = false; });
    addEventListener('mousedown', (e) => { if (!this.active || !(this.mouse.locked || this.mouse.free)) return; this.kind = 'mouse'; if (e.button === 0) this.mouse.gun = true; else if (e.button === 2) this.hits.push('fire'); else this.hits.push('target'); e.preventDefault(); });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.gun = false; }); addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    addEventListener('wheel', (e) => { if (this.active) this.mouse.wheel -= Math.sign(e.deltaY); }, { passive: true });
  }
  action(code) { for (const a of Object.keys(KEYS)) if (keysOf(a).includes(code)) return a; return null; }
  clear() { this.down.clear(); this.mouse.gun = false; this.hits.length = 0; this.touch.on.clear(); this.touch.x = this.touch.y = 0; }
  lock(el) { if (settings.mouse === 'off' || this.isTouch()) return; const free = () => { this.mouse.free = true; }; if (!el.requestPointerLock) { free(); return; } try { const p = el.requestPointerLock(); p?.catch?.(free); } catch { free(); } }
  unlock() { this.mouse.free = false; if (document.pointerLockElement) document.exitPointerLock(); }
  isTouch() { return settings.touch === 'on' || (settings.touch === 'auto' && matchMedia('(pointer: coarse)').matches); }
  has(a) { return this.down.has(a) || this.touch.on.has(a) || this.pad.on.has(a); }
  poll() {
    const p = this.pad, was = p.on; p.on = new Set(); p.x = p.y = p.lx = p.ly = 0; for (const g of navigator.getGamepads?.() || []) { if (!g?.connected) continue; const d = (v) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88); p.x = d(g.axes[0] || 0); p.y = d(g.axes[1] || 0); p.lx = d(g.axes[2] || 0); p.ly = d(g.axes[3] || 0); g.buttons.forEach((b, i) => { if ((b.pressed || b.value > 0.35) && PAD[i]) p.on.add(PAD[i]); }); if (p.on.size || p.x || p.y) this.kind = 'pad'; this.gp = g; break; }
    for (const a of p.on) if (!was.has(a)) this.hits.push(a); return this;
  }
  // stick deflection: x right, y pull
  stick() { const s = settings.invert ? -1 : 1, h = (a) => (this.has(a) ? 1 : 0); let x = h('right') - h('left'), y = h('pull') - h('push'); const c = (v) => v * Math.abs(v) * 0.6 + v * 0.4; if (this.pad.x || this.pad.y) { x += c(this.pad.x); y += c(this.pad.y) * s; } if (this.touch.x || this.touch.y) { x += c(this.touch.x); y += c(this.touch.y) * s; } return { x: clamp(x), y: clamp(y), z: h('yawR') - h('yawL') }; }
  look() { const h = (a) => (this.has(a) ? 1 : 0); return { x: clamp(h('lookR') - h('lookL') + this.pad.lx), y: clamp(h('lookU') - h('lookD') - this.pad.ly) }; }
  take() { const h = this.hits; this.hits = []; return h; }
  rumble(k, ms = 120) { if (!settings.vibrate) return; try { this.gp?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(k, 0, 1), weakMagnitude: clamp(k * 0.7, 0, 1) }); } catch { /* unsupported */ } if (this.isTouch() && k > 0.5) navigator.vibrate?.(Math.min(ms, 80)); }
}
// readable name of a key code
export const keyName = (c) => ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', PageUp: 'PgUp', PageDown: 'PgDn' }[c] || c.replace(/^Key|^Digit/, '').replace('Numpad', 'Num '));

// On-screen controls for phones and tablets.
export class TouchUI {
  constructor(input, root, labels) {
    this.input = input; this.el = document.createElement('div'); this.el.className = 'touch' + (settings.lefty ? ' lefty' : ''); root.append(this.el); const mk = (c, txt = '') => { const b = document.createElement('div'); b.className = c; if (txt) b.textContent = txt; this.el.append(b); return b; };
    const pad = mk('t-pad'), nub = document.createElement('i'); pad.append(nub); let id = null, ox = 0, oy = 0; const T = input.touch; const mv = (e) => { const r = pad.clientWidth * 0.42, x = clamp((e.clientX - ox) / r), y = clamp((e.clientY - oy) / r); T.x = x; T.y = y; nub.style.transform = `translate(${x * r}px,${y * r}px)`; input.kind = 'touch'; };
    pad.addEventListener('pointerdown', (e) => { id = e.pointerId; pad.setPointerCapture(id); const b = pad.getBoundingClientRect(); ox = b.left + b.width / 2; oy = b.top + b.height / 2; mv(e); }); pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); }); const up = (e) => { if (e.pointerId !== id) return; id = null; T.x = T.y = 0; nub.style.transform = ''; }; pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
    const thr = this.thr = mk('t-thr'), bar = document.createElement('i'); thr.append(bar); this.bar = bar; const tm = (e) => { const b = thr.getBoundingClientRect(); T.thr = clamp(1 - (e.clientY - b.top) / b.height, 0, 1); }; thr.addEventListener('pointerdown', (e) => { thr.setPointerCapture(e.pointerId); tm(e); }); thr.addEventListener('pointermove', (e) => { if (e.buttons) tm(e); });
    this.btns = {}; for (const [a, c] of [['gun', 'big'], ['fire', 'mid'], ['next', ''], ['target', ''], ['flare', ''], ['zoom', ''], ['camera', 'sm'], ['nvg', 'sm'], ['pause', 'sm']]) { const b = this.btns[a] = mk(`t-btn t-${a} ${c}`, labels[a]); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); T.on.add(a); input.hits.push(a); b.classList.add('on'); input.kind = 'touch'; }); const off = () => { T.on.delete(a); b.classList.remove('on'); }; b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); }
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  update(thr) { this.bar.style.height = `${thr * 100}%`; }
  dispose() { this.el.remove(); this.input.touch.on.clear(); this.input.touch.thr = null; }
}
