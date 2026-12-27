// Interface elements that lie over the picture in flight.
import { $, h } from './dom.js';
import { t, num, pick } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { drawMap } from '../game/hud.js';
import { TAGS } from '../game/missions.js';

export class HudUI {
  constructor() { this.goals = $('#goals'); this.notes = $('#notes'); this.fd = $('#feed'); this.rd = $('#radio'); this.bn = $('#banner'); this.bm = $('#bigmap'); }
  show(g) { this.g = g; this.hide(); $('#game').hidden = false; this.sc = h('div.score', {}, '0'); this.goals.append(this.sc); this.rows = g.battle.objs.map((o) => { const e = h('div.g', {}, ''); if (o.k === 'guard' || o.k === 'stop') e.classList.add('guard'); this.goals.append(e); return [o, e, h('span')]; }); this.update(g); }
  hide() { $('#game').hidden = true; for (const e of [this.goals, this.notes, this.fd]) e.replaceChildren(); this.rd.className = ''; this.bn.className = ''; this.bm.hidden = true; clearTimeout(this.rt); }
  update(g) { const B = g.battle; this.sc.textContent = num(B.score); for (const [o, e] of this.rows) { const n = pick(TAGS[o.tag] || ['', '']), s = o.k === 'kill' ? `${n} ${Math.max(0, Math.min(o.have || 0, o.need || 0))}/${o.need ?? '?'}` : o.k === 'hold' ? `${t('goal.hold')} ${Math.max(0, Math.ceil(o.left ?? o.t))} s` : o.k === 'guard' ? `${n} ${Math.max(0, o.have ?? 0)} (≥ ${o.need})` : `${n}: ${t('hud.through', { n: o.have || 0, max: o.max })}`; if (e.textContent !== s) e.textContent = s; e.classList.toggle('done', !!o.done && o.k !== 'guard' && o.k !== 'stop'); e.classList.toggle('low', (o.k === 'guard' && o.have <= o.need + 1 && o.have < (o.max0 ||= o.have)) || (o.k === 'stop' && o.have > 0 && o.have >= o.max - 1)); } if (!this.bm.hidden) this.drawBig(g); }
  add(root, e, ms, max) { root.append(e); while (root.children.length > max) root.firstChild.remove(); setTimeout(() => e.remove(), ms); }
  note(s, c = '') { this.add(this.notes, h('div.' + (c || 'n'), {}, s), 2600, 3); }
  feed(s, c = '') { this.last = h('div.' + (c || 'n'), {}, s); this.add(this.fd, this.last, 4200, 6); }
  score(n) { if (this.last?.isConnected && !this.last.querySelector('b')) this.last.append(' ', h('b', {}, (n > 0 ? '+' : '') + num(n))); }
  hit() { this.g.hud.hitT = 0.12; }
  banner(a, b, won) { this.bn.replaceChildren(h('h2', {}, a), h('p', {}, b)); this.bn.className = 'on ' + (won ? 'won' : 'lost'); }
  radio(s, kind) { if (!settings.subtitles) return; this.rd.querySelector('p').textContent = s; this.rd.classList.add('talk'); this.rd.classList.toggle('warn', kind === 'warn'); clearTimeout(this.rt); this.rt = setTimeout(() => this.rd.classList.remove('talk'), 1800 + s.length * 55); }
  map(g) { this.bm.hidden = !this.bm.hidden; if (!this.bm.hidden) this.drawBig(g); }
  drawBig(g) { const c = this.bm; if (c.width !== 900) c.width = c.height = 900; const x = c.getContext('2d'); drawMap(x, 0, 0, 900, g.battle, { range: 8200, north: true, tags: g.goalTags, target: g.target }); }
}
