// Small shared helpers. No DOM access at import time.

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const now = () => Date.now();

// Local date as YYYY-MM-DD (never toISOString, which is UTC).
export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Parse a YYYY-MM-DD string as a local date.
export function parseDay(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

export function fmtDay(s, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const d = parseDay(s);
  return d ? d.toLocaleDateString('en-GB', opts) : '';
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Title normalisation used for de-duplication and playlist matching.
export function normTitle(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff\u0900-\u097f\uac00-\ud7af]+/g, ' ')
    .replace(/^(the|a|an) /, '')
    .trim();
}

export function yearOf(s) {
  const m = String(s || '').match(/(\d{4})/);
  return m ? Number(m[1]) : null;
}

export function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
