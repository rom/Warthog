// Browser smoke test: node web/tests/smoke.cjs bin/warthog
// Starts its own server on a free port, with its own data directory.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
const bin = path.resolve(process.argv[2] || 'bin/warthog');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'warthog-test-'));
let failed = 0;
const check = (name, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${more}`); if (!ok) failed++; };
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const KEY = 'warthog.settings.v1';
const ready = (p) => p.waitForFunction(() => window.warthog?.back3d && !warthog.busy && warthog.screen === 'home', null, { timeout: 60000 });

(async () => {
  const port = await freePort(), url = `http://127.0.0.1:${port}/#debug`;
  const srv = spawn(bin, ['-port', port, '-data-dir', data, '-unlock-all'], { stdio: ['ignore', 'ignore', 'inherit'] });
  // one browser per job: pages of the same site would share, and block, one process
  const open = [], launch = async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) }); open.push(b); return b; };
  const page = async (b, o, set) => { const c = await b.newContext(o), p = await c.newPage(); p.bad = []; p.on('pageerror', (e) => p.bad.push(e.message)); p.on('console', (m) => m.type() === 'error' && p.bad.push(m.text())); await p.addInitScript(([k, s]) => localStorage.getItem(k) || localStorage.setItem(k, JSON.stringify(s)), [KEY, { quality: 'low', films: false, ...set }]); for (let i = 0; ; i++) try { await p.goto(url, { waitUntil: 'commit' }); break; } catch (e) { if (i > 20) throw e; await new Promise((r) => setTimeout(r, 200)); } return p; };

  const menus = async (b) => {
    const p = await page(b, { viewport: { width: 1280, height: 720 }, locale: 'en-US' }); await ready(p);
    check('menu', (await p.locator('.menu').innerText()).includes('FLY'));
    await p.locator('#flags button').nth(1).click(); await p.waitForTimeout(400);
    check('swedish by flag', (await p.locator('.menu').innerText()).includes('FLYG'));
    check('language is kept', await p.evaluate((k) => JSON.parse(localStorage[k]).lang === 'sv', KEY));
    for (const s of ['select', 'top', 'help', 'settings', 'hangar']) { await p.evaluate((n) => warthog.go(n), s); await p.waitForTimeout(250); check(`screen ${s}`, await p.locator('#ui .panel h2').first().isVisible()); }
    check('no errors in menus', !p.bad.length, p.bad.join(' | ').slice(0, 300)); await p.context().close();
  };
  const phone = async (b) => {
    for (const v of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
      const p = await page(b, { viewport: v, hasTouch: true, isMobile: true, locale: 'sv-SE' }); await ready(p); let wide = 0;
      for (const s of ['home', 'select', 'help', 'settings']) { await p.evaluate((n) => warthog.go(n), s); await p.waitForTimeout(200); wide = Math.max(wide, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); }
      check(`phone ${v.width}x${v.height} fits`, wide <= 0, `${wide}`); wide = 0;
      const px = await p.evaluate(async () => { const f = () => parseFloat(getComputedStyle(document.body).fontSize), a = f(); (await import('/js/core/settings.js')).save({ text: 1.75 }); return f() / a; }); check('text size setting', Math.abs(px - 1.75) < 0.02, `${px}`);
      for (const s of ['home', 'select', 'top', 'help', 'settings', 'hangar']) { await p.evaluate((n) => warthog.go(n), s); await p.waitForTimeout(200); wide = Math.max(wide, await p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('#ui .panel, #ui .home')].map((e) => e.scrollWidth - e.clientWidth)))); }
      check(`phone ${v.width}x${v.height} fits with the largest text`, wide <= 1, `${wide}`); await p.context().close();
    }
  };
  const fly = async (b, ids) => {
    const p = await page(b, { viewport: { width: 640, height: 360 } }); await ready(p);
    for (const id of ids) {
      const r = await p.evaluate(async (id) => {
        const { MISSIONS } = await import('/js/game/missions.js');
        warthog.busy = true; const g = await warthog.prepare(MISSIONS.find((m) => m.id === id), { diff: 'normal' }), B = g.battle, q = g.plane; g.begin();
        const stop = performance.now() + 9000;
        for (let i = 0; i < 60 * 45 && B.state === 'play' && performance.now() < stop; i++) { g.t += 1 / 60; g.autopilot(1 / 60); q.step(1 / 60, g.world.height(q.pos.x, q.pos.z)); if (g.firing) B.gun(1 / 60); B.step(1 / 60); }
        g.place(); g.draw(1 / 60); return { t: B.t, shots: B.shots, ok: [q.pos.x, q.pos.y, q.pos.z, B.score].every(Number.isFinite), units: B.units.length };
      }, id);
      // wheels stand on the road or concrete that is drawn, not under it
      const deep = await p.evaluate(async () => {
        const { THREE } = await import('/js/gfx/common.js'), { battle: B, world: w } = warthog.game, top = w.group.children.filter((m) => m.isMesh && !m.isInstancedMesh && m.renderOrder === 1), ray = new THREE.Raycaster(); w.group.updateMatrixWorld(true); let n = 0, d = 0;
        for (const u of B.units) { if (!u.alive || u.K.fix || u.K.air) continue; ray.set(new THREE.Vector3(u.x, u.y + 50, u.z), new THREE.Vector3(0, -1, 0)); const h = ray.intersectObjects(top, false)[0]; if (h) { n++; d = Math.max(d, h.point.y - u.y); } } return { n, d };
      });
      check(`mission ${id} units stand on the road`, deep.d < 0.06, JSON.stringify(deep));
      // nobody in the films stands inside somebody else
      const twins = await p.evaluate(() => {
        const F = warthog.game.film, bad = []; let people = 0;
        for (const film of ['opening', 'victory']) { F.clear(); F[film]().forEach((s, i) => { s.start?.(); people = Math.max(people, F.actors.length); F.actors.forEach((a, n) => { for (const b of F.actors.slice(n + 1)) if (a.group.position.distanceTo(b.group.position) < 0.5) bad.push(`${film} ${i}`); }); }); } F.clear(); return { people, bad };
      });
      check(`mission ${id} films show each person once`, twins.people > 0 && !twins.bad.length, JSON.stringify(twins));
      check(`mission ${id}`, r.ok && r.units > 0 && r.t > 5, JSON.stringify(r));
    }
    check('no errors in flight', !p.bad.length, p.bad.join(' | ').slice(0, 300)); await p.context().close();
  };
  const score = async () => {
    const at = `http://127.0.0.1:${port}/api/`, { token } = await (await fetch(at + 'sortie', { method: 'POST' })).json();
    const send = () => fetch(at + 'scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Åsa', score: 1200, difficulty: 'normal', country: 'nato', campaign: 'suwalki', level: 1, token }) });
    check('score too soon is refused', !(await send()).ok);
    const { token: t2 } = await (await fetch(at + 'sortie', { method: 'POST' })).json(); await new Promise((r) => setTimeout(r, 11000));
    const r = await fetch(at + 'scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Åsa', score: 1200, difficulty: 'normal', country: 'nato', campaign: 'suwalki', level: 1, token: t2 }) });
    check('score is stored', r.status === 201); const L = (await (await fetch(at + 'scores?difficulty=all')).json()).entries; check('top 10 lists it', L?.[0]?.name === 'Åsa');
  };
  try { for (let i = 0; i < 50; i++) try { await fetch(`http://127.0.0.1:${port}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } await Promise.all([score(), launch().then(menus), launch().then(phone), launch().then((b) => fly(b, ['h1', 'c1', 'k1', 'i1', 's1']))]); } catch (e) { check('run', false, e.message.slice(0, 500)); }
  for (const b of open) await b.close(); srv.kill(); fs.rmSync(data, { recursive: true, force: true });
  console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
})();
