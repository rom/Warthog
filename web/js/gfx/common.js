// Shared helpers: random numbers, noise, canvas textures, asset loading and
// the triplanar material that textures every procedural model without UVs.
import * as THREE from '../vendor/three/three.module.js';
import { mergeGeometries } from '../vendor/three/utils/BufferGeometryUtils.js';

export { THREE, mergeGeometries };
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + f() * (hi - lo);
  f.int = (lo, hi) => Math.floor(f.range(lo, hi + 1));
  f.pick = (l) => l[Math.floor(f() * l.length)];
  return f;
}
export const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// 2D value noise and fractal sum, 0..1
export function noise2(seed) {
  const h = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
  };
  n.fbm = (x, y, oct = 5) => { let a = 0.5, s = 0, w = 0; for (let i = 0; i < oct; i++) { s += a * n(x, y); w += a; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.5; } return s / w; };
  return n;
}

export function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (draw) draw(g, w, h); return c;
}
export function canvasTex(w, h, draw, o = {}) {
  const t = new THREE.CanvasTexture(canvas(w, h, draw));
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

const loader = new THREE.TextureLoader();
const cache = new Map();
export function loadTex(url, { srgb = true, repeat = true } = {}) {
  if (!cache.has(url)) {
    cache.set(url, loader.loadAsync(url).then((t) => {
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      return t;
    }));
  }
  return cache.get(url);
}
// Photo textures (diffuse + normal), available synchronously after loadTextures.
export const TEX = {};
export async function loadTextures(names, progress) {
  await Promise.all(names.map(async (n) => {
    if (!TEX[n]) {
      const [map, nor] = await Promise.all([loadTex(`assets/tex/${n}_d.webp`), loadTex(`assets/tex/${n}_n.webp`, { srgb: false })]);
      TEX[n] = { map, nor };
    }
    progress?.();
  }));
}

// --- camouflage ----------------------------------------------------------
const camoCache = new Map();
export const CAMO = {
  multi: { style: 'blob', base: '#8a7f5f', c: ['#6b6a45', '#a5946f', '#4f4a33', '#c0b391', '#3a3a2a'] },
  steppe: { style: 'pixel', base: '#878a68', c: ['#5f6a48', '#a7a583', '#4a4a37', '#74694a'] },
  flora: { style: 'pixel', base: '#4f5a37', c: ['#2f3a24', '#6d6a43', '#23271c', '#5e4d33'] },
  shards: { style: 'splinter', base: '#4d5a3c', c: ['#2c3a4a', '#6f7f4f', '#23301f', '#384a33'] },
  desert: { style: 'blob', base: '#b49b70', c: ['#8f774f', '#c9b48a', '#77654a'] },
  olive: { style: 'blob', base: '#5a5b3e', c: ['#505237', '#65664a'] },
  suit: { style: 'plain', base: '#6d7159', c: [] },
  suitTan: { style: 'plain', base: '#93805e', c: [] },
  coverall: { style: 'plain', base: '#5c6350', c: [] },
  tankGreen: { style: 'plain', base: '#4c5538', c: [] },
  tankThree: { style: 'blob', base: '#4d5637', c: ['#6e5a3c', '#23261c'] },
  tankSand: { style: 'blob', base: '#b89d6d', c: ['#a98d5f', '#c4ab7d'] },
  tankSteppe: { style: 'pixel', base: '#6d7452', c: ['#4b5439', '#97946f', '#33382a'] },
  tankNato: { style: 'blob', base: '#4a5a3a', c: ['#5a4632', '#20231d'] },
  hog: { style: 'plain', base: '#858b90', c: ['#6f767c'] },
};
export function camo(name) {
  if (camoCache.has(name)) return camoCache.get(name);
  const { style, base, c } = CAMO[name], N = 512, r = rng(hash(name));
  const t = canvasTex(N, N, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, N, N);
    const wrap = (f) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.save(); g.translate(dx, dy); f(); g.restore(); } };
    c.forEach((col, k) => {
      g.fillStyle = col;
      const count = style === 'plain' ? 0 : (style === 'splinter' ? 16 : 20) - k * 2;
      for (let i = 0; i < count; i++) {
        const x = r() * N, y = r() * N, s = r.range(30, 95) * (1 - k * 0.12), a = r() * 6.28, sq = r.range(0.35, 0.7);
        if (style === 'blob') {
          const p = Array.from({ length: 11 }, (_, j) => [j / 11 * 6.28, r.range(0.55, 1.15)]);
          wrap(() => {
            g.translate(x, y); g.rotate(a); g.scale(1, sq); g.beginPath();
            for (let j = 0; j <= 11; j++) { const [q0, l0] = p[j % 11], [q1, l1] = p[(j + 1) % 11]; const ax = Math.cos(q0) * l0 * s, ay = Math.sin(q0) * l0 * s, bx = Math.cos(q1) * l1 * s, by = Math.sin(q1) * l1 * s; if (!j) g.moveTo((ax + bx) / 2, (ay + by) / 2); else g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2); }
            g.fill();
          });
        } else if (style === 'splinter') {
          const p = Array.from({ length: 5 }, (_, j) => { const q = (j + r()) / 5 * 6.28, l = r.range(0.4, 1.2) * s; return [Math.cos(q) * l, Math.sin(q) * l]; });
          wrap(() => { g.translate(x, y); g.beginPath(); p.forEach(([u, v]) => g.lineTo(u, v)); g.fill(); });
        } else if (style === 'pixel') {
          const q = 8, cells = [];
          for (let j = 0; j < s * 1.6; j++) { const e = r() * 6.28, l = Math.sqrt(r()) * s * 0.8; cells.push([Math.round((x + Math.cos(e) * l * 1.4) / q) * q, Math.round((y + Math.sin(e) * l * sq) / q) * q]); }
          wrap(() => cells.forEach(([u, v]) => g.fillRect(u, v, q, q)));
        }
      }
    });
    // weave and wear
    const d = g.getImageData(0, 0, N, N), n = noise2(3);
    for (let i = 0; i < N * N; i++) { const x = i % N, y = i / N | 0, w = 1 + (r() - 0.5) * 0.07 + ((x + y) % 4 < 2 ? 0.012 : -0.012) + (n(x / 64 % 8, y / 64 % 8) - 0.5) * 0.06; for (let k = 0; k < 3; k++) d.data[i * 4 + k] *= w; }
    g.putImageData(d, 0, 0);
  }, { repeat: true });
  camoCache.set(name, t);
  return t;
}

// --- triplanar material -----------------------------------------------------
// o: {map, scale, nor, norScale, norK, color, rough, metal, dust, dustColor,
//     dustTop, wear, vertexColors, side}. "dust" settles near the bottom of the
//     model and on faces that look up; "wear" chips edges by noise.
// Linear average colours of the ground and wall photos. Dividing by them turns a
// photo into pure structure, so a tint gives exactly the colour that was asked for.
export const MEAN = { grass: [0.17, 0.123, 0.027], soil: [0.207, 0.119, 0.056], forest: [0.29, 0.249, 0.118], snow: [0.26, 0.26, 0.315], sand: [0.351, 0.263, 0.224], rock: [0.312, 0.184, 0.085], mud: [0.092, 0.073, 0.048], plaster: [0.183, 0.157, 0.112], brick: [0.154, 0.098, 0.081], panel: [0.317, 0.236, 0.165], concrete: [0.034, 0.03, 0.026], rooftile: [0.309, 0.087, 0.027], rooftin: [0.099, 0.099, 0.083], rust: [0.415, 0.289, 0.134] };
export function triMat(o) {
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? 0xffffff, roughness: o.rough ?? 0.8, metalness: o.metal ?? 0, vertexColors: !!o.vertexColors, side: o.side ?? THREE.FrontSide, envMapIntensity: o.env ?? 1 });
  const u = {
    tMap: { value: o.map || null }, tNor: { value: o.nor || null }, uS: { value: o.scale ?? 1 }, uNS: { value: o.norScale ?? 2 }, uNK: { value: o.norK ?? 0.6 },
    uDust: { value: o.dust ?? 0 }, uDustC: { value: new THREE.Color(o.dustColor ?? 0x8a7a5c) }, uDustTop: { value: o.dustTop ?? 1 }, uWear: { value: o.wear ?? 0 }, uMean: { value: V(...(o.mean || [1, 1, 1])) }, uMix: { value: o.mix ?? 1 },
  };
  m.userData.u = u;
  const defs = (o.map ? '#define TRI_MAP\n' : '') + (o.nor ? '#define TRI_NOR\n' : '');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
    s.fragmentShader = defs + s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vOP; varying vec3 vON; uniform sampler2D tMap, tNor; uniform vec3 uMean; uniform float uMix; uniform float uS, uNS, uNK, uDust, uDustTop, uWear; uniform vec3 uDustC; uniform mat3 normalMatrix;
vec3 triW() { vec3 w = pow(abs(normalize(vON)), vec3(5.)); return w / (w.x + w.y + w.z); }
vec4 tri(sampler2D t, float s, vec3 w) { return texture2D(t, vOP.zy * s) * w.x + texture2D(t, vOP.xz * s) * w.y + texture2D(t, vOP.xy * s) * w.z; }`)
      .replace('#include <map_fragment>', `
vec3 tw = triW(); float grime = 0.;
#ifdef TRI_MAP
vec3 tq = tri(tMap, uS, tw).rgb / uMean; diffuseColor.rgb *= mix(vec3(1.), mix(vec3(dot(tq, vec3(.35, .5, .15))), tq, uMean.x < 1. ? .5 : 1.), uMix);
#endif
#ifdef TRI_NOR
vec3 nx = texture2D(tNor, vOP.zy * uNS).xyz * 2. - 1., ny = texture2D(tNor, vOP.xz * uNS).xyz * 2. - 1., nz = texture2D(tNor, vOP.xy * uNS).xyz * 2. - 1.;
grime = clamp(.5 + (nx.x * tw.x + ny.x * tw.y + nz.x * tw.z) * 1.6 + (texture2D(tNor, vOP.xz * uNS * .13 + vOP.y * .07).y - .5), 0., 1.);
#endif
if (uWear > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34,.33,.31), uWear * smoothstep(.72, .86, grime));
if (uDust > 0.) { float up = clamp(normalize(vON).y, 0., 1.); float d = uDust * clamp((1. - smoothstep(.1, uDustTop, vOP.y)) * .85 + up * .3, 0., 1.) * (.55 + .7 * grime); diffuseColor.rgb = mix(diffuseColor.rgb, uDustC, clamp(d, 0., .92)); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifdef TRI_NOR
normal = normalize(normal + normalMatrix * (vec3(0., nx.y, nx.x) * tw.x + vec3(ny.x, 0., ny.y) * tw.y + vec3(nz.xy, 0.) * tw.z) * uNK * faceDirection);
#endif`);
  };
  m.customProgramCacheKey = () => 'tri' + defs;
  return m;
}

// --- geometry building ------------------------------------------------------
// A small modelling kit: every call adds transformed primitives, optionally
// tinted by vertex colour, and build() merges them into one geometry.
export class Kit {
  constructor() { this.g = []; this.m = new THREE.Matrix4(); this.color = [1, 1, 1]; }
  col(...c) { this.color = c.length === 1 ? new THREE.Color(c[0]).toArray() : c; return this; }
  add(geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...(Array.isArray(s) ? s : [s, s, s]))));
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(this.color, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.g.push(g); return this;
  }
  box(w, h, d, p, r) { return this.add(new THREE.BoxGeometry(w, h, d), p, r); }
  // box with chamfered edges: catches light like real sheet metal
  rbox(w, h, d, p, r, b = Math.min(w, h, d) * 0.18) {
    const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b, k = b * 0.6, X = w / 2 - k * 0 - b * 0, Y = h / 2;
    s.moveTo(-x, -Y + b * 0); s.lineTo(x, -Y); s.lineTo(X, -y); s.lineTo(X, y); s.lineTo(x, Y); s.lineTo(-x, Y); s.lineTo(-X, y); s.lineTo(-X, -y); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(d - 2 * b, 0.001), bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.7, bevelOffset: -b * 0.7, bevelSegments: 1 });
    g.translate(0, 0, -Math.max(d - 2 * b, 0.001) / 2); return this.add(g, p, r);
  }
  cyl(r0, r1, h, p, r, seg = 16, open = false) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg, 1, open), p, r); }
  // cylinder along z (barrels, axles use axis 'x')
  tube(r0, r1, len, p, seg = 14, axis = 'z') { return this.cyl(r1, r0, len, p, axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2], seg); }
  sph(rad, p, s = [1, 1, 1], r = [0, 0, 0], a = 18, b = 12) { return this.add(new THREE.SphereGeometry(rad, a, b), p, r, s); }
  // extruded side profile: points [z, y], width along x
  prof(pts, w, p = [0, 0, 0], bevel = 0) {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 10 });
    g.translate(0, 0, -(w - 2 * bevel) / 2); g.rotateY(-Math.PI / 2); return this.add(g, p);
  }
  // loft through elliptical (superellipse) sections: [z, cx, cy, rx, ry, power]
  loft(sec, seg = 24, p = [0, 0, 0], r = [0, 0, 0], capped = true) {
    const pos = [], idx = [];
    for (const [z, cx, cy, rx, ry, pw = 2] of sec) for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / pw;
      pos.push(cx + rx * Math.sign(c) * Math.abs(c) ** e, cy + ry * Math.sign(s) * Math.abs(s) ** e, z);
    }
    for (let j = 0; j < sec.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
    if (capped) for (const [j, f] of [[0, 1], [sec.length - 1, 0]]) { const c = pos.length / 3; pos.push(sec[j][1], sec[j][2], sec[j][0]); for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; f ? idx.push(c, b, a) : idx.push(c, a, b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    if (sec[0][0] > sec[sec.length - 1][0]) { g.index.array.reverse(); g.computeVertexNormals(); }
    return this.add(g, p, r);
  }
  lathe(pts, p, r, seg = 24) { return this.add(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), p, r); }
  pipe(pts, rad, seg = 24, side = 8) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => V(...q))), seg, rad, side)); }
  build() { const g = mergeGeometries(this.g); this.g = []; g.computeBoundingSphere(); return g; }
}
// Draw flat text or art on a small plane (markings, patches).
export function decal(w, h, tex, o = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h, o.seg || 1, 1), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false, side: o.side ?? THREE.FrontSide }));
  if (o.bend) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -(p.getX(i) ** 2) * o.bend); m.geometry.computeVertexNormals(); }
  return m;
}
