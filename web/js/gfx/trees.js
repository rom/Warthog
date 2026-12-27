// Trees: alpha-cut foliage on real trunks near the camera, billboards that
// were photographed from the same models further away.
import { THREE, rng, canvasTex, mergeGeometries } from './common.js';

const PI = Math.PI;
const leafTex = (kind, k = kind === 'palm' ? 2 : 3) => canvasTex(256 * k, 256 * k, (g) => { // drawn in 256 units
  g.scale(k, k);
  const r = rng(kind.length * 31 + 7); g.clearRect(0, 0, 256, 256);
  if (kind === 'needle') { // one fir bough, seen from above
    g.lineCap = 'round'; for (let k = 0; k < 9; k++) { const y0 = 236 - k * 23, s = 1 - k / 11; for (const m of [1, -1]) { const x1 = 128 + m * 112 * s, y1 = y0 - 34 * s; g.strokeStyle = '#3a2d1f'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, y0); g.lineTo(x1, y1); g.stroke(); for (let i = 0; i < 46 * s; i++) { const t = r(), x = 128 + (x1 - 128) * t, y = y0 + (y1 - y0) * t, a = r.range(-0.9, 0.9) + (m > 0 ? -0.3 : PI + 0.3), l = r.range(8, 17); g.strokeStyle = `hsl(${r.range(95, 135)},${r.range(20, 34)}%,${r.range(20, 40)}%)`; g.lineWidth = r.range(1.6, 3.2); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } } } g.strokeStyle = '#3a2d1f'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 30); g.stroke();
  } else if (kind === 'leaf') { for (let i = 0; i < 520; i++) { const a = r() * 2 * PI, l = Math.sqrt(r()) * 112, x = 128 + Math.cos(a) * l, y = 128 + Math.sin(a) * l; g.fillStyle = `hsl(${r.range(72, 108)},${r.range(28, 48)}%,${r.range(16, 40)}%)`; g.beginPath(); g.ellipse(x, y, r.range(5, 10), r.range(3, 6), r() * PI, 0, 7); g.fill(); }
  } else if (kind === 'bare') { const br = (x, y, a, l, w) => { if (l < 10) return; const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; g.strokeStyle = `rgb(${r.range(96, 140)},${r.range(86, 122)},${r.range(76, 104)})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); for (let i = 0; i < (l > 26 ? 3 : 2); i++) br(x + (x2 - x) * r.range(0.5, 1), y + (y2 - y) * r.range(0.5, 1), a + r.range(-0.75, 0.75), l * r.range(0.62, 0.82), w * 0.68); }; g.strokeStyle = '#b9b2a4'; g.lineWidth = 6; g.beginPath(); g.moveTo(128, 256); g.lineTo(131, 60); g.stroke(); for (let y = 228; y > 34; y -= 21) for (const m of [1, -1]) br(129, y, -1.57 + m * r.range(0.35, 0.95), 9 + 33 * Math.sin((250 - y) / 235 * 2.9), 1.9);
  } else { // palm frond
    g.strokeStyle = '#7a7a3c'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 6); g.stroke(); for (let i = 0; i < 62; i++) { const y = 250 - i * 3.9, L = Math.sin(Math.min(1, (i + 5) / 34) * PI / 2) * 112 * (i > 40 ? 1 - (i - 40) / 27 : 1); for (const m of [1, -1]) { g.strokeStyle = `hsl(${r.range(62, 92)},${r.range(28, 42)}%,${r.range(22, 38)}%)`; g.lineWidth = r.range(3, 5); g.beginPath(); g.moveTo(128, y); g.quadraticCurveTo(128 + m * L * 0.6, y - 24, 128 + m * L, y - 12 + r.range(-5, 9)); g.stroke(); } } }
});
const card = (w, h, m) => { const g = new THREE.PlaneGeometry(w, h, 1, 1); g.applyMatrix4(m); return g; };
const mat4 = (p, r, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), new THREE.Vector3(s, s, s));
function finish(cards, trunk, c0) { // foliage normals point away from the crown centre: soft, volumetric light
  const f = mergeGeometries(cards), p = f.attributes.position, n = f.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i) - c0, p.getZ(i)).normalize(); v.y += 0.35; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } return { foliage: f, trunk };
}
const TYPES = {
  pine(r) { const H = 17, c = []; for (let l = 0; l < 9; l++) { const y = 3 + l * 1.6, R = 3.6 * (1 - l / 9.8), n = 6; for (let i = 0; i < n; i++) { const a = (i + (l % 2) * 0.5 + r() * 0.3) / n * 2 * PI; const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(0, y, 0)).multiply(new THREE.Matrix4().makeRotationX(PI / 2 + 0.42)).multiply(new THREE.Matrix4().makeTranslation(0, R / 2 + 0.05, 0)); c.push(card(R * 1.15, R * 1.1, m)); } } c.push(card(1.3, 2.4, mat4([0, H - 0.4, 0], [0, 0, 0])), card(1.3, 2.4, mat4([0, H - 0.4, 0], [0, PI / 2, 0]))); return { ...finish(c, trunk(0.24, 0.05, H, 0x4a3a2c), 6), tex: 'needle', h: H + 1, w: 8 }; },
  scots(r) { const H = 18, c = []; for (let i = 0; i < 16; i++) { const a = r() * 2 * PI, l = Math.sqrt(r()) * 2.8, y = r.range(11, 18); c.push(card(3.6, 3.0, mat4([Math.cos(a) * l, y, Math.sin(a) * l], [r.range(-1.2, -0.3), r() * 6.28, 0]))); } return { ...finish(c, trunk(0.26, 0.09, H - 2, 0x8a5a3a), 13), tex: 'needle', h: H + 1, w: 8.4 }; },
  oak(r) { const c = []; for (let i = 0; i < 26; i++) { const a = r() * 2 * PI, e = r.range(-0.5, 1.4), R = r.range(1.6, 3.2); c.push(card(4.2, 4.2, mat4([Math.cos(a) * Math.cos(e) * R, 7.4 + Math.sin(e) * R * 1.15, Math.sin(a) * Math.cos(e) * R], [r.range(-0.9, 0.9), r() * 6.28, r()]))); } return { ...finish(c, trunk(0.32, 0.14, 7, 0x5a4a3a), 6.5), tex: 'leaf', h: 12.6, w: 10.5 }; },
  birch() { const c = []; for (let i = 0; i < 3; i++) c.push(card(6.8, 10, mat4([0, 8, 0], [0, i * PI / 3, 0]))); return { ...finish(c, trunk(0.17, 0.06, 9, 0xc9c5ba), 5), tex: 'bare', h: 13.2, w: 7 }; },
  palm(r) { const c = []; for (let i = 0; i < 13; i++) { const a = i / 13 * 2 * PI + r() * 0.3, t = r.range(0.1, 1.0); const g = new THREE.PlaneGeometry(1.7, 4.4, 1, 5), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k) + 2.2; p.setXYZ(k, p.getX(k), y * Math.sin(t) - y * y * 0.11 + 9.6, y * Math.cos(t) * 0.95); } g.applyMatrix4(new THREE.Matrix4().makeRotationY(a)); c.push(g); } return { ...finish(c, trunk(0.24, 0.17, 9.7, 0x7a6248, 0.5), 7.5), tex: 'palm', h: 12, w: 9 }; },
  bush(r) { const c = []; for (let i = 0; i < 6; i++) c.push(card(2.6, 1.9, mat4([r.range(-0.6, 0.6), 0.85, r.range(-0.6, 0.6)], [r.range(-0.3, 0.3), i * PI / 6 * 2, 0]))); return { ...finish(c, trunk(0.03, 0.02, 0.6, 0x5a4a3a), 0), tex: 'leaf', h: 2, w: 3 }; },
};
function trunk(r0, r1, h, col, bend = 0) { const g = new THREE.CylinderGeometry(r1, r0, h, 7, bend ? 5 : 1, true); g.translate(0, h / 2, 0); if (bend) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sin(p.getY(i) / h * 2) * bend * 0.5); } g.userData.color = col; return g; }

// Near models and far billboards are complementary: each tree decides in the
// vertex shader which of the two it is, so nothing pops twice or vanishes.
const cut = (mat, near, u, k = 0, bare = false) => { mat.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uCam; uniform float uD;').replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat td = distance(instanceMatrix[3].xyz, uCam) + fract(instanceMatrix[3].x) * 60.; if (td ${near ? '>' : '<='} uD) transformed *= 0.;`);
  s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  if (mat.map) s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', `vec2 mx = dFdx(vMapUv * 256.), my = dFdy(vMapUv * 256.); ${bare ? 'diffuseColor.rgb = diffuse * mix(vec3(.15, .115, .09), vec3(.42, .39, .33), step(abs(vMapUv.x - .5), .014)); ' : ''}diffuseColor.a *= 1. + max(0., .5 * log2(max(dot(mx, mx), dot(my, my)))) * ${k.toFixed(2)};\n#include <alphatest_fragment>`); }; mat.customProgramCacheKey = () => 'tree' + near + k + !!mat.map + bare; };
export class Trees {
  // spots: {type: Float32Array [x, y, z, scale, ...]}
  constructor(renderer, spots, o) {
    this.group = new THREE.Group(); this.near = []; this.far = []; this.o = o; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), p = new THREE.Vector3(), sc = new THREE.Vector3(), u = this.u = { uCam: { value: new THREE.Vector3() }, uD: { value: o.near } };
    for (const [type, list] of Object.entries(spots)) {
      if (!list.length) continue;
      const r = rng(type.length * 7 + 1), T = TYPES[type](r), tex = leafTex(T.tex), tint = o.tint?.[type] ?? 0xffffff;
      const fm = new THREE.MeshStandardMaterial({ map: tex, alphaTest: T.tex === 'bare' ? 0.45 : 0.42, side: THREE.DoubleSide, roughness: 0.95, color: new THREE.Color(tint).multiplyScalar(1.9), envMapIntensity: 0.75 }), tm = new THREE.MeshStandardMaterial({ color: T.trunk.userData.color, roughness: 1 });
      const shot = photograph(renderer, T, fm, tm), w = T.w, bb = mergeGeometries([0, PI / 2].map((a) => { const g = new THREE.PlaneGeometry(w, T.h); g.translate(0, T.h / 2, 0); g.rotateY(a); const n = g.attributes.normal, ps = g.attributes.position; for (let i = 0; i < n.count; i++) { sc.set(ps.getX(i) / w, 0.75, ps.getZ(i) / w).normalize(); n.setXYZ(i, sc.x, sc.y, sc.z); } return g; }));
      const bm = new THREE.MeshStandardMaterial({ map: shot, alphaTest: T.tex === 'bare' ? 0.56 : 0.4, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.75 }); const bare = T.tex === 'bare'; cut(fm, true, u, bare ? 0.1 : 0.12, bare); cut(tm, true, u); cut(bm, false, u, bare ? 0.05 : 0.32, bare);
      const cells = (C, parts, out) => { const by = new Map(); for (let i = 0; i < list.length; i += 4) { const k = Math.floor(list[i] / C) + ',' + Math.floor(list[i + 2] / C); (by.get(k) || by.set(k, []).get(k)).push(i); }
        for (const [k, ids] of by) { const [cx, cz] = k.split(',').map((v) => (Number(v) + 0.5) * C), ms = parts.map(([geo, mat, sh, tinted]) => { const x = new THREE.InstancedMesh(geo, mat, ids.length); x.castShadow = sh; this.group.add(x); ids.forEach((i, n) => { q.setFromAxisAngle(up, (i * 0.618) % 6.283); m.compose(p.set(list[i], list[i + 1], list[i + 2]), q, sc.setScalar(list[i + 3])); x.setMatrixAt(n, m); if (tinted) x.setColorAt(n, col.setScalar(0.74 + ((i * 0.377) % 1) * 0.42)); }); x.computeBoundingSphere(); return x; }); out.push({ cx, cz, C, ms }); } };
      cells(400, [[T.foliage, fm, o.shadows, true], [T.trunk, tm, false]], this.near); cells(2000, [[bb, bm, false, true]], this.far);
    }
  }
  update(cam) { this.u.uCam.value.copy(cam); const set = (l, D) => { for (const c of l) { const v = Math.max(Math.abs(c.cx - cam.x), Math.abs(c.cz - cam.z)) - c.C / 2 < D; for (const x of c.ms) x.visible = v; } }; set(this.near, cam.y > this.o.near + 100 ? -1e9 : this.o.near); set(this.far, this.o.far); }
  dispose() { this.group.traverse((x) => { if (x.isInstancedMesh) { x.geometry.dispose(); x.material.map?.dispose(); x.material.dispose(); x.dispose(); } }); }
}
function photograph(renderer, T, fm, tm) {
  const rt = new THREE.WebGLRenderTarget(256, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace }), s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-T.w / 2, T.w / 2, T.h, 0, 0.1, 60); cam.position.z = 30;
  s.add(new THREE.Mesh(T.foliage, new THREE.MeshBasicMaterial({ map: fm.map, alphaTest: 0.4, color: fm.color, side: THREE.DoubleSide })), new THREE.Mesh(T.trunk, new THREE.MeshBasicMaterial({ color: tm.color })));
  const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), tmp = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); renderer.setClearColor(T.tex === 'needle' ? 0x1d2616 : T.tex === 'bare' ? 0x4a4036 : 0x2c351a, 0); renderer.clear(); renderer.render(s, cam); renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.toneMapping = tmp; return rt.texture;
}
