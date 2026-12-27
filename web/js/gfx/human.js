// Characters: skinned bodies built by tools/build_humans.py, dressed here with
// kit made from geometry, and animated by inverse kinematics.
// Model space: feet at y = 0, facing +z, metres.
import { THREE, V, clamp, lerp, sstep, damp, camo, triMat, TEX, Kit, loadTex, decal, canvasTex, mergeGeometries, rng } from './common.js';
import { flagTex, textTex } from './flags.js';

const data = {};
export async function loadHumans(sexes = ['m', 'f'], progress) {
  await Promise.all(sexes.map(async (s) => {
    if (data[s]) return progress?.();
    const [meta, bin, skin] = await Promise.all([
      fetch(`assets/models/human_${s}.json`).then((r) => r.json()), fetch(`assets/models/human_${s}.bin`).then((r) => r.arrayBuffer()),
      loadTex(`assets/models/skin_${s}.webp`, { repeat: false }),
    ]);
    const geo = {};
    for (const [name, p] of Object.entries(meta.parts)) {
      const g = new THREE.BufferGeometry(), n = p.verts;
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, p.pos, n * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(bin, p.nor, n * 3), 3, true));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bin, p.si, n * 4), 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bin, p.sw, n * 4), 4, true));
      if (p.uv !== undefined) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, p.uv, n * 2), 2));
      if (p.col !== undefined) g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(bin, p.col, n * 4), 4, true));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, p.idx, p.index), 1));
      if (p.morphs) {
        g.morphTargetsRelative = true;
        g.morphAttributes.position = Object.entries(p.morphs).map(([k, o]) => { const a = new THREE.BufferAttribute(new Float32Array(bin, o, n * 3), 3); a.name = k; return a; });
      }
      geo[name] = g;
    }
    data[s] = { meta, geo, skin };
    progress?.();
  }));
}

const q0 = new THREE.Quaternion(), UP = V(0, 1, 0);
const eul = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

// --- rig ---------------------------------------------------------------------
class Rig {
  constructor(meta) {
    this.meta = meta; this.rest = {}; this.bone = {}; this.list = [];
    meta.bones.forEach((b) => {
      const o = new THREE.Bone(); o.name = b.name; const p = V(...b.pos); this.rest[b.name] = p;
      if (b.parent >= 0) { const q = meta.bones[b.parent]; o.position.copy(p).sub(V(...q.pos)); this.bone[q.name].add(o); } else o.position.copy(p);
      this.bone[b.name] = o; this.list.push(o);
    });
    this.root = this.bone.hips; this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.list);
    this.restDir = {};
    const dir = (a, b) => V().copy(this.rest[b]).sub(this.rest[a]).normalize();
    for (const s of 'LR') {
      this.restDir['uarm' + s] = dir('uarm' + s, 'farm' + s); this.restDir['farm' + s] = dir('farm' + s, 'hand' + s);
      this.restDir['thigh' + s] = dir('thigh' + s, 'shin' + s); this.restDir['shin' + s] = dir('shin' + s, 'foot' + s);
      const w = this.rest['hand' + s], ix = this.rest['index1' + s], pk = this.rest['pinky1' + s];
      const mid = V().copy(this.rest['middle1' + s]).sub(w).normalize();
      const across = V().copy(ix).sub(pk).normalize(), palm = V().crossVectors(mid, across).normalize(); if (s === 'R') palm.negate();
      // hand frame: z = fingers, x = towards the thumb, y = back of the hand
      this['palm' + s] = palm;
      const z = mid, y = palm.clone().negate(), x = V().crossVectors(y, z).normalize(); y.crossVectors(z, x);
      this['handFrame' + s] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).invert();
      this['curl' + s] = V().crossVectors(mid, palm).normalize();
    }
    this.len = (a, b) => this.rest[a].distanceTo(this.rest[b]);
    this.w = {}; // scratch: model space rotation and position per bone
  }
  // forward kinematics for one bone in model space
  fk(name) {
    const b = this.bone[name], p = b.parent?.isBone ? this.w[b.parent.name] : null, o = this.w[name] ??= { q: new THREE.Quaternion(), p: V() };
    if (p) { o.q.copy(p.q).multiply(b.quaternion); o.p.copy(b.position).applyQuaternion(p.q).add(p.p); } else { o.q.copy(b.quaternion); o.p.copy(b.position); }
    return o;
  }
  setWorldQ(name, q) { const b = this.bone[name]; const p = b.parent?.isBone ? this.w[b.parent.name].q : q0; b.quaternion.copy(p).invert().multiply(q); this.fk(name); }
  // two bone limb: end reaches target (model space), elbow or knee points to pole
  limb(up, lo, end, target, pole, twistRef) {
    const a = this.fk(up).p.clone(), l1 = this.len(up, lo), l2 = this.len(lo, end);
    const d = V().copy(target).sub(a); let L = d.length(); const M = (l1 + l2) * 0.9985; if (L > M) { d.multiplyScalar(M / L); L = M; } L = Math.max(L, Math.abs(l1 - l2) + 0.01);
    const n = d.clone().normalize(), side = V().copy(pole).addScaledVector(n, -pole.dot(n)).normalize();
    const c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), s = Math.sqrt(1 - c * c);
    const elbow = a.clone().addScaledVector(n, c * l1).addScaledVector(side, s * l1), e = a.clone().add(d);
    this.aim(up, elbow.clone().sub(a).normalize(), side, twistRef);
    this.aim(lo, e.sub(elbow).normalize(), side, twistRef);
    this.fk(end);
  }
  // turn a bone so its rest direction points along dir and its reference side follows "side"
  aim(name, dir, side, ref) {
    const r = this.restDir[name], from = basis(r, ref), to = basis(dir, side);
    this.setWorldQ(name, to.multiply(from.invert()));
  }
  hand(s, q, curl = 0.4, thumb = 0.4, point = 0) {
    if (q) this.setWorldQ('hand' + s, q.clone().multiply(this['handFrame' + s])); else { this.bone['hand' + s].quaternion.identity(); this.fk('hand' + s); }
    const ax = this['curl' + s];
    ['index', 'middle', 'ring', 'pinky'].forEach((f, i) => { const c = f === 'index' ? lerp(curl, 0.08, point) : curl; for (let j = 1; j <= 3; j++) this.bone[f + j + s].quaternion.setFromAxisAngle(ax, c * [1.25, 1.6, 1.0][j - 1] * (1 + i * 0.05)); });
    const t = V().copy(this.rest['thumb3' + s]).sub(this.rest['thumb2' + s]).normalize(), ta = V().crossVectors(t, this['palm' + s]).normalize();
    this.bone['thumb1' + s].quaternion.setFromAxisAngle(ta, thumb * 0.35); this.bone['thumb2' + s].quaternion.setFromAxisAngle(ta, thumb * 0.7); this.bone['thumb3' + s].quaternion.setFromAxisAngle(ta, thumb * 0.8);
  }
  // pose: see POSE below
  apply(p) {
    const b = this.bone, H = this.rest.hips;
    b.hips.position.set(H.x + p.hip[0], H.y + p.hip[1], H.z + p.hip[2]); b.hips.quaternion.copy(eul(...p.hipR)); this.fk('hips');
    b.spine.quaternion.copy(eul(...p.spine)); this.fk('spine'); b.chest.quaternion.copy(eul(...p.chest)); this.fk('chest');
    b.neck.quaternion.copy(eul(...p.neck)); this.fk('neck'); b.head.quaternion.copy(eul(...p.head)); this.fk('head');
    for (const s of 'LR') {
      const m = s === 'L' ? 1 : -1, chest = this.w.chest, f = p['foot' + s], h = p['hand' + s];
      b['clav' + s].quaternion.copy(eul(0, 0, m * (p.shrug || 0) * 0.3)); this.fk('clav' + s);
      // feet: position of the ankle relative to its rest place, pitch and yaw
      const R = this.rest['foot' + s], ft = V(R.x * 0.68 + f[0], R.y + f[1], R.z + f[2]), yaw = f[4] ?? m * 0.12;
      const pole = f[5] ? V(...f[5]) : V(Math.sin(yaw) + m * 0.12, 0.05, Math.cos(yaw));
      this.limb('thigh' + s, 'shin' + s, 'foot' + s, ft, pole, V(0, 0, 1));
      this.setWorldQ('foot' + s, eul(f[3] || 0, yaw - m * 0.1, 0));
      b['toe' + s].quaternion.copy(eul(clamp(-(f[3] || 0) - 0.15, -0.6, 0) * 1, 0, 0));
      // hands: h = {p:[x,y,z] , q, pole, curl, thumb, point, rel:'chest'|'model'}
      const tp = V(...h.p); let hq = h.q ? h.q.clone() : null;
      if (h.rel !== 'model') { tp.sub(this.rest.chest).applyQuaternion(chest.q).add(chest.p); if (hq) hq.premultiply(chest.q); }
      const pl = h.pole ? V(...h.pole) : V(m * 0.55, -0.6, -0.6); if (h.rel !== 'model') pl.applyQuaternion(chest.q);
      this.limb('uarm' + s, 'farm' + s, 'hand' + s, tp, pl, V(0, 0, -1));
      this.hand(s, hq, h.curl ?? 0.35, h.thumb ?? 0.35, h.point || 0);
    }
  }
}
function basis(dir, side) {
  const y = dir.clone().normalize(), z = side.clone().addScaledVector(y, -side.dot(y)); if (z.lengthSq() < 1e-6) z.set(0, 0, 1).addScaledVector(y, -y.z); z.normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(y, z), y, z));
}
// hand orientation from the direction of the fingers and of the back of the hand
export function handQ(fingers, back) {
  const z = V(...fingers).normalize(), y = V(...back); y.addScaledVector(z, -y.dot(z)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(y, z), y, z));
}

// --- actions -----------------------------------------------------------------
const P0 = () => ({ hip: [0, 0, 0], hipR: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [0.05, 0, 0], head: [0, 0, 0], footL: [0, 0, 0, 0], footR: [0, 0, 0, 0], handL: hang(1), handR: hang(-1) });
const hang = (m, sw = 0, out = 0) => ({ p: [m * (0.27 + out), 0.86, 0.03 + sw], q: handQ([m * 0.04, -1, 0.22 + sw], [m, 0.05, 0.12]), pole: [m * 0.3, -0.1, -1], curl: 0.33, thumb: 0.25 });
const S = Math.sin;
// Rifle carried across the chest, muzzle down to the character's left.
function rifle(p, o = {}) { // position of the grip (chest frame), direction, up
  const g = V(...(o.at || [-0.06, 1.16, 0.25])), d = V(...(o.dir || [0.62, -0.62, 0.36])).normalize(), up = V(...(o.up || [0.45, 0.78, -0.25]));
  up.addScaledVector(d, -up.dot(d)).normalize(); const r = V().crossVectors(d, up);
  const at = (f, u, s = 0) => V().copy(g).addScaledVector(d, f).addScaledVector(up, u).addScaledVector(r, s).toArray();
  p.handR = { p: at(-0.075, -0.055, 0.01), q: handQ(V().copy(d).addScaledVector(up, -0.55).toArray(), V().copy(r).addScaledVector(up, 0.12).toArray()), pole: o.poleR || [-0.7, -0.75, -0.25], curl: 0.75, thumb: 0.8, point: o.trigger ? 0.6 : 1 };
  p.handL = { p: at(0.24, -0.065, -0.035), q: handQ(V().copy(d).addScaledVector(up, 0.5).addScaledVector(r, 0.55).toArray(), V().copy(up).negate().addScaledVector(r, -0.5).toArray()), pole: o.poleL || [0.6, -0.9, 0.1], curl: 0.6, thumb: 0.5 };
  p.gun = { g, d, up };
}
const cycle = (ph, stride, lift) => { // foot path of a walk cycle
  const t = ((ph % 1) + 1) % 1; if (t < 0.55) { const k = t / 0.55; return [lerp(stride, -stride, k), Math.max(0, k - 0.78) * lift * 0.9, lerp(-0.28, 0, sstep(0, 0.2, k)) + sstep(0.72, 1, k) * 0.62]; }
  const k = (t - 0.55) / 0.45; return [lerp(-stride, stride, k * k * (3 - 2 * k)), S(k * Math.PI) * lift + 0.2 * lift * (1 - k), lerp(0.62, -0.3, sstep(0, 0.85, k))];
};
export const ACTIONS = {
  idle(p, t) { const b = S(t * 1.5), w = S(t * 0.42); p.hip = [w * 0.018, -0.006, 0]; p.hipR = [0, 0, w * 0.018]; p.spine = [0.015 + b * 0.006, 0, -w * 0.02]; p.chest = [-0.02 + b * 0.012, 0, 0]; p.head = [0.02 * S(t * 0.7), 0.28 * S(t * 0.31) * sstep(0.2, 0.9, S(t * 0.17)), 0]; p.footL = [0.05, 0, 0.02, 0, 0.22]; p.footR = [-0.04, 0, -0.01, 0, -0.26]; p.handL = hang(1, b * 0.006, 0.02); p.handR = hang(-1, -b * 0.006, 0.02); },
  helmet(p, t) { ACTIONS.idle(p, t); const b = S(t * 1.5) * 0.004; p.handL = { p: [0.23, 0.98 + b, 0.18], q: handQ([-0.55, -0.35, 0.8], [0.7, -0.6, 0.3]), curl: 0.3, thumb: 0.1, pole: [0.9, -0.3, -0.6] }; },
  arms(p, t) { ACTIONS.idle(p, t); const b = S(t * 1.5) * 0.008; p.handR = { p: [0.10, 1.215 + b, 0.235], q: handQ([1, 0.1, 0.05], [0, 0.15, 1]), curl: 0.25, thumb: 0.2, pole: [-1, -0.75, 0.1] }; p.handL = { p: [-0.09, 1.245 + b, 0.205], q: handQ([-1, 0.12, 0.05], [0, 0.2, 1]), curl: 0.3, thumb: 0.2, pole: [1, -0.75, 0.1] }; },
  guard(p, t) { ACTIONS.idle(p, t); rifle(p, { at: [-0.05, 1.14 + S(t * 1.5) * 0.005, 0.25] }); },
  aim(p, t) { p.hip = [0, -0.06, 0.02]; p.hipR = [0.05, -0.5, 0]; p.spine = [0.08, 0.1, 0]; p.chest = [0.02, 0.3, 0]; p.neck = [0.12, 0.05, -0.05]; p.head = [0.02, 0.06, -0.1]; p.footL = [0.02, 0, 0.26, 0, 0.1]; p.footR = [-0.06, 0, -0.2, 0.05, -0.75]; const k = S(t * 1.2) * 0.004; rifle(p, { at: [-0.10, 1.42 + k, 0.30], dir: [0.10, 0.02, 1], up: [0, 1, 0], trigger: 1, poleR: [-0.8, -0.6, -0.1], poleL: [0.35, -1, 0] }); },
  kneel(p, t) { p.hip = [0, -0.45, -0.03]; p.hipR = [0.03, -0.45, 0]; p.spine = [0.14, 0.1, 0]; p.chest = [0.05, 0.25, 0]; p.neck = [0.05, 0.03, -0.05]; p.head = [0, 0.06, -0.08]; p.footL = [0.0, 0, 0.36, 0, 0.1]; p.footR = [-0.04, 0.05, -0.36, 1.0, -0.35, [-0.5, -0.8, 0.4]]; const k = S(t * 1.2) * 0.003; rifle(p, { at: [-0.10, 1.40 + k, 0.30], dir: [0.10, 0.04, 1], up: [0, 1, 0], trigger: 1, poleR: [-0.8, -0.6, -0.1], poleL: [0.35, -1, 0.1] }); },
  prone(p, t) { p.hip = [0, -0.82, -0.05]; p.hipR = [1.42, 0, 0]; p.spine = [-0.18, 0, 0]; p.chest = [-0.22, 0, 0]; p.neck = [-0.45, 0, 0]; p.head = [-0.45, 0, -0.06]; p.footL = [0.22, 0.03, -0.98, 1.5, 0.6, [0.5, 0, 0.2]]; p.footR = [-0.22, 0.03, -0.98, 1.5, -0.6, [-0.5, 0, 0.2]]; p.gunFlat = 1; const o = { at: [-0.1, 0.3, 1.02], dir: [0.02, 0.05, 1], up: [0, 1, 0], trigger: 1, poleR: [-0.8, -0.7, 0], poleL: [0.6, -0.8, 0] }; rifle(p, o); p.handL.rel = p.handR.rel = 'model'; p.gunRel = 'model'; },
  walk(p, t, v = 1) { const ph = t * 0.92 * v, L = cycle(ph, 0.33, 0.09), R = cycle(ph + 0.5, 0.33, 0.09), s = S(ph * 6.283); p.hip = [0.014 * S(ph * 6.283 + 0.6), -0.03 + 0.017 * Math.cos(ph * 12.566), 0]; p.hipR = [0.03, s * -0.09, 0.02 * s]; p.spine = [0.03, s * 0.06, 0]; p.chest = [0, s * 0.10, 0]; p.head = [0, -s * 0.06, 0]; p.footL = [-0.03, L[1], L[0], L[2], 0.08]; p.footR = [0.03, R[1], R[0], R[2], -0.08]; p.handL = hang(1, -0.18 * Math.cos(ph * 6.283)); p.handR = hang(-1, 0.18 * Math.cos(ph * 6.283)); },
  march(p, t) { ACTIONS.walk(p, t); rifle(p, { at: [-0.05, 1.14 + 0.01 * Math.cos(t * 11.6), 0.25] }); },
  run(p, t) { const ph = t * 1.45, L = cycle(ph, 0.5, 0.36), R = cycle(ph + 0.5, 0.5, 0.36), s = S(ph * 6.283); p.hip = [0, -0.075 + 0.04 * Math.cos(ph * 12.566), 0]; p.hipR = [0.20, s * -0.13, 0]; p.spine = [0.1, s * 0.09, 0]; p.chest = [0.02, s * 0.14, 0]; p.neck = [-0.12, 0, 0]; p.head = [-0.08, -s * 0.08, 0]; p.footL = [-0.05, L[1], L[0], L[2] * 1.3, 0.05]; p.footR = [0.05, R[1], R[0], R[2] * 1.3, -0.05]; rifle(p, { at: [-0.05 + s * 0.02, 1.17 + 0.02 * Math.cos(ph * 12.566), 0.25] }); },
  salute(p, t) { ACTIONS.idle(p, t * 0.5); p.head = [-0.03, 0, 0]; const k = sstep(0, 0.45, t) * (1 - sstep(2.4, 2.9, t)); const a = V(-0.27, 0.86, 0.03), b = V(-0.135, 1.705, 0.135); a.lerp(b, k); a.z += S(k * 3.14) * 0.16; a.x -= S(k * 3.14) * 0.08; p.handR = { p: a.toArray(), q: handQ([-0.04, -1, 0.22], [-1, 0.05, 0.12]).slerp(handQ([0.62, 0.62, -0.05], [-0.3, 0.45, 0.85]), k), pole: [-1, -0.25, -0.05 - (1 - k)], curl: 0.33 * (1 - k), thumb: 0.3 }; },
  thumbs(p, t) { ACTIONS.idle(p, t); const b = S(t * 5) * 0.012 * sstep(1.6, 0.4, t % 4); p.head = [0.03 + b * 2, 0.1, 0.04]; p.handR = { p: [-0.23, 1.30 + b, 0.36], q: handQ([0.55, 0.05, 0.85], [-0.8, 0.0, 0.55]), curl: 0.95, thumb: -0.9, pole: [-0.5, -1, -0.2] }; },
  wave(p, t) { ACTIONS.idle(p, t); const w = S(t * 7) * 0.09; p.handR = { p: [-0.40 + w, 1.88, 0.12], q: handQ([w * 2.2, 1, 0.1], [0, 0.1, -1]), curl: 0.1, thumb: 0.05, pole: [-1, -0.5, 0] }; },
  talk(p, t) { ACTIONS.idle(p, t); const a = S(t * 2.1), b = S(t * 1.7 + 1), c = S(t * 0.9); p.chest = [-0.02 + a * 0.015, c * 0.06, 0]; p.head = [0.04 * S(t * 3.1), 0.09 * c, 0.03 * b]; p.handR = { p: [-0.20 + 0.05 * b, 1.13 + 0.06 * a, 0.32], q: handQ([0.45, 0.35 + a * 0.2, 0.8], [-0.7, 0.5, 0.35]), curl: 0.25 + 0.1 * b, thumb: 0.15, pole: [-0.6, -1, -0.3] }; p.handL = { p: [0.21, 1.02 + 0.035 * b, 0.29], q: handQ([-0.45, 0.25, 0.85], [0.6, 0.6, 0.3]), curl: 0.3, thumb: 0.2, pole: [0.6, -1, -0.3] }; },
  radio(p, t) { ACTIONS.idle(p, t); p.head = [0.06 + 0.03 * S(t * 2.3), 0.12 * S(t * 0.5), -0.06]; p.handR = { p: [-0.115, 1.485, 0.15], q: handQ([0.25, 0.85, 0.25], [-1, 0.1, 0.35]), curl: 0.62, thumb: 0.6, pole: [-0.9, -1, 0.1] }; p.handL = { p: [0.13, 1.16, 0.30], q: handQ([-0.8, 0.2, 0.5], [0.2, -0.9, 0.3]), curl: 0.35, thumb: 0.3, pole: [0.6, -1, 0] }; },
  marshal(p, t) { ACTIONS.idle(p, t); const k = S(t * 3.4) * 0.5 + 0.5; for (const [n, m] of [['handL', 1], ['handR', -1]]) p[n] = { p: [m * lerp(0.36, 0.30, k), lerp(1.40, 1.72, k), lerp(0.42, 0.12, k)], q: handQ([m * 0.1, lerp(0.35, 1, k), lerp(0.9, -0.25, k)], [m, 0, 0]), curl: 0.9, thumb: 0.7, pole: [m, -0.45, -0.1] }; },
  work(p, t) { p.hipR = [0.03, 0, 0]; p.spine = [-0.03, 0, 0]; p.neck = [-0.18, 0, 0]; p.head = [-0.25 + 0.03 * S(t), 0.1 * S(t * 0.6), 0]; p.footL = [0.05, 0, 0.12, 0, 0.2]; p.footR = [-0.05, 0, -0.08, 0, -0.3]; const a = S(t * 2.6) * 0.025, b = S(t * 1.9 + 1) * 0.02; p.handL = { p: [0.16, 1.66 + a, 0.38], q: handQ([-0.25, 0.75, 0.5], [0.6, -0.3, 0.6]), curl: 0.6, thumb: 0.5, pole: [0.8, -1, 0.1] }; p.handR = { p: [-0.13 + b, 1.62, 0.40 + a], q: handQ([0.2, 0.7, 0.6], [-0.6, -0.3, 0.6]), curl: 0.7, thumb: 0.6, pole: [-0.8, -1, 0.1] }; },
  crouch(p, t) { p.hip = [0, -0.40, -0.10]; p.hipR = [0.38, 0, 0]; p.spine = [0.25, 0, 0]; p.chest = [0.1, 0, 0]; p.neck = [0.1, 0, 0]; p.head = [0.12 + 0.04 * S(t * 1.3), 0.12 * S(t * 0.5), 0]; p.footL = [0.06, 0, 0.2, 0, 0.3]; p.footR = [-0.06, 0.03, -0.2, 0.4, -0.3]; const a = S(t * 2.4) * 0.03; p.handL = { p: [0.14, 0.92 + a, 0.42], q: handQ([-0.2, -0.5, 0.85], [0.5, 0.8, 0.2]), curl: 0.5, thumb: 0.5, pole: [1, -0.5, -0.2] }; p.handR = { p: [-0.13, 0.9 - a, 0.44], q: handQ([0.2, -0.5, 0.85], [-0.5, 0.8, 0.2]), curl: 0.6, thumb: 0.5, pole: [-1, -0.5, -0.2] }; },
  chute(p, t) { const w = S(t * 1.1) * 0.06; p.hip = [0, 0, 0]; p.hipR = [0.06, 0, w]; p.spine = [0.03, 0, 0]; p.head = [0.15, 0.2 * S(t * 0.6), 0]; p.footL = [0.0, 0.03, 0.05 + w, 0.35, 0.1]; p.footR = [0.0, 0.05, 0.0 - w, 0.45, -0.1]; for (const [n, m] of [['handL', 1], ['handR', -1]]) p[n] = { p: [m * 0.20, 1.86, 0.06], q: handQ([0, 1, 0.1], [m, 0, -0.2]), curl: 0.9, thumb: 0.8, pole: [m, -0.2, 0.2] }; },
  // seated pilot; o.stick and o.throttle are set by the cockpit
  sit(p, t, v, o = {}) { p.hip = [0, -0.42, 0]; p.hipR = [-0.30, 0, 0]; p.spine = [0.08, 0, 0]; p.chest = [0.12, 0, 0]; p.neck = [0.12, 0, 0]; p.head = [0.02, o.look || 0, 0]; const H = 0.42; p.footL = [0.10, -0.16 + 0, 0.70, -0.55, 0.1, [0.2, 1, 0.2]]; p.footR = [-0.10, -0.16, 0.70, -0.55, -0.1, [-0.2, 1, 0.2]]; p.handR = { rel: 'model', p: o.stick || [0.0, 0.76, 0.46], q: handQ(o.stickF || [0.62, 0.05, 0.75], [-0.75, 0.25, 0.55]), curl: 0.85, thumb: 0.6, point: 0.35, pole: [-0.9, -0.7, -0.2] }; p.handL = { rel: 'model', p: o.throttle || [0.40, 0.78, 0.34], q: handQ([-0.25, -0.12, 1], [0.2, 1, 0.1]), curl: 0.65, thumb: 0.5, pole: [0.9, -0.5, -0.5] }; },
};

// --- kit ---------------------------------------------------------------------
const mats = {};
const M = (k, f) => mats[k] ??= f();
const cloth = (c, o = {}) => M('cloth' + c + (o.dust || 0), () => triMat({ map: camo(c), scale: 1.55, nor: TEX.fabric.nor, norScale: 7, norK: 0.5, rough: 0.93, env: 0.55, side: THREE.DoubleSide, dust: o.dust ?? 0.22, dustColor: o.dustColor ?? 0x7d7059, dustTop: 0.55 }));
const web = (c, vc = true) => M('web' + c + vc, () => triMat({ color: c, nor: TEX.fabric.nor, norScale: 11, norK: 0.8, rough: 0.9, env: 0.6, vertexColors: vc, side: THREE.DoubleSide }));
const plastic = (c, r = 0.55) => M('pl' + c + r, () => triMat({ color: c, nor: TEX.leather.nor, norScale: 6, norK: 0.12, rough: r, vertexColors: true, side: THREE.DoubleSide }));
const metal = (c = 0x2b2c2d) => M('mt' + c, () => triMat({ color: c, nor: TEX.metal.nor, norScale: 3, norK: 0.3, rough: 0.42, metal: 0.75, vertexColors: true, wear: 0.25 }));
const leather = (c) => M('le' + c, () => { const m = triMat({ color: c, nor: TEX.leather.nor, norScale: 5, norK: 0.8, rough: 0.68, dust: 0.45, dustTop: 0.3, dustColor: 0x7d7059, vertexColors: true, side: THREE.DoubleSide }); return m; });
const glass = (c, op = 0.92) => M('gl' + c + op, () => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.06, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03, transparent: op < 1, opacity: op, envMapIntensity: 1.6 }));

const gunGeo = {};
export function rifleGeo(type = 'carbine') {
  if (gunGeo[type]) return gunGeo[type];
  const k = new Kit(), ak = type === 'ak', dk = 0x26272a, wood = 0x6b3f22; // origin: pistol grip, +z muzzle, +y up
  k.col(dk).rbox(0.042, 0.062, 0.27, [0, 0.035, 0.06]).box(0.03, 0.018, 0.2, [0, 0.072, 0.05]);
  k.rbox(0.03, 0.1, 0.045, [0, -0.045, -0.035], [0.35, 0, 0]).tube(0.0085, 0.0085, 0.36, [0, 0.045, 0.52]).tube(0.013, 0.012, 0.05, [0, 0.045, 0.70]);
  k.pipe([[0, 0.0, 0.03], [0, -0.03, 0.035], [0, -0.032, 0.075], [0, 0, 0.085]], 0.003, 10, 6);
  if (ak) {
    k.col(wood).rbox(0.044, 0.05, 0.17, [0, 0.03, 0.30]).rbox(0.032, 0.03, 0.16, [0, 0.07, 0.30]).rbox(0.036, 0.075, 0.23, [0, 0.005, -0.22], [0.14, 0, 0]);
    k.col(dk); for (let i = 0; i < 6; i++) k.rbox(0.026, 0.045, 0.058, [0, -0.02 - i * 0.034, 0.125 + i * i * 0.0028], [-0.12 - i * 0.07, 0, 0]);
    k.box(0.006, 0.04, 0.01, [0, 0.085, 0.66]).box(0.02, 0.016, 0.03, [0, 0.085, 0.19]);
  } else {
    k.rbox(0.05, 0.052, 0.24, [0, 0.042, 0.32]); for (let i = 0; i < 9; i++) k.box(0.03, 0.007, 0.012, [0, 0.074, 0.21 + i * 0.025]);
    for (let i = 0; i < 4; i++) k.rbox(0.024, 0.045, 0.06, [0, -0.015 - i * 0.038, 0.10 + i * 0.006], [-0.1 - i * 0.05, 0, 0]);
    k.tube(0.017, 0.017, 0.12, [0, 0.04, -0.13]).rbox(0.036, 0.105, 0.09, [0, 0.015, -0.21]).rbox(0.038, 0.12, 0.016, [0, 0.012, -0.262]);
    k.tube(0.022, 0.022, 0.09, [0, 0.115, 0.07]).rbox(0.026, 0.03, 0.05, [0, 0.09, 0.07]).rbox(0.022, 0.075, 0.026, [0, -0.02, 0.32]).tube(0.012, 0.012, 0.07, [0.036, 0.045, 0.40]);
  }
  return gunGeo[type] = k.build();
}
export function launcherGeo() { // shoulder fired missile
  return gunGeo.manpads ??= new Kit().col(0x4e5539).tube(0.045, 0.045, 1.5, [0, 0.05, 0.15]).tube(0.056, 0.05, 0.12, [0, 0.05, 0.9]).tube(0.05, 0.056, 0.1, [0, 0.05, -0.6]).col(0x26272a).rbox(0.05, 0.13, 0.17, [0, -0.04, 0.42]).rbox(0.032, 0.1, 0.045, [0, -0.045, 0], [0.3, 0, 0]).tube(0.035, 0.035, 0.14, [0, -0.03, 0.56]).build();
}

const OUTFIT = {
  pilot_us: { sex: 'm', kind: 'pilot', flag: 'us', suit: 'suit', helmet: 0x8b9094, hood: null, tag: 'HAWG 11' },
  pilot_ukraine: { sex: 'm', kind: 'pilot', flag: 'ukraine', suit: 'suit', helmet: 0x3b4a38, tag: 'KRUK', skinTint: 0xfff4ec, brow: 1 },
  pilot_nato: { sex: 'f', kind: 'pilot', flag: 'sv', suit: 'suitTan', helmet: 0xc9ccce, tag: 'FENJA' },
  soldier_us: { sex: 'm', kind: 'soldier', camo: 'multi', helm: 'multi', vest: 0x77694c, flag: 'us', gun: 'carbine', goggles: 1, dust: 0.3 },
  soldier_ukraine: { sex: 'm', kind: 'soldier', camo: 'steppe', helm: 'steppe', vest: 0x5d6347, flag: 'ukraine', gun: 'ak', hood: 0x3c4031, band: 0xffd400 },
  soldier_nato: { sex: 'm', kind: 'soldier', camo: 'shards', helm: 'shards', vest: 0x4a5540, flag: 'nato', gun: 'carbine', goggles: 1 },
  soldier_ru: { sex: 'm', kind: 'soldier', camo: 'flora', helm: 'flora', vest: 0x3e4531, gun: 'ak', hood: 0x24271f, band: 0xf2f2f2 },
  soldier_iq: { sex: 'm', kind: 'soldier', camo: 'olive', helm: 'olive', vest: 0x6d6244, gun: 'ak', hood: 0x8a7a5a, dust: 0.5 },
  jtac: { sex: 'm', kind: 'jtac', camo: 'multi', vest: 0x7a6c4e, flag: 'us', headset: 1, shades: 1, radio: 1 },
  jtac_ukraine: { sex: 'm', kind: 'jtac', camo: 'steppe', vest: 0x5d6347, flag: 'ukraine', headset: 1, radio: 1, skinTint: 0xfff4ec },
  jtac_nato: { sex: 'f', kind: 'jtac', camo: 'shards', vest: 0x4a5540, flag: 'nato', headset: 1, radio: 1 },
  crew: { sex: 'm', kind: 'crew', camo: 'coverall', headset: 1, safety: 1, flag: 'us' },
  crew_f: { sex: 'f', kind: 'crew', camo: 'coverall', headset: 1, safety: 1, flag: 'nato' },
  officer: { sex: 'm', kind: 'officer', camo: 'multi', cap: 0x6d6448, flag: 'us', skinTint: 0xe8c4a8 },
};

export class Character {
  constructor(type, o = {}) {
    const d = this.def = { ...OUTFIT[type], ...o }, src = data[d.sex]; this.type = type; this.src = src; this.t = Math.random() * 10; this.opt = {};
    const rig = this.rig = new Rig(src.meta); this.group = new THREE.Group(); this.group.add(rig.root); this.morph = [];
    this.face = { blink: 0, open: 0, smile: d.smile ?? 0.1, purse: 0, frown: d.brow ? 0.35 : 0.1 }; this.talking = 0; this.nextBlink = 1 + Math.random() * 3; this.look = V(0, 0, 0);
    this.build(); this.play(o.action || 'idle'); this.update(0);
  }
  skin(name, mat, cast = true) {
    const m = new THREE.SkinnedMesh(this.src.geo[name], mat); m.bind(this.rig.skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true;
    this.group.add(m); if (m.morphTargetInfluences) this.morph.push(m); return m;
  }
  // rigid parts are modelled in rest pose model space and hang on one bone
  part(bone, geo, mat) { const m = geo.isObject3D ? geo : new THREE.Mesh(geo, mat); const r = this.rig.rest[bone]; const w = new THREE.Group(); w.position.set(-r.x, -r.y, -r.z); w.add(m); this.rig.bone[bone].add(w); m.traverse((x) => { x.castShadow = true; x.receiveShadow = true; }); return m; }
  build() {
    const d = this.def, meta = this.src.meta, R = this.rig.rest, e = meta.eyes, eyeY = e.L.c[1], eyeZ = e.L.c[2], S0 = meta.skull;
    const skinMat = new THREE.MeshPhysicalMaterial({ map: this.src.skin, color: d.skinTint ?? 0xffffff, roughness: 0.56, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xc05540), envMapIntensity: 0.7 });
    const pilot = d.kind === 'pilot';
    if (d.kind !== 'cockpit') {
      this.head = this.skin('head', skinMat); this.skin('teethU', M('teeth', () => new THREE.MeshStandardMaterial({ color: 0xe6ddcc, roughness: 0.35 }))); this.skin('teethL', mats.teeth); this.skin('tongue', M('tongue', () => new THREE.MeshStandardMaterial({ color: 0xa8504a, roughness: 0.45 })));
      const eyeTex = canvasTex(256, 128, (g) => { g.fillStyle = '#e9e4dd'; g.fillRect(0, 0, 256, 128); const r = rng(5); g.strokeStyle = 'rgba(170,60,50,.22)'; for (let i = 0; i < 40; i++) { g.beginPath(); const x = r() * 256, y = r() * 128; g.moveTo(x, y); g.lineTo(x + r.range(-14, 14), y + r.range(-8, 8)); g.stroke(); } const col = d.eye || (d.sex === 'f' ? ['#3f6f8f', '#1d3b50'] : ['#6a5232', '#2f2114']); g.save(); g.translate(64, 64); g.scale(1, 1); const q = g.createRadialGradient(0, 0, 3, 0, 0, 17); q.addColorStop(0, col[0]); q.addColorStop(0.75, col[0]); q.addColorStop(1, col[1]); g.fillStyle = q; g.beginPath(); g.ellipse(0, 0, 16, 16, 0, 0, 7); g.fill(); for (let i = 0; i < 60; i++) { const a = r() * 6.28; g.strokeStyle = i % 2 ? 'rgba(255,230,190,.16)' : 'rgba(0,0,0,.2)'; g.beginPath(); g.moveTo(Math.cos(a) * 6, Math.sin(a) * 6); g.lineTo(Math.cos(a) * 15, Math.sin(a) * 15); g.stroke(); } g.fillStyle = '#060505'; g.beginPath(); g.arc(0, 0, 6.4, 0, 7); g.fill(); g.restore(); });
      const eyeMat = new THREE.MeshPhysicalMaterial({ map: eyeTex, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9 });
      this.eyes = ['L', 'R'].map((s) => { const g = new THREE.SphereGeometry(e[s].r, 28, 20); g.rotateY(0); const m = new THREE.Mesh(g, eyeMat); const p = new THREE.Group(); p.position.set(e[s].c[0] - R.head.x, e[s].c[1] - R.head.y, e[s].c[2] - R.head.z); p.add(m); this.rig.bone.head.add(p); return p; });
      const lash = new Kit().col(0x0c0908); for (const s of ['L', 'R']) { const m = s === 'L' ? 1 : -1, c = e[s].c, r = e[s].r * 1.02; lash.pipe([-0.62, -0.3, 0, 0.3, 0.62].map((a) => [c[0] + S(a) * r * 1.0, c[1] + r * (0.36 - a * a * 0.42), c[2] + Math.cos(a) * r * 0.99]), 0.0009, 12, 5); void m; } this.part('head', lash.build(), M('lash', () => new THREE.MeshStandardMaterial({ color: 0x14100d, roughness: 0.9 })));
    }
    this.skin(pilot || d.kind === 'cockpit' ? 'suit' : 'uniform', cloth(pilot || d.kind === 'cockpit' ? d.suit : d.camo, { dust: pilot ? 0.04 : d.dust }));
    this.skin('boots', leather(pilot || d.kind === 'crew' || d.kind === 'cockpit' ? 0x2a2522 : d.dust ? 0x8c7450 : 0x3a332a));
    if (d.kind === 'crew' || d.kind === 'officer') this.skin('hands', skinMat); else this.skin('gloves', pilot || d.kind === 'cockpit' ? M('glove', () => triMat({ color: 0x5c6349, nor: TEX.leather.nor, norScale: 9, norK: 0.7, rough: 0.8, side: THREE.DoubleSide })) : web(d.dust ? 0x7a6a4a : 0x2c2d28, false));
    if (d.hood && this.head) this.skin('hood', web(d.hood, false));
    const ch = R.chest, sp = R.spine, nk = R.neck, zF = 0.185, zB = -0.13, cy = (ch.y + nk.y) / 2, bodyZ = ch.z;
    const F = bodyZ + zF, B = bodyZ + zB;
    if (d.vest) {
      this.skin('vest', web(d.vest, false));
      const k = new Kit(); // plate, pouches, straps with buckles
      k.col(0.92, 0.92, 0.92).rbox(0.27, 0.29, 0.035, [0, cy - 0.055, F - 0.012], [-0.08, 0, 0], 0.012); for (let i = 0; i < 5; i++) k.col(0.78, 0.78, 0.76).box(0.255, 0.012, 0.006, [0, cy - 0.16 + i * 0.045, F + 0.009 - i * 0.0036], [-0.08, 0, 0]);
      for (let i = -1; i <= 1; i++) { k.col(1.02, 1, 0.96).rbox(0.078, 0.13, 0.046, [i * 0.084, sp.y + 0.045, F + 0.016], [0.02, i * 0.08, 0], 0.01).col(0.8, 0.8, 0.78).rbox(0.08, 0.05, 0.052, [i * 0.084, sp.y + 0.09, F + 0.017], [0.02, i * 0.08, 0], 0.01); k.col(0.25, 0.25, 0.25).box(0.018, 0.02, 0.006, [i * 0.084, sp.y + 0.062, F + 0.045]); }
      k.col(0.9, 0.9, 0.88).rbox(0.09, 0.12, 0.07, [0.20, sp.y + 0.05, bodyZ + 0.07], [0, 0.9, 0], 0.014).rbox(0.09, 0.14, 0.06, [-0.20, sp.y + 0.05, bodyZ + 0.07], [0, -0.9, 0], 0.014);
      k.col(0.7, 0.7, 0.68).rbox(0.06, 0.15, 0.04, [-0.115, cy + 0.02, F - 0.004], [-0.1, -0.35, 0], 0.01);
      k.col(1, 1, 0.97).rbox(0.3, 0.36, 0.15, [0, cy - 0.06, B - 0.075], [0.06, 0, 0], 0.035).rbox(0.24, 0.16, 0.07, [0, cy - 0.12, B - 0.17], [0.05, 0, 0], 0.025).col(0.8, 0.8, 0.78).rbox(0.31, 0.03, 0.155, [0, cy + 0.04, B - 0.077], [0.06, 0, 0], 0.01).box(0.02, 0.34, 0.16, [0.09, cy - 0.06, B - 0.077], [0.06, 0, 0]).box(0.02, 0.34, 0.16, [-0.09, cy - 0.06, B - 0.077], [0.06, 0, 0]);
      this.part('chest', k.build(), web(d.vest));
      const kn = (s) => { const c = R['shin' + s], q = new Kit().col(0.5, 0.5, 0.48); q.sph(0.062, [c.x, c.y + 0.01, c.z + 0.045], [0.95, 1.25, 0.62]).col(0.75, 0.75, 0.7).sph(0.07, [c.x, c.y + 0.005, c.z + 0.026], [0.95, 1.3, 0.6]); this.part('shin' + s, q.build(), plastic(d.vest, 0.75)); }; kn('L'); kn('R');
      const hz = new Kit().col(0.35, 0.35, 0.33).rbox(0.05, 0.17, 0.09, [R.thighR.x - 0.088, R.thighR.y - 0.16, R.thighR.z + 0.02], [0, 0, -0.06], 0.012); this.part('thighR', hz.build(), web(d.vest));
      if (d.radio) { const q = new Kit().col(0.4, 0.4, 0.38).rbox(0.065, 0.19, 0.04, [0.12, cy + 0.02, F + 0.002], [-0.1, 0.35, 0], 0.008).pipe([[0.14, cy + 0.11, F - 0.01], [0.165, cy + 0.25, F - 0.03], [0.17, cy + 0.46, F - 0.06]], 0.0035).pipe([[0.11, cy + 0.11, F], [0.10, nk.y - 0.01, F - 0.04], [0.07, nk.y + 0.06, nk.z + 0.06], [0.085, eyeY - 0.04, e.L.c[2] - 0.08]], 0.0035); this.part('chest', q.build(), plastic(0x3a3c36)); }
    }
    if (d.kind === 'soldier') {
      const hm = M('helm' + d.helm, () => triMat({ map: camo(d.helm), scale: 2.4, nor: TEX.fabric.nor, norScale: 9, norK: 0.35, rough: 0.85, dust: 0.1, side: THREE.DoubleSide })); this.skin('helmet', hm);
      const c = S0.c, r = S0.r, k = new Kit().col(0x22231f); k.rbox(0.036, 0.036, 0.016, [0, c[1] + r[1] * 0.62, c[2] + r[2] + 0.012], [-0.55, 0, 0]);
      for (const s of [1, -1]) k.rbox(0.008, 0.022, 0.10, [s * (r[0] + 0.030), c[1] + r[1] * 0.22, c[2] - 0.01], [0.1, 0, s * 0.18]); this.part('head', k.build(), plastic(0xffffff, 0.6));
      const st = new Kit().col(0x3a382c); for (const s of [1, -1]) st.pipe([[s * (r[0] + 0.012), c[1] + 0.0, c[2] + 0.02], [s * (r[0] + 0.004), eyeY - 0.07, c[2] + 0.028], [s * 0.035, R.jaw.y - 0.082, eyeZ - 0.012]], 0.0042); this.part('head', st.build(), web(0xffffff));
      if (d.goggles) this.part('head', this.goggles(c[1] + r[1] * 0.56, r), null);
      if (d.band) { for (const s of ['L', 'R']) this.limbBand('uarm' + s, 'farm' + s, 0.42, 0.071, 0.05, d.band); this.limbBand('shinR', 'footR', 0.32, 0.092, 0.05, d.band); }
    }
    if (d.kind === 'pilot') this.pilotGear(d);
    if (d.kind === 'cockpit') this.limbBand('thighL', 'shinL', 0.62, 0.105, 0.03, 0x33352c);
    if (d.headset) this.headset(S0, eyeY, eyeZ, d.kind === 'crew' ? 0x3f4a3a : 0x4c4a3d);
    if (d.shades) { const k = new Kit().col(0x141414); for (const s of [1, -1]) k.sph(0.0265, [s * 0.0325, eyeY - 0.002, eyeZ + 0.008], [1, 0.82, 0.52], [0, s * 0.28, 0]).pipe([[s * 0.058, eyeY + 0.006, eyeZ + 0.004], [s * 0.071, eyeY + 0.008, eyeZ - 0.03], [s * 0.073, eyeY + 0.004, eyeZ - 0.085]], 0.0022); k.pipe([[-0.012, eyeY + 0.004, eyeZ + 0.022], [0, eyeY + 0.007, eyeZ + 0.024], [0.012, eyeY + 0.004, eyeZ + 0.022]], 0.0022); this.part('head', k.build(), glass(0x181a1c, 1)); }
    if (d.kind === 'jtac') { // rolled scarf and a boonie style cap
      const c = nk, k = new Kit().col(1, 1, 1); for (let i = 0; i < 4; i++) k.add(new THREE.TorusGeometry(0.075 + i * 0.008, 0.021, 8, 28), [0, c.y + 0.058 - i * 0.021, c.z + 0.016 + i * 0.006], [Math.PI / 2 + 0.22 + i * 0.05, 0, i * 0.7], [1, 1.12, 1]); this.part('neck', k.build(), M('scarf', () => triMat({ map: camo('desert'), scale: 3, nor: TEX.fabric.nor, norScale: 9, norK: 1.2, rough: 0.95, vertexColors: true }))); this.cap(S0, d.vest);
    }
    if (d.cap) this.cap(S0, d.cap);
    if (d.kind === 'crew') { const k = new Kit().col(1, 1, 1); for (const s of [1, -1]) k.pipe([[s * 0.10, sp.y + 0.0, F - 0.03], [s * 0.105, cy, F - 0.0], [s * 0.11, nk.y + 0.0, bodyZ + 0.06], [s * 0.10, nk.y + 0.012, bodyZ - 0.04], [s * 0.10, cy, B + 0.005], [s * 0.10, sp.y, B + 0.03]], 0.0125, 40, 6); k.add(new THREE.TorusGeometry(0.155, 0.0125, 6, 40), [0, sp.y + 0.005, bodyZ + 0.02], [Math.PI / 2, 0, 0], [1.02, 0.96, 1]); this.part('chest', k.build(), M('hiviz', () => new THREE.MeshStandardMaterial({ color: 0xd8f000, emissive: 0x465000, roughness: 0.6 }))); }
    if (d.flag && d.kind !== 'pilot') { const f = decal(0.075, 0.047, flagTex(d.flag), { seg: 6, bend: 6 }); this.sleevePatch('L', f); }
    if (d.gun) { this.gun = new THREE.Mesh(rifleGeo(d.gun), M('gun', () => triMat({ vertexColors: true, nor: TEX.metal.nor, norScale: 4, norK: 0.25, rough: 0.5, metal: 0.45, wear: 0.15 }))); this.gun.castShadow = true; this.group.add(this.gun); }
    if (d.wands) for (const s of 'LR') { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.38, 12), new THREE.MeshStandardMaterial({ color: 0xff5520, emissive: 0xff4310, emissiveIntensity: 3 })); const m = V().copy(this.rig['palm' + s]).multiplyScalar(0.03), h = this.rig.rest['middle1' + s].clone().sub(this.rig.rest['hand' + s]); const ax = V().crossVectors(this.rig['palm' + s], h).normalize().multiplyScalar(s === 'L' ? -1 : 1); w.quaternion.setFromUnitVectors(UP, ax); w.position.copy(h).add(m).addScaledVector(ax, 0.16); this.rig.bone['hand' + s].add(w); }
  }
  sleevePatch(s, mesh, up = 0.40) { const a = this.rig.rest['uarm' + s], b = this.rig.rest['farm' + s], m = s === 'L' ? 1 : -1, d = V().copy(b).sub(a).normalize(), n = V(m, 0, 0.18).addScaledVector(d, -V(m, 0, 0.18).dot(d)).normalize(), p = a.clone().lerp(b, up).addScaledVector(n, 0.0735), x = V().crossVectors(d.clone().negate(), n); mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, d.clone().negate(), n)); mesh.position.copy(p); this.part('uarm' + s, mesh); mesh.castShadow = false; }
  limbBand(b, c, at, r, h, col) { const p = this.rig.rest[b].clone().lerp(this.rig.rest[c], at), g = new THREE.CylinderGeometry(r, r * 0.97, h, 24, 1, true); const m = new THREE.Mesh(g, M('band' + col, () => triMat({ color: col, nor: TEX.fabric.nor, norScale: 10, norK: 0.8, rough: 0.8, side: THREE.DoubleSide }))); m.position.copy(p); m.quaternion.setFromUnitVectors(UP, this.rig.rest[c].clone().sub(this.rig.rest[b]).normalize()); this.part(b, m); }
  goggles(y, r) { const c = this.src.meta.skull.c, g = new THREE.Group(), z = c[2] + r[2] * 0.86; const f = new Kit().col(0x23241f).rbox(0.155, 0.066, 0.05, [0, y, z + 0.018], [-0.42, 0, 0], 0.016); g.add(new THREE.Mesh(f.build(), plastic(0xffffff, 0.7))); const l = new Kit().rbox(0.138, 0.05, 0.03, [0, y + 0.0045, z + 0.0345], [-0.42, 0, 0], 0.013); g.add(new THREE.Mesh(l.build(), glass(0x20262b, 1))); const s = new THREE.Mesh(new THREE.TorusGeometry(1, 0.011, 8, 48), web(0x35352c, false)); s.scale.set(r[0] + 0.026, r[2] + 0.026, 1.4); s.rotation.x = Math.PI / 2 + 0.12; s.position.set(0, y - 0.022, c[2] - 0.002); g.add(s); return g; }
  headset(S0, y, z, col) { const c = S0.c, r = S0.r, k = new Kit().col(1, 1, 1); for (const s of [1, -1]) k.cyl(0.034, 0.038, 0.034, [s * (r[0] + 0.012), y - 0.012, c[2] - 0.008], [0, 0, s * Math.PI / 2], 24).col(0.6, 0.6, 0.6).cyl(0.026, 0.026, 0.01, [s * (r[0] + 0.033), y - 0.012, c[2] - 0.008], [0, 0, s * Math.PI / 2], 24).col(1, 1, 1); k.pipe(Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI; return [Math.cos(a) * (r[0] + 0.016), c[1] + S(a) * (r[1] + 0.014) - 0.004, c[2] - 0.008]; }), 0.0065, 40, 8); k.col(0.4, 0.4, 0.4).pipe([[r[0] + 0.02, y - 0.03, c[2] + 0.01], [r[0] + 0.006, y - 0.075, z - 0.015], [0.030, y - 0.082, z + 0.022]], 0.0024).sph(0.008, [0.024, y - 0.082, z + 0.026], [1.3, 1, 1]); this.part('head', k.build(), plastic(col, 0.6)); }
  cap(S0, col) { const c = S0.c, r = S0.r, k = new Kit().col(1, 1, 1), n = 18, seg = 40, pos = [], idx = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832, e = Math.PI / 2 - j / n * (Math.PI / 2 - 0.30), h = 0.012 + 0.012 * sstep(0.4, 1, S(e)); pos.push(c[0] + (r[0] + h) * Math.cos(e) * S(a), c[1] + (r[1] + h) * S(e), c[2] + (r[2] + h) * Math.cos(e) * Math.cos(a)); if (j < n && i < seg) { const q = j * (seg + 1) + i; idx.push(q, q + seg + 1, q + 1, q + 1, q + seg + 1, q + seg + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); k.add(g);
    const b = new THREE.CylinderGeometry(1, 1, 0.05, 32, 1, false, -1.15, 2.3); k.add(b, [0, c[1] + r[1] * 0.31, c[2] + r[2] * 0.62], [0.16, 0, 0], [0.074, 0.09, 0.105]).col(0.8, 0.8, 0.8).sph(0.007, [0, c[1] + r[1] + 0.022, c[2]]); this.part('head', k.build(), M('cap' + col, () => triMat({ color: col, nor: TEX.fabric.nor, norScale: 9, norK: 0.8, rough: 0.92, vertexColors: true, side: THREE.DoubleSide }))); }
  pilotGear(d) {
    const R = this.rig.rest, meta = this.src.meta, S0 = meta.skull, c = S0.c, r = S0.r, e = meta.eyes.L.c, ch = R.chest, sp = R.spine, nk = R.neck, F = ch.z + (d.sex === 'f' ? 0.165 : 0.158), B = ch.z - 0.115, cy = (ch.y + nk.y) / 2, k = new Kit();
    this.skin('vest', web(0x4d5341, false));
    for (const s of [1, -1]) { // life vest lobes, harness, buckles
      k.col(0.9, 0.92, 0.85).pipe([[s * 0.09, sp.y + 0.08, F + 0.004], [s * 0.115, cy - 0.02, F + 0.012], [s * 0.105, nk.y - 0.02, ch.z + 0.10], [s * 0.085, nk.y + 0.025, ch.z + 0.0], [s * 0.05, nk.y + 0.02, ch.z - 0.07]], 0.031, 40, 12);
      k.col(0.55, 0.55, 0.5).pipe([[s * 0.17, sp.y - 0.02, ch.z + 0.075], [s * 0.05, cy - 0.10, F + 0.043], [s * 0.045, cy + 0.03, F + 0.03]], 0.009, 30, 6).col(0.75, 0.75, 0.75).rbox(0.038, 0.032, 0.012, [s * 0.05, cy - 0.095, F + 0.054], [0, 0, s * 0.5], 0.004);
      k.col(0.85, 0.85, 0.8).rbox(0.09, 0.105, 0.045, [s * 0.075, sp.y + 0.03, F + 0.022], [0, s * 0.18, 0], 0.012).col(0.6, 0.6, 0.55).rbox(0.092, 0.03, 0.05, [s * 0.075, sp.y + 0.07, F + 0.023], [0, s * 0.18, 0], 0.008);
    }
    k.col(0.55, 0.55, 0.5).rbox(0.16, 0.022, 0.012, [0, cy - 0.10, F + 0.047], [0, 0, 0], 0.004).col(1.4, 1.1, 0.4).rbox(0.035, 0.028, 0.014, [0, cy - 0.10, F + 0.055], [0, 0, 0], 0.005);
    this.part('chest', k.build(), web(0x565d46));
    this.skin('pilothelmet', M('ph' + d.helmet, () => triMat({ color: d.helmet, nor: TEX.metal.nor, norScale: 2, norK: 0.12, rough: 0.34, side: THREE.DoubleSide, env: 1.1 })));
    // visor: a band of the helmet ellipsoid, swung up when open
    const vis = (() => { const pos = [], idx = [], nu = 36, nv = 12; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = lerp(-1.12, 1.12, i / nu), t = j / nv, el = lerp(0.62, -0.36 + 0.10 * Math.cos(a * 2.6), t), g = 0.036 + 0.010 * S(t * 3.14); pos.push((r[0] + g) * Math.cos(el) * S(a), (r[1] + g) * S(el), (r[2] + g + 0.012) * Math.cos(el) * Math.cos(a)); if (j < nv && i < nu) { const q = j * (nu + 1) + i; idx.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; })();
    const vm = new THREE.MeshPhysicalMaterial({ color: 0x15130f, roughness: 0.05, metalness: 0.75, clearcoat: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.93, envMapIntensity: 1.8 });
    this.visor = new THREE.Group(); this.visor.add(new THREE.Mesh(vis, vm)); const vp = new THREE.Group(); vp.position.set(...c); vp.add(this.visor); this.part('head', vp); this.visorDown = d.visor ?? 0;
    const h = new Kit().col(0.07, 0.07, 0.075); for (const s of [1, -1]) h.cyl(0.021, 0.024, 0.016, [s * (r[0] + 0.036), c[1] + 0.012, c[2] + 0.012], [0, 0, s * Math.PI / 2]).col(0.12, 0.12, 0.125).rbox(0.012, 0.03, 0.045, [s * (r[0] + 0.036), e[1] - 0.052, c[2] + 0.035], [0, 0, 0], 0.004).col(0.07, 0.07, 0.075);
    this.part('head', h.build(), plastic(0xffffff, 0.45));
    const fl = decal(0.06, 0.038, flagTex(d.flag), { seg: 8, bend: 4 }); fl.position.set(0, c[1] + r[1] * 0.80, c[2] + r[2] * 0.62 + 0.018); fl.rotation.x = -0.93; const fw = new THREE.Group(); fw.add(fl); this.part('head', fw); fl.position.z += 0.007; fl.position.y += 0.011;
    // oxygen mask with hose
    const my = e[1] - 0.060, mz = e[2] + 0.012, m = new Kit();
    m.col(0.42, 0.44, 0.42).loft([[mz - 0.035, 0, my + 0.004, 0.037, 0.050, 2.4], [mz + 0.004, 0, my + 0.002, 0.035, 0.047, 2.5], [mz + 0.026, 0, my - 0.002, 0.029, 0.037, 2.6], [mz + 0.040, 0, my - 0.006, 0.020, 0.024, 2.4]], 32);
    m.col(0.28, 0.29, 0.28).cyl(0.0175, 0.0175, 0.02, [0, my - 0.012, mz + 0.046], [Math.PI / 2, 0, 0], 24).cyl(0.012, 0.012, 0.014, [0.026, my + 0.004, mz + 0.030], [Math.PI / 2, 0, 0.6], 18).cyl(0.012, 0.012, 0.014, [-0.026, my + 0.004, mz + 0.030], [Math.PI / 2, 0, -0.6], 18);
    m.col(0.24, 0.25, 0.24).cyl(0.017, 0.017, 0.036, [0, my - 0.036, mz + 0.030], [0.35, 0, 0], 20);
    for (const s of [1, -1]) m.col(0.5, 0.5, 0.46).pipe([[s * 0.034, my + 0.014, mz + 0.004], [s * 0.066, my + 0.012, mz - 0.03], [s * (r[0] + 0.03), my + 0.012, c[2] + 0.04]], 0.0048, 16, 6);
    const hose = [[0, my - 0.05, mz + 0.028], [0.012, my - 0.115, mz + 0.042], [0.045, nk.y - 0.055, F + 0.035], [0.075, cy + 0.02, F + 0.050], [0.10, cy - 0.055, F + 0.045]];
    const cv = new THREE.CatmullRomCurve3(hose.map((q) => V(...q))); m.col(0.33, 0.35, 0.32); for (let i = 0; i <= 34; i++) { const q = cv.getPoint(i / 34), T = cv.getTangent(i / 34), a = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), T)); m.add(new THREE.TorusGeometry(0.0135, 0.0042, 6, 16), q.toArray(), [a.x, a.y, a.z]); } m.col(0.27, 0.29, 0.27).pipe(hose, 0.0135, 40, 12);
    this.mask = this.part('head', m.build(), M('mask', () => triMat({ vertexColors: true, color: 0xffffff, nor: TEX.leather.nor, norScale: 8, norK: 0.2, rough: 0.7 }))); this.mask.visible = !!d.mask;
    this.part('chest', new Kit().col(0.05, 0.05, 0.045).rbox(0.05, 0.05, 0.03, [0.10, cy - 0.06, F + 0.04], [0, 0.2, 0], 0.008).build(), plastic(0xffffff));
    const pf = decal(0.085, 0.053, flagTex(d.flag), { seg: 6, bend: 5 }); this.sleevePatch('L', pf, 0.34);
    const nt = decal(0.11, 0.032, canvasTex(256, 74, (g) => { g.fillStyle = '#1d1c18'; g.fillRect(0, 0, 256, 74); g.strokeStyle = '#a9905a'; g.lineWidth = 5; g.strokeRect(4, 4, 248, 66); g.fillStyle = '#d8c18a'; g.font = '700 34px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d.tag, 128, 39); })); nt.position.set(-0.115, cy + 0.028, F + 0.0455); nt.rotation.set(-0.18, -0.32, 0); const nw = new THREE.Group(); nw.add(nt); this.part('chest', nw);
    // G-suit: lacing and hose on the thighs
    for (const s of ['L', 'R']) { const a = R['thigh' + s], b = R['shin' + s], k2 = new Kit().col(0.8, 0.8, 0.75), o = s === 'L' ? 1 : -1; for (let i = 0; i < 9; i++) { const p = a.clone().lerp(b, 0.30 + i * 0.062); k2.box(0.036, 0.004, 0.006, [p.x + o * 0.092 * (1 - i * 0.022), p.y, p.z + 0.018], [0, o * 1.25, i % 2 ? 0.5 : -0.5]); } const mid = a.clone().lerp(b, 0.62); k2.rbox(0.10, 0.14, 0.03, [mid.x, mid.y, mid.z + 0.092], [-0.05, 0, 0], 0.01).col(0.6, 0.6, 0.55).rbox(0.102, 0.035, 0.034, [mid.x, mid.y + 0.05, mid.z + 0.094], [-0.05, 0, 0], 0.008); this.part('thigh' + s, k2.build(), web(0x5b624a)); }
  }
  play(name, o = {}) { if (this.action === name) return; this.prev = this.pose ? JSON.parse(JSON.stringify(this.flat(this.pose))) : null; this.blend = this.prev ? 0 : 1; this.action = name; if (o.t !== undefined) this.t = o.t; this.speed = o.speed ?? 1; return this; }
  flat(p) { const o = {}; for (const k of ['hip', 'hipR', 'spine', 'chest', 'neck', 'head', 'footL', 'footR']) o[k] = [...p[k]].slice(0, 5); for (const k of ['handL', 'handR']) o[k] = { p: p[k].p, q: p[k].q?.toArray(), curl: p[k].curl, thumb: p[k].thumb, rel: p[k].rel }; return o; }
  update(dt) {
    this.t += dt * (this.speed || 1); const p = P0(); ACTIONS[this.action](p, this.t, 1, this.opt);
    if (this.blend < 1) { // cross-fade from the last pose of the previous action
      this.blend = Math.min(1, this.blend + dt * 3); const k = sstep(0, 1, this.blend), a = this.prev;
      for (const n of ['hip', 'hipR', 'spine', 'chest', 'neck', 'head', 'footL', 'footR']) p[n] = p[n].map((v, i) => typeof v === 'number' && typeof a[n][i] === 'number' ? lerp(a[n][i], v, k) : v);
      for (const n of ['handL', 'handR']) if ((a[n].rel || '') === (p[n].rel || '')) { p[n].p = p[n].p.map((v, i) => lerp(a[n].p[i], v, k)); if (p[n].q && a[n].q) p[n].q = new THREE.Quaternion().fromArray(a[n].q).slerp(p[n].q, k); p[n].curl = lerp(a[n].curl ?? 0.35, p[n].curl ?? 0.35, k); p[n].thumb = lerp(a[n].thumb ?? 0.35, p[n].thumb ?? 0.35, k); }
    }
    this.pose = p; this.rig.apply(p);
    if (this.gun && p.gun) { const { g, d, up } = p.gun, c = this.rig.w.chest, r = V().crossVectors(up, d); const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, up, d)); if (p.gunRel === 'model') { this.gun.position.copy(g); this.gun.quaternion.copy(q); } else { this.gun.position.copy(g).sub(this.rig.rest.chest).applyQuaternion(c.q).add(c.p); this.gun.quaternion.copy(c.q).multiply(q); } this.gun.visible = true; } else if (this.gun) this.gun.visible = false;
    // face: blinking, eye darts, speech
    if ((this.nextBlink -= dt) < 0) { this.blinkT = 0; this.nextBlink = 1.5 + Math.random() * 4; }
    if (this.blinkT !== undefined) { this.blinkT += dt; this.face.blink = clamp(1.15 - Math.abs(this.blinkT / 0.075 - 1)); if (this.blinkT > 0.17) { this.blinkT = undefined; this.face.blink = 0; } }
    const sp = this.talking ? clamp(0.32 + 0.38 * S(this.t * 17) * S(this.t * 6.3) + 0.25 * S(this.t * 11.7)) * this.talking : 0; this.face.open = damp(this.face.open, sp * 0.75, 22, dt); this.face.purse = damp(this.face.purse, this.talking ? clamp(S(this.t * 5.1)) * 0.5 : 0, 14, dt);
    for (const m of this.morph) for (const [k, i] of Object.entries(m.morphTargetDictionary)) if (k in this.face) m.morphTargetInfluences[i] = this.face[k];
    if (this.rig.bone.jaw) this.rig.bone.jaw.quaternion.setFromAxisAngle(V(1, 0, 0), this.face.open * 0.05);
    if (this.eyes) { if (Math.random() < dt * 0.8) this.dart = [(Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.12]; const [x, y] = this.dart || [0, 0]; this.look.x = damp(this.look.x, x, 25, dt); this.look.y = damp(this.look.y, y, 25, dt); for (const o of this.eyes) o.rotation.set(this.look.y, this.look.x, 0); }
    if (this.visor) this.visor.rotation.x = damp(this.visor.rotation.x, this.visorDown ? 0 : -1.02, 6, dt || 1);
  }
}

// Low detail soldiers for the battlefield: one merged static geometry per
// animation frame, so hundreds can be drawn as instances.
export function bakeSoldier(type, frames) {
  const d = OUTFIT[type], src = data.m, rig = new Rig(src.meta), g = src.geo.lod, mesh = new THREE.SkinnedMesh(g); mesh.bind(rig.skeleton, new THREE.Matrix4());
  const pal = CAMO_AVG[d.camo], vest = new THREE.Color(d.vest), skin = new THREE.Color(d.hood || 0xa87a5c), boot = new THREE.Color(0x3a332a), tmp = V(), c = new THREE.Color();
  return frames.map(([act, t, weapon]) => {
    const p = P0(); ACTIONS[act](p, t, 1, {}); rig.apply(p); rig.root.updateMatrixWorld(true); rig.skeleton.update();
    const n = g.attributes.position.count, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), a = g.attributes.color, r = rng(7);
    for (let i = 0; i < n; i++) {
      mesh.getVertexPosition(i, tmp); tmp.toArray(pos, i * 3); const [cr, cg, cb] = [a.getX(i), a.getY(i), a.getZ(i)];
      if (cr > 0.5) c.set(r.pick(pal)); else if (cg > 0.8) c.copy(vest).multiplyScalar(r.range(0.85, 1.1)); else if (cg > 0.4) c.set(r.pick(pal)); else if (cb > 0.8) c.copy(skin); else if (cb > 0.35) c.set(0x3a372e); else c.copy(boot);
      c.toArray(col, i * 3);
    }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.setIndex(new THREE.BufferAttribute(new Uint16Array(g.index.array), 1)); o.computeVertexNormals();
    const list = [o.toNonIndexed()];
    if (p.gun) { const { g: at, d: dir, up } = p.gun, q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(up, dir), up, dir)), w = rig.w.chest, gp = at.clone(); if (p.gunRel !== 'model') { gp.sub(rig.rest.chest).applyQuaternion(w.q).add(w.p); q.premultiply(w.q); } const gg = (weapon ? launcherGeo() : rifleGeo(d.gun)).clone(); gg.applyMatrix4(new THREE.Matrix4().compose(gp, q, V(1, 1, 1))); list.push(gg); }
    return mergeGeometries(list);
  });
}
const CAMO_AVG = { multi: ['#8a7f5f', '#6b6a45', '#a5946f'], steppe: ['#878a68', '#5f6a48', '#74694a'], shards: ['#4d5a3c', '#2c3a4a', '#6f7f4f'], flora: ['#4f5a37', '#2f3a24', '#6d6a43'], olive: ['#5a5b3e', '#505237', '#65664a'] };
