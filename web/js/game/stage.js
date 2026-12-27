// The picture: renderer, quality presets, adaptive resolution and the final
// colour pass (tone mapping, night vision, damage, g-forces, film look).
import { THREE, damp } from '../gfx/common.js';
import { EffectComposer } from '../vendor/three/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/postprocessing/RenderPass.js';
import { ShaderPass } from '../vendor/three/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../vendor/three/postprocessing/UnrealBloomPass.js';
import { settings } from '../core/settings.js';

export const QUALITY = {
  low: { pr: 0.85, post: false, aa: 0, shadow: 0, terrain: 193, map: 1024, trees: 14000, treeNear: 130, treeFar: 5000, clouds: 0, particles: 420, fires: 9, k: 0.55, lights: 0, panel: 0.5, rate: 0.2, cshadow: false, pod: 0 },
  medium: { pr: 1, post: true, aa: 0, shadow: 1024, shadowR: 300, terrain: 257, map: 1024, trees: 42000, treeNear: 220, treeFar: 7000, clouds: 1, particles: 900, fires: 15, k: 0.8, lights: 1, panel: 0.6, rate: 0.12, cshadow: true, pod: 5 },
  high: { pr: 1.5, post: true, aa: 4, shadow: 2048, shadowR: 420, terrain: 385, map: 2048, trees: 100000, treeNear: 340, treeFar: 11000, clouds: 1, particles: 1700, fires: 24, k: 1, lights: 3, panel: 0.8, rate: 0.08, cshadow: true, pod: 3 },
  ultra: { pr: 2, post: true, aa: 4, shadow: 4096, shadowR: 650, terrain: 513, map: 4096, trees: 170000, treeNear: 480, treeFar: 14000, clouds: 1, particles: 2600, fires: 34, k: 1.3, lights: 4, panel: 1, rate: 0.05, cshadow: true, pod: 2 },
};
const GRADE = {
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uExp: { value: 1 }, uNv: { value: 0 }, uHurt: { value: 0 }, uG: { value: 0 }, uSat: { value: 1 }, uFilm: { value: 0 }, uFade: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uAsp: { value: 1.6 }, uFlash: { value: 0 } },
  vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 v; uniform sampler2D tDiffuse; uniform float uT,uExp,uNv,uHurt,uG,uSat,uFilm,uFade,uAsp,uFlash; uniform vec3 uTint;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 aces(vec3 x){ mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b*x,0.,1.); }
void main(){ vec2 q=(v-.5)*vec2(uAsp,1.); float r=length(q); vec3 c=texture2D(tDiffuse,v).rgb; float gr=h(v*vec2(911.,733.)+fract(uT)*7.)-.5;
 if(uNv>.5){ float l=dot(c,vec3(.35,.5,.15)); l=l*5.5/(1.+l*5.); l=pow(l,.8); l+=gr*(.03+.10*l); c=vec3(.16,1.,.36)*l*1.05+vec3(.5,.7,.5)*smoothstep(.75,1.1,l)*.5; c*=1.-smoothstep(.52,.80,r)*.96; }
 else { c*=uExp*uTint; c=aces(c/.6); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,uSat*(1.-uG*.9)); c*=1.-smoothstep(.45,1.25,r)*(.30+.25*uFilm); }
 c*=1.-smoothstep(.95-uG*1.05,1.35-uG*1.1,r)*step(.01,uG); c=mix(c,vec3(.55,.02,.0)*(.4+dot(c,vec3(.33))),uHurt*smoothstep(.25,.95,r)); c+=uFlash; c*=1.-uFade;
 c=pow(max(c,0.),vec3(1./2.2)); c+=gr*(uNv>.5?0.:.014+.012*uFilm); gl_FragColor=vec4(c,1.); }`,
};
export class Stage {
  constructor(canvas) {
    this.canvas = canvas; const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) throw new Error('webgl'); const d = probe.getExtension('WEBGL_debug_renderer_info'), name = d ? probe.getParameter(d.UNMASKED_RENDERER_WEBGL) : ''; this.gpu = name; probe.getExtension('WEBGL_lose_context')?.loseContext();
    this.scale = 1; this.ms = 16; this.setQuality(); this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.Q.post, powerPreference: 'high-performance' }); const r = this.renderer; r.autoClear = false; r.info.autoReset = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; this.u = THREE.UniformsUtils.clone(GRADE.uniforms); this.fade = 0; this.fadeTo = 0; this.setup();
  }
  guess() { const n = this.gpu.toLowerCase(), mob = matchMedia('(pointer: coarse)').matches; if (/swiftshader|llvmpipe|software|basic render/.test(n)) return 'low'; if (mob) return /apple|adreno.*(7[3-9]\d|8\d\d)|mali-g(7[2-9]|[89]|1\d\d)|immortalis/.test(n) ? 'medium' : 'low'; if (/intel|uhd|iris|mali|adreno|radeon.*graphics/.test(n) && !/arc/.test(n)) return 'medium'; return 'high'; }
  setQuality() { this.level = settings.quality === 'auto' ? this.guess() : settings.quality; this.Q = QUALITY[this.level] || QUALITY.medium; }
  setup() { // after a change of quality or window size
    const r = this.renderer, w = innerWidth, h = innerHeight; this.pr = Math.min(this.Q.pr, (devicePixelRatio || 1) * (this.level === 'low' ? 0.85 : 1), Math.sqrt(8.3e6 / (w * h))) * this.scale; r.setPixelRatio(this.pr); r.setSize(w, h, false); this.composer?.dispose(); this.composer?.renderTarget1.dispose(); this.composer?.renderTarget2.dispose(); this.composer = null; r.toneMapping = THREE.NoToneMapping;
    if (!this.Q.post) { r.toneMapping = THREE.ACESFilmicToneMapping; return; } const rt = new THREE.WebGLRenderTarget(w * this.pr, h * this.pr, { type: THREE.HalfFloatType, samples: this.Q.aa }), c = this.composer = new EffectComposer(r, rt); c.setPixelRatio(this.pr); c.setSize(w, h); this.p1 = new RenderPass(null, null); this.p1.clear = true; this.p2 = new RenderPass(null, null); this.p2.clear = false; this.p2.clearDepth = true; this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.42, 0.6, 1.05); const g = this.grade = new ShaderPass(new THREE.ShaderMaterial({ ...GRADE, uniforms: this.u })); g.uniforms = this.u; for (const p of [this.p1, this.p2, this.bloom, g]) c.addPass(p);
  }
  resize() { this.setup(); }
  // lower the resolution when frames take too long, raise it again when they do not
  adapt(dt) { if (dt > 0.25 || document.hidden) return; this.ms = damp(this.ms, dt * 1000, 1.2, dt); this.wait = (this.wait ?? 3) - dt; if (this.wait > 0) return; const s = this.scale; if (this.ms > 27 && s > 0.5) this.scale = Math.max(0.5, s * 0.86); else if (this.ms < 17.6 && s < 1) this.scale = Math.min(1, s * 1.08); if (s !== this.scale) { this.setup(); this.wait = 2.5; } else this.wait = 0.8; }
  render(scene, cam, over, overCam, dt) {
    const u = this.u, r = this.renderer; u.uT.value = (u.uT.value + dt) % 100; u.uAsp.value = innerWidth / innerHeight; this.fade = damp(this.fade, this.fadeTo, 5, dt); u.uFade.value = this.fade; r.info.reset();
    if (this.composer) { this.p1.scene = scene; this.p1.camera = cam; this.p2.enabled = !!over; this.p2.scene = over; this.p2.camera = overCam; this.composer.render(dt); }
    else { r.toneMappingExposure = u.uExp.value * (u.uNv.value ? 2.6 : 1); r.clear(); r.render(scene, cam); if (over) { r.clearDepth(); r.render(over, overCam); } }
    this.canvas.classList.toggle('nv', !this.composer && !!u.uNv.value); this.canvas.style.opacity = this.composer ? 1 : 1 - this.fade;
  }
  cut(f = 0) { this.fade = f; this.fadeTo = f; }
}
