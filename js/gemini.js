// Ending and cliffhanger check through Google's Gemini, with a free key
// Imran pastes in Settings. The key stays on this device and goes only
// to Google.
import { lsGet, lsSet } from './store.js';
import { sleep } from './util.js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
// Flash-Lite models have the largest free daily allowance. The first one that
// works for this key is remembered; a model Google retires is skipped.
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-flash-latest'];
export const DEFAULT_MODEL = MODELS[0];
// Google search grounding is not part of Google's free tier, so it is off
// unless turned on in Settings (it needs billing on the Google account).
export const useSearch = () => lsGet('wp.geminiSearch') === '1';
function models() {
  const own = lsGet('wp.geminiModel');
  if (own) return [own];
  const ok = lsGet('wp.geminiWorking');
  return ok && MODELS.includes(ok) ? [ok, ...MODELS.filter((m) => m !== ok)] : MODELS;
}
// Runs fn(model) on each model in turn while Google says the model is missing
// or has no free allowance; remembers the one that answers.
async function withModels(fn) {
  const list = models();
  let last;
  for (const m of list) {
    try { const r = await fn(m); if (list.length > 1) lsSet('wp.geminiWorking', m); return r; }
    catch (e) { last = e; if (!(e.code === 'model' || e.code === 'limit') || list.length === 1) throw e; }
  }
  throw last;
}
let key = '';
export function setKey(k) { key = String(k || '').trim(); }
export function hasKey() { return !!key; }

export class GeminiError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

function prompt(it, search) {
  const kind = it.type === 'tv' ? 'TV series' : 'movie';
  return `${search ? 'Using current web information' : 'Using what you know'}, check the ${kind} "${it.title}"${it.year ? ` (${it.year})` : ''}. Answer with JSON only, no other text, and no spoilers:
{"status":"ended|cancelled|returning|in production|unknown","ending":"satisfying|open|cliffhanger|rushed|unknown","next_season":"a few words, such as 'Season 4 confirmed for 2027' or 'none announced'","verdict":"watch|continue|wait|avoid","note":"one short spoiler-free sentence on how it ends and whether it is worth starting"}
For an ongoing series, judge the ending of its latest season. Use "cliffhanger" only when a season or the series ends on a major unresolved hook. Keep confirmed news apart from rumours. If you are not sure, use "unknown" rather than guessing.`;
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
  const g = msg ? ` Google said: "${msg.replace(/\s+/g, ' ').replace(/https?:\S+/g, '').trim().slice(0, 300)}"` : ` (error ${res.status})`;
  if (res.status === 429) throw new GeminiError('Gemini is busy or the free limit is used up.' + g, 'limit');
  if (res.status === 400 && /api key/i.test(msg)) throw new GeminiError('Gemini did not accept the key. Check it in Settings.' + g, 'key');
  if (res.status === 403) throw new GeminiError('This Gemini key is not allowed to make this call.' + g, 'key');
  if (res.status === 404) throw new GeminiError(`The model "${model}" is not available to this key.`, 'model');
  throw new GeminiError(msg || `Gemini answered with an error (${res.status}).`, res.status === 400 ? 'bad' : 'other');
}

function answerText(j) { return (j?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''); }
// Reads the answer even when it comes inside ```json fences, has a stray
// quote, or was cut off: whole JSON first, then field by field.
function parse(j) {
  const t = answerText(j).replace(/```(?:json)?/gi, '').trim();
  const m = t.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch { /* fall through */ } }
  const f = (k) => { const x = t.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`)); return x ? x[1].replace(/\\"/g, '"') : ''; };
  const r = { status: f('status'), ending: f('ending'), next_season: f('next_season'), verdict: f('verdict'), note: f('note') };
  return r.status || r.ending || r.verdict ? r : null;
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
  const search = useSearch();
  return withModels(async (model) => {
    const base = { contents: [{ parts: [{ text: prompt(it, search) }] }], generationConfig: { temperature: 0.2 } };
    const plain = { ...base, generationConfig: { ...base.generationConfig, responseMimeType: 'application/json' } }; // JSON mode, allowed only without search
    let j, r = null, tool = search, limitWait = false, netTries = 0;
    for (let attempt = 0; attempt < 6 && !r; attempt++) {
      try {
        j = await call(model, tool ? { ...base, tools: [{ google_search: {} }] } : plain);
        r = parse(j);
        if (!r) { if (!tool) break; tool = false; }
      } catch (e) {
        if ((e.code === 'limit' || e.code === 'bad') && tool) { tool = false; continue; } // search refused: ask without it
        if (e.code === 'net' && netTries < 2) { netTries++; await sleep(netTries === 1 ? 20000 : 40000); continue; }
        if (e.code === 'limit' && attempt > 0 && !limitWait) { limitWait = true; await sleep(20000); continue; }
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
      model,
      at: Date.now(),
    };
  });
}

export async function test(k) {
  const prev = key; key = k;
  try { await withModels((m) => call(m, { contents: [{ parts: [{ text: 'Reply with OK.' }] }] })); }
  finally { key = prev; }
  return true;
}

// Step-by-step test for Settings. Returns lines to show as they are.
export async function diagnose(onLine) {
  const step = async (label, fn) => { const t0 = Date.now(); try { const r = await fn(); onLine(`OK: ${label} (${((Date.now() - t0) / 1000).toFixed(1)}s)${r ? ' · ' + r : ''}`); return true; } catch (e) { onLine(`Failed: ${label}. ${e.message}`); return false; } };
  await step('models this key can use', async () => {
    const res = await fetch(`${API.replace(/\/models\/$/, '/models')}?pageSize=200`, { headers: { 'x-goog-api-key': key } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new GeminiError(j?.error?.message || `error ${res.status}`, 'other');
    const names = (j.models || []).map((m) => m.name.replace('models/', ''));
    const have = MODELS.filter((m) => names.includes(m));
    return have.length ? have.join(', ') : `${names.length} models, none of the Flash-Lite ones`;
  });
  await step('plain question', () => withModels(async (m) => { const j = await call(m, { contents: [{ parts: [{ text: 'Reply with OK.' }] }] }); return `${m} said "${answerText(j).trim().slice(0, 20)}"`; }));
  if (useSearch()) await step('question with Google search', () => withModels(async (m) => { const j = await call(m, { contents: [{ parts: [{ text: 'Is the TV series Dark (2017) finished? One short sentence.' }] }], tools: [{ google_search: {} }] }); return answerText(j).trim().slice(0, 60); }));
  else onLine('Skipped: Google search is off. It is not part of Google\'s free tier.');
  await step('full check of Dark (2017)', async () => { const r = await check({ title: 'Dark', year: 2017, type: 'tv' }); return `${r.model}: ending ${r.ending || 'unknown'}, verdict ${r.verdict || 'none'}`; });
}

// Detailed check for one title, along the lines of your Google it review:
// what it is, season by season, how it ends, reception, cautions and a verdict.
function fullPrompt(it, search) {
  const kind = it.type === 'tv' ? 'TV series' : 'movie';
  const name = `"${it.title}"${it.year ? ` (${it.year})` : ''}`;
  return `${search ? 'Using current web information' : 'Using what you know'}, write a spoiler-free review of the ${kind} ${name} for a viewer who likes mystery, sci-fi, supernatural, time travel, parallel worlds, conspiracies, survival and big reveals, and who only starts series once they are complete. Answer with JSON only, no other text:
{"status":"ended|cancelled|returning|in production|unknown",
"ending":"satisfying|open|cliffhanger|rushed|unknown",
"next_season":"confirmed news only, a few words, or 'none announced'",
"verdict":"watch|continue|wait|avoid",
"note":"one sentence on how it ends and whether it is worth starting",
"premise":"2 to 4 sentences: what it is, the world and the central conflict, no twists",
${it.type === 'tv' ? '"seasons":[{"n":1,"year":"2017","text":"one spoiler-free line on what this season covers and its quality"}],\n' : ''}"ending_detail":"2 or 3 spoiler-free sentences: are the main mysteries resolved, does it pay off${it.type === 'tv' ? ', is there a cliffhanger or a cancellation' : ''}",
"reception":"critics and audience in one or two sentences, with IMDb or Rotten Tomatoes scores if you know them",
"pacing":"one sentence on pacing, slow stretches and production quality",
"cautions":"anything to know first: dated, cast changes, heavy violence, a weak season; or 'none'",
"similar":["up to 4 similar titles"],
"why":"one or two sentences explaining the verdict for this viewer"}
If you are not sure of a fact, say so or use "unknown" rather than guessing.`;
}
export async function checkFull(it) {
  if (!key) return null;
  const search = useSearch();
  return withModels(async (model) => {
    const base = { contents: [{ parts: [{ text: fullPrompt(it, search) }] }], generationConfig: { temperature: 0.3 } };
    const plain = { ...base, generationConfig: { ...base.generationConfig, responseMimeType: 'application/json' } };
    let j, r = null, tool = search, netTries = 0;
    for (let attempt = 0; attempt < 5 && !r; attempt++) {
      try {
        j = await call(model, tool ? { ...base, tools: [{ google_search: {} }] } : plain);
        const t = answerText(j).replace(/```(?:json)?/gi, '').trim();
        const m = t.match(/\{[\s\S]*\}/);
        try { r = m ? JSON.parse(m[0]) : null; } catch { r = parse(j); }
        if (!r) { if (!tool) break; tool = false; }
      } catch (e) {
        if ((e.code === 'limit' || e.code === 'bad') && tool) { tool = false; continue; }
        if (e.code === 'net' && netTries < 2) { netTries++; await sleep(netTries === 1 ? 15000 : 30000); continue; }
        throw e;
      }
    }
    if (!r) throw new GeminiError(why(j), 'parse');
    const s = (v) => String(v || '').toLowerCase().trim();
    const txt = (v, n = 600) => String(v || '').slice(0, n);
    return {
      short: {
        status: s(r.status).slice(0, 20),
        ending: ENDINGS.has(s(r.ending)) ? s(r.ending) : '',
        next: txt(r.next_season, 80),
        verdict: VERDICTS.has(s(r.verdict)) ? s(r.verdict) : '',
        note: txt(r.note, 220),
        model, at: Date.now(),
      },
      full: {
        premise: txt(r.premise, 900),
        seasons: Array.isArray(r.seasons) ? r.seasons.slice(0, 30).map((x) => ({ n: Number(x.n) || 0, year: txt(x.year, 12), text: txt(x.text, 240) })).filter((x) => x.n) : [],
        ending: txt(r.ending_detail, 600), reception: txt(r.reception, 400), pacing: txt(r.pacing, 300),
        cautions: txt(r.cautions, 300), similar: Array.isArray(r.similar) ? r.similar.slice(0, 4).map((x) => txt(x, 60)) : [],
        why: txt(r.why, 400), model, search, at: Date.now(),
      },
    };
  });
}
