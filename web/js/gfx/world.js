// The battlefield: height field, painted ground, sky, roads, towns, airfield,
// water and forests. x is east, z is south, metres, 16 km square.
import { THREE, V, rng, noise2, clamp, lerp, sstep, hash, canvas, canvasTex, loadTex, TEX, MEAN } from './common.js';
import { building } from './buildings.js';
import { Trees } from './trees.js';

export const SIZE = 16000, HALF = SIZE / 2;
const LIFT = 0.14, RIB = 40; // roads above the terrain, and the grid used to find them
// ground: [base, second (fields), third (woods), fourth (extra)]
export const THEATERS = {
  hostomel: { tex: ['grass', 'soil', 'forest', 'snow'], tint: ['#8d8a6c', '#83735c', '#6f6a55', '#d9dee2'], amp: 26, freq: 1 / 2600, trees: { pine: 1, scots: 0.7, birch: 1 }, woods: 0.36, fields: 'big', snow: 0.34, roof: 'house', dust: 0x6f6350, dirt: [0.17, 0.14, 0.11], treeTint: { pine: 0xb8bfae, scots: 0xc0c4b0 } },
  convoy: { tex: ['grass', 'soil', 'forest', 'snow'], tint: ['#86836a', '#776a56', '#67634f', '#dde2e6'], amp: 22, freq: 1 / 2300, trees: { pine: 1.3, scots: 1.2, birch: 0.8 }, woods: 0.44, fields: 'big', snow: 0.46, roof: 'house', dust: 0x5f5646, dirt: [0.14, 0.12, 0.10], treeTint: { pine: 0xa9b3a4, scots: 0xb4baa8 } },
  kuwait: { tex: ['sand', 'rock', 'sand', 'mud'], tint: ['#d9c199', '#c4a87c', '#cdb084', '#5d5042'], amp: 13, freq: 1 / 1900, trees: { bush: 0.12 }, woods: 0, fields: 'none', dunes: 1, roof: 'flat', dust: 0xbfa67c, dirt: [0.44, 0.36, 0.25] },
  iraq: { tex: ['sand', 'soil', 'grass', 'mud'], tint: ['#cdb48b', '#a98c63', '#8c9560', '#7d6a4e'], amp: 17, freq: 1 / 2100, trees: { palm: 1, bush: 0.5 }, woods: 0.1, fields: 'river', river: 1, roof: 'flat', dust: 0xb09870, dirt: [0.38, 0.31, 0.22] },
  suwalki: { tex: ['grass', 'soil', 'forest', 'sand'], tint: ['#9aa866', '#a08a62', '#5f6c40', '#b9a77e'], amp: 48, freq: 1 / 1900, trees: { pine: 1, oak: 1.3, scots: 0.6 }, woods: 0.42, fields: 'strips', lakes: 5, roof: 'house', dust: 0x7f7252, dirt: [0.24, 0.19, 0.13], treeTint: { pine: 0xc3cfb4 } },
};
export const SKIES = {
  clear: { sunK: 3.6, amb: 0.95, fog: 0.00006, col: '#fff1dc', exp: 1 }, partly: { sunK: 3.3, amb: 1, fog: 0.00007, col: '#fff0dd', exp: 1, clouds: 0.5 },
  overcast: { sunK: 0.9, amb: 1.35, fog: 0.00012, col: '#e6ecf2', exp: 1.05, clouds: 0.8 }, misty: { sunK: 2.1, amb: 1.1, fog: 0.00019, col: '#ffe9cc', exp: 1 },
  dawn: { sunK: 2.4, amb: 0.8, fog: 0.00011, col: '#ffc48f', exp: 1.1, low: 1 }, sunset: { sunK: 2.6, amb: 0.8, fog: 0.0001, col: '#ffb070', exp: 1.1, low: 1 },
  dusk: { sunK: 0.55, amb: 0.7, fog: 0.00013, col: '#a8bbe0', exp: 0.95 }, night: { sunK: 0.42, amb: 0.26, fog: 0.00011, col: '#9fb8e8', exp: 1.15, night: 1 },
  winter: { sunK: 1.5, amb: 1.25, fog: 0.00013, col: '#f2ecdf', exp: 1 }, desert: { sunK: 3.9, amb: 0.95, fog: 0.00007, col: '#ffeccb', exp: 0.95 }, storm: { sunK: 1.6, amb: 0.95, fog: 0.00021, col: '#ffd9a0', exp: 1, clouds: 0.6 },
};

export class World {
  constructor(renderer, scene, o) { // o: theater, seed, sky, airfield, quality settings q
    this.r = renderer; this.scene = scene; this.o = o; this.T = THEATERS[o.theater]; this.q = o.q; this.group = new THREE.Group(); scene.add(this.group); this.rand = rng(hash(o.theater + o.seed)); this.noise = noise2(hash(o.theater + o.seed) % 9973); this.houses = []; this.blocked = [];
  }
  // built in steps so that the loading bar can move
  async build(step) {
    this.layout(); await step(0.1); this.heights(); await step(0.3); this.ground(); await step(0.45); await this.sky(); await step(0.55); this.roads(); if (this.air) this.airfield(); if (this.waterY !== undefined) this.water(); await step(0.65); this.towns(); await step(0.75); this.forests(); await step(0.92); this.clouds();
  }
  // --- plan ---------------------------------------------------------------------
  layout() {
    const r = this.rand, th = this.o.theater, curve = (pts) => new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z)), false, 'centripetal');
    const w = th === 'kuwait' ? 90 : 420, z0 = this.o.airfield ? 1750 : r.range(-200, 200), main = []; for (let i = 0; i <= 12; i++) main.push([-9600 + i * 1600, z0 + (i % 2 ? 1 : -1) * r.range(0.2, 1) * w + (this.o.airfield && Math.abs(i - 6) < 3 ? 150 : 0)]);
    const side = [], x0 = r.range(700, 1500) * (r() < 0.5 ? -1 : 1) + (this.o.airfield ? 2600 : 0); for (let i = 0; i <= 10; i++) side.push([x0 + (i % 2 ? 1 : -1) * r.range(0.2, 1) * w, -9500 + i * 1900]);
    this.roadList = [{ c: curve(main), w: th === 'kuwait' ? 15 : 10 }, { c: curve(side), w: 7.5 }]; for (const q of this.roadList) { q.len = q.c.getLength(); q.pts = q.c.getSpacedPoints(Math.round(q.len / 14)); }
    const near = (z, l) => l.reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a)); void near;
    const on = (x) => { const p = this.roadList[0].pts.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)); return [p.x, p.z]; };
    this.town = th === 'kuwait' ? [[...on(-4600), 420]] : th === 'iraq' ? [[...on(-1500), 780], [...on(3700), 480]] : [[...on(-3300 + r.range(-300, 300)), 540], [...on(3000 + r.range(-300, 300)), 460], [side[2][0], side[2][1], 360]];
    if (this.o.airfield) this.air = { x: 0, z: 0, L: 3000, W: 60 };
    this.lakes = []; if (this.T.lakes) for (let i = 0; i < this.T.lakes; i++) { for (let t = 0; t < 30; t++) { const x = r.range(-6000, 6000), z = r.range(-6000, 6000), R = r.range(380, 820); if (this.roadDist(x, z) > R + 260 && this.town.every((q) => Math.hypot(q[0] - x, q[1] - z) > R + q[2]) && (!this.air || Math.hypot(x, z) > R + 2100)) { this.lakes.push([x, z, R, r() * 100]); break; } } }
    if (this.T.river) { const p = []; for (let i = 0; i <= 10; i++) p.push([900 + Math.sin(i * 1.1 + r() * 0.8) * 700 + (this.o.airfield ? 3600 : 0), -9500 + i * 1900]); this.river = { c: curve(p), w: 85 }; this.river.pts = this.river.c.getSpacedPoints(420); }
    { const [a, b] = this.roadList; let best = 1e9; for (const p of a.pts) for (const q of b.pts) { const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2; if (d < best) { best = d; this.cross = p.clone(); } } } this.keep = (this.o.keep || []).map((k) => { const R = k[k.length - 1], [x, z] = this.place(k.slice(0, -1)); return [x, z, R]; });
  }
  // mission places: [x, z], ['town0', dx, dz], ['road', x, dz], ['cross' | 'bridge', dx, dz]
  place(a) { if (typeof a[0] === 'number') return [a[0], a[1]]; const [k, dx = 0, dz = 0] = a; if (k.startsWith('town')) { const t = this.town[+k[4] || 0] || this.town[0]; return [t[0] + dx, t[1] + dz]; } if (k === 'road') { const p = this.roadList[0].pts.reduce((m, q) => (Math.abs(q.x - dx) < Math.abs(m.x - dx) ? q : m)); return [p.x, p.z + dz]; } const c = (k === 'bridge' && this.bridge) || this.cross; return [c.x + dx, c.z + dz]; }
  roadDist(x, z) { let m = 1e9; for (const q of this.roadList) for (let i = 0; i < q.pts.length; i += 6) { const p = q.pts[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); }
  riverDist(x, z) { if (!this.river) return 1e9; let m = 1e9; for (const p of this.river.pts) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); }
  // --- terrain ------------------------------------------------------------------
  heights() {
    const N = this.N = this.q.terrain, H = this.H = new Float32Array(N * N), T = this.T, n = this.noise, s = SIZE / (N - 1); this.cell = s; const wx = new Float32Array(N * N);
    const base = (x, z) => { let h = (n.fbm(x * T.freq + 50, z * T.freq + 50, 5) - 0.45) * T.amp * 2.6; if (T.dunes) { const d = n(x / 210 + 9, z / 520 + 9); h += (1 - Math.abs(d * 2 - 1)) ** 3 * 5.5 * sstep(0.42, 0.62, n(x / 1700 + 3, z / 1700 + 77)); } const e = Math.max(Math.abs(x), Math.abs(z)); return h + sstep(6500, 8000, e) * T.amp * (0.6 + n(x / 900 + 5, z / 900 + 5) * 1.6); };
    if (T.lakes) this.waterY = -T.amp * 0.62; if (T.river) this.waterY = -13;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -HALF + i * s, z = -HALF + j * s; let h = base(x, z); if (this.waterY !== undefined) h = Math.max(h, this.waterY + 5);
      for (const [lx, lz, R, sd] of this.lakes) { const a = Math.atan2(z - lz, x - lx), q = Math.hypot(x - lx, z - lz) / (R * (0.78 + 0.45 * n(Math.cos(a) * 1.4 + sd, Math.sin(a) * 1.4 + sd))); if (q < 1.35) h = lerp(this.waterY - 9, h, sstep(0.82, 1.32, q)); }
      if (this.air) { const q = Math.max(Math.abs(x) / 1.9, Math.abs(z) * 1.35); h = lerp(6, h, sstep(1000, 1700, q)); } H[j * N + i] = h; }
    const flat = (pts, r0, r1, hf) => { const R = Math.ceil(r1 / s); for (const p of pts) { const ci = Math.round((p.x + HALF) / s), cj = Math.round((p.z + HALF) / s), h = hf(p); for (let j = Math.max(0, cj - R); j <= Math.min(N - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(N - 1, ci + R); i++) { const d = Math.hypot(-HALF + i * s - p.x, -HALF + j * s - p.z), k = 1 - sstep(r0, r1, d), q = j * N + i; if (k > wx[q]) { tmp[q] = h; wx[q] = k; } } } };
    const tmp = new Float32Array(N * N);
    for (const q of this.roadList) { const hs = q.pts.map((p) => this.sample(p.x, p.z)); for (let k = 0; k < 14; k++) for (let i = 1; i < hs.length - 1; i++) hs[i] = (hs[i - 1] + hs[i] * 2 + hs[i + 1]) / 4; q.pts.forEach((p, i) => { p.y = hs[i]; }); }
    { const [a, b] = this.roadList; let best = null; for (const p of a.pts) for (const q of b.pts) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (!best || d < best.d) best = { d, p, q }; } for (const q of b.pts) { const d = Math.hypot(q.x - best.p.x, q.z - best.p.z); q.y = lerp(best.p.y, q.y, sstep(40, 600, d)); } }
    for (const q of this.roadList) flat(q.pts, s * 1.1, s * 1.1 + 90, (p) => p.y); for (let q = 0; q < N * N; q++) if (wx[q]) H[q] = lerp(H[q], tmp[q], wx[q]);
    if (this.river) { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -HALF + i * s, z = -HALF + j * s, d = this.riverDist(x, z); if (d < 330) H[j * N + i] = lerp(this.waterY - 8, H[j * N + i], sstep(this.river.w * 0.75, this.river.w + 190, d)); } }
  }
  // exactly the height of the triangle that is drawn
  sample(x, z) { const N = this.N, u = clamp((x + HALF) / this.cell, 0, N - 1.001), v = clamp((z + HALF) / this.cell, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, q = j * N + i, H = this.H; return a + b < 1 ? H[q] + (H[q + 1] - H[q]) * a + (H[q + N] - H[q]) * b : H[q + N + 1] + (H[q + N] - H[q + N + 1]) * (1 - a) + (H[q + 1] - H[q + N + 1]) * (1 - b); }
  height(x, z) { const h = this.sample(x, z); return this.waterY !== undefined ? Math.max(h, this.waterY) : h; }
  // where wheels and boots stand: roads and concrete lie a little above the terrain
  floor(x, z) {
    let y = this.height(x, z); for (const q of this.slabs || []) if (Math.abs(x - q.x) <= q.w && Math.abs(z - q.z) <= q.d) y = Math.max(y, q.y);
    for (const [a, b, w, ya, yb] of this.ribbon?.get(Math.floor(x / RIB) + ':' + Math.floor(z / RIB)) || []) { const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1, k = clamp(((x - a.x) * dx + (z - a.z) * dz) / L); if (Math.hypot(a.x + dx * k - x, a.z + dz * k - z) <= w / 2) y = Math.max(y, (ya === null ? this.sample(x, z) : lerp(ya, yb, k)) + LIFT); }
    return y;
  }
  normal(x, z, e = 6) { return V(this.sample(x - e, z) - this.sample(x + e, z), 2 * e, this.sample(x, z - e) - this.sample(x, z + e)).normalize(); }
  isWater(x, z) { return this.waterY !== undefined && this.sample(x, z) < this.waterY; }
  ground() {
    const T = this.T, r = this.rand, C = this.q.map, px = C / SIZE, X = (x) => (x + HALF) * px, n = this.noise;
    // colour variation: fields, tracks, yards, verges
    this.woodAt = (x, z) => (T.woods ? sstep(1 - T.woods - 0.02, 1 - T.woods + 0.06, n.fbm(x / 1250 + 80, z / 1250 + 80, 4) * 1.25 - 0.06) : 0);
    const paint = canvas(C, C, (g) => { g.fillStyle = '#808080'; g.fillRect(0, 0, C, C); g.globalAlpha = 0.5; for (let i = 0; i < 900; i++) { const x = r() * C, y = r() * C, R = r.range(0.008, 0.05) * C, q = g.createRadialGradient(x, y, 0, x, y, R), v = r.int(92, 166); q.addColorStop(0, `rgba(${v + 8},${v},${v - 10},.35)`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = q; g.fillRect(x - R, y - R, 2 * R, 2 * R); } g.globalAlpha = 1; });
    const mask = canvas(C / 2, C / 2, (g, W) => { g.fillStyle = '#000'; g.fillRect(0, 0, W, W); }), pg = paint.getContext('2d'), mg = mask.getContext('2d');
    if (T.fields !== 'none') {
      const big = T.fields === 'big', strips = T.fields === 'strips', pal = this.o.theater === 'suwalki' ? ['#a8ab58', '#c3ab60', '#6f8d4a', '#8fa353', '#b89d66', '#7d8f4c', '#9c7f58'] : this.o.theater === 'iraq' ? ['#7f8d4a', '#a4935c', '#69803f', '#b19a68', '#8a7a50'] : ['#8d8260', '#75664d', '#8b8f63', '#6d5e49', '#9a8d68'];
      const count = big ? 620 : strips ? 3400 : 900; this.hedges = [];
      for (let i = 0; i < count; i++) { const x = r.range(-HALF, HALF), z = r.range(-HALF, HALF), w = big ? r.range(260, 720) : r.range(70, 190), l = big ? r.range(260, 620) : r.range(260, 560); if (T.fields === 'river' && this.riverDist(x, z) > 900) continue; if (strips && n(x / 700 + 60, z / 700) < 0.42) continue; if (this.woodAt(x, z) > 0.4) continue; const a = (strips ? 0.5 : 0) * Math.sin(x / 2600) + 0.12 + (r() < 0.3 ? Math.PI / 2 : 0), c = r.pick(pal);
        for (const [ctx, k] of [[pg, 1], [mg, 0.5]]) { ctx.save(); ctx.translate(X(x) * k, X(z) * k); ctx.rotate(a); const W = w * px * k, L = l * px * k; if (k === 1) { ctx.fillStyle = c; ctx.globalAlpha = 0.62; ctx.fillRect(-W / 2, -L / 2, W, L); ctx.globalAlpha = 0.16; ctx.strokeStyle = '#2c2417'; ctx.lineWidth = 1; for (let q = -W / 2; q < W / 2; q += 4) { ctx.beginPath(); ctx.moveTo(q, -L / 2); ctx.lineTo(q, L / 2); ctx.stroke(); } ctx.globalAlpha = 0.4; ctx.strokeStyle = '#4b4a30'; ctx.lineWidth = 2; ctx.strokeRect(-W / 2, -L / 2, W, L); } else { ctx.fillStyle = `rgb(${r() < 0.55 ? 235 : 60},0,0)`; ctx.fillRect(-W / 2, -L / 2, W, L); } ctx.restore(); }
        if (r() < (big ? 0.3 : 0.12)) this.hedges.push([x, z, w, l, a]); }
    }
    // woods and snow into the mask
    { const W = C / 2, im = mg.getImageData(0, 0, W, W), d = im.data; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = (i / W - 0.5) * SIZE, z = (j / W - 0.5) * SIZE, q = (j * W + i) * 4, wd = this.woodAt(x, z); if (wd > 0) { d[q + 1] = 255 * wd; d[q] *= 1 - wd; } let s = 0; if (T.snow) s = sstep(1 - T.snow, 1 - T.snow + 0.16, n.fbm(x / 330 + 7, z / 330 + 200, 4) * 1.3 - 0.05) * (1 - wd * 0.4); if (T.lakes || T.river) { const h = this.sample(x, z) - this.waterY; s = sstep(4.2, 0.5, h); if (T.river) d[q + 1] = Math.max(d[q + 1], 255 * sstep(750, 260, this.riverDist(x, z)) * (0.4 + n(x / 120, z / 120) * 0.6)); } d[q + 2] = 255 * s; if (T.dunes) d[q] = 255 * sstep(0.5, 0.72, n.fbm(x / 900 + 31, z / 900 + 4, 4)); } mg.putImageData(im, 0, 0); }
    // roads, lanes in towns, runway: seen from far away they are part of the ground
    const line = (ctx, k, pts, w, c) => { ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, w * px * k); ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((p) => ctx.lineTo(X(p.x) * k, X(p.z) * k)); ctx.stroke(); };
    for (const q of this.roadList) { line(pg, 1, q.pts, q.w + 14, T.dunes ? 'rgba(150,130,100,.6)' : 'rgba(112,100,78,.75)'); line(pg, 1, q.pts, q.w, '#4e4d4b'); }
    this.lanes = []; for (const [tx, tz, R] of this.town) { const a = r() * 0.6 - 0.3; for (let k = -2; k <= 2; k++) for (const m of [0, Math.PI / 2]) { const o = k * R * 0.36, L = Math.sqrt(Math.max(0, R * R - o * o)), c = Math.cos(a + m), s = Math.sin(a + m), p = [-1, 1].map((e) => V(tx + c * L * e - s * o, 0, tz + s * L * e + c * o)); this.lanes.push([p, a + m, R]); line(pg, 1, p, 26, 'rgba(120,108,86,.35)'); line(pg, 1, p, 6.5, 'rgba(88,82,72,.95)'); } }
    const mix = (hex) => new THREE.Color(hex);
    const pt = new THREE.CanvasTexture(paint); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 8; pt.flipY = false; const mt = new THREE.CanvasTexture(mask); mt.flipY = false; this.paintCanvas = paint;
    const N = this.N, pos = new Float32Array(N * N * 3), idx = new Uint32Array((N - 1) ** 2 * 6); let q = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pos.set([-HALF + i * this.cell, this.H[j * N + i], -HALF + j * this.cell], (j * N + i) * 3);
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; idx.set([a, a + N, a + 1, a + 1, a + N, a + N + 1], q); q += 6; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    const m = this.groundMat = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, envMapIntensity: 0.7 }), t = T.tex.map((k) => TEX[k]);
    const uni = { tPaint: { value: pt }, tMask: { value: mt }, uTint: { value: T.tint.map(mix) }, uHalf: { value: HALF }, uMean: { value: T.tex.map((k) => V(...MEAN[k])) } }; t.forEach((x, i) => { uni['t' + i] = { value: x.map }; }); uni.n0 = { value: t[0].nor }; uni.n1 = { value: t[1].nor };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW; uniform sampler2D tPaint, tMask, t0, t1, t2, t3, n0, n1; uniform vec3 uTint[4]; uniform float uHalf; uniform mat3 normalMatrix;
uniform vec3 uMean[4];
vec3 lay(sampler2D t, vec3 mean, vec2 p, float d) { vec3 a = texture2D(t, p / 13.).rgb / mean, b = texture2D(t, mat2(.81, .59, -.59, .81) * p / 83.).rgb / mean, c = texture2D(t, mat2(.42, -.91, .91, .42) * p / 530. + .3).rgb / mean; float k = smoothstep(80., 600., d), l = smoothstep(500., 3000., d); vec3 m = mix(a * mix(vec3(1.), b, .5), mix(vec3(1.), b, .75), k); m = mix(m, mix(vec3(1.), c, .5) * mix(vec3(1.), b, .2), l); return mix(vec3(dot(m, vec3(.35, .6, .05))), m, .22); }`)
        .replace('#include <map_fragment>', `
float gd = length(vViewPosition); vec2 muv = vW.xz / (2. * uHalf) + .5; vec3 pt = texture2D(tPaint, muv).rgb; vec3 mk = texture2D(tMask, muv).rgb;
vec3 c0 = lay(t0, uMean[0], vW.xz, gd), c1 = lay(t1, uMean[1], vW.xz + 37., gd), c2 = lay(t2, uMean[2], vW.xz + 91., gd), c3 = lay(t3, uMean[3], vW.xz + 11., gd);
float h0 = c0.g - 1., h1 = c1.g - 1.; vec3 gc = mix(c0 * uTint[0], c1 * uTint[1], smoothstep(.3, .7, mk.r + (h1 - h0) * .25)); gc = mix(gc, c2 * uTint[2], smoothstep(.25, .75, mk.g + h0 * .2)); float sn = texture2D(t1, vW.zx / 210.).g / uMean[1].g - 1., s2 = texture2D(t0, vW.zx / 37.).g / uMean[0].g - 1.; gc = mix(gc, c3 * uTint[3], smoothstep(.3, .72, mk.b - h0 * .22 + sn * .3 + s2 * .2));
diffuseColor.rgb = gc * pt / .2159;`)
        .replace('#include <normal_fragment_maps>', `
{ vec3 a = mix(texture2D(n0, vW.xz / 13.).xyz, texture2D(n1, vW.xz / 13.).xyz, smoothstep(.3, .7, mk.r)) * 2. - 1.; vec3 b = texture2D(n1, vW.zx / 97.).xyz * 2. - 1.; vec2 o = a.xy * (1. - smoothstep(40., 700., gd)) * .9 + b.xy * .35 * (1. - smoothstep(900., 5000., gd)); normal = normalize(normal + normalMatrix * vec3(o.x, 0., -o.y)); }`);
    };
    const mesh = this.mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; this.group.add(mesh);
    // beyond the map: a wide plain that melts into the haze
    const sk = new THREE.Mesh(new THREE.RingGeometry(HALF * 0.995, 60000, 64, 6), new THREE.MeshStandardMaterial({ color: mix(T.tint[0]).multiplyScalar(0.62), roughness: 1, envMapIntensity: 0.6 })); sk.rotation.x = -Math.PI / 2; sk.position.y = -6 + (this.waterY !== undefined ? this.waterY * 0.2 : 0); this.group.add(sk);
  }
  // --- sky and light --------------------------------------------------------------
  async sky() {
    const id = this.o.sky, S = SKIES[id]; World.info ??= await fetch('assets/sky/skies.json').then((r) => r.json()); const info = World.info[id], t = await loadTex(`assets/sky/${id}.webp`, { repeat: false }); t.mapping = THREE.EquirectangularReflectionMapping; this.scene.background = t; this.scene.backgroundIntensity = S.exp;
    const pm = new THREE.PMREMGenerator(this.r), rt = pm.fromEquirectangular(t); this.scene.environment = rt.texture; this.env = rt; pm.dispose(); this.scene.environmentIntensity = S.amb;
    const d = this.sunDir = V(...info.sun); if (d.y < 0.16) { d.y = S.night ? 0.55 : 0.16; } d.normalize(); const hz = new THREE.Color(...info.horizon), sun = this.sun = new THREE.DirectionalLight(S.col, S.sunK); if (S.night) hz.multiplyScalar(0.55);
    this.scene.fog = new THREE.FogExp2(hz, S.fog * (this.o.haze || 1)); const am = new THREE.Color(...info.mean).multiplyScalar(S.amb);
    this.S = { sunDir: d, sunColor: new THREE.Color(S.col), sunK: S.sunK, ambient: am, fog: hz, density: S.fog * (this.o.haze || 1), night: !!S.night, id };
    if (this.q.shadow) { sun.castShadow = true; sun.shadow.mapSize.set(this.q.shadow, this.q.shadow); const c = sun.shadow.camera, R = this.shadowR = this.q.shadowR; c.left = c.bottom = -R; c.right = c.top = R; c.near = 10; c.far = 5200; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.5; }
    this.group.add(sun, sun.target); if (S.night) { this.scene.backgroundIntensity = 0.75; }
  }
  // shadows follow the point the player looks at
  focus(p, dir) { const s = this.sun, k = this.shadowR ? Math.min(this.shadowR * 0.82, p.y * 1.5 + 60) : 0, x = p.x + dir.x * k, z = p.z + dir.z * k, g = this.shadowR ? this.shadowR * 2 / this.q.shadow * 8 : 1, sx = Math.round(x / g) * g, sz = Math.round(z / g) * g; s.target.position.set(sx, this.height(sx, sz), sz); s.position.copy(s.target.position).addScaledVector(this.sunDir, 2600); if (this.trees) this.trees.update(p); if (this.waterMat) this.waterMat.userData.t.value += 0.016; }
  clouds() {
    const S = SKIES[this.o.sky]; if (!S.clouds || !this.q.clouds) return; const r = this.rand, n = Math.round(46 * S.clouds), per = 9, g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.index = p.index; g.attributes.position = p.attributes.position; const a = new Float32Array(n * per * 4), b = new Float32Array(n * per * 2);
    for (let i = 0; i < n; i++) { const x = r.range(-1.1, 1.1) * HALF, z = r.range(-1.1, 1.1) * HALF, y = r.range(1500, 2300), s = r.range(0.7, 1.5); for (let k = 0; k < per; k++) { const q = i * per + k; a.set([x + r.range(-320, 320) * s, y + r.range(-40, 90) * s, z + r.range(-200, 200) * s, r.range(130, 260) * s], q * 4); b.set([r() * 6.28, r() * 9], q * 2); } }
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iQ', new THREE.InstancedBufferAttribute(b, 2)); g.instanceCount = n * per;
    const nt = canvasTex(256, 256, (c) => { const d = c.createImageData(256, 256), q = noise2(77); for (let i = 0; i < 65536; i++) { const x = (i % 256) / 256, y = (i / 256 | 0) / 256, f = (u, v) => q.fbm(u * 4, v * 4, 6), v = (f(x, y) * (1 - x) + f(x - 1, y) * x) * (1 - y) + (f(x, y - 1) * (1 - x) + f(x - 1, y - 1) * x) * y; d.data.fill(v * 255, i * 4, i * 4 + 3); d.data[i * 4 + 3] = 255; } c.putImageData(d, 0, 0); }, { repeat: true, srgb: false });
    const L = this.S, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tN: { value: nt }, uL: { value: L.sunColor.clone().multiplyScalar(Math.min(L.sunK, 3) * 0.33) }, uA: { value: L.ambient.clone().multiplyScalar(0.9) }, uF: { value: L.fog }, uD: { value: L.density }, uS: { value: L.sunDir } },
      vertexShader: 'attribute vec4 iP; attribute vec2 iQ; varying vec2 vU; varying float vS, vD; void main(){ vec4 mv=viewMatrix*vec4(iP.xyz,1.); mv.xy+=position.xy*iP.w*vec2(1.,.62); vD=length(mv.xyz); vU=position.xy; vS=iQ.y; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D tN; uniform vec3 uL,uA,uF; uniform float uD; varying vec2 vU; varying float vS, vD; void main(){ float r=length(vU); if(r>1.) discard; float n=texture2D(tN,vU*.22+vS).r, n2=texture2D(tN,vU*.6+vS*1.7).r; float a=(1.-smoothstep(.3,1.,r+(.5-n)*1.5))*smoothstep(.2,.65,n*.6+n2*.4+(.4-r*.3))*.5*smoothstep(80.,700.,vD); vec3 c=uA+uL*(.45+.55*smoothstep(-.7,.8,vU.y+n2*.6-.3)); c=mix(c,uF,1.-exp(-uD*uD*vD*vD*.6)); gl_FragColor=vec4(c,a); }' });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 12; this.group.add(mesh);
  }
  water() {
    const t = { value: 0 }, S = this.S, m = this.waterMat = new THREE.MeshStandardMaterial({ color: this.T.river ? 0x4c5038 : 0x18303a, roughness: 0.09, metalness: 0.05, envMapIntensity: 1.25, normalMap: TEX.sand.nor }); m.userData.t = t;
    m.onBeforeCompile = (s) => { s.uniforms.uT = t; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uT;').replace('#include <normal_fragment_maps>', 'float wd = length(vViewPosition); vec2 w = (texture2D(normalMap, vW.xz / 23. + uT * .012).xy + texture2D(normalMap, vW.zx / 37. - uT * .009).xy + texture2D(normalMap, vW.xz / 160. + uT * .003).xy - 1.5) * .24 * exp(-wd / 5000.); normal = normalize(normal + (viewMatrix * vec4(w.x, 0., w.y, 0.)).xyz);'); };
    const w = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * 0.998, SIZE * 0.998), m); w.rotation.x = -Math.PI / 2; w.position.y = this.waterY; w.receiveShadow = true; this.group.add(w); void S;
  }
  strip(pts, w, tex, o = {}) { // ribbon that follows the terrain
    const pos = [], uv = [], idx = [], k = o.cross || 2; let L = 0;
    this.ribbon ??= new Map(); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], ya = o.y ? o.y(a, i - 1) : null, yb = o.y ? o.y(b, i) : null, e = [a, b, w, ya, yb], c = (v) => Math.floor(v / RIB); for (let u = c(Math.min(a.x, b.x) - w); u <= c(Math.max(a.x, b.x) + w); u++) for (let v = c(Math.min(a.z, b.z) - w); v <= c(Math.max(a.z, b.z) + w); v++) { const n = u + ':' + v; (this.ribbon.get(n) || this.ribbon.set(n, []).get(n)).push(e); } }
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / d, nz = (b.x - a.x) / d; if (i) L += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); for (let c = 0; c <= k; c++) { const e = (c / k - 0.5) * w, x = p.x + nx * e, z = p.z + nz * e; pos.push(x, (o.y ? o.y(p, i) : this.sample(x, z)) + LIFT, z); uv.push(c / k, L / (o.rep || 20)); } if (i) for (let c = 0; c < k; c++) { const q = i * (k + 1) + c, r = q - k - 1; idx.push(r, r + 1, q, q, r + 1, q + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const n = g.attributes.normal; if (n.getY(0) < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]]; g.computeVertexNormals(); }
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, transparent: !!o.alpha, envMapIntensity: 0.7, polygonOffset: true, polygonOffsetFactor: -1.5 - (o.lift || 0), polygonOffsetUnits: -8 })); m.receiveShadow = true; m.renderOrder = 1; this.group.add(m); return m;
  }
  // a photo shifted to a wanted average colour, with markings painted on top
  photo(size, name, tint, draw, rep = 1) { return canvasTex(size, size, (g) => { const im = TEX[name].map.image; for (let i = 0; i < rep; i++) for (let j = 0; j < rep; j++) g.drawImage(im, i * size / rep, j * size / rep, size / rep, size / rep); const d = g.getImageData(0, 0, size, size), a = d.data, m = [0, 0, 0], c = tint.match(/\w\w/g).map((x) => parseInt(x, 16)); for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) m[k] += a[i + k]; for (let k = 0; k < 3; k++) m[k] = m[k] * 4 / a.length; for (let i = 0; i < a.length; i += 4) { const l = (a[i] / m[0] + a[i + 1] / m[1] + a[i + 2] / m[2]) / 3; for (let k = 0; k < 3; k++) a[i + k] = c[k] * (0.45 + 0.4 * l + 0.15 * a[i + k] / m[k]); } g.putImageData(d, 0, 0); draw?.(g, size); }, { repeat: true }); }
  roads() {
    const wide = this.o.theater === 'kuwait', worn = (g, S) => { const r = rng(3); g.globalAlpha = 0.16; for (let i = 0; i < 26; i++) { g.fillStyle = r() < 0.5 ? '#111' : '#aaa'; g.fillRect(r() * S, r() * S, r.range(20, 120), r.range(20, 160)); } g.globalAlpha = 0.14; g.fillStyle = '#000'; for (const x of [0.2, 0.36, 0.64, 0.8]) g.fillRect(S * (x - 0.03), 0, S * 0.06, S); g.globalAlpha = 1; };
    const tx = this.photo(512, 'asphalt', wide ? '#8f887b' : '#77767a', (g, S) => { worn(g, S); g.fillStyle = 'rgba(235,235,225,.8)'; g.fillRect(S * 0.03, 0, S * 0.016, S); g.fillRect(S * 0.954, 0, S * 0.016, S); if (wide) { g.fillRect(S * 0.49, 0, S * 0.012, S); g.fillRect(S * 0.51, 0, S * 0.012, S); for (const x of [0.26, 0.74]) g.fillRect(S * x, 0, S * 0.012, S * 0.4); } else g.fillRect(S * 0.492, 0, S * 0.016, S * 0.45); });
    for (const q of this.roadList) { const over = this.river ? (p, i) => (this.riverDist(p.x, p.z) < this.river.w + 230 ? q.pts[i].y + 0.6 : null) : null; const yOf = over ? (p, i) => over(p, i) ?? this.sample(p.x, p.z) : null; this.strip(q.pts, q.w, tx, { rep: 16, y: yOf }); if (over) { let last = null; q.pts.forEach((p, i) => { if (this.riverDist(p.x, p.z) < this.river.w + 215 && (!last || last.distanceTo(p) > 23.5)) { const a = q.pts[Math.max(0, i - 1)], b = q.pts[Math.min(i + 1, q.pts.length - 1)]; this.put('bridge', 0, p.x, p.z, -Math.atan2(b.z - a.z, b.x - a.x), p.y + 0.66); last = p.clone(); } }); this.bridge ??= last; } }
    const lane = this.photo(256, this.T.dunes || this.T.river ? 'soil' : 'mud', '#8c8272'); for (const [p] of this.lanes) { const n = 1 + Math.round(p[0].distanceTo(p[1]) / 24), l = Array.from({ length: n + 1 }, (_, i) => p[0].clone().lerp(p[1], i / n)); if (!l.some((x) => this.isWater(x.x, x.z))) this.strip(l, 5.5, lane, { rep: 9 }); }
  }
  airfield() {
    const { L, W } = this.air, y = 6, slab = (x, z, w, d, tex, lift) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, envMapIntensity: 0.7, polygonOffset: true, polygonOffsetFactor: -1 - lift, polygonOffsetUnits: -8 - lift * 4 })); m.position.set(x, y + 0.1 + lift * 0.03, z); (this.slabs ??= []).push({ x, z, w: w / 2, d: d / 2, y: m.position.y }); m.receiveShadow = true; m.renderOrder = 1; this.group.add(m); return m; };
    const rep = (t, u, v) => { t.repeat.set(u, v); return t; }, con = () => this.photo(1024, 'concrete', '#a5a399', (g, S) => { g.strokeStyle = 'rgba(30,30,28,.55)'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * S / 4, 0); g.lineTo(i * S / 4, S); g.moveTo(0, i * S / 4); g.lineTo(S, i * S / 4); g.stroke(); } const r = rng(8); for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(20,18,16,${r.range(0.03, 0.14)})`; g.beginPath(); g.ellipse(r() * S, r() * S, r.range(8, 60), r.range(6, 36), r() * 3, 0, 7); g.fill(); } }, 2);
    slab(0, 0, L, W, rep(this.photo(1024, 'asphalt', '#6d6d70', (g, S) => { const r = rng(4); g.globalAlpha = 0.2; for (let i = 0; i < 90; i++) { g.fillStyle = '#0c0c0c'; g.fillRect(r() * S, S * (0.5 + r.range(-0.28, 0.28)), r.range(100, 500), r.range(3, 12)); } g.globalAlpha = 1; g.fillStyle = 'rgba(240,240,232,.86)'; g.fillRect(0, S * 0.03, S, S * 0.014); g.fillRect(0, S * 0.956, S, S * 0.014); g.fillRect(0, S * 0.492, S * 0.52, S * 0.016); }, 3), L / 60, 1), 1);
    for (const s of [1, -1]) { slab(s * (L / 2 - 60), 0, 60, W, this.photo(512, 'asphalt', '#6d6d70', (g) => { g.fillStyle = '#ecebe2'; for (let i = 0; i < 12; i++) if (i !== 5 && i !== 6) g.fillRect(40, 30 + i * 38, 420, 24); }), 2); slab(s * (L / 2 - 180), 0, 40, 24, this.photo(256, 'asphalt', '#6d6d70', (g) => { g.save(); g.translate(128, 128); g.rotate(s * Math.PI / 2); g.fillStyle = '#ecebe2'; g.font = '700 170px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s > 0 ? '26' : '08', 0, 8); g.restore(); }), 2); }
    slab(0, 210, 2400, 24, rep(con(), 100, 1), 0); for (const x of [-1100, -420, 420, 1100]) slab(x, 118, 24, 180, rep(con(), 1, 7), 0); slab(-150, 380, 1500, 320, rep(con(), 62, 13), 0);
    let k = 0; for (const x of [-760, -640, -520]) this.airSpots('hangar', x, 590, Math.PI, k++); this.put('tower', 0, 120, 590, 0); this.put('depot', 0, 260, 600, Math.PI); this.put('depot', 1, 330, 600, Math.PI); this.put('fuel', 0, 720, 560, 0); this.put('block', 1, -120, 690, 0); this.blocked.push([0, 260, 1750, 560]);
    this.lampPosts(L);
  }
  airSpots(t, x, z, ry, v) { this.put(t, v, x, z, ry); }
  lampPosts(L) { const n = 100, g = new THREE.SphereGeometry(0.35, 6, 4), m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.6, 1.5) }), n), o = new THREE.Matrix4(); for (let i = 0; i < n; i++) { o.makeTranslation(-L / 2 + (i >> 1) * L / (n / 2 - 1), 6.5, i % 2 ? 32 : -32); m.setMatrixAt(i, o); } m.frustumCulled = false; this.group.add(m); }
  // scenery buildings are collected and drawn as instances
  put(type, variant, x, z, ry, y) { const b = building(type, variant), h = { type, variant, x, z, ry, y: y ?? this.sample(x, z), r: b.r, h: b.h, alive: true }; this.houses.push(h); return h; }
  towns() {
    const r = this.rand, flat = this.T.roof === 'flat';
    for (const [p, a, R] of this.lanes) { const n = Math.floor(p[0].distanceTo(p[1]) / (flat ? 27 : 32)); for (let i = 1; i < n; i++) for (const s of [1, -1]) { if (r() < 0.3) continue; const c = p[0].clone().lerp(p[1], i / n), o = (flat ? 15 : 14) + r() * 4, x = c.x - Math.sin(a) * o * s, z = c.z + Math.cos(a) * o * s; if (this.roadDist(x, z) < 22 || this.isWater(x, z) || this.riverDist(x, z) < 160 || (this.air && Math.abs(z - 260) < 620 && Math.abs(x) < 1800)) continue; if (this.houses.some((h) => Math.hypot(h.x - x, h.z - z) < (h.r + 7) * 0.95)) continue; const big = !flat && R > 500 && r() < 0.05; this.put(big ? 'block' : flat ? 'flat' : r() < 0.12 ? 'barn' : 'house', r.int(0, 5), x, z, -a + (s > 0 ? Math.PI : 0) + r.range(-0.06, 0.06)); } }
    if (this.T.dunes) { for (let i = 0; i < 26; i++) this.put('pylon', 0, -7600 + i * 610, -620 + Math.sin(i) * 12, Math.PI / 2); this.wells = []; for (let i = 0; i < 16; i++) { const x = 1200 + (i % 4) * 520 + r.range(-120, 120), z = -3900 + (i >> 2) * 520 + r.range(-120, 120); this.put('well', 0, x, z, r() * 6); this.wells.push([x, this.sample(x, z), z]); } }
    else for (let i = 0; i < 20; i++) { const z = -7600 + i * 800; this.put('pylon', 0, -5200 + z * 0.12, z, 0.12); }
    this.instances = new Map(); const by = new Map(); this.houses.forEach((h) => { const k = h.type + ':' + h.variant; (by.get(k) || by.set(k, []).get(k)).push(h); }); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0);
    for (const l of by.values()) { const b = building(l[0].type, l[0].variant), ms = b.parts.map(([g, mat]) => { const x = new THREE.InstancedMesh(g, mat, l.length); x.castShadow = x.receiveShadow = true; this.group.add(x); return x; }); l.forEach((h, i) => { m.compose(V(h.x, h.y, h.z), q.setFromAxisAngle(up, h.ry), V(1, 1, 1)); for (const x of ms) x.setMatrixAt(i, m); h.set = [ms, i]; }); for (const x of ms) x.computeBoundingSphere(); }
  }
  // a scenery house was hit: replace it with rubble
  wreckHouse(h) { h.alive = false; const z = new THREE.Matrix4().makeScale(0, 0, 0); for (const x of h.set[0]) { x.setMatrixAt(h.set[1], z); x.instanceMatrix.needsUpdate = true; } const b = building('ruin', h.variant % 3); for (const [g, m] of b.parts) { const x = new THREE.Mesh(g, m); x.position.set(h.x, h.y, h.z); x.rotation.y = h.ry; x.scale.setScalar(h.r / 7); x.castShadow = x.receiveShadow = true; this.group.add(x); } }
  forests() {
    const T = this.T, r = this.rand, spots = {}, mix = Object.entries(T.trees), n = this.q.trees; for (const [k] of mix) spots[k] = [];
    const occupied = (x, z, m) => this.roadDist(x, z) < 20 + m || this.isWater(x, z) || (this.air && Math.abs(x) < 1950 && z > -240 && z < 860) || this.town.some(([a, b, R]) => Math.hypot(a - x, b - z) < R * 0.92) || this.keep.some(([a, b, R]) => Math.hypot(a - x, b - z) < R) || (this.waterY !== undefined && this.sample(x, z) < this.waterY + 1.6);
    const plant = (x, z, only) => { const list = only || mix; let s = r() * list.reduce((a, [, w]) => a + w, 0), k = list[0][0]; for (const [t, w] of list) { if ((s -= w) < 0) { k = t; break; } } spots[k].push(x, this.sample(x, z) - 0.25, z, r.range(1, 1.65)); };
    if (T.woods) { const ok = (x, z) => (this.T.river ? (this.riverDist(x, z) < 420 ? 0.5 : 0.006) : this.woodAt(x, z)) * Math.min(1, 1.3e7 / (x * x + z * z)); let area = 0; for (let x = -6300; x < 6300; x += 150) for (let z = -6300; z < 6300; z += 150) area += ok(x, z) * 22500; const d = Math.max(6.5, Math.sqrt(area / n)); for (let x = -6300; x < 6300; x += d) for (let z = -6300; z < 6300; z += d) { const w = ok(x, z); if (w < 0.004 || r() > w) continue; const a = x + r.range(-0.5, 0.5) * d, b = z + r.range(-0.5, 0.5) * d; if (!occupied(a, b, 0)) plant(a, b); } for (let i = 0; i < n * 0.12; i++) { const x = r.range(-HALF, HALF), z = r.range(-HALF, HALF); if (r() < 0.06 + ok(x, z) && !occupied(x, z, 0)) plant(x, z); } }
    if (T.dunes) for (let i = 0; i < n * 0.12; i++) { const x = r.range(-HALF, HALF), z = r.range(-HALF, HALF); if (!occupied(x, z, 0)) plant(x, z); }
    const soft = mix.filter(([k]) => ['birch', 'oak', 'palm', 'bush'].includes(k)); for (const [x, z, w, l, a] of this.hedges || []) { const c1 = Math.cos(a), s1 = Math.sin(a); for (let e = -l / 2; e < l / 2; e += r.range(9, 22)) { const px = x + c1 * w / 2 - s1 * e, pz = z + s1 * w / 2 + c1 * e; if (Math.abs(px) < HALF && Math.abs(pz) < HALF && !occupied(px, pz, 0)) plant(px + r.range(-2, 2), pz + r.range(-2, 2), soft); } }
    if (!T.dunes) for (const [tx, tz, R] of this.town) for (let i = 0; i < R / 4; i++) { const x = tx + r.range(-R, R), z = tz + r.range(-R, R); if (this.roadDist(x, z) > 14 && !this.isWater(x, z) && this.houses.every((h) => Math.hypot(h.x - x, h.z - z) > h.r + 4) && this.lanes.every(([p]) => segDist(x, z, p) > 7) && !(this.air && z < 860 && Math.abs(x) < 1950)) plant(x, z, soft); }
    this.trees = new Trees(this.r, spots, { near: this.q.treeNear, far: this.q.treeFar, shadows: !!this.q.shadow, tint: T.treeTint }); this.group.add(this.trees.group);
  }
  dispose() { this.scene.remove(this.group); this.trees?.dispose(); this.env?.dispose(); this.scene.background = null; this.scene.environment = null; this.group.traverse((x) => { if (x === this.mesh || x.isInstancedMesh) { if (x === this.mesh) { x.geometry.dispose(); x.material.dispose(); } else x.dispose(); } }); this.sun.shadow.map?.dispose(); }
}
function segDist(x, z, [a, b]) { const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)); return Math.hypot(a.x + dx * t - x, a.z + dz * t - z); }
