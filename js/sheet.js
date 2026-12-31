// One full-screen sheet (dialog) shared by details, search and settings,
// with a back button for stacked views.
import { esc } from './util.js';
import { icon, render } from './app.js';

const stack = [];
let current = null;
const el = () => document.getElementById('sheet');

export function openSheet(view, { push = false } = {}) {
  const d = el();
  if (push && current && d.open) stack.push({ v: current, s: current.save?.(), y: d.querySelector('.wrap')?.scrollTop || 0 }); else if (!push) stack.length = 0;
  current = view;
  draw();
  if (!d.open) { try { d.showModal(); } catch { d.setAttribute('open', ''); } }
  d.querySelector('.wrap')?.scrollTo(0, 0);
}

export function draw() {
  if (!current) return;
  const d = el();
  const keepScroll = d.querySelector('.wrap')?.scrollTop || 0;
  d.innerHTML = `<div class="wrap"><div class="head">${stack.length ? `<button class="icon" data-x="back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>` : ''}<h2 id="sheetTitle">${esc(current.title())}</h2><button class="icon" data-x="close" aria-label="Close">${icon('close')}</button></div><div class="body">${current.html()}</div></div>`;
  d.querySelector('.wrap').scrollTop = keepScroll;
  current.after?.(d);
}
export function redrawIfOpen(id) { if (el().open && current && (!id || current.id === id)) draw(); }
export function isOpen(id) { return el().open && current && current.id === id; }
export function closeSheet() { const d = el(); stack.length = 0; current = null; if (d.open) d.close(); }

function setup() {
  const d = el();
  d.addEventListener('click', (e) => {
    if (e.target === d) { closeSheet(); return; }
    const x = e.target.closest('[data-x]');
    if (x?.dataset.x === 'close') { closeSheet(); return; }
    if (x?.dataset.x === 'back') { const e = stack.pop(); current = e.v; e.v.restore?.(e.s); draw(); const w = d.querySelector('.wrap'); if (w) w.scrollTop = e.y; return; }
    current?.onClick?.(e, x);
    // Global actions (moving a title) re-draw the sheet after they run.
    if (e.target.closest('[data-act="pill"],[data-act="metime"],[data-act="vote"]')) setTimeout(() => redrawIfOpen(), 0);
  });
  d.addEventListener('change', (e) => current?.onChange?.(e));
  d.addEventListener('input', (e) => current?.onInput?.(e));
  d.addEventListener('close', () => { stack.length = 0; current = null; d.innerHTML = ''; render(); });
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
}
