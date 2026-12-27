// The A-10 seen from outside: menu, film sequences, wingman and the player's
// own aircraft in the external view.
import { THREE, Kit, triMat, camo, TEX, V, decal, canvasTex, damp } from './common.js';
import { roundelTex, textTex, flagTex } from './flags.js';
import { wing } from './vehicles.js';

const PI = Math.PI, DK = [0.13, 0.13, 0.14], ST = [0.35, 0.34, 0.33], LT = [0.82, 0.82, 0.82];
let geo;
// Markings are paint: a fine grid pressed onto the skin, so that no air shows
// between a flat picture and a curved wing. Same place, same geometry.
const draped = new Map();
function drape(body, m, w, h) {
  const key = [...m.position.toArray(), ...m.rotation.toArray(), w, h].join(); if (draped.has(key)) return draped.get(key);
  const n = 14, g = new THREE.PlaneGeometry(w, h, n, Math.max(4, Math.round(n * h / w))), p = g.attributes.position, skin = new THREE.Mesh(body), ray = new THREE.Raycaster(); m.updateMatrix(); const out = V(0, 0, 1).transformDirection(m.matrix), at = V();
  ray.far = 1; for (let i = 0; i < p.count; i++) { at.fromBufferAttribute(p, i).applyMatrix4(m.matrix); ray.set(at.addScaledVector(out, 0.5), out.clone().negate()); const hit = ray.intersectObject(skin, false)[0]; if (hit) p.setZ(i, 0.5 - hit.distance + 0.006); }
  g.computeVertexNormals(); draped.set(key, g); return g;
}
function build() {
  if (geo) return geo;
  const b = new Kit(), gear = new Kit(), st = new Kit(), eng = new Kit();
  b.loft([[8.12, 0, 1.72, 0.10, 0.12], [8.0, 0, 1.73, 0.26, 0.28], [7.7, 0, 1.76, 0.40, 0.44], [7.1, 0, 1.82, 0.53, 0.60], [6.3, 0, 1.90, 0.60, 0.72], [5.2, 0, 1.96, 0.63, 0.80, 2.4], [3.6, 0, 2.02, 0.64, 0.84, 2.5], [1.8, 0, 2.04, 0.64, 0.84, 2.6], [-1.0, 0, 2.05, 0.62, 0.80, 2.6], [-3.4, 0, 2.12, 0.54, 0.68, 2.4], [-5.6, 0, 2.24, 0.40, 0.48], [-7.2, 0, 2.34, 0.26, 0.30], [-8.0, 0, 2.38, 0.09, 0.12]], 40);
  b.loft([[3.75, 0, 2.78, 0.40, 0.30], [3.5, 0, 2.80, 0.45, 0.34], [3.0, 0, 2.80, 0.44, 0.30], [0.8, 0, 2.72, 0.36, 0.2], [-2, 0, 2.62, 0.2, 0.12]], 24); // spine
  for (const s of [1, -1]) {
    wing(b, [[s * 0.4, 1.52, 1.75, 3.05, 0.44], [s * 2.75, 1.50, 1.75, 3.05, 0.44]]);
    wing(b, [[s * 2.75, 1.50, 1.75, 3.05, 0.44], [s * 5.8, 1.86, 1.42, 2.45, 0.34], [s * 8.45, 2.18, 1.13, 1.98, 0.24], [s * 8.72, 2.08, 0.98, 1.75, 0.16], [s * 8.80, 1.92, 0.80, 1.45, 0.08]]);
    // main gear pods
    b.col(1, 1, 1).loft([[3.15, s * 2.72, 1.32, 0.04, 0.05], [2.9, s * 2.72, 1.32, 0.18, 0.20], [2.2, s * 2.72, 1.32, 0.31, 0.33], [0.6, s * 2.72, 1.32, 0.33, 0.34], [-1.0, s * 2.72, 1.36, 0.26, 0.26], [-2.0, s * 2.72, 1.42, 0.05, 0.05]], 22);
    // engines: cowl and rounded lip in one turn, then what is seen through both ends.
    // A turned profile faces outwards when it runs forwards and inwards when it runs aft.
    const at = [s * 1.62, 3.28, -2.6], tilt = [PI / 2 - 0.02, 0, 0], turn = (k, pts, seg = 48, n = 0) => k.lathe(n ? new THREE.SplineCurve(pts.map((q) => new THREE.Vector2(...q))).getPoints(n).map((q) => [q.x, q.y]) : pts, at, tilt, seg);
    turn(b.col(1, 1, 1), [[0.60, -1.30], [0.69, -1.08], [0.785, -0.55], [0.835, 0.15], [0.84, 0.75], [0.82, 1.25], [0.78, 1.55], [0.735, 1.71], [0.695, 1.76], [0.655, 1.735], [0.628, 1.66], [0.615, 1.50]], 48, 44);
    turn(eng.col(0.62, 0.62, 0.61), [[0.615, 1.50], [0.622, 1.30], [0.64, 1.10], [0.64, 0.84]]); turn(eng.col(0.035, 0.035, 0.04), [[0.65, 0.85], [0.001, 0.85]]);
    turn(eng.col(0.16, 0.15, 0.14), [[0.53, -0.35], [0.565, -0.9], [0.585, -1.29], [0.60, -1.30]]); turn(eng.col(0.03, 0.03, 0.03), [[0.38, -0.36], [0.54, -0.36]]);
    turn(eng.col(0.30, 0.28, 0.26), [[0.265, -1.78], [0.285, -1.78], [0.35, -1.35], [0.40, -0.85], [0.41, -0.35]]); turn(eng.col(0.07, 0.065, 0.06), [[0.235, -1.30], [0.265, -1.78]]); turn(eng.col(0.02, 0.02, 0.02), [[0.10, -1.31], [0.24, -1.31]]);
    turn(eng.col(0.20, 0.18, 0.16), [[0.001, -2.06], [0.05, -1.98], [0.13, -1.70], [0.16, -1.30]], 30);
    b.col(1, 1, 1); wing(b, [[s * 0.30, 2.45, -1.35, 2.75, 0.42], [s * 1.25, 3.12, -1.55, 2.35, 0.34]]);
    wing(b, [[s * 0.2, 2.42, -5.75, 2.1, 0.22], [s * 2.80, 2.42, -5.95, 1.75, 0.18]]);
    // fins with rounded tips
    b.col(1, 1, 1).prof([[-5.2, 2.0], [-5.35, 2.7], [-6.15, 4.25], [-6.5, 4.5], [-7.35, 4.5], [-7.75, 4.2], [-7.95, 2.6], [-7.7, 1.95], [-6.6, 1.75]], 0.17, [s * 2.86, 0, 0], 0.045);
    b.col(0.55, 0.55, 0.55).box(0.185, 2.2, 0.03, [s * 2.86, 3.1, -7.05], [0.05, 0, 0]);
    // pylons
    for (const [x, y] of [[1.35, 1.38], [3.45, 1.45], [4.35, 1.56], [5.3, 1.68], [6.5, 1.82]]) b.col(0.9, 0.9, 0.9).prof([[1.0, y + 0.1], [0.85, y - 0.24], [-0.9, y - 0.24], [-1.1, y + 0.1]], 0.10, [s * x, 0, 0], 0.02);
    // formation lights, ailerons and flap lines
    b.col(0.62, 0.70, 0.48).box(0.02, 0.09, 0.8, [s * 0.655, 2.2, 3.2]).col(0.45, 0.45, 0.45).box(3.0, 0.012, 0.03, [s * 6.85, 2.10, -0.05], [0, s * 0.07, s * 0.12]).box(3.6, 0.012, 0.03, [s * 3.6, 1.72, -0.55], [0, 0, s * 0.03]);
  }
  // cannon: seven barrels in a muzzle ring, slightly left of centre
  b.col(...ST).tube(0.17, 0.17, 0.7, [0.0, 1.33, 8.0], 24); for (let i = 0; i < 7; i++) { const a = i / 7 * 2 * PI; b.col(0.22, 0.22, 0.22).tube(0.045, 0.045, 0.75, [Math.cos(a) * 0.105, 1.33 + Math.sin(a) * 0.105, 8.1], 10); } b.col(0.4, 0.4, 0.39).add(new THREE.TorusGeometry(0.165, 0.022, 8, 28), [0, 1.33, 8.42]).col(1, 1, 1).loft([[8.0, 0, 1.38, 0.16, 0.16], [7.2, 0, 1.40, 0.30, 0.26], [5.6, 0, 1.42, 0.34, 0.3]], 20);
  // canopy frame, refuelling door, probes, seams
  b.col(0.5, 0.5, 0.5).box(0.36, 0.01, 0.6, [0, 2.485, 7.0], [0.2, 0, 0]).col(...ST).tube(0.012, 0.012, 1.3, [7.4, 2.15, 1.5], 6); for (const z of [6.4, 2.2, 0.2, -1.8, -3.6]) { const q = z > 5 ? [0.605, 0.725, 1.9] : z > 1 ? [0.645, 0.845, 2.04] : z > -1.2 ? [0.63, 0.82, 2.05] : z > -2.5 ? [0.595, 0.765, 2.07] : [0.535, 0.675, 2.125]; b.col(0.55, 0.55, 0.55).loft([[z - 0.012, 0, q[2], q[0], q[1], 2.5], [z + 0.012, 0, q[2], q[0], q[1], 2.5]], 36, [0, 0, 0], [0, 0, 0], false); }
  // landing gear
  for (const s of [1, -1]) { const x = s * 2.72; gear.col(0.06, 0.06, 0.06).add(new THREE.TorusGeometry(0.31, 0.15, 12, 30), [x, 0.46, 0.85], [0, PI / 2, 0]).col(...LT).tube(0.24, 0.24, 0.2, [x, 0.46, 0.85], 20, 'x').tube(0.065, 0.065, 0.3, [x, 0.46, 0.85], 10, 'x').cyl(0.07, 0.07, 0.95, [x + s * 0.2, 0.95, 0.9]).pipe([[x + s * 0.2, 0.75, 0.9], [x + s * 0.12, 1.2, 1.5]], 0.035).col(0.6, 0.6, 0.6).box(0.03, 0.5, 0.7, [x + s * 0.34, 1.0, 0.95]); }
  gear.col(0.06, 0.06, 0.06).add(new THREE.TorusGeometry(0.21, 0.105, 10, 26), [-0.32, 0.31, 6.0], [0, PI / 2, 0]).col(...LT).tube(0.16, 0.16, 0.15, [-0.32, 0.31, 6.0], 18, 'x').cyl(0.055, 0.06, 1.1, [-0.2, 0.9, 6.0]).pipe([[-0.2, 0.6, 6.0], [-0.2, 1.3, 5.2]], 0.03).col(1, 1, 0.9).tube(0.08, 0.08, 0.06, [-0.2, 0.95, 6.1], 14).col(0.6, 0.6, 0.6).box(0.5, 0.5, 0.03, [0.15, 1.0, 5.5]);
  // stores: Mavericks, bombs, rockets, jammer, Sidewinders
  const mav = (x, y, z) => st.col(0.42, 0.45, 0.34).loft([[z + 1.24, x, y, 0.09, 0.09], [z + 1.1, x, y, 0.145, 0.145], [z + 0.95, x, y, 0.152, 0.152], [z - 1.2, x, y, 0.152, 0.152]], 18).col(0.05, 0.06, 0.08).sph(0.12, [x, y, z + 1.14], [1, 1, 1]).col(0.42, 0.45, 0.34).box(0.62, 0.02, 0.9, [x, y, z - 0.45], [0, 0, PI / 4]).box(0.02, 0.62, 0.9, [x, y, z - 0.45], [0, 0, PI / 4]);
  const bomb = (x, y, z) => { st.col(0.25, 0.28, 0.18).loft([[z + 1.1, x, y, 0.02, 0.02], [z + 0.9, x, y, 0.08, 0.08], [z + 0.45, x, y, 0.137, 0.137], [z - 0.2, x, y, 0.137, 0.137], [z - 1.0, x, y, 0.06, 0.06]], 16).col(0.6, 0.5, 0.05).loft([[z + 0.68, x, y, 0.121, 0.121], [z + 0.63, x, y, 0.127, 0.127]], 16); for (const r of [PI / 4, -PI / 4]) st.col(0.22, 0.25, 0.16).box(0.4, 0.014, 0.35, [x, y, z - 0.95], [0, 0, r]); };
  const pod = (x, y, z) => { st.col(0.55, 0.57, 0.55).tube(0.2, 0.2, 1.5, [x, y, z], 22); for (let i = 0; i < 7; i++) { const a = i / 6 * 2 * PI, r = i < 6 ? 0.115 : 0; st.col(0.03, 0.03, 0.03).tube(0.04, 0.04, 0.02, [x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.755], 10); } };
  for (const s of [1, -1]) { st.col(0.8, 0.8, 0.8).box(0.5, 0.12, 1.9, [s * 4.35, 1.28, 0.3]); mav(s * 4.35 + 0.24, 1.09, 0.3); mav(s * 4.35 - 0.24, 1.09, 0.3); mav(s * 4.35, 0.98, 0.3); bomb(s * 3.45, 1.05, 0.1); pod(s * 5.3, 1.22, 0.1); bomb(s * 1.35, 0.98, 0.2); }
  for (const x of [-6.35, -6.65]) st.col(0.75, 0.76, 0.76).loft([[1.75, x, 1.45, 0.03, 0.03], [1.6, x, 1.45, 0.063, 0.063], [-1.2, x, 1.45, 0.063, 0.063]], 12).box(0.5, 0.012, 0.3, [x, 1.45, 1.1], [0, 0, PI / 4]).box(0.012, 0.5, 0.3, [x, 1.45, 1.1], [0, 0, PI / 4]).box(0.6, 0.012, 0.4, [x, 1.45, -1.0], [0, 0, PI / 4]).box(0.012, 0.6, 0.4, [x, 1.45, -1.0], [0, 0, PI / 4]);
  st.col(0.5, 0.52, 0.5).loft([[1.7, 6.5, 1.42, 0.05, 0.08], [1.5, 6.5, 1.42, 0.12, 0.16, 3], [-1.4, 6.5, 1.42, 0.12, 0.16, 3], [-1.6, 6.5, 1.42, 0.05, 0.08]], 16);
  // canopy glass and frame
  const cg = new Kit().loft([[6.55, 0, 2.55, 0.08, 0.05], [6.1, 0, 2.62, 0.34, 0.33], [5.6, 0, 2.66, 0.44, 0.60], [5.0, 0, 2.68, 0.47, 0.72], [4.2, 0, 2.70, 0.46, 0.68], [3.4, 0, 2.72, 0.38, 0.45], [2.9, 0, 2.72, 0.2, 0.2]], 36);
  const cf = new Kit().col(0.9, 0.9, 0.9); const arch = (z, rx, ry, cy, w = 0.028) => cf.pipe(Array.from({ length: 17 }, (_, i) => { const a = i / 16 * PI; return [Math.cos(a) * rx, cy + Math.sin(a) * ry, z]; }), w, 32, 8); arch(5.72, 0.445, 0.575, 2.66, 0.032); arch(3.75, 0.43, 0.56, 2.71); for (const s of [1, -1]) cf.pipe([[s * 0.20, 2.62, 6.35], [s * 0.36, 2.66, 6.05], [s * 0.45, 2.70, 5.6], [s * 0.475, 2.71, 5.0], [s * 0.46, 2.72, 4.2], [s * 0.36, 2.74, 3.3]], 0.022, 30, 6).pipe([[s * 0.15, 2.66, 6.42], [s * 0.19, 2.95, 6.02], [s * 0.21, 3.16, 5.72]], 0.02, 16, 6);
  cf.col(0.12, 0.12, 0.12).rbox(0.42, 0.75, 0.14, [0, 2.75, 4.35], [-0.2, 0, 0]).rbox(0.3, 0.2, 0.12, [0, 3.14, 4.28], [-0.2, 0, 0]).rbox(0.84, 0.03, 1.75, [0, 2.765, 4.85]).rbox(0.7, 0.18, 0.4, [0, 2.72, 5.72], [-0.1, 0, 0]);
  // fan: 28 twisted blades around a pointed spinner, wide enough to hide what is behind
  const fan = new Kit().col(0.62, 0.62, 0.60).lathe([[0.205, -0.10], [0.205, 0.0], [0.19, 0.09], [0.145, 0.21], [0.075, 0.31], [0.001, 0.355]], [0, 0, 0], [PI / 2, 0, 0], 28), N = 28, R = 5, bp = [], bi = [];
  for (let i = 0; i < N; i++) for (const f of [1, -1]) { const o = bp.length / 3, q = i / N * 2 * PI; for (let j = 0; j <= R; j++) { const r = 0.19 + (0.632 - 0.19) * j / R, w = 0.055 + 0.035 * j / R, tw = 0.55 + 0.55 * j / R; for (const e of [-1, 1]) { const x = e * w * Math.sin(tw) + f * 0.004 * Math.cos(tw), z = -e * w * Math.cos(tw) + f * 0.004 * Math.sin(tw); bp.push(r * Math.sin(q) + x * Math.cos(q), r * Math.cos(q) - x * Math.sin(q), z); } } for (let j = 0; j < R; j++) { const a = o + j * 2; f > 0 ? bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) : bi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const blades = new THREE.BufferGeometry(); blades.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); blades.setIndex(bi); blades.computeVertexNormals(); fan.col(0.34, 0.34, 0.35).add(blades);
  return geo = { body: b.build(), gear: gear.build(), stores: st.build(), glass: cg.build(), frame: cf.build(), fan: fan.build(), eng: eng.build(), blur: new THREE.RingGeometry(0.2, 0.632, 40) };
}
const teeth = () => canvasTex(512, 256, (g) => {
  // open mouth with a row of teeth and an eye, painted for this game
  g.clearRect(0, 0, 512, 256); g.fillStyle = '#25272a'; g.beginPath(); g.moveTo(500, 86); g.quadraticCurveTo(300, 60, 96, 120); g.quadraticCurveTo(60, 150, 92, 178); g.quadraticCurveTo(300, 250, 500, 176); g.fill();
  g.fillStyle = '#a32a24'; g.beginPath(); g.moveTo(500, 104); g.quadraticCurveTo(300, 84, 130, 134); g.quadraticCurveTo(110, 150, 130, 166); g.quadraticCurveTo(300, 222, 500, 158); g.fill();
  g.fillStyle = '#e8e6dc'; for (let i = 0; i < 9; i++) { const x = 482 - i * 40, w = 32, u = 100 - Math.sin((500 - x) / 420 * 1.4) * 8 + (i * i) * 0.45, d = 170 + Math.sin((500 - x) / 400 * 2.6) * 30 - i * 1.5; g.beginPath(); g.moveTo(x + w / 2, u - 5); g.lineTo(x - w / 2, u); g.lineTo(x - 2, u + 32 - i * 1.6); g.fill(); g.beginPath(); g.moveTo(x + w / 2, d); g.lineTo(x - w / 2, d + 3); g.lineTo(x - 2, d - 30 + i * 1.6); g.fill(); }
  g.fillStyle = '#e8e6dc'; g.beginPath(); g.ellipse(322, 34, 40, 20, 0.12, 0, 7); g.fill(); g.fillStyle = '#25272a'; g.beginPath(); g.arc(330, 36, 13, 0, 7); g.fill(); g.lineWidth = 6; g.strokeStyle = '#25272a'; g.beginPath(); g.moveTo(270, 26); g.quadraticCurveTo(322, -4, 372, 34); g.stroke();
});
let teethTex, blurMat;
export const SQUAD = { us: ['HOG', '81-0964'], ukraine: ['UA', '22-0224'], nato: ['NT', '49-0404'] };

export class A10 {
  constructor(country = 'us', o = {}) {
    const g = build(); this.group = new THREE.Group(); const add = (x) => { x.castShadow = true; x.receiveShadow = true; this.group.add(x); return x; };
    const skin = triMat({ map: camo('hog'), scale: 0.22, nor: TEX.plate.nor, norScale: 0.42, norK: 0.16, rough: 0.52, metal: 0.25, vertexColors: true, wear: 0.12, env: 0.9 });
    const store = triMat({ nor: TEX.metal.nor, norScale: 1, norK: 0.2, rough: 0.55, metal: 0.2, vertexColors: true });
    add(new THREE.Mesh(g.body, skin)); this.gear = add(new THREE.Mesh(g.gear, store)); this.stores = add(new THREE.Mesh(g.stores, store)); add(new THREE.Mesh(g.frame, skin));
    add(new THREE.Mesh(g.eng, store)); blurMat ??= new THREE.MeshStandardMaterial({ color: 0x232426, roughness: 0.5, metalness: 0.2, transparent: true, opacity: 0.72, depthWrite: false });
    this.fans = [1, -1].map((s) => { const f = add(new THREE.Mesh(g.fan, store)), d = this.group.add(new THREE.Mesh(g.blur, blurMat)).children.at(-1); for (const m of [f, d]) { m.position.set(s * 1.62, 3.302, -1.5); m.rotation.x = -0.02; } d.position.z += 0.09; f.userData.blur = d; return f; });
    const gl = add(new THREE.Mesh(g.glass, new THREE.MeshPhysicalMaterial({ color: 0x9fb3b0, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.22, envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false }))); gl.castShadow = false; gl.renderOrder = 3;
    const D = (w, h, t, p, r, side) => { const m = decal(w, h, t, side); m.position.set(...p); m.rotation.set(...r); m.geometry = drape(g.body, m, w, h); this.group.add(m); return m; };
    const rt = roundelTex(country); D(1.5, 1.5, rt, [5.6, 2.11, 0.4], [-PI / 2, 0.12, PI / 2, 'XYZ']); D(1.5, 1.5, rt, [-5.6, 2.11, 0.4], [-PI / 2, -0.12, PI / 2]);
    const [code, ser] = SQUAD[country], ct = textTex(code, { w: 256 }), sn = textTex(ser, { font: '700 74px "Arial Narrow", Arial', w: 512 });
    for (const s of [1, -1]) {
      D(0.75, 0.75, rt, [s * 0.638, 2.05, -0.2], [0, s * PI / 2, 0]); D(1.3, 0.65, ct, [s * 2.965, 3.35, -6.55], [0, s * PI / 2, 0]); D(0.9, 0.22, sn, [s * 2.965, 2.75, -6.6], [0, s * PI / 2, 0]); D(0.42, 0.262, flagTex(country), [s * 2.965, 4.05, -6.75], [0, s * PI / 2, 0]);
      if (o.teeth !== false) { // curved around the nose
        teethTex ??= teeth(); const w = 1.75, pg = new THREE.PlaneGeometry(w, 0.9, 24, 10), p = pg.attributes.position, uv = pg.attributes.uv;
        for (let i = 0; i < p.count; i++) { const z = 7.93 - (0.5 - p.getX(i) / w) * w, y = 1.72 + p.getY(i) * 0.95; const S = [[8.12, 1.72, 0.10, 0.12], [8.0, 1.73, 0.26, 0.28], [7.7, 1.76, 0.40, 0.44], [7.1, 1.82, 0.53, 0.60], [6.3, 1.90, 0.60, 0.72], [5.2, 1.96, 0.63, 0.80]]; let j = 0; while (j < 4 && z < S[j + 1][0]) j++; const k = (z - S[j][0]) / (S[j + 1][0] - S[j][0]), q = S[j].map((v, m) => v + (S[j + 1][m] - v) * k), t = Math.min(0.98, Math.abs((y - q[1]) / q[3])); p.setXYZ(i, s * (q[2] * Math.sqrt(1 - t * t) + 0.012), q[1] + Math.sign(y - q[1]) * t * q[3], z); if (s < 0) uv.setX(i, uv.getX(i)); }
        if (s < 0) { const ix = pg.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; } pg.computeVertexNormals(); const m = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: teethTex, transparent: true, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 })); this.group.add(m); }
    }
    this.nav = [[8.8, 1.98, 0.2, 0x40ff60], [-8.8, 1.98, 0.2, 0xff3020], [0, 2.4, -8.05, 0xffffff]].map(([x, y, z, c]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: c })); m.material.color.multiplyScalar(4); m.position.set(-x, y, z); this.group.add(m); return m; });
    this.gearDown = o.gear ? 1 : 0; this.gear.visible = !!o.gear; this.rpm = o.rpm ?? 1; this.t = 0;
  }
  // at speed the blades blur into a disc
  update(dt) { this.t += dt; for (const f of this.fans) { f.rotation.z += dt * 24 * this.rpm; f.userData.blur.visible = this.rpm > 0.3; } this.nav[2].visible = this.t % 1.2 < 0.12; }
}
void V; void damp;
