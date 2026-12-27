// Ground vehicles, guns and helicopters. +z is forward, y = 0 the ground,
// metres. Every model is a set of merged geometries: hull (static), turret and
// gun (they turn), rotor (spins). Paint comes from the triplanar camouflage,
// vertex colours darken rubber, steel and glass.
import { THREE, Kit, triMat, camo, TEX, V, decal, rng } from './common.js';
import { roundelTex } from './flags.js';

const PI = Math.PI, RUB = [0.10, 0.10, 0.10], STEEL = [0.30, 0.29, 0.28], DARK = [0.18, 0.18, 0.17], P = [1, 1, 1], GLASS = [0.06, 0.08, 0.10], WOOD = [0.55, 0.42, 0.30], CANVAS = [0.72, 0.70, 0.62];
let D = 1; // detail, set by the quality level
export const setDetail = (d) => { D = d; cache.clear(); };
const cache = new Map();

// one track: links around drive wheel, road wheels and idler
function track(k, x, o) { // o: z0,z1 (axles of idler and sprocket), r, yTop, w, wheels[], wr
  const { z0, z1, r, w, wr } = o, path = [], add = (z, y, a) => path.push([z, y, a]);
  const g = 0.05, n = Math.round((D > 0.6 ? 74 : 40)), y1 = o.yTop;
  const pts = []; const rs = r + 0.02;
  for (let i = 0; i <= 8; i++) { const a = -PI / 2 + i / 8 * PI; pts.push([z1 + Math.cos(a) * rs * 0.95, y1 + Math.sin(a) * rs]); }
  for (let i = 0; i <= 8; i++) { const a = PI / 2 + i / 8 * PI; pts.push([z0 + Math.cos(a) * rs * 0.95, y1 + Math.sin(a) * rs]); }
  pts.push([z0 + wr * 1.2, g]); pts.push([z1 - wr * 1.2, g]);
  const c = new THREE.CatmullRomCurve3(pts.map(([z, y]) => V(0, y, z)), true, 'catmullrom', 0.12);
  k.col(...DARK);
  for (let i = 0; i < n; i++) { const p = c.getPointAt(i / n), t = c.getTangentAt(i / n), L = c.getLength() / n; k.box(w, 0.05, L * 0.9, [x, p.y, p.z], [-Math.atan2(t.y, t.z), 0, 0]); if (D > 0.6 && i % 2) k.box(w * 0.25, 0.1, L * 0.35, [x, p.y, p.z], [-Math.atan2(t.y, t.z), 0, 0]); }
  const s = Math.sign(x);
  for (const z of o.wheels) k.col(...RUB).tube(wr, wr, w * 0.82, [x, wr + 0.08, z], 20, 'x').col(0.8, 0.8, 0.78).tube(wr * 0.74, wr * 0.74, w * 0.88, [x, wr + 0.08, z], 18, 'x').col(0.5, 0.5, 0.48).tube(wr * 0.24, wr * 0.2, 0.08, [x + s * w * 0.46, wr + 0.08, z], 10, 'x');
  for (const z of [z0, z1]) { k.col(0.7, 0.7, 0.68).tube(r * 0.86, r * 0.86, w * 0.7, [x, y1, z], 16, 'x').col(0.35, 0.35, 0.34).tube(r * 0.35, r * 0.3, 0.1, [x + s * w * 0.42, y1, z], 10, 'x'); if (D > 0.6) for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * PI; k.box(w * 0.2, 0.06, 0.06, [x + s * w * 0.3, y1 + Math.sin(a) * r * 0.9, z + Math.cos(a) * r * 0.9], [-a, 0, 0]); } }
}
function wheel(k, x, y, z, r, w) {
  const s = Math.sign(x) || 1;
  k.col(...RUB).add(new THREE.TorusGeometry(r - w * 0.42, w * 0.46, D > 0.6 ? 10 : 6, D > 0.6 ? 26 : 14), [x, y, z], [0, PI / 2, 0], [1, 1, 1.05]);
  if (D > 0.6) for (let i = 0; i < 22; i++) { const a = i / 22 * 2 * PI; k.box(w * 0.92, 0.045, 0.055, [x, y + Math.sin(a) * r * 0.985, z + Math.cos(a) * r * 0.985], [-a, 0, 0]); }
  k.col(0.75, 0.75, 0.72).tube(r * 0.56, r * 0.56, w * 0.55, [x, y, z], 18, 'x').col(0.4, 0.4, 0.38).tube(r * 0.26, r * 0.2, w * 0.5, [x + s * w * 0.18, y, z], 10, 'x');
  if (D > 0.6) for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI; k.tube(0.016, 0.016, 0.03, [x + s * w * 0.29, y + Math.sin(a) * r * 0.4, z + Math.cos(a) * r * 0.4], 6, 'x'); }
}
const lights = (k, w, y, z) => { for (const s of [1, -1]) k.col(0.9, 0.88, 0.75).tube(0.09, 0.09, 0.06, [s * w, y, z], 12).col(...DARK).pipe([[s * (w - 0.14), y - 0.12, z - 0.02], [s * (w - 0.14), y + 0.13, z + 0.08], [s * (w + 0.14), y + 0.13, z + 0.08], [s * (w + 0.14), y - 0.12, z - 0.02]], 0.012, 12, 5); };
const antenna = (k, x, y, z, h) => k.col(...DARK).pipe([[x, y, z], [x + 0.02, y + h * 0.5, z - 0.06], [x + 0.05, y + h, z - 0.32]], 0.012, 10, 5);
const hatch = (k, x, y, z, r = 0.3) => k.col(0.9, 0.9, 0.9).cyl(r, r * 1.05, 0.06, [x, y, z], [0, 0, 0], 20).col(0.6, 0.6, 0.58).rbox(0.16, 0.04, 0.05, [x, y + 0.05, z - r * 0.5]).box(0.05, 0.05, r, [x + r * 0.7, y + 0.02, z]);
const mg = (k, x, y, z) => k.col(...STEEL).rbox(0.11, 0.15, 0.5, [x, y, z]).tube(0.022, 0.02, 0.9, [x, y + 0.02, z + 0.65], 8).rbox(0.16, 0.18, 0.24, [x + 0.16, y - 0.02, z + 0.05]).box(0.05, 0.3, 0.05, [x, y - 0.18, z]);
const barrel = (k, y, z, len, r, evac = 0.55) => { k.col(0.92, 0.92, 0.9).tube(r * 1.25, r, len, [0, y, z + len / 2], 18).tube(r * 1.65, r * 1.65, len * 0.13, [0, y, z + len * evac], 18).col(...STEEL).tube(r * 1.15, r * 1.15, 0.12, [0, y, z + len + 0.02], 16); if (D > 0.6) for (let i = 1; i < 6; i++) k.col(0.6, 0.6, 0.58).tube(r * 1.42, r * 1.42, 0.05, [0, y, z + len * i / 6.4], 16); };

// --- models -------------------------------------------------------------------
const MODELS = {
  t72() {
    const h = new Kit(), t = new Kit(), g = new Kit(), r = rng(3);
    h.prof([[-3.3, 0.55], [-3.45, 0.95], [-3.35, 1.32], [1.7, 1.40], [3.35, 0.92], [3.0, 0.5]], 2.1).col(...P).prof([[-3.4, 1.05], [-3.4, 1.34], [2.2, 1.40], [3.4, 1.12], [3.5, 0.95], [2.9, 1.05]], 3.5, [0, 0, 0], 0.03);
    for (const s of [1, -1]) { track(h, s * 1.42, { z0: -2.95, z1: 2.95, r: 0.33, yTop: 0.62, w: 0.56, wr: 0.37, wheels: [-2.15, -1.33, -0.5, 0.33, 1.15, 1.98] }); h.col(0.85, 0.85, 0.82); for (let i = 0; i < 6; i++) h.box(0.05, 0.42, 0.86, [s * 1.76, 0.98, -2.3 + i * 0.9], [0, 0, s * r.range(-0.04, 0.02)]); h.col(...P).rbox(0.42, 0.22, 1.7, [s * 1.5, 1.48, -1.6]).rbox(0.4, 0.2, 1.2, [s * 1.5, 1.48, 0.4]); }
    h.col(0.95, 0.95, 0.92); for (let i = -3; i <= 3; i++) for (let j = 0; j < 3; j++) h.rbox(0.27, 0.07, 0.24, [i * 0.29, 1.27 - j * 0.115, 2.25 + j * 0.39], [0.285, 0, 0]);
    lights(h, 1.0, 1.32, 2.55); for (const s of [1, -1]) h.col(0.9, 0.9, 0.86).tube(0.27, 0.27, 0.86, [s * 0.62, 1.42, -3.6], 18, 'x').col(...DARK).tube(0.28, 0.28, 0.05, [s * 0.45, 1.42, -3.6], 18, 'x').tube(0.28, 0.28, 0.05, [s * 0.8, 1.42, -3.6], 18, 'x');
    h.col(...WOOD).tube(0.13, 0.12, 2.7, [0, 1.05, -3.62], 12, 'x').col(0.3, 0.3, 0.29); for (let i = 0; i < 9; i++) h.box(1.7, 0.03, 0.06, [0, 1.385, -3.1 + i * 0.13]); hatch(h, 0, 1.42, 1.35, 0.27);
    t.add(new THREE.SphereGeometry(1, 30, 14, 0, 2 * PI, 0, PI / 2), [0, 1.38, 0.02], [0, 0, 0], [1.28, 0.78, 1.34]).cyl(1.05, 1.12, 0.16, [0, 1.42, 0], [0, 0, 0], 30);
    for (let i = 0; i < 9; i++) for (const s of [1, -1]) { const a = 0.26 + i * 0.17; t.rbox(0.27, 0.25, 0.13, [s * Math.sin(a) * 1.35, 1.60 + (i % 2) * 0.008, Math.cos(a) * 1.42], [-0.55, s * a, 0, 'YXZ']); if (i < 6) t.rbox(0.25, 0.08, 0.24, [s * Math.sin(a) * 0.98, 1.94, Math.cos(a) * 1.02], [0.3 * Math.cos(a), s * a, 0]); }
    t.rbox(1.5, 0.36, 0.4, [0, 1.72, -1.38]).rbox(0.5, 0.34, 0.36, [1.15, 1.72, -0.85], [0, 0.5, 0]).rbox(0.5, 0.34, 0.36, [-1.15, 1.72, -0.85], [0, -0.5, 0]); hatch(t, 0.48, 2.12, -0.1, 0.32); hatch(t, -0.48, 2.10, -0.1, 0.27); mg(t, 0.5, 2.42, 0.1); t.col(...STEEL).rbox(0.3, 0.3, 0.34, [-0.56, 2.05, 0.66]).col(0.25, 0.08, 0.06).box(0.22, 0.2, 0.02, [-0.56, 2.06, 0.84]);
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) t.col(...DARK).tube(0.05, 0.05, 0.28, [s * (1.12 - i * 0.03), 1.62 + i * 0.12, 0.95 - i * 0.14], 8); antenna(t, 0.7, 1.9, -0.9, 2.2); t.col(...CANVAS).tube(0.16, 0.16, 1.2, [0, 1.98, -1.3], 10, 'x');
    g.col(...P).rbox(0.5, 0.36, 0.4, [0, 1.68, 1.28]); barrel(g, 1.68, 1.3, 4.7, 0.075, 0.6);
    return { hull: h, turret: t, gun: g, gunPivot: [0, 1.68, 1.0], r: 3.6, h: 2.3, muzzle: [0, 1.68, 6.1] };
  },
  t55() {
    const h = new Kit(), t = new Kit(), g = new Kit();
    h.prof([[-3.0, 0.5], [-3.1, 1.15], [-1.0, 1.25], [1.75, 1.25], [3.0, 0.78], [2.6, 0.48]], 2.0).prof([[-3.1, 1.08], [-3.1, 1.2], [2.6, 1.22], [3.1, 1.0], [3.1, 0.92], [2.5, 1.1]], 3.25);
    for (const s of [1, -1]) { track(h, s * 1.33, { z0: -2.7, z1: 2.6, r: 0.32, yTop: 0.60, w: 0.56, wr: 0.4, wheels: [-1.95, -1.1, -0.28, 0.55, 1.68] }); h.col(...P).rbox(0.5, 0.22, 1.5, [s * 1.36, 1.32, -1.1]).rbox(0.45, 0.2, 0.9, [s * 1.36, 1.32, 0.6]); }
    lights(h, 0.75, 1.2, 2.35); h.col(0.9, 0.9, 0.86).tube(0.25, 0.25, 0.9, [0.55, 1.28, -3.25], 16, 'x').tube(0.25, 0.25, 0.9, [-0.55, 1.28, -3.25], 16, 'x').col(...WOOD).tube(0.12, 0.12, 2.4, [0, 0.95, -3.3], 10, 'x');
    t.add(new THREE.SphereGeometry(1, 30, 14, 0, 2 * PI, 0, PI / 2), [0, 1.24, 0.3], [0, 0, 0], [1.14, 0.85, 1.32]); hatch(t, 0.42, 2.03, 0.2, 0.3); hatch(t, -0.42, 2.03, 0.15, 0.28); mg(t, -0.42, 2.3, 0.35); t.col(...STEEL).tube(0.14, 0.16, 0.22, [0.45, 1.98, 1.1], 14); antenna(t, 0.6, 1.9, -0.7, 2.2); t.col(...CANVAS).tube(0.17, 0.17, 1.3, [0, 1.66, -1.05], 10, 'x').col(...STEEL).pipe([[1.05, 1.75, 0.5], [1.2, 1.75, 0], [1.0, 1.75, -0.6]], 0.02).pipe([[-1.05, 1.75, 0.5], [-1.2, 1.75, 0], [-1.0, 1.75, -0.6]], 0.02);
    g.col(...P).rbox(0.4, 0.34, 0.3, [0, 1.62, 1.46]); barrel(g, 1.62, 1.5, 4.3, 0.065, 0.96);
    return { hull: h, turret: t, gun: g, gunPivot: [0, 1.62, 1.2], r: 3.3, h: 2.2, muzzle: [0, 1.62, 5.9] };
  },
  m1() { // angular western tank, also dressed up as the NATO one
    const h = new Kit(), t = new Kit(), g = new Kit();
    h.prof([[-3.7, 0.7], [-3.8, 1.35], [-1.6, 1.5], [1.7, 1.38], [3.85, 0.98], [3.4, 0.5], [-3.2, 0.5]], 2.0).prof([[-3.8, 1.05], [-3.8, 1.45], [1.8, 1.42], [3.9, 1.0], [3.9, 0.9], [3.0, 1.0]], 3.6, [0, 0, 0], 0.03);
    for (const s of [1, -1]) { track(h, s * 1.45, { z0: -3.3, z1: 3.25, r: 0.34, yTop: 0.66, w: 0.62, wr: 0.34, wheels: [-2.4, -1.62, -0.85, -0.08, 0.7, 1.48, 2.3] }); h.col(0.96, 0.96, 0.94); for (let i = 0; i < 7; i++) h.rbox(0.07, 0.55, 0.92, [s * 1.82, 1.02, -2.9 + i * 0.96], [0, 0, 0], 0.02); }
    lights(h, 1.15, 1.35, 2.5); hatch(h, 0, 1.42, 1.9, 0.3); h.col(...DARK); for (let i = 0; i < 10; i++) h.box(1.8, 0.03, 0.05, [0, 1.52, -3.3 + i * 0.15]); h.box(1.6, 0.35, 0.05, [0, 1.12, -3.82]);
    t.prof([[-2.5, 1.55], [-2.55, 2.25], [0.4, 2.38], [1.95, 2.02], [1.95, 1.6], [1.0, 1.5]], 2.4, [0, 0, 0], 0.04); for (const s of [1, -1]) t.add(new THREE.BoxGeometry(0.66, 0.7, 2.6), [s * 1.32, 1.86, 0.55], [0.02, s * -0.24, 0]).rbox(0.42, 0.55, 1.7, [s * 1.5, 1.86, -1.55]).col(...STEEL).tube(0.07, 0.07, 0.3, [s * 1.62, 2.05, 0.2], 8).tube(0.07, 0.07, 0.3, [s * 1.66, 1.88, 0.1], 8).col(...P);
    hatch(t, 0.5, 2.4, -0.45, 0.36); hatch(t, -0.55, 2.38, -0.45, 0.3); mg(t, 0.5, 2.72, -0.1); mg(t, -0.55, 2.62, -0.1); t.col(...P).rbox(0.4, 0.4, 0.44, [0.7, 2.5, 0.75]).col(...GLASS).box(0.3, 0.26, 0.02, [0.7, 2.52, 0.98]).col(...CANVAS).rbox(2.2, 0.35, 0.55, [0, 1.95, -2.85]).col(...STEEL).box(2.5, 0.04, 0.6, [0, 1.75, -2.85]); antenna(t, 0.9, 2.3, -2.3, 2.6); antenna(t, -0.9, 2.3, -2.3, 2.6);
    g.col(...P).rbox(0.75, 0.5, 0.5, [0, 1.9, 1.95]); barrel(g, 1.9, 2.0, 4.6, 0.085, 0.52);
    return { hull: h, turret: t, gun: g, gunPivot: [0, 1.9, 1.7], r: 3.9, h: 2.6, muzzle: [0, 1.9, 6.7] };
  },
  bmp() {
    const h = new Kit(), t = new Kit(), g = new Kit();
    h.prof([[-3.2, 0.6], [-3.35, 1.55], [0.2, 1.72], [1.1, 1.62], [3.35, 0.95], [3.0, 0.45], [-2.9, 0.42]], 1.95, [0, 0, 0], 0.03).prof([[-3.3, 1.05], [-3.3, 1.55], [0.3, 1.6], [3.1, 1.02], [2.8, 0.98]], 3.0, [0, 0, 0], 0.03);
    for (const s of [1, -1]) { track(h, s * 1.27, { z0: -2.8, z1: 2.75, r: 0.28, yTop: 0.62, w: 0.36, wr: 0.31, wheels: [-2.05, -1.3, -0.55, 0.2, 0.95, 1.7] }); h.col(0.6, 0.6, 0.58); for (let i = 0; i < 4; i++) h.cyl(0.07, 0.07, 0.05, [s * 1.51, 1.3, -2.6 + i * 0.62], [0, 0, PI / 2], 10); h.col(...P).rbox(0.62, 1.0, 0.16, [s * 0.5, 1.02, -3.36]); }
    lights(h, 1.05, 1.32, 2.2); hatch(h, 0.55, 1.68, 0.95, 0.27); h.col(...DARK); for (let i = 0; i < 6; i++) h.box(0.8, 0.03, 0.05, [-0.5, 1.60 - i * 0.032, 1.2 + i * 0.12], [0.3, 0, 0]);
    t.lathe([[1.08, 1.68], [1.0, 1.9], [0.78, 2.16], [0, 2.2]], [0, 0, -0.25], [0, 0, 0], 26); hatch(t, 0.35, 2.22, -0.35, 0.27); hatch(t, -0.35, 2.22, -0.35, 0.27); t.col(...STEEL).tube(0.075, 0.075, 1.15, [0, 2.45, -0.3], 12).rbox(0.14, 0.16, 0.2, [0.32, 2.3, 0.2]); for (const s of [1, -1]) for (let i = 0; i < 3; i++) t.tube(0.05, 0.05, 0.25, [s * 0.95, 1.95 + i * 0.09, 0.1 + i * 0.05], 8); antenna(t, 0.6, 2.05, -0.9, 2.2);
    g.rbox(0.3, 0.26, 0.3, [0, 1.98, 0.68]).col(...STEEL).tube(0.05, 0.035, 2.4, [0, 1.98, 1.9], 12).tube(0.055, 0.055, 0.22, [0, 1.98, 3.1], 10);
    return { hull: h, turret: t, gun: g, gunPivot: [0, 1.98, 0.5], r: 3.3, h: 2.3, muzzle: [0, 1.98, 3.2] };
  },
  bmd() { const m = MODELS.bmp(); for (const k of ['hull', 'turret', 'gun']) for (const g of m[k].g) g.scale(0.9, 0.84, 0.86); m.gunPivot = m.gunPivot.map((v, i) => v * [0.9, 0.84, 0.86][i]); m.muzzle = [0, 1.66, 2.75]; m.r = 2.9; m.h = 1.95; return m; },
  btr() {
    const h = new Kit(), t = new Kit(), g = new Kit();
    h.loft([[-3.75, 0, 1.25, 1.05, 0.55, 5], [-3.6, 0, 1.3, 1.3, 0.72, 5], [1.6, 0, 1.3, 1.36, 0.74, 5], [2.6, 0, 1.2, 1.25, 0.60, 5], [3.75, 0, 1.05, 1.0, 0.30, 5]], 28);
    for (const s of [1, -1]) { for (const z of [-2.75, -1.35, 0.55, 1.95]) wheel(h, s * 1.22, 0.56, z, 0.56, 0.34); h.col(0.9, 0.9, 0.88).rbox(0.3, 0.06, 6.2, [s * 1.35, 1.25, -0.4]).rbox(0.06, 0.62, 0.9, [s * 1.37, 1.45, -0.35], [0, 0, s * -0.1]).col(...STEEL).tube(0.11, 0.11, 1.3, [s * 1.3, 1.82, -2.7], 10).col(...GLASS).box(0.42, 0.22, 0.03, [s * 0.5, 1.72, 2.38], [-0.8, 0, 0]); }
    lights(h, 0.95, 1.35, 3.4); hatch(h, 0.5, 2.03, 1.35, 0.26); hatch(h, -0.5, 2.03, 1.35, 0.26);
    t.lathe([[0.75, 2.0], [0.62, 2.38], [0, 2.42]], [0, 0, 0.35], [0, 0, 0], 22); antenna(t, 0.4, 2.3, -0.1, 2); t.col(...STEEL).rbox(0.16, 0.2, 0.2, [0.4, 2.42, 0.7]);
    g.col(...STEEL).tube(0.05, 0.03, 1.9, [0, 2.25, 1.8], 10).rbox(0.24, 0.2, 0.3, [0, 2.25, 0.95]).tube(0.02, 0.02, 0.8, [0.14, 2.25, 1.3], 8);
    return { hull: h, turret: t, gun: g, gunPivot: [0, 2.25, 0.8], r: 3.7, h: 2.5, muzzle: [0, 2.25, 2.8] };
  },
  bradley() { const m = MODELS.bmp(), h = m.hull; h.col(...P).prof([[-3.3, 1.5], [-3.35, 2.1], [0.4, 2.12], [1.5, 1.6]], 2.9, [0, 0, 0], 0.03); for (const k of ['turret', 'gun']) for (const g of m[k].g) g.translate(0, 0.45, 0); m.turret.col(...P).rbox(1.7, 0.55, 1.9, [0, 2.5, -0.35]).rbox(0.42, 0.42, 1.2, [1.15, 2.62, -0.2]); for (const s of [1, -1]) for (let i = 0; i < 6; i++) h.col(0.95, 0.95, 0.93).rbox(0.09, 0.6, 0.9, [s * 1.55, 1.2, -2.75 + i * 0.97]); m.gunPivot = [0, 2.43, 0.5]; m.muzzle = [0, 2.43, 3.2]; m.h = 2.8; return m; },
  zsu() {
    const m = MODELS.bmp(), h = m.hull, t = new Kit(), g = new Kit();
    t.prof([[-1.7, 1.7], [-1.75, 2.35], [0.9, 2.45], [1.3, 2.1], [1.3, 1.7]], 2.6, [0, 0, 0], 0.05); hatch(t, 0.5, 2.48, -0.2, 0.28); t.col(...STEEL).cyl(0.06, 0.06, 0.7, [0, 2.75, -1.3]).col(0.8, 0.8, 0.78).add(new THREE.SphereGeometry(0.62, 22, 8, 0, 2 * PI, 0, 0.95), [0, 3.25, -1.62], [PI / 2, 0, 0], [1, 0.8, 1]).col(...STEEL).tube(0.03, 0.02, 0.5, [0, 3.25, -0.95], 8); antenna(t, 1.0, 2.4, -1.4, 1.8);
    g.col(...STEEL).rbox(0.95, 0.5, 0.5, [0, 2.1, 1.2]); for (const x of [-0.3, 0.3]) for (const y of [2.0, 2.24]) g.tube(0.05, 0.032, 1.9, [x, y, 2.2], 10).tube(0.055, 0.07, 0.16, [x, y, 3.2], 10);
    return { hull: h, turret: t, gun: g, gunPivot: [0, 2.1, 0.9], r: 3.3, h: 3.4, muzzle: [0, 2.1, 3.3] };
  },
  sam() { // tracked launcher with radar
    const m = MODELS.bmp(), h = m.hull, t = new Kit(), g = new Kit();
    t.col(...P).cyl(0.95, 1.05, 0.35, [0, 1.85, -0.4], [0, 0, 0], 24).rbox(1.0, 0.9, 1.3, [0, 2.35, -0.5]).col(...STEEL).cyl(0.08, 0.08, 0.7, [0, 3.1, -1.0]).col(0.85, 0.85, 0.82).rbox(1.5, 0.75, 0.16, [0, 3.55, -1.0], [0.15, 0, 0]); for (let i = -3; i <= 3; i++) t.col(0.5, 0.5, 0.48).box(0.02, 0.7, 0.03, [i * 0.2, 3.55, -0.9], [0.15, 0, 0]);
    for (const s of [1, -1]) { g.col(...P).rbox(0.42, 0.42, 2.5, [s * 0.82, 2.62, 0.05]).rbox(0.42, 0.42, 2.5, [s * 0.82, 3.08, 0.05]).col(0.4, 0.4, 0.38).box(0.36, 0.36, 0.04, [s * 0.82, 2.62, 1.31]).box(0.36, 0.36, 0.04, [s * 0.82, 3.08, 1.31]); for (const z of [-0.8, 0, 0.8]) g.col(0.7, 0.7, 0.68).rbox(0.46, 0.92, 0.07, [s * 0.82, 2.85, z]); }
    return { hull: h, turret: t, gun: g, gunPivot: [0, 2.6, -0.3], r: 3.4, h: 3.9, muzzle: [0.82, 3.1, 1.4] };
  },
  truckBase(k, len = 3.7) { // three axles, bonnet, cab
    for (const s of [1, -1]) { for (const z of [2.2, -1.35, -2.65]) wheel(k, s * 1.02, 0.58, z, 0.58, 0.38); k.col(...P).rbox(0.45, 0.1, 1.25, [s * 1.02, 1.22, 2.2]).rbox(0.12, 0.35, 0.8, [s * 1.0, 0.95, 0.9]).col(...STEEL).rbox(0.35, 0.42, 0.9, [s * 0.85, 0.82, 0.1]); }
    k.col(...STEEL).box(0.12, 0.2, 6.6, [0.42, 0.88, -0.4]).box(0.12, 0.2, 6.6, [-0.42, 0.88, -0.4]).col(...P).prof([[1.35, 1.0], [1.35, 1.75], [2.9, 1.62], [3.12, 1.45], [3.12, 0.95]], 1.15, [0, 0, 0], 0.04).col(...DARK); for (let i = 0; i < 7; i++) k.box(0.05, 0.5, 0.03, [-0.36 + i * 0.12, 1.25, 3.14]);
    k.col(0.8, 0.8, 0.78).rbox(2.3, 0.2, 0.18, [0, 0.82, 3.3]); lights(k, 0.8, 1.2, 3.05); k.col(...P).prof([[-0.1, 1.0], [-0.1, 2.5], [0.95, 2.52], [1.42, 1.78], [1.5, 1.0]], 2.05, [0, 0, 0], 0.05).col(...GLASS).box(0.86, 0.55, 0.03, [0.47, 2.13, 1.24], [-0.56, 0, 0]).box(0.86, 0.55, 0.03, [-0.47, 2.13, 1.24], [-0.56, 0, 0]); for (const s of [1, -1]) k.col(...GLASS).box(0.03, 0.5, 0.72, [s * 1.04, 2.1, 0.45]).col(...DARK).rbox(0.05, 0.34, 0.18, [s * 1.28, 2.05, 1.35]).pipe([[s * 1.05, 2.3, 1.2], [s * 1.28, 2.28, 1.35]], 0.015, 6, 5); void len;
  },
  truck() { const h = new Kit(); MODELS.truckBase(h); h.col(...P).rbox(2.35, 0.14, 4.0, [0, 1.25, -2.05]); for (const s of [1, -1]) h.rbox(0.07, 0.55, 4.0, [s * 1.16, 1.58, -2.05]); h.rbox(2.3, 0.55, 0.07, [0, 1.58, -4.05]).rbox(2.3, 0.7, 0.07, [0, 1.6, -0.08]).col(...CANVAS); h.loft([[-4.05, 0, 2.2, 1.17, 0.95, 4.5], [-4.0, 0, 2.2, 1.2, 1.0, 4.5], [-3.05, 0, 2.2, 1.17, 0.96, 4.5], [-2.05, 0, 2.2, 1.2, 1.0, 4.5], [-1.05, 0, 2.2, 1.17, 0.96, 4.5], [-0.12, 0, 2.2, 1.2, 1.0, 4.5]], 28); return { hull: h, r: 3.8, h: 3.1 }; },
  tanker() { const h = new Kit(); MODELS.truckBase(h); h.col(...P).loft([[-4.15, 0, 1.95, 0.4, 0.3, 2.6], [-4.0, 0, 1.95, 1.05, 0.72, 2.6], [-0.35, 0, 1.95, 1.05, 0.72, 2.6], [-0.2, 0, 1.95, 0.4, 0.3, 2.6]], 30).col(0.6, 0.6, 0.58); for (const z of [-3.5, -2.1, -0.8]) h.loft([[z - 0.03, 0, 1.95, 1.08, 0.75, 2.6], [z + 0.03, 0, 1.95, 1.08, 0.75, 2.6]], 30); h.col(...STEEL).box(0.5, 0.04, 3.4, [0, 2.7, -2.1]).cyl(0.22, 0.25, 0.14, [0, 2.76, -1.4]).cyl(0.22, 0.25, 0.14, [0, 2.76, -2.9]).col(0.9, 0.45, 0.08).box(0.04, 0.26, 1.7, [1.075, 1.95, -2.1]).box(0.04, 0.26, 1.7, [-1.075, 1.95, -2.1]); return { hull: h, r: 3.9, h: 2.9 }; },
  grad() { const h = new Kit(), t = new Kit(), g = new Kit(); MODELS.truckBase(h); h.col(...P).rbox(2.2, 0.16, 3.7, [0, 1.2, -2.1]); t.rbox(1.0, 0.45, 1.2, [0, 1.5, -2.6]); for (let x = 0; x < 10; x++) for (let y = 0; y < 4; y++) g.col(0.95, 0.95, 0.92).add(new THREE.CylinderGeometry(0.075, 0.075, 3.1, D > 0.6 ? 10 : 6, 1), [-0.79 + x * 0.175, 1.86 + y * 0.175, -2.2], [PI / 2, 0, 0]).col(0.05, 0.05, 0.05).tube(0.06, 0.06, 0.02, [-0.79 + x * 0.175, 1.86 + y * 0.175, -0.64], 8); g.col(...STEEL).rbox(1.9, 0.78, 0.08, [0, 2.12, -1.2]).rbox(1.9, 0.78, 0.08, [0, 2.12, -3.2]); return { hull: h, turret: t, gun: g, gunPivot: [0, 1.75, -3.2], r: 3.8, h: 2.8, muzzle: [0, 2.2, -0.6], elev: 0.6 }; },
  command() { const h = new Kit(); MODELS.truckBase(h); h.col(...P).rbox(2.4, 1.95, 4.0, [0, 2.2, -2.15], [0, 0, 0], 0.1); for (const s of [1, -1]) for (let i = 0; i < 3; i++) h.col(...GLASS).box(0.03, 0.32, 0.5, [s * 1.21, 2.55, -3.3 + i * 1.1]); h.col(...STEEL).cyl(0.04, 0.05, 2.6, [0.9, 4.4, -3.6]).add(new THREE.SphereGeometry(0.55, 20, 8, 0, 2 * PI, 0, 0.9), [-0.5, 3.75, -1.4], [-0.9, 0, 0], [1, 0.7, 1]).rbox(0.8, 0.35, 0.6, [0, 3.3, -3.0]); antenna(h, -0.9, 3.1, -3.7, 3); return { hull: h, r: 3.8, h: 3.3 }; },
  jeep() { const h = new Kit(), t = new Kit(), g = new Kit(); for (const s of [1, -1]) for (const z of [1.45, -1.45]) wheel(h, s * 0.85, 0.46, z, 0.46, 0.3); h.col(...P).prof([[-2.2, 0.6], [-2.25, 1.15], [-0.7, 1.2], [0.7, 1.2], [2.1, 1.1], [2.25, 0.6]], 1.75, [0, 0, 0], 0.05).prof([[-0.95, 1.15], [-0.8, 1.85], [0.35, 1.85], [0.95, 1.15]], 1.6, [0, 0, 0], 0.05).col(...GLASS).box(1.35, 0.5, 0.03, [0, 1.52, 0.72], [-0.7, 0, 0]); for (const s of [1, -1]) h.col(...GLASS).box(0.03, 0.42, 0.5, [s * 0.81, 1.52, 0.12]).box(0.03, 0.42, 0.5, [s * 0.81, 1.52, -0.5]); lights(h, 0.6, 0.9, 2.25); h.col(...CANVAS).rbox(1.3, 0.3, 0.8, [0, 1.35, -1.7]).col(...STEEL).tube(0.32, 0.32, 0.18, [0.4, 1.1, -2.35], 16); t.col(...STEEL).cyl(0.04, 0.05, 0.5, [0, 1.75, -1.45]); mg(g, 0, 2.05, -1.4); return { hull: h, turret: t, gun: g, gunPivot: [0, 2.0, -1.45], r: 2.4, h: 2.1, muzzle: [0, 2.05, -0.3] }; },
  scud() { // eight wheeled transporter with a ballistic missile
    const h = new Kit(), g = new Kit(); for (const s of [1, -1]) for (const z of [-3.9, -1.4, 1.1, 3.6]) wheel(h, s * 1.25, 0.72, z, 0.72, 0.5); h.col(...P).rbox(2.9, 0.75, 12.2, [0, 1.42, -0.2]); for (const s of [1, -1]) h.prof([[4.0, 1.2], [4.0, 2.75], [5.6, 2.65], [6.2, 1.9], [6.2, 1.1]], 0.85, [s * 1.05, 0, 0], 0.05).col(...GLASS).box(0.7, 0.5, 0.03, [s * 1.05, 2.25, 5.92], [-0.68, 0, 0]).col(...P).rbox(0.6, 0.6, 3.0, [s * 1.15, 2.0, 0.5]); lights(h, 1.2, 1.3, 6.25);
    g.col(0.95, 0.97, 0.88).loft([[-5.6, 0, 2.55, 0.44, 0.44], [3.4, 0, 2.55, 0.44, 0.44], [4.6, 0, 2.55, 0.34, 0.34], [6.0, 0, 2.55, 0.04, 0.04]], 26).col(...STEEL).rbox(0.4, 0.3, 9.4, [0, 2.02, -0.6]); for (let i = 0; i < 4; i++) g.col(0.8, 0.8, 0.76).box(0.05, 0.9, 1.0, [Math.cos(i * PI / 2) * 0.62, 2.55 + Math.sin(i * PI / 2) * 0.62, -5.2], [0, 0, i * PI / 2 + PI / 2]); for (const z of [-3, 0, 2.6]) g.col(...DARK).loft([[z - 0.06, 0, 2.55, 0.47, 0.47], [z + 0.06, 0, 2.55, 0.47, 0.47]], 22); return { hull: h, turret: new Kit().box(0.1, 0.1, 0.1, [0, 1.5, -5]), gun: g, gunPivot: [0, 2.0, -5.6], r: 6.4, h: 3.2, elev: 1.5 }; },
  howitzer() { const h = new Kit(), t = new Kit(), g = new Kit(); for (const s of [1, -1]) { wheel(h, s * 0.95, 0.48, 0, 0.48, 0.26); h.col(0.95, 0.95, 0.92).rbox(0.16, 0.18, 3.4, [s * 0.85, 0.42, -1.8], [0.08, s * -0.42, 0]).rbox(0.4, 0.4, 0.08, [s * 1.55, 0.25, -3.4]); } h.box(1.8, 0.16, 0.2, [0, 0.5, 0]); t.col(...P).prof([[0.25, 0.55], [0.12, 1.6], [0.17, 1.6], [0.32, 0.55]], 1.9); g.rbox(0.34, 0.36, 1.0, [0, 1.05, -0.35]).col(0.95, 0.95, 0.92).tube(0.1, 0.075, 3.6, [0, 1.05, 1.9], 14).tube(0.12, 0.12, 0.45, [0, 1.05, 3.75], 12).tube(0.06, 0.06, 1.6, [0, 1.24, 0.6], 10); return { hull: h, turret: t, gun: g, gunPivot: [0, 1.05, 0.1], r: 2.6, h: 1.6, muzzle: [0, 1.05, 4], elev: 0.45 }; },
  radar() { const h = new Kit(), t = new Kit(); MODELS.truckBase(h); h.col(...P).rbox(2.3, 1.1, 3.6, [0, 1.8, -2.2], [0, 0, 0], 0.08).col(...STEEL).cyl(0.16, 0.22, 1.6, [0, 3.1, -2.2]); t.col(0.8, 0.8, 0.78).rbox(5.2, 1.7, 0.12, [0, 4.7, -2.0], [-0.12, 0, 0]).col(0.4, 0.4, 0.38); for (let i = 0; i < 16; i++) t.box(0.04, 1.65, 0.07, [-2.5 + i * 0.333, 4.7, -1.9], [-0.12, 0, 0]); for (let i = 0; i < 5; i++) t.box(5.1, 0.04, 0.07, [0, 4.0 + i * 0.35, -1.9]); t.rbox(0.5, 0.7, 0.8, [0, 4.2, -2.4]); return { hull: h, turret: t, r: 3.8, h: 5, spin: 1.1 }; },
  // transport helicopter
  mi8() {
    const h = new Kit(), r = new Kit();
    h.loft([[5.6, 0, 1.75, 0.15, 0.15], [5.35, 0, 1.8, 0.8, 0.75], [4.6, 0, 1.95, 1.15, 1.08, 2.4], [3.2, 0, 2.05, 1.25, 1.2, 2.6], [-2.6, 0, 2.05, 1.25, 1.2, 2.6], [-4.2, 0, 2.4, 0.85, 0.8, 2.3], [-5.2, 0, 2.7, 0.48, 0.46], [-9.4, 0, 3.05, 0.24, 0.26], [-10.3, 0, 3.5, 0.12, 0.3]], 30).loft([[3.3, 0, 3.35, 0.3, 0.2], [2.9, 0, 3.45, 0.75, 0.45, 2.6], [0.2, 0, 3.55, 0.85, 0.5, 2.6], [-2.4, 0, 3.4, 0.6, 0.35], [-3.2, 0, 3.2, 0.2, 0.1]], 24);
    h.prof([[-9.2, 3.1], [-10.6, 4.9], [-11.2, 4.95], [-10.4, 3.2]], 0.22).box(2.6, 0.08, 0.6, [0, 3.1, -8.4]); for (const s of [1, -1]) { h.col(...P).loft([[1.7, s * 1.42, 1.15, 0.1, 0.1], [1.4, s * 1.42, 1.15, 0.32, 0.34], [-1.9, s * 1.42, 1.15, 0.32, 0.34], [-2.2, s * 1.42, 1.15, 0.1, 0.1]], 18).col(...GLASS); for (let i = 0; i < 5; i++) h.cyl(0.22, 0.22, 0.05, [s * 1.24, 2.35, 2.2 - i * 0.95], [0, 0, PI / 2], 16); h.box(0.62, 0.55, 0.05, [s * 0.4, 2.35, 5.0], [-0.72, s * 0.22, 0]).box(0.05, 0.6, 0.7, [s * 1.09, 2.35, 4.35], [0, s * 0.12, 0]).col(...STEEL).tube(0.3, 0.24, 0.5, [s * 0.42, 3.5, 3.2], 16).col(...P).box(1.2, 0.1, 0.5, [s * 2.0, 1.7, 0.1]).col(0.7, 0.7, 0.66).tube(0.24, 0.24, 1.6, [s * 2.3, 1.35, 0.2], 14).tube(0.24, 0.24, 1.6, [s * 1.85, 1.35, 0.2], 14); wheel(h, s * 1.95, 0.42, -1.9, 0.42, 0.28); h.col(...STEEL).pipe([[s * 1.1, 1.2, -1.7], [s * 1.8, 0.45, -1.9]], 0.05).pipe([[s * 1.25, 2.6, -1.8], [s * 1.8, 0.5, -1.9]], 0.05); } wheel(h, 0.14, 0.3, 4.2, 0.3, 0.16); wheel(h, -0.14, 0.3, 4.2, 0.3, 0.16); h.col(...STEEL).cyl(0.05, 0.05, 0.9, [0, 0.8, 4.2]).cyl(0.13, 0.16, 0.7, [0, 4.25, 0.5]);
    r.col(0.22, 0.22, 0.22).cyl(0.36, 0.36, 0.18, [0, 0, 0], [0, 0, 0], 14); for (let i = 0; i < 5; i++) { const a = i / 5 * 2 * PI; r.box(0.42, 0.045, 9.6, [Math.sin(a) * 5.6, -0.05, Math.cos(a) * 5.6], [0.012, a, 0.05]); }
    const tr = new Kit().col(0.22, 0.22, 0.22); for (let i = 0; i < 3; i++) { const a = i / 3 * 2 * PI; tr.box(0.05, 1.8, 0.24, [0, Math.cos(a) * 0.95, Math.sin(a) * 0.95], [a, 0, 0]); }
    return { hull: h, rotor: r, rotorAt: [0, 4.6, 0.5], tail: tr, tailAt: [0.25, 4.7, -10.8], r: 6.5, h: 4.6, fly: 1 };
  },
  // attack helicopter with coaxial rotors
  ka52() {
    const h = new Kit(), r = new Kit();
    h.loft([[7.0, 0, 1.75, 0.12, 0.12], [6.5, 0, 1.75, 0.45, 0.42], [5.4, 0, 1.9, 0.78, 0.8, 2.6], [3.2, 0, 2.1, 0.92, 1.0, 2.8], [0, 0, 2.2, 0.88, 1.0, 2.8], [-2.4, 0, 2.3, 0.6, 0.75, 2.5], [-6.6, 0, 2.55, 0.26, 0.34]], 28); for (const s of [1, -1]) { h.col(...P).loft([[1.6, s * 1.12, 2.95, 0.3, 0.3], [1.3, s * 1.12, 2.95, 0.42, 0.42], [-1.4, s * 1.12, 2.95, 0.38, 0.38], [-2.0, s * 1.15, 2.95, 0.28, 0.28]], 20).col(...DARK).tube(0.31, 0.31, 0.06, [s * 1.12, 2.95, 1.6], 18).col(...GLASS).box(0.72, 0.75, 0.04, [s * 0.4, 2.72, 4.55], [-0.95, s * 0.2, 0]).box(0.04, 0.7, 1.1, [s * 0.86, 2.6, 3.7], [0, s * 0.04, s * 0.22]).col(...P).box(2.6, 0.12, 0.9, [s * 2.2, 2.2, -0.2], [0, 0, s * -0.04]).box(0.14, 1.3, 1.1, [s * 1.9, 2.75, -6.5]).col(0.55, 0.55, 0.52).tube(0.24, 0.24, 1.7, [s * 2.2, 1.75, -0.1], 14).rbox(0.62, 0.42, 1.7, [s * 3.1, 1.8, -0.1]); for (let i = 0; i < 6; i++) h.tube(0.07, 0.07, 1.9, [s * 3.1 + (i % 3 - 1) * 0.18, 1.7 + (i / 3 | 0) * 0.2, -0.05], 8); h.col(...STEEL).tube(0.13, 0.11, 0.4, [s * 2.2, 1.75, 0.9], 12); wheel(h, s * 1.2, 0.42, -0.9, 0.42, 0.25); h.col(...STEEL).pipe([[s * 0.7, 1.4, -0.7], [s * 1.15, 0.45, -0.9]], 0.06); } h.col(...P).box(3.8, 0.1, 0.9, [0, 2.6, -6.5]).prof([[-5.4, 2.7], [-6.9, 4.4], [-7.6, 4.4], [-7.1, 2.7]], 0.16); wheel(h, 0, 0.35, 4.6, 0.35, 0.2); h.col(...STEEL).cyl(0.06, 0.06, 1, [0, 0.85, 4.6]).sph(0.33, [0, 1.15, 5.7]).tube(0.05, 0.035, 1.9, [-0.95, 1.7, 2.6], 10).cyl(0.12, 0.16, 2.1, [0, 4.0, 0]);
    r.col(0.22, 0.22, 0.22); for (const y of [0, 1.2]) { r.cyl(0.28, 0.28, 0.2, [0, y, 0]); for (let i = 0; i < 3; i++) { const a = i / 3 * 2 * PI + y; r.box(0.46, 0.05, 6.6, [Math.sin(a) * 3.9, y, Math.cos(a) * 3.9], [0.02, a, 0.05]); } }
    return { hull: h, rotor: r, rotorAt: [0, 3.9, 0], r: 6, h: 5.2, fly: 1 };
  },
  // four engined transport, parked
  il76() {
    const h = new Kit(); h.loft([[22.5, 0, 4.0, 0.3, 0.3], [21.6, 0, 4.0, 1.3, 1.3], [19, 0, 4.3, 2.2, 2.2], [15, 0, 4.6, 2.45, 2.5], [-6, 0, 4.6, 2.45, 2.5], [-14, 0, 5.6, 1.6, 1.6], [-21, 0, 6.7, 0.6, 0.7]], 36); h.col(...GLASS).loft([[20.2, 0, 5.4, 1.2, 0.5], [18.6, 0, 6.2, 1.5, 0.55]], 20).loft([[22.2, 0, 3.4, 0.8, 0.6], [20.6, 0, 3.1, 1.5, 0.7]], 20).col(...P);
    for (const s of [1, -1]) { wing(h, [[s * 2, 7.0, 5.5, 8.5, 1.1], [s * 12, 6.7, 1.5, 5.6, 0.7], [s * 25, 6.2, -5.5, 2.6, 0.3]]); wing(h, [[s * 0.3, 13.4, -18.5, 4.6, 0.5], [s * 8.4, 13.2, -21.5, 2.4, 0.25]]); for (const x of [6.4, 10.6]) h.col(0.85, 0.85, 0.84).loft([[7.4 - x * 0.45, s * x, 5.4, 0.8, 0.8], [6.8 - x * 0.45, s * x, 5.4, 0.98, 0.98], [3.6 - x * 0.45, s * x, 5.4, 0.85, 0.85], [2.0 - x * 0.45, s * x, 5.4, 0.55, 0.55]], 22).col(...DARK).tube(0.72, 0.72, 0.05, [s * x, 5.4, 7.42 - x * 0.45], 20).col(...P).box(0.3, 1.1, 3.4, [s * x, 6.3, 4 - x * 0.45]); h.loft([[4, s * 2.5, 2.8, 0.2, 0.2], [2.5, s * 2.5, 2.7, 0.9, 1.0], [-3, s * 2.5, 2.7, 0.9, 1.0], [-5, s * 2.5, 2.9, 0.2, 0.2]], 18); for (const z of [1.6, -0.2, -2]) wheel(h, s * 2.5, 0.72, z, 0.72, 0.5); } h.col(...P).prof([[-12, 6.6], [-18.4, 13.6], [-22.6, 13.6], [-20.6, 7]], 0.6, [0, 0, 0], 0.1); wheel(h, 0.4, 0.6, 15.5, 0.6, 0.4); wheel(h, -0.4, 0.6, 15.5, 0.6, 0.4); return { hull: h, r: 20, h: 12 };
  },
  // delta fighter, parked
  fighter() { const h = new Kit(); h.loft([[8.6, 0, 1.9, 0.05, 0.05], [7.2, 0, 1.95, 0.42, 0.45], [5, 0, 2.05, 0.75, 0.75], [2, 0, 2.0, 1.1, 0.75, 3], [-4, 0, 2.0, 1.15, 0.7, 3], [-6.6, 0, 2.0, 1.0, 0.6, 3]], 28).col(...GLASS).loft([[5.6, 0, 2.6, 0.15, 0.1], [4.9, 0, 2.75, 0.4, 0.45], [3.6, 0, 2.75, 0.42, 0.45], [2.4, 0, 2.6, 0.3, 0.2]], 20).col(...P); for (const s of [1, -1]) { wing(h, [[s * 0.9, 2.0, 1.8, 5.2, 0.3], [s * 5.6, 1.95, -2.4, 1.5, 0.12]]); wing(h, [[s * 0.9, 2.0, -5.0, 2.4, 0.16], [s * 3.2, 1.9, -6.8, 1.2, 0.08]]); h.prof([[-3.4, 2.4], [-5.4, 4.7], [-6.8, 4.7], [-6.4, 2.4]], 0.12, [s * 1.0, 0, 0]).col(...DARK).tube(0.42, 0.5, 0.7, [s * 0.5, 2, -6.8], 18).col(...P); wheel(h, s * 1.4, 0.42, -1.6, 0.42, 0.25); h.col(...STEEL).cyl(0.06, 0.06, 1.3, [s * 1.35, 1.1, -1.6]).col(...P); } wheel(h, 0, 0.32, 4.6, 0.32, 0.2); h.col(...STEEL).cyl(0.05, 0.05, 1.3, [0, 0.95, 4.6]); return { hull: h, r: 7, h: 4 }; },
};
// flying surface: sections [x, y, z of the leading edge, chord, thickness]
export function wing(k, sec, camber = 0.02) {
  const prof = []; const N = D > 0.6 ? 12 : 7; for (let i = 0; i <= N; i++) { const c = (1 - Math.cos(i / N * PI)) / 2, y = 5 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4); prof.push([c, y, 1]); } const pts = [...prof.map(([c, y]) => [c, y]), ...prof.slice(1, -1).reverse().map(([c, y]) => [c, -y * 0.8])], n = pts.length, pos = [], idx = [];
  for (const [x, y, z, ch, th] of sec) for (const [c, t] of pts) pos.push(x, y + t * th + camber * ch * 4 * c * (1 - c), z - c * ch);
  for (let j = 0; j < sec.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  const cap = (j) => { for (let i = 1; i < n - 1; i++) j ? idx.push(j * n, j * n + i + 1, j * n + i) : idx.push(0, i, i + 1); }; cap(0); cap(sec.length - 1);
  const flip = (sec[1][0] - sec[0][0]) < 0; if (flip) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return k.add(g);
}

const paints = {};
export function paint(name, wreck = false) {
  return paints[name + wreck] ??= triMat({ map: wreck ? TEX.rust.map : camo(name), scale: wreck ? 0.35 : 0.24, nor: TEX.metal.nor, norScale: 0.6, norK: wreck ? 1.2 : 0.55, rough: wreck ? 0.95 : 0.72, metal: wreck ? 0.1 : 0.12, vertexColors: true, dust: wreck ? 0.35 : 0.55, dustTop: 1.35, dustColor: wreck ? 0x15120f : paint.dust, wear: wreck ? 0 : 0.35, color: wreck ? 0x4a3f38 : 0xffffff });
}
paint.dust = 0x8a7a5c;
export const setDust = (c) => { paint.dust = c; for (const k of Object.keys(paints)) { paints[k].dispose(); delete paints[k]; } };

function parts(type) {
  if (!cache.has(type)) { const m = MODELS[type](); const o = { ...m }; for (const k of ['hull', 'turret', 'gun', 'rotor', 'tail']) if (m[k]) { o[k] = m[k].build(); } if (o.gun) { o.gun.translate(...m.gunPivot.map((v) => -v)); } cache.set(type, o); }
  return cache.get(type);
}
export const vehicleInfo = (type) => parts(type);
// A drawable unit; .turret, .gun and .rotor are nodes to turn.
export function vehicle(type, camoName, o = {}) {
  const m = parts(type), g = new THREE.Group(), mat = paint(camoName), mk = (geo) => { const x = new THREE.Mesh(geo, mat); x.castShadow = true; x.receiveShadow = true; return x; };
  g.userData = { type, info: m, meshes: [] }; const add = (p, x) => { p.add(x); g.userData.meshes.push(x); return x; };
  add(g, mk(m.hull));
  if (m.turret) { g.turret = new THREE.Group(); g.add(g.turret); add(g.turret, mk(m.turret)); }
  if (m.gun) { g.gun = new THREE.Group(); g.gun.position.set(...m.gunPivot); add(g.gun, mk(m.gun)); g.turret.add(g.gun); if (m.elev) g.gun.rotation.x = -m.elev * (o.elev ?? 1); }
  if (m.rotor) { g.rotor = add(g, mk(m.rotor)); g.rotor.position.set(...m.rotorAt); }
  if (m.tail) { g.tail = add(g, mk(m.tail)); g.tail.position.set(...m.tailAt); }
  if (o.mark && type !== 'howitzer') for (const s of [1, -1]) { const d = decal(0.75, 0.75, o.mark); const x = m.hull.boundingBox || (m.hull.computeBoundingBox(), m.hull.boundingBox); d.position.set(s * (x.max.x + 0.015), Math.min(1.25, m.h * 0.55), -m.r * 0.35); d.rotation.y = s * PI / 2; g.add(d); }
  return g;
}
// Tactical recognition signs, painted by hand.
const marks = {};
export function sign(kind) {
  return marks[kind] ??= (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.strokeStyle = g.fillStyle = 'rgba(238,236,226,.92)'; g.lineWidth = 15; g.lineCap = 'round'; g.beginPath(); if (kind === 'box') g.rect(24, 24, 80, 80); else if (kind === 'cross') { g.moveTo(64, 16); g.lineTo(64, 112); g.moveTo(30, 48); g.lineTo(98, 48); } else if (kind === 'chevron') { g.moveTo(28, 100); g.lineTo(64, 28); g.lineTo(100, 100); } else { g.moveTo(24, 64); g.lineTo(104, 64); } g.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
}
void roundelTex;
