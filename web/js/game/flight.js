// The aircraft: a point mass with lift, drag and thrust, rate-commanded
// controls, damage, and an autopilot that steers towards a direction. The same
// autopilot serves mouse aiming, the demo pilot and the ground-avoidance help.
import { THREE, V, clamp, damp, lerp } from '../gfx/common.js';

const G = 9.81, MASS = 14200, S = 47, RHO = 1.2, THRUST = 80000, D2R = Math.PI / 180;
const tq = new THREE.Quaternion(), tv = V(), tw = V(), ax = V(), ay = V(), az = V();

export class Plane {
  constructor(o) {
    this.pos = V(...o.pos); this.q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI - o.hdg); this.vel = V(0, 0, o.speed ?? 135).applyQuaternion(this.q);
    this.rate = V(); this.stick = { x: 0, y: 0, z: 0 }; this.throttle = 0.72; this.brake = 0; this.engines = [1, 1]; this.hp = 100; this.hyd = true; this.fuel = o.fuel ?? 0.8; this.g = 1; this.aoa = 0; this.buffet = 0; this.assist = o.assist; this.easy = o.easy || 0; this.stall = false; this.roll = this.pitch = this.hdg = 0; this.angles();
  }
  angles() { ax.set(1, 0, 0).applyQuaternion(this.q); ay.set(0, 1, 0).applyQuaternion(this.q); az.set(0, 0, 1).applyQuaternion(this.q); this.pitch = Math.asin(clamp(az.y, -1, 1)); this.hdg = Math.atan2(az.x, -az.z); this.roll = Math.atan2(ax.y, ay.y); this.speed = this.vel.length(); this.kts = this.speed * 1.944; this.vs = this.vel.y; }
  dir(o = V()) { return o.set(0, 0, 1).applyQuaternion(this.q); }
  // Stick deflection that turns the nose towards d (unit vector): wanted turn and
  // climb rates become a bank angle and body rates; small errors are integrated.
  steer(d, dt = 1 / 60, out = this.cmd ??= { x: 0, y: 0, z: 0 }) {
    const V0 = Math.max(60, this.speed), cp = Math.max(0.2, Math.cos(this.pitch)), eh = Math.atan2(d.x, -d.z) - this.hdg, dh = Math.atan2(Math.sin(eh), Math.cos(eh)) * cp, dp = Math.asin(clamp(d.y, -1, 1)) - this.pitch, m = Math.abs(dh), fine = Math.hypot(dh, dp) < 0.08, I = this.trim ??= { h: 0, p: 0 };
    if (fine) { I.h = clamp(I.h + dh * dt * 2.2, -0.05, 0.05); I.p = clamp(I.p + dp * dt * 2.2, -0.05, 0.05); } else { I.h *= 0.95; I.p *= 0.95; }
    const hd = clamp(dh * 1.9 + I.h, -0.6, 0.6), pd = clamp(dp * 2.3 + I.p, -0.3, 0.45), max = 1.3, bank = clamp(Math.atan(V0 * clamp(dh * 1.15 + I.h, -0.5, 0.5) / G), -max, max) * clamp((m - 0.012) / 0.07) * (1 - 0.85 * clamp(-dp * 5 - m * 1.5)), f = clamp(this.roll, -1.31, 1.31), sf = Math.sin(this.roll), cf = Math.cos(this.roll), auth = clamp(V0 / 105, 0.15, 1) * (this.hyd ? 1 : 0.62), ql = G / V0 * Math.sin(Math.abs(f)) * Math.min(3.8, Math.abs(Math.tan(f))), rl = G / V0 * Math.sin(f);
    const over = hd - G / V0 * Math.tan(f), q = pd * cf + (Math.sign(hd) === Math.sign(f) || m < 0.05 ? over * sf * 0.2 : 0) + (this.assist ? 0 : ql), r = over * cf * (m < 0.1 ? 1 : 0.3) - pd * sf + (this.assist ? 0 : rl);
    out.x = clamp((bank - this.roll) * 1.9 - this.rate.z * 0.22, -1, 1); out.y = clamp(q / (Math.min(0.62, 6.3 * G / V0) * auth * (q < 0 ? 0.55 : 1)), -0.8, 1); out.z = clamp(r / (0.22 * auth), -1, 1); return out;
  }
  step(dt, ground) {
    const s = this.stick, V0 = Math.max(20, this.vel.length()), vb = tv.copy(this.vel).applyQuaternion(tq.copy(this.q).invert()), al = Math.atan2(-vb.y, Math.max(1, vb.z)), be = Math.atan2(vb.x, Math.max(1, vb.z)), qS = 0.5 * RHO * V0 * V0 * S, hurt = 1 - clamp((55 - this.hp) / 110);
    const as = 17 * D2R, a1 = al + 0.052; let cl = 4.9 * a1; if (al > as) cl = 4.9 * (as + 0.052) * Math.max(0.45, 1 - (al - as) * 2.6); if (al < -0.2) cl = Math.max(cl, -0.8); this.stall = al > as || V0 < 58; this.buffet = damp(this.buffet, clamp((al - 12 * D2R) / (6 * D2R)), 5, dt);
    const cd = 0.034 + 0.052 * cl * cl + this.brake * 0.07 + (al > as ? 0.2 : 0), eng = (this.engines[0] + this.engines[1]) / 2, T = THRUST * this.throttle * eng * (this.fuel > 0 ? 1 : 0) * clamp(1.25 - V0 / 700);
    ax.set(1, 0, 0).applyQuaternion(this.q); az.set(0, 0, 1).applyQuaternion(this.q); const vh = tw.copy(this.vel).divideScalar(V0); ay.crossVectors(vh, ax).normalize(); const L = qS * cl;
    this.g = damp(this.g, L / (MASS * G), 12, dt); this.aoa = al / D2R;
    this.vel.addScaledVector(ay, L / MASS * dt).addScaledVector(vh, -qS * cd / MASS * dt).addScaledVector(az, T / MASS * dt).addScaledVector(ax, -qS * 0.9 * be / MASS * dt); this.vel.y -= G * dt;
    // controls: rates, with help in the assisted modes
    const auth = clamp(V0 / 105, 0.15, 1) * hurt * (this.hyd ? 1 : 0.62), roll = this.roll; let p = s.x * 2.35 * auth, q = s.y * Math.min(0.62, 6.3 * G / V0) * auth * (s.y < 0 ? 0.55 : 1), r = s.z * 0.22 * auth;
    if (this.assist) { const f = clamp(roll, -1.31, 1.31), tn = Math.min(3.8, Math.abs(Math.tan(f))); if (Math.abs(roll) < 1.75) { q += G / V0 * Math.sin(Math.abs(f)) * tn * 0.96; r += G / V0 * Math.sin(f) * 0.96; } if (Math.abs(s.x) < 0.06 && Math.abs(roll) < (this.easy ? 0.9 : 0.16)) p -= roll * (this.easy ? 0.9 : 0.7); if (al > 12 * D2R) q *= clamp((18 * D2R - al) / (6 * D2R)); }
    if (this.easy && ground !== undefined) { const h = this.pos.y - ground, sink = -this.vel.y, t = h / Math.max(1, sink); const need = clamp((sink / (G * 2.6) + 1.1 - t) * 1.2) + clamp((28 - h) / 40) * (this.easy > 1 ? 1 : 0.5); if (need > 0) { this.gcas = need; p = lerp(p, -roll * 3, clamp(need)); if (Math.abs(roll) < 1.3) q = lerp(q, 0.5, clamp(need)); } else this.gcas = 0; }
    if (al > as) q -= (al - as) * 2.2; r += -be * 1.6; const e = this.engines[1] - this.engines[0]; r += e * -0.035 * this.throttle; p += e * 0.05;
    this.rate.set(damp(this.rate.x, -q, 7, dt), damp(this.rate.y, -r, 5, dt), damp(this.rate.z, p, 6, dt)); const w = this.rate.length() * dt; if (w > 1e-7) { tq.setFromAxisAngle(tv.copy(this.rate).normalize(), w); this.q.multiply(tq).normalize(); }
    this.pos.addScaledVector(this.vel, dt); this.fuel = Math.max(0, this.fuel - dt * (0.00012 + this.throttle * 0.00042) * (this.leak ? 3 : 1)); this.angles();
  }
}
