// Flags and emblems, drawn on canvas; used by the menus, patches and markings.
import { canvasTex } from './common.js';

const star = (g, x, y, r, rot = -Math.PI / 2) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = rot + i * Math.PI / 5, q = i % 2 ? r * 0.382 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); };
const draw = {
  us(g, w, h) {
    for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#f4f3ee' : '#b22334'; g.fillRect(0, i * h / 13, w, h / 13 + 1); }
    const cw = w * 0.42, ch = h * 7 / 13; g.fillStyle = '#3a3b6e'; g.fillRect(0, 0, cw, ch); g.fillStyle = '#fff';
    for (let r = 0; r < 9; r++) for (let c = 0; c < (r % 2 ? 5 : 6); c++) star(g, cw * (c + (r % 2 ? 1 : 0.5)) / 6, ch * (r + 0.65) / 9.3, h * 0.028);
  },
  ukraine(g, w, h) { g.fillStyle = '#1f5fbf'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#ffd500'; g.fillRect(0, h / 2, w, h / 2); },
  nato(g, w, h) {
    g.fillStyle = '#12337d'; g.fillRect(0, 0, w, h); const x = w / 2, y = h / 2, R = h * 0.27;
    g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = h * 0.028;
    g.beginPath(); g.arc(x, y, R * 0.92, 0, 7); g.stroke();
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(x + Math.cos(a) * R * 0.98, y + Math.sin(a) * R * 0.98); g.lineTo(x + Math.cos(a) * R * 1.5, y + Math.sin(a) * R * 1.5); g.stroke(); }
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, p = [Math.cos(a), Math.sin(a)], q = [-p[1], p[0]], k = 0.17 * R; for (const s of [1, -1]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + p[0] * R + 0, y + p[1] * R); g.lineTo(x + (p[0] + q[0] * s) * k, y + (p[1] + q[1] * s) * k); g.closePath(); s > 0 ? g.fill() : (g.fillStyle = '#7f94c4', g.fill(), g.fillStyle = '#fff'); } }
  },
  sv(g, w, h) { g.fillStyle = '#0a5ba8'; g.fillRect(0, 0, w, h); g.fillStyle = '#fecb00'; g.fillRect(w * 5 / 16, 0, w / 8, h); g.fillRect(0, h * 0.4, w, h * 0.2); },
  en(g, w, h) {
    g.fillStyle = '#012169'; g.fillRect(0, 0, w, h); const L = (c, lw, f) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); f(); g.stroke(); };
    L('#fff', h * 0.2, () => { g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); }); L('#c8102e', h * 0.07, () => { g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); });
    L('#fff', h * 0.33, () => { g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); }); L('#c8102e', h * 0.2, () => { g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); });
  },
};
export function drawFlag(cv, id) { const g = cv.getContext('2d'); draw[id](g, cv.width, cv.height); return cv; }
const cache = {};
export function flagTex(id) {
  return cache[id] ??= canvasTex(256, 160, (g, w, h) => { draw[id](g, w, h); g.fillStyle = 'rgba(40,36,28,.16)'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(30,28,22,.7)'; g.lineWidth = 8; g.strokeRect(0, 0, w, h); });
}
// Wing and fuselage insignia per country.
export function roundelTex(id) {
  return cache['r' + id] ??= canvasTex(256, 256, (g, w, h) => {
    g.translate(w / 2, h / 2);
    const disc = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
    if (id === 'us') { g.fillStyle = '#5b626a'; g.fillRect(-126, -27, 252, 54); g.fillStyle = '#858b90'; g.fillRect(-116, -17, 232, 34); disc(66, '#5b626a'); g.fillStyle = '#9aa0a5'; star(g, 0, 0, 62); }
    else if (id === 'ukraine') { disc(100, '#ffd500'); disc(70, '#1f5fbf'); }
    else { disc(96, '#5b626a'); disc(82, '#12337d'); g.scale(0.55, 0.55); g.translate(-w / 2, -h / 2); const s = document.createElement('canvas'); s.width = s.height = 256; draw.nato(s.getContext('2d'), 256, 256); g.drawImage(s, 0, 0); }
  });
}
export function textTex(text, { color = '#3b4046', font = '700 96px "Arial Narrow", Arial, sans-serif', w = 512, h = 128 } = {}) {
  return cache['t' + text + color + w] ??= canvasTex(w, h, (g) => { g.fillStyle = color; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2, w); });
}
