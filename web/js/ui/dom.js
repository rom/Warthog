// Small helper for building the interface without inline HTML handlers.
export function h(tag, o = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div'); if (cls.length) e.className = cls.join(' '); if (name === 'button') e.type = 'button';
  for (const [k, v] of Object.entries(o)) { if (v === undefined || v === null || v === false) continue; if (k === 'on') e.classList.toggle('on', !!v); else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c); return e;
}
export const $ = (q) => document.querySelector(q);
