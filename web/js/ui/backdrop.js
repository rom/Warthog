// The living menu: the squadron's apron at sunset, and the hangar viewer.
import { THREE, V, clamp, damp, lerp } from '../gfx/common.js';
import { World } from '../gfx/world.js';
import { Character } from '../gfx/human.js';
import { A10 } from '../gfx/a10.js';
import { vehicle, setDust } from '../gfx/vehicles.js';
import { Film, PILOT } from '../game/film.js';
import { Plane } from '../game/flight.js';
import { settings } from '../core/settings.js';

const X = 40, Z = 330, Y = 6.1, // on the concrete
  PI = Math.PI;
export const CAMOS = { t72: 'tankGreen', t55: 'tankSand', bmp: 'tankGreen', bmd: 'tankGreen', btr: 'tankThree', zsu: 'tankGreen', sam: 'tankGreen', truck: 'tankGreen', tanker: 'tankGreen', grad: 'tankGreen', scud: 'tankSand', mi8: 'tankGreen', ka52: 'tankGreen', il76: 'tankGreen', m1: 'tankSand', bradley: 'tankNato' };
export class Backdrop {
  constructor(app) { this.app = app; this.stage = app.stage; this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(38, 1, 0.2, 60000); this.t = 0; this.shot = 0; this.st = 0; this.cast = []; this.yaw = 0.7; this.pitch = 0.16; this.dist = 1; }
  async build(step) {
    const Q = this.stage.Q; this.world = new World(this.stage.renderer, this.scene, { theater: 'suwalki', seed: 4, sky: 'sunset', airfield: true, keep: [], q: { ...Q, trees: Math.min(Q.trees, 50000), terrain: Math.min(Q.terrain, 257) } }); setDust(this.world.T.dust); await this.world.build(async (p) => { step(p); await new Promise((r) => setTimeout(r)); }); this.setCountry(settings.country);
    const t = this.put(vehicle('tanker', 'tankNato'), X - 15, Z - 13, 1.2); void t; this.put(vehicle('jeep', 'tankNato'), X + 13, Z - 12, -0.6); const j = new A10('nato', { gear: true, rpm: 0.0 }); this.wing = this.put(j.group, X + 27, Z + 9, 0.35);
  }
  put(o, x, z, yaw, y = Y) { o.position.set(x, y, z); o.rotation.y = yaw; this.scene.add(o); return o; }
  setCountry(c) { if (this.country === c) return; this.country = c; for (const q of this.cast) this.scene.remove(q.group); this.cast = []; if (this.jet) this.scene.remove(this.jet.group); this.jet = new A10(c, { gear: true, rpm: 0.06 }); this.put(this.jet.group, X, Z, 0.35);
    const P = (type, action, x, z, yaw, o = {}) => { const q = new Character(type, { action, ...o }); this.put(q.group, X + x, Z + z, yaw); this.cast.push(q); return q; }; this.pilot = P(PILOT[c], 'helmet', 5.2, 9.4, 0.5); this.chief = P('crew', 'talk', 6.5, 10.1, -1.25); P('crew_f', 'work', 1.7, 6.9, PI + 0.6); P('crew', 'crouch', -2.6, 4.0, 1.2); P('officer', 'arms', 9.4, 8.2, -0.9); this.chief.talking = 0.8; this.pilot.opt = { look: 0.4 }; }
  // the hangar shows one thing at a time
  show(kind, id) { this.item && this.scene.remove(this.item.group); this.item = null; const on = !!kind; if (this.jet) this.jet.group.visible = !on; this.wing.visible = !on; for (const q of this.cast) q.group.visible = !on; this.mode = on ? 'hangar' : 'menu'; if (!on) return; let o; if (kind === 'a10') { const j = new A10(this.country, { gear: true, rpm: 0.05 }); o = { group: j.group, r: 11.5, h: 2, update: (dt) => j.update(dt) }; } else if (kind === 'person') { const acts = { pilot: ['helmet', 'thumbs', 'salute'], jtac: ['radio', 'talk'], crew: ['marshal', 'talk', 'work'], soldi: ['guard', 'aim', 'kneel', 'march'], offic: ['arms', 'talk', 'salute'] }[id.slice(0, 5)] || ['radio', 'talk', 'wave'], c = new Character(id, { action: acts[0], wands: id === 'crew' }); let k = 0, t = 0; o = { group: c.group, r: 1.45, h: 1.12, update: (dt) => { t += dt; if (t > 4.5) { t = 0; c.play(acts[++k % acts.length]); } c.talking = acts[k % acts.length] === 'talk' ? 0.8 : 0; c.update(dt); } }; } else { const v = vehicle(id, CAMOS[id] || 'tankGreen'), i = v.userData.info; o = { group: v, r: i.r * 1.35, h: i.h * 0.5, update: (dt) => { if (v.rotor) v.rotor.rotation.y += dt * 9; if (v.turret) v.turret.rotation.y = Math.sin(this.t * 0.4) * 0.6; } }; } this.item = o; this.put(o.group, X, Z, 0.35); this.dist = 1; }
  drag(dx, dy) { this.yaw -= dx * 0.006; this.pitch = clamp(this.pitch + dy * 0.004, 0.02, 1.2); this.held = 2.5; }
  zoom(k) { this.dist = clamp(this.dist * k, 0.42, 1.9); }
  update(dt) {
    this.t += dt; const c = this.cam, asp = innerWidth / innerHeight, wide = asp > 1.05; if (this.film?.on) { this.film.update(dt); this.world.focus(this.film.cam.position, this.film.cam.getWorldDirection(V())); this.draw(this.film.cam, dt); return; } this.jet?.update(dt); for (const q of this.cast) if (q.group.visible) q.update(dt);
    let p, q, f; if (this.mode === 'hangar' && this.item) { const o = this.item; o.update(dt); this.held = (this.held || 0) - dt; if (this.held < 0) this.yaw += dt * 0.16; const k = 21, r = o.r / Math.tan(k * PI / 360) * 1.12 * this.dist * (wide ? 1 : 1.55); f = k; q = [X, Y + o.h, Z]; p = [X + Math.sin(this.yaw + 0.35) * Math.cos(this.pitch) * r, Y + o.h + Math.sin(this.pitch) * r, Z + Math.cos(this.yaw + 0.35) * Math.cos(this.pitch) * r]; }
    else { this.st += dt; const D = 15; if (this.st > D) { this.st = 0; this.shot++; this.stage.fade = 1; } if (this.st > D - 0.5) this.stage.fadeTo = 1; else this.stage.fadeTo = 0; const k = this.st / D, s = this.shot % 4, L = (a, b) => a.map((v, i) => lerp(v, b[i], k)), w = (v) => [X + v[0], Y + v[1], Z + v[2]];
      if (s === 0) { p = w(L([14.5, 1.5, 17.5], [11, 1.9, 20.5])); q = w([1.6, 1.9, 4.5]); f = 38; } else if (s === 1) { p = w(L([7.6, 1.62, 12.9], [6.6, 1.66, 12.6])); q = w([5.9, 1.52, 9.7]); f = 34; } else if (s === 2) { p = w(L([5.9, 1.0, 12.6], [2.2, 1.2, 13.6])); q = w([2.2, 1.75, 6.6]); f = 38; } else { p = w(L([-15, 4.2, 15], [-19, 3.1, 8])); q = w([0, 2, 0]); f = 40; } }
    c.fov = wide ? f : f * 1.35; c.aspect = asp; c.position.set(...p); c.up.set(0, 1, 0); c.lookAt(...q); if (wide) c.setViewOffset(innerWidth, innerHeight, -innerWidth * (this.mode === 'hangar' ? 0.15 : 0.17), 0, innerWidth, innerHeight); else c.setViewOffset(innerWidth, innerHeight, 0, innerHeight * (this.mode === 'hangar' ? 0.2 : 0.18), innerWidth, innerHeight); c.updateProjectionMatrix(); c.updateMatrixWorld(true); this.world.focus(c.position, c.getWorldDirection(V())); this.draw(c, dt);
  }
  draw(c, dt) { const u = this.stage.u; u.uFilm.value = 0.6; u.uExp.value = 1.55; this.stage.render(this.scene, c, null, null, dt); }
  // the opening film plays on the same apron
  async intro() {
    const app = this.app, plane = new Plane({ pos: [X, 420, Z], hdg: 0.6, speed: 130 }), F = this.film = new Film({ scene: this.scene, world: this.world, stage: this.stage, app, cam: this.cam, plane, o: { country: this.country }, m: { start: [0, 0, 0, 0] } }), w = (x, y, z) => [X + x, Y + y, Z + z], L = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), P = this.pilot, C = this.chief, tick = (t, dt) => { this.jet.update(dt); for (const q of this.cast) q.update(dt); }; this.show(null);
    await F.run([{ d: 6.5, title: ['Warthog', 'Warthog'], cap: app.tr('intro.1'), up: tick, cam: (t, k) => [...L(w(26, 1.2, 30), w(19, 2.2, 24), k), ...w(0, 2.2, 0), 32] }, { d: 5.5, cap: app.tr('intro.2'), up: tick, cam: (t, k) => [...L(w(3.4, 1.15, 12.2), w(4.4, 1.5, 11.2), k), ...w(2.3, 1.75, 6.6), 34] }, { d: 5, cap: app.tr('intro.3'), who: C, up: tick, cam: (t, k) => [...L(w(5.0, 1.62, 11.6), w(5.15, 1.62, 11.35), k), ...w(6.45, 1.58, 10.1), 30, 0.5] }, { d: 4.6, cap: app.tr('intro.4'), who: P, start: () => { C.talking = 0; P.play('thumbs'); }, up: tick, cam: (t, k) => [...L(w(6.7, 1.6, 11.1), w(6.4, 1.6, 10.9), k), ...w(5.2, 1.56, 9.4), 30, 0.5] }, F.flyby(X - 60, Z - 200, 1.2, 6.5, { sp: 88, roll: 0.9 }), F.pilotShot(5, { visorAt: 1.6 })]); P.play('helmet'); P.talking = 0; C.talking = 0.8; this.film = null; this.stage.cut(1); this.st = 0; this.shot = 0; }
  dispose() { this.show(null); this.film?.dispose(); this.world?.dispose(); this.disposed = true; }
}
void damp;
