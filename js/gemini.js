// Ending and cliffhanger check through Google's Gemini, with a free key
// Imran pastes in Settings. The key stays on this device and goes only
// to Google.
import { lsGet } from './store.js';
import { sleep } from './util.js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
export const DEFAULT_MODEL = 'gemini-flash-latest';
let key = '';
export function setKey(k) { key = String(k || '').trim(); }
export function hasKey() { return !!key; }

export class GeminiError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

function prompt(it) {
  const kind = it.type === 'tv' ? 'TV series' : 'movie';
  return `Using current web information, check the ${kind} "${it.title}"${it.year ? ` (${it.year})` : ''}. Answer with JSON only, no other text, and no spoilers:
{"status":"ended|cancelled|returning|in production|unknown","ending":"satisfying|open|cliffhanger|rushed|unknown","next_season":"a few words, such as 'Season 4 confirmed for 2027' or 'none announced'","verdict":"watch|continue|wait|avoid","note":"one short spoiler-free sentence on how it ends and whether it is worth starting"}
For an ongoing series, judge the ending of its latest season. Use "cliffhanger" only when a season or the series ends on a major unresolved hook. Keep confirmed news apart from rumours.`;
}

async function call(model, body) {
  let res;
  try {
    res = await fetch(`${API}${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new GeminiError('Gemini could not be reached.', 'net'); }
  let j = null;
  try { j = await res.json(); } catch { j = null; }
  if (res.ok) return j;
  const msg = j?.error?.message || '';
  if (res.status === 429) throw new GeminiError('Gemini is busy or today\'s free limit is used up.', 'limit');
  if (res.status === 400 && /api key/i.test(msg)) throw new GeminiError('Gemini did not accept the key. Check it in Settings.', 'key');
  if (res.status === 403) throw new GeminiError('This Gemini key is not allowed to make this call. Check it in Settings.', 'key');
  if (res.status === 404) throw new GeminiError('model', 'model');
  throw new GeminiError(msg || `Gemini answered with an error (${res.status}).`, res.status === 400 ? 'bad' : 'other');
}

function parse(j) {
  const text = (j?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

const ENDINGS = new Set(['satisfying', 'open', 'cliffhanger', 'rushed']);
const VERDICTS = new Set(['watch', 'continue', 'wait', 'avoid']);

// Returns a small, checked record, or null when the answer was unusable.
export async function check(it) {
  if (!key) return null;
  const model = lsGet('wp.geminiModel') || DEFAULT_MODEL;
  const base = { contents: [{ parts: [{ text: prompt(it) }] }], generationConfig: { temperature: 0.2 } };
  let j;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      // With Google Search grounding first; without it if the key's plan refuses it.
      j = await call(model, attempt < 2 ? { ...base, tools: [{ google_search: {} }] } : base);
      break;
    } catch (e) {
      if (e.code === 'limit' && attempt === 0) { await sleep(20000); continue; }
      if (e.code === 'bad' && attempt < 2) { attempt = 1; continue; }
      if (e.code === 'model') throw new GeminiError(`The Gemini model "${model}" was not found. Clear the model box in Settings.`, 'key');
      throw e;
    }
  }
  const r = parse(j);
  if (!r) return null;
  const s = (v) => String(v || '').toLowerCase().trim();
  return {
    status: s(r.status).slice(0, 20),
    ending: ENDINGS.has(s(r.ending)) ? s(r.ending) : '',
    next: String(r.next_season || '').slice(0, 80),
    verdict: VERDICTS.has(s(r.verdict)) ? s(r.verdict) : '',
    note: String(r.note || '').slice(0, 220),
    at: Date.now(),
  };
}

export async function test(k) {
  const prev = key; key = k;
  try { await call(lsGet('wp.geminiModel') || DEFAULT_MODEL, { contents: [{ parts: [{ text: 'Reply with OK.' }] }] }); }
  finally { key = prev; }
  return true;
}
