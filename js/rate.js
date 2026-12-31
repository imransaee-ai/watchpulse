// Rate your titles: one title at a time, so teaching Match takes a tap each.
// Watched: titles with no rating yet (yours or from IMDb). Watch Later: sort
// each one into the right list.
import { S, ui, live, inScope, getItem, posterHtml, pillsHtml, thumbsHtml, genreLabels, originLabel, getSeasons, LISTS } from './app.js';
import { esc } from './util.js';
import { openSheet } from './sheet.js';
import { openDetail } from './detail.js';

const st = { scope: 'watched', skipped: new Set(), done: 0 };
export const unrated = (it) => it.vote == null && it.myRating == null;
export function rateQueue(scope = st.scope) {
  const all = live(ui.mode).filter((i) => inScope(i) && !st.skipped.has(i.key));
  const q = scope === 'watched' ? all.filter((i) => i.list === 'watched' && unrated(i)) : all.filter((i) => i.list === 'later' && !st.seenLater?.has(i.key));
  return q.sort((a, b) => (b.listAt || b.addedAt || 0) - (a.listAt || a.addedAt || 0));
}
export function openRate(scope = 'watched') {
  Object.assign(st, { scope, skipped: new Set(), done: 0, seenLater: new Set(), first: rateQueue(scope).length });
  openSheet(view);
}

const view = {
  id: 'rate',
  title: () => (st.scope === 'watched' ? 'Rate what you watched' : 'Sort Watch Later'),
  html() {
    const q = rateQueue();
    const tabs = `<div class="mode rscope" role="tablist"><button data-x="scope" data-v="watched" aria-selected="${st.scope === 'watched'}">Watched, not rated</button><button data-x="scope" data-v="later" aria-selected="${st.scope === 'later'}">Watch Later</button></div>`;
    if (!q.length) return `${tabs}<div class="empty"><h3>${st.scope === 'watched' ? 'Every watched title is rated' : 'You went through Watch Later'}</h3><p>${st.done ? `You sorted ${st.done} titles. ` : ''}Match uses these to pick what Explore shows you first.</p></div>`;
    const it = getItem(q[0].key) || q[0];
    const seasons = getSeasons(it);
    const seen = seasons.filter((s) => it.seen?.[s.n]).map((s) => s.n);
    const meta = [it.year, it.type === 'tv' ? 'Series' : 'Movie', originLabel(it)].filter(Boolean).join(' · ');
    const ask = st.scope === 'watched' ? 'How did you find it?' : 'Where does it belong?';
    return `${tabs}<p class="hint rleft">${q.length} left${st.done ? ` · ${st.done} done` : ''}</p>
      <div class="rcard" data-key="${esc(it.key)}">
        <button class="poster rposter" data-x="open" aria-label="Open ${esc(it.title)}">${posterHtml(it, 'w342')}</button>
        <div class="rinfo"><h3>${esc(it.title)}</h3><div class="meta">${esc(meta)}</div>
          ${genreLabels(it).length ? `<div class="genres">${esc(genreLabels(it).slice(0, 3).join(' · '))}</div>` : ''}
          ${it.type === 'tv' && seasons.length ? `<p class="hint">Seasons ticked: ${seen.length ? seen.join(', ') : 'none'} of ${seasons.length}</p>` : ''}
          <button class="linkbtn" data-x="open">Open details</button></div>
      </div>
      <h4 class="rask">${ask}</h4>
      ${st.scope === 'watched' ? `<div class="rbig" data-key="${esc(it.key)}"><button data-act="vote" data-v="1" class="rb love">Loved it</button><button data-act="vote" data-v="ok" class="rb ok">It was OK</button><button data-act="vote" data-v="-1" class="rb no">Didn't like it</button></div><p class="hint">Or move it:</p>` : ''}
      ${pillsHtml(it)}
      <div class="row" style="margin-top:12px"><button class="btn" data-x="skip">Skip for now</button></div>
      <p class="hint" style="margin-top:12px">${st.scope === 'watched' ? 'Loved pulls similar titles up in Explore, Didn\'t like pushes them down, and OK only marks it as seen. Moving it to another list works too.' : `Tap a list to move it; it leaves ${esc(LISTS.later.label)} and the next one shows.`}</p>`;
  },
  onClick(e, x) {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'vote' || act === 'pill' || act === 'metime') { if (act !== 'metime') { st.done++; if (st.scope === 'later') { const k = e.target.closest('[data-key]')?.dataset.key; if (k) st.seenLater.add(k); } } return; }
    if (!x) return;
    const k = this.html && document.querySelector('.rcard')?.dataset.key;
    if (x.dataset.x === 'skip' && k) { st.skipped.add(k); import('./sheet.js').then((m) => m.redrawIfOpen('rate')); }
    else if (x.dataset.x === 'open' && k) openDetail(k, true);
    else if (x.dataset.x === 'scope') { st.scope = x.dataset.v; st.skipped = new Set(); st.done = 0; import('./sheet.js').then((m) => m.redrawIfOpen('rate')); }
  },
  save: () => ({ ...st, skipped: new Set(st.skipped), seenLater: new Set(st.seenLater) }),
  restore: (s) => Object.assign(st, s),
};
