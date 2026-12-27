// Fire, smoke, dust, tracers and craters. One instanced draw call holds all
// particles; the shader erodes a noise texture as a puff ages and maps heat to
// black-body colours, so one system covers flashes, fireballs and long plumes.
import { THREE, V, noise2, clamp, canvasTex } from './common.js';

const NOISE = () => { const N = 256, d = new Uint8Array(N * N * 4), n1 = noise2(11), n2 = noise2(23); const t = (n, x, y, s) => { const u = x / N * s, v = y / N * s, a = x / N, b = y / N, f = (p, q) => n.fbm(p, q, 5); return (f(u, v) * (1 - a) + f(u - s, v) * a) * (1 - b) + (f(u, v - s) * (1 - a) + f(u - s, v - s) * a) * b; }; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, a = clamp((t(n1, x, y, 5) - 0.24) * 1.9), b = clamp((t(n2, x, y, 9) - 0.24) * 1.9); d[i] = a * 255; d[i + 1] = b * 255; d[i + 2] = (1 - Math.abs(a * 2 - 1)) * 255; d[i + 3] = 255; } const tx = new THREE.DataTexture(d, N, N); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.needsUpdate = true; return tx; };
let noiseTex;
const crater = () => canvasTex(256, 256, (g) => { const n = noise2(4); const im = g.createImageData(256, 256); for (let i = 0; i < 65536; i++) { const x = (i % 256 - 128) / 128, y = ((i / 256 | 0) - 128) / 128, r = Math.hypot(x, y), a = Math.atan2(y, x), e = r * (1.05 + 0.35 * (n(a * 3 + 20, 3) - 0.5)) + (n(x * 9 + 40, y * 9 + 40) - 0.5) * 0.25; const k = clamp((1 - e) * 2.2), c = 16 + 34 * clamp(e * 1.4 - 0.35) + 14 * n(x * 20 + 60, y * 20 + 60); im.data[i * 4] = c * 1.05; im.data[i * 4 + 1] = c * 0.92; im.data[i * 4 + 2] = c * 0.78; im.data[i * 4 + 3] = 235 * k * k * (3 - 2 * k); } g.putImageData(im, 0, 0); });

export class Effects {
  constructor(scene, o) {
    this.max = o.particles; this.scene = scene; this.p = []; this.emitters = []; this.wind = V(2.2, 0, 0.8); this.o = o; this.groundY = o.groundY;
    const q = new THREE.PlaneGeometry(2, 2), g = this.g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    const at = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.a = { pos: at('iPos', 4), col: at('iCol', 4), prm: at('iPrm', 4) }; // xyz size | rgb alpha | rot, erosion, heat, seed
    noiseTex ??= NOISE();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tN: { value: noiseTex }, uSun: { value: V(0, 1, 0) }, uSunC: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.4, 0.45, 0.5) }, uFog: { value: new THREE.Color() }, uDen: { value: 0.0001 } },
      vertexShader: `attribute vec4 iPos, iCol, iPrm; varying vec2 vU, vR; varying vec4 vC; varying vec3 vP; varying float vD;
void main(){ float c=cos(iPrm.x), s=sin(iPrm.x); vR=vec2(c,s); vec2 q=mat2(c,s,-s,c)*position.xy; vec4 mv=viewMatrix*vec4(iPos.xyz,1.); vD=-mv.z; mv.xy+=q*iPos.w; mv.z+=min(iPos.w*.5,2.); vU=position.xy; vC=iCol; vP=iPrm.yzw; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D tN; uniform vec3 uSun,uSunC,uAmb,uFog; uniform float uDen; varying vec2 vU, vR; varying vec4 vC; varying vec3 vP; varying float vD;
vec3 bb(float t){ return vec3(smoothstep(.04,.5,t), pow(smoothstep(.12,1.05,t),1.5)*.62, pow(smoothstep(.4,1.2,t),2.)*.42)*(.6+t*t*4.); }
void main(){ float r=length(vU); if(r>1.) discard; vec2 u=vU*.27+vP.z*vec2(7.3,3.9); vec4 n=texture2D(tN,u); vec4 m=texture2D(tN,u*2.3+n.xy*.09); float d=n.x*.62+m.y*.38; float body=1.-smoothstep(.25,1.,r+(.5-d)*.75);
 float a=body*smoothstep(vP.x*.95,vP.x*.95+.32,d+.22*(1.-r)); a*=vC.a*smoothstep(1.5,9.,vD); if(a<.004) discard;
 vec2 g=mat2(vR.x,vR.y,-vR.y,vR.x)*(vU+vec2(m.x-.5,m.y-.5)*.9); vec3 N=normalize(vec3(g,sqrt(max(.05,1.-dot(g,g))))); float l=clamp(dot(N,uSun)*.5+.5,0.,1.); l=l*l*(.55+.6*d);
 vec3 c=vC.rgb*(uAmb*(.55+.45*d)+uSunC*l); float h=vP.y*clamp(smoothstep(.22,.85,m.x*.55+n.y*.45)*1.1+.12*(1.-r),0.,1.15); vec3 e=bb(h)*step(.001,vP.y)*1.5;
 float f=1.-exp(-uDen*uDen*vD*vD); c=mix(c,uFog,f); float op=mix(1.,.38,clamp(vP.y*1.2,0.,1.)); gl_FragColor=vec4(c*a*op+e*a*(1.-f*.7),a*op); }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; scene.add(this.mesh);
    // tracers: stretched glowing capsules
    this.tMax = 500; const tg = new THREE.CylinderGeometry(0.5, 0.18, 1, 5, 1, true); tg.rotateX(Math.PI / 2); this.tr = new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), this.tMax); this.tr.frustumCulled = false; this.tr.count = 0; this.tr.renderOrder = 9; this.tr.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.tMax * 3), 3); scene.add(this.tr);
    // craters
    this.cMax = o.decals || 220; const cg = new THREE.PlaneGeometry(2, 2); cg.rotateX(-Math.PI / 2); this.cr = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ map: crater(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), this.cMax); this.cr.frustumCulled = false; this.cr.count = 0; this.cr.receiveShadow = true; this.cr.renderOrder = 2; scene.add(this.cr); this.cn = 0;
    // a few real lights for flashes
    this.lights = Array.from({ length: o.lights ?? 3 }, () => { const l = new THREE.PointLight(0xffa050, 0, 400, 1.6); scene.add(l); return l; });
    this.shake = 0; this._o = new THREE.Object3D(); this._c = new THREE.Color();
  }
  light(sky) { const u = this.mat.uniforms; u.uSunC.value.copy(sky.sunColor).multiplyScalar(sky.sunK * 0.34); u.uAmb.value.copy(sky.ambient).multiplyScalar(1.0); u.uFog.value.copy(sky.fog); u.uDen.value = sky.density; this.sunDir = sky.sunDir; }
  // o: v, size, grow, life, col, alpha, heat, cool, drag, rise, grav
  add(x, y, z, o) { if (this.p.length >= this.max) { let k = 0, m = -1; for (let i = 0; i < 24; i++) { const j = Math.random() * this.p.length | 0; if (this.p[j].t / this.p[j].life > m) { m = this.p[j].t / this.p[j].life; k = j; } } this.p[k] = this.p[this.p.length - 1]; this.p.pop(); } this.p.push({ x, y, z, vx: o.v?.[0] || 0, vy: o.v?.[1] || 0, vz: o.v?.[2] || 0, s: o.size || 1, g: o.grow || 0, life: o.life || 1, t: 0, c: o.col || [0.2, 0.2, 0.2], a: o.alpha ?? 1, h: o.heat || 0, cool: o.cool ?? 1.5, d: o.drag ?? 0.6, r: o.rise || 0, gr: o.grav || 0, rot: Math.random() * 6.28, w: (Math.random() - 0.5) * (o.spin ?? 0.7), n: Math.random(), wd: o.wind ?? 1 }); }
  flash(x, y, z, k, col = 0xffb060) { const l = this.lights.reduce((a, b) => (a.intensity < b.intensity ? a : b), this.lights[0]); if (!l) return; l.position.set(x, y + 3, z); l.color.set(col); l.intensity = k; }
  burst(x, y, z, n, f) { for (let i = 0; i < n * (this.o.k ?? 1); i++) f(i); void x; void y; void z; }
  // k: size of the blast, 1 = a 500 lb bomb
  explosion(x, y, z, k = 1, kind = 'dirt') {
    const R = Math.random, S = (a) => (R() - 0.5) * 2 * a, q = this.o.k ?? 1, dirt = this.dirt || [0.30, 0.25, 0.19];
    for (let i = 0; i < 14 * q; i++) this.add(x + S(2 * k), y + R() * 3 * k, z + S(2 * k), { v: [S(15 * k), R() * 17 * k, S(15 * k)], size: (2.2 + R() * 2) * k, grow: 7 * k, life: 0.9 + R() * 0.9, col: [0.09, 0.08, 0.07], heat: 1.15, cool: 1.5, drag: 2.6, rise: 5 });
    for (let i = 0; i < 12 * q; i++) this.add(x + S(3 * k), y + R() * 4 * k, z + S(3 * k), { v: [S(9 * k), 4 + R() * 15 * k, S(9 * k)], size: 3 * k, grow: 3.4 * k, life: 4 + R() * 5, col: kind === 'fuel' ? [0.05, 0.047, 0.045] : [0.16, 0.145, 0.13], alpha: 0.85, heat: 0.65, cool: 5, drag: 1.4, rise: 3.2 });
    if (kind !== 'air') { for (let i = 0; i < 16 * q; i++) { const a = R() * 6.28, u = R(); this.add(x, y + 0.5, z, { v: [Math.cos(a) * 16 * k * u, (14 + R() * 26) * k * (1.15 - u), Math.sin(a) * 16 * k * u], size: 1.2 * k, grow: 2.6 * k, life: 1.8 + R() * 1.8, col: dirt, alpha: 0.95, drag: 0.9, grav: 12 }); } for (let i = 0; i < 14 * q; i++) { const a = i / 14 * 6.28 / q; this.add(x, y + 1, z, { v: [Math.cos(a) * 30 * k, 1.5, Math.sin(a) * 30 * k], size: 2.2 * k, grow: 5 * k, life: 2.4 + R() * 1.6, col: dirt.map((c) => c * 1.25), alpha: 0.5, drag: 2.3, rise: 0.5 }); } this.crater(x, z, 5.5 * k); }
    this.sparks(x, y + 1, z, 16 * k, 42 * k); this.flash(x, y + 4 * k, z, 9000 * k * k + 2500);
  }
  sparks(x, y, z, n, v) { for (let i = 0; i < n * (this.o.k ?? 1); i++) { const a = Math.random() * 6.28, e = Math.random() * 1.4, s = v * (0.3 + Math.random() * 0.7); this.shard({ x, y, z, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s, vz: Math.sin(a) * Math.cos(e) * s, life: 0.5 + Math.random() * 1.1, len: 0.05, w: 0.14, col: [5, 2.2, 0.6], grav: 22 }); } }
  shard(o) { if (!this.sh) this.sh = []; if (this.sh.length < 260) this.sh.push({ t: 0, ...o }); }
  bulletHit(x, y, z, metal) { const R = Math.random, d = this.dirt || [0.3, 0.25, 0.19]; if (metal) { this.add(x, y, z, { size: 0.7, grow: 6, life: 0.14, heat: 1.3, cool: 0.2, col: [0.4, 0.4, 0.4] }); this.sparks(x, y, z, 3, 24); this.add(x, y, z, { v: [0, 3, 0], size: 0.6, grow: 2, life: 0.8, col: [0.35, 0.34, 0.32], alpha: 0.5 }); } else { this.add(x, y, z, { v: [(R() - 0.5) * 3, 10 + R() * 8, (R() - 0.5) * 3], size: 0.7, grow: 2.6, life: 0.8 + R() * 0.6, col: d, alpha: 0.9, drag: 1.7, grav: 8 }); this.add(x, y + 0.4, z, { v: [(R() - 0.5) * 4, 1.6, (R() - 0.5) * 4], size: 1.2, grow: 2.6, life: 1.5 + R() * 1.4, col: d.map((c) => c * 1.3), alpha: 0.42, drag: 1.2, rise: 0.5 }); if (R() < 0.35) this.add(x, y + 0.3, z, { size: 0.5, grow: 5, life: 0.1, heat: 1.1, cool: 0.15 }); } }
  smokeRing(x, y, z, r, col) { for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28; this.add(x + Math.cos(a) * r, y, z + Math.sin(a) * r, { v: [Math.cos(a) * 4, 0.6, Math.sin(a) * 4], size: 1.6, grow: 1.6, life: 2, col, alpha: 0.32 }); } }
  // continuous source: burning wreck, oil fire, marker smoke, missile trail
  emit(o) { const e = { t: 0, rate: 8, on: true, life: Infinity, ...o }; this.emitters.push(e); return e; }
  wreck(x, y, z, k = 1, life = 200) { return this.emit({ x, y, z, life, rate: 5, k, f: (e) => { const R = Math.random, a = Math.min(1, (e.life - e.t) / 40); this.add(e.x + (R() - 0.5) * 2 * k, e.y + 1, e.z + (R() - 0.5) * 2.4 * k, { v: [0, 4, 0], size: 0.9 * k, grow: 1.5 * k, life: 0.8, heat: 0.95 * a, cool: 0.9, col: [0.1, 0.09, 0.08], rise: 2 }); if (e.n++ % 2) this.add(e.x, e.y + 2.5 * k, e.z, { v: [(R() - 0.5) * 1.5, 5 + R() * 2, (R() - 0.5) * 1.5], size: 1.8 * k, grow: 1.6 * k, life: 9 + R() * 5, col: [0.045, 0.042, 0.04], alpha: 0.72 * a, drag: 0.12, rise: 0.25 }); } }); }
  crater(x, z, s) { const i = this.cn++ % this.cMax, o = this._o, y = this.groundY(x, z), e = 3, n = V(this.groundY(x - e, z) - this.groundY(x + e, z), 2 * e, this.groundY(x, z - e) - this.groundY(x, z + e)).normalize(); o.position.set(x, y + 0.12, z); o.quaternion.setFromUnitVectors(V(0, 1, 0), n); o.rotateY(Math.random() * 6.28); o.scale.set(s, 1, s); o.updateMatrix(); this.cr.setMatrixAt(i, o.matrix); this.cr.count = Math.min(this.cn, this.cMax); this.cr.instanceMatrix.needsUpdate = true; }
  update(dt, cam, tracers) {
    for (let i = this.emitters.length - 1; i >= 0; i--) { const e = this.emitters[i]; e.t += dt; if (!e.on || e.t > e.life) { this.emitters.splice(i, 1); continue; } const d = Math.hypot(e.x - cam.position.x, e.z - cam.position.z); e.acc = (e.acc || 0) + dt * e.rate * (d > 5000 ? 0.35 : d > 2500 ? 0.6 : 1) * (this.o.k ?? 1); e.n ??= 0; while (e.acc > 1) { e.acc--; e.f(e); } }
    const w = this.wind; for (let i = this.p.length - 1; i >= 0; i--) { const p = this.p[i]; p.t += dt; if (p.t > p.life) { this.p[i] = this.p[this.p.length - 1]; this.p.pop(); continue; } const k = Math.exp(-p.d * dt); p.vx = p.vx * k + w.x * p.wd * (1 - k); p.vz = p.vz * k + w.z * p.wd * (1 - k); p.vy = p.vy * k + (p.r - p.gr) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s += p.g * dt * (1 - 0.5 * p.t / p.life); p.rot += p.w * dt; }
    const f = cam.getWorldDirection(this._f ??= V()), c = cam.position; for (const p of this.p) p.k = (p.x - c.x) * f.x + (p.y - c.y) * f.y + (p.z - c.z) * f.z; this.p.sort((a, b) => b.k - a.k);
    let n = 0; const { pos, col, prm } = this.a; for (const p of this.p) { if (p.k < 0.5) continue; const u = p.t / p.life; pos.setXYZW(n, p.x, p.y, p.z, p.s); col.setXYZW(n, p.c[0], p.c[1], p.c[2], p.a * Math.min(1, p.t * 12) * (1 - u * u)); prm.setXYZW(n, p.rot, u, p.h * Math.max(0, 1 - p.t / p.cool), p.n); n++; } this.g.instanceCount = n; for (const a of [pos, col, prm]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    if (this.sunDir) this.mat.uniforms.uSun.value.copy(this.sunDir).transformDirection(cam.matrixWorldInverse);
    // tracers and sparks
    let m = 0; const o = this._o, put = (x, y, z, vx, vy, vz, len, wd, cl) => { if (m >= this.tMax) return; const s = Math.hypot(vx, vy, vz) || 1, dist = Math.hypot(x - c.x, y - c.y, z - c.z); o.position.set(x, y, z); o.lookAt(x + vx, y + vy, z + vz); o.scale.set(wd + dist * 0.0011, wd + dist * 0.0011, Math.max(0.3, s * len)); o.updateMatrix(); this.tr.setMatrixAt(m, o.matrix); this._c.setRGB(...cl); this.tr.setColorAt(m, this._c); m++; };
    for (const t of tracers || []) if (t.tracer) put(t.x, t.y, t.z, t.vx, t.vy, t.vz, 0.022, 0.1, t.col);
    if (this.sh) for (let i = this.sh.length - 1; i >= 0; i--) { const s = this.sh[i]; s.t += dt; if (s.t > s.life) { this.sh.splice(i, 1); continue; } s.vy -= s.grav * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const k = 1 - s.t / s.life; put(s.x, s.y, s.z, s.vx, s.vy, s.vz, s.len, s.w * k, s.col.map((v) => v * k)); }
    this.tr.count = m; this.tr.instanceMatrix.needsUpdate = true; this.tr.instanceColor.needsUpdate = true;
    for (const l of this.lights) l.intensity = l.intensity < 5 ? 0 : l.intensity * Math.exp(-dt * 9);
  }
  dispose() { for (const m of [this.mesh, this.tr, this.cr]) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } for (const l of this.lights) this.scene.remove(l); }
}
