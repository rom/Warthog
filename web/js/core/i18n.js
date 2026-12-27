// Translations: i18n/<lang>.json holds the interface, missions carry their own pairs.
import { settings } from './settings.js';
const dict = {};
export const LANGS = ['en', 'sv'];
export async function loadLang(l = settings.lang) { if (!dict[l]) dict[l] = await fetch(`i18n/${l}.json`).then((r) => r.json()); document.documentElement.lang = l; return dict[l]; }
export const t = (k, v) => { let s = dict[settings.lang]?.[k] ?? dict.en?.[k] ?? k; if (v) for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, b); return s; };
export const pick = (pair) => (Array.isArray(pair) ? pair[settings.lang === 'sv' ? 1 : 0] : pair);
export const num = (n) => Math.round(n).toLocaleString(settings.lang === 'sv' ? 'sv-SE' : 'en-US');
