// Ending and cliffhanger check through Google's Gemini, with a free key
// Imran pastes in Settings. The key stays on this device and goes only
// to Google.
import { lsGet } from './store.js';
import { sleep } from './util.js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
export const DEFAULT_MODEL = 'gemini-flash-latest';
const FALLBACK_MODEL = 'gemini-2.5-flash';
const LITE_MODEL = 'gemini-2.5-flash-lite';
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

async function call(model, body, k = key) {
  let res;
  const t0 = Date.now();
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 90000) : 0;
  try {
    res = await fetch(`${API}${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': k }, body: JSON.stringify(body), signal: ctl?.signal });
  } catch (e) {
    // Keep the browser's own words, so the cause can be told apart:
    // offline, blocked by the network or an ad blocker, or too slow.
    const secs = Math.round((Date.now() - t0) / 1000);
    const raw = e?.name === 'AbortError' ? 'no answer after 90 seconds' : `${e?.name || 'Error'}: ${e?.message || e}`;
    const off = typeof navigator !== 'undefined' && navigator.onLine === false ? ', phone offline' : '';
    throw new GeminiError(`Gemini could not be reached (${raw}, after ${secs}s${off}).`, 'net');
  } finally { clearTimeout(timer); }
  let j = null;
  try { j = await res.json(); } catch { j = null; }
  if (res.ok) return j;
  const msg = j?.error?.message || '';
  const g = msg ? ` Google said: "${msg.replace(/\s+/g, ' ').slice(0, 160)}"` : ` (error ${res.status})`;
  if (res.status === 429) throw new GeminiError('Gemini is busy or the free limit is used up.' + g, 'limit');
  if (res.status === 400 && /api key/i.test(msg)) throw new GeminiError('Gemini did not accept the key. Check it in Settings.' + g, 'key');
  if (res.status === 403) throw new GeminiError('This Gemini key is not allowed to make this call.' + g, 'key');
  if (res.status === 404) throw new GeminiError('model', 'model');
  throw new GeminiError(msg || `Gemini answered with an error (${res.status}).`, res.status === 400 ? 'bad' : 'other');
}

function answerText(j) { return (j?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''); }
function parse(j) {
  const m = answerText(j).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
function why(j) {
  const t = answerText(j).replace(/\s+/g, ' ').trim();
  const fr = j?.candidates?.[0]?.finishReason || j?.promptFeedback?.blockReason || '';
  if (!t) return `Gemini gave an empty answer${fr ? ` (${fr.toLowerCase()})` : ''}.`;
  return `Gemini's answer was not in the expected form: "${t.slice(0, 90)}${t.length > 90 ? '…' : ''}"`;
}
const ENDINGS = new Set(['satisfying', 'open', 'cliffhanger', 'rushed']);
const VERDICTS = new Set(['watch', 'continue', 'wait', 'avoid']);

// Returns a small, checked record, or throws a GeminiError that says why.
export async function check(it) {
  if (!key) return null;
  let model = lsGet('wp.geminiModel') || DEFAULT_MODEL;
  const base = { contents: [{ parts: [{ text: prompt(it) }] }], generationConfig: { temperature: 0.2 } };
  let j, r = null, tool = true, limitWait = false, lite = false, netRetry = false;
  for (let attempt = 0; attempt < 6 && !r; attempt++) {
    try {
      // With Google Search grounding first; without it if the key's plan refuses it
      // or the grounded answer can't be read.
      j = await call(model, tool ? { ...base, tools: [{ google_search: {} }] } : base);
      r = parse(j);
      if (!r) { if (!tool) break; tool = false; }
    } catch (e) {
      // Out of quota: search grounding has its own, smaller free limit, so try
      // without it, then on the lighter model, before giving up.
      if (e.code === 'limit' && tool) { tool = false; continue; }
      if (e.code === 'limit' && !lite && !lsGet('wp.geminiModel')) { lite = true; model = LITE_MODEL; continue; }
      if (e.code === 'limit' && !limitWait) { limitWait = true; await sleep(20000); continue; }
      if (e.code === 'bad' && tool) { tool = false; continue; }
      if (e.code === 'net' && !netRetry) { netRetry = true; tool = false; await sleep(3000); continue; }
      if (e.code === 'model' && model === DEFAULT_MODEL) { model = FALLBACK_MODEL; continue; }
      if (e.code === 'model') throw new GeminiError(`The Gemini model "${model}" was not found. Clear the model box in Settings.`, 'key');
      throw e;
    }
  }
  if (!r) throw new GeminiError(why(j), 'parse');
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
  await call(lsGet('wp.geminiModel') || DEFAULT_MODEL, { contents: [{ parts: [{ text: 'Reply with OK.' }] }] }, k);
  return true;
}

// Step-by-step test for Settings: a plain question, then one with web search,
// then a real title. Returns lines to show as they are.
export async function diagnose(onLine) {
  const model = lsGet('wp.geminiModel') || DEFAULT_MODEL;
  const step = async (label, fn) => { const t0 = Date.now(); try { const r = await fn(); onLine(`OK: ${label} (${((Date.now() - t0) / 1000).toFixed(1)}s)${r ? ' · ' + r : ''}`); return true; } catch (e) { onLine(`Failed: ${label}. ${e.message}`); return false; } };
  onLine(`Model: ${model}`);
  const a = await step('plain question', async () => { const j = await call(model, { contents: [{ parts: [{ text: 'Reply with OK.' }] }] }); return answerText(j).trim().slice(0, 30); });
  const b = await step('question with Google search', async () => { const j = await call(model, { contents: [{ parts: [{ text: 'Is the TV series Dark (2017) finished? One short sentence.' }] }], tools: [{ google_search: {} }] }); return answerText(j).trim().slice(0, 60); });
  await step('full check of Dark (2017)', async () => { const r = await check({ title: 'Dark', year: 2017, type: 'tv' }); return `ending ${r.ending || 'unknown'}, verdict ${r.verdict || 'none'}`; });
  return a && b;
}
