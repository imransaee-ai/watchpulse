// Sync between devices through one secret GitHub Gist in Imran's own
// GitHub account. The token stays on each device and goes only to GitHub.
const API = 'https://api.github.com';
const FILE = 'watchpulse-data.json';
const DESC = 'WatchPulse sync (private app data)';

export class SyncError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

async function gh(token, path, opts = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      ...opts,
      headers: { accept: 'application/vnd.github+json', authorization: 'Bearer ' + token, 'x-github-api-version': '2022-11-28', ...(opts.body ? { 'content-type': 'application/json' } : {}) },
    });
  } catch { throw new SyncError('GitHub could not be reached. Your changes are safe on this device and will sync later.', 0); }
  if (res.status === 401) throw new SyncError('GitHub did not accept the sync token. It may have expired: make a new one in Settings.', 401);
  if (res.status === 403 || res.status === 404) throw new SyncError('The sync token is missing permission for Gists.', res.status);
  if (!res.ok) throw new SyncError('GitHub answered with an error (' + res.status + ').', res.status);
  return res.status === 204 ? null : res.json();
}

// Finds the WatchPulse gist, so a second device only needs the token.
export async function findGist(token) {
  for (let page = 1; page <= 5; page++) {
    const list = await gh(token, `/gists?per_page=100&page=${page}`);
    const hit = list.find((g) => g.description === DESC && g.files && g.files[FILE]);
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  return null;
}

export async function createGist(token, data) {
  const g = await gh(token, '/gists', { method: 'POST', body: JSON.stringify({ description: DESC, public: false, files: { [FILE]: { content: JSON.stringify(data) } } }) });
  return g.id;
}

export async function readGist(token, id) {
  const g = await gh(token, `/gists/${id}`);
  const f = g.files && g.files[FILE];
  if (!f) return null;
  let text = f.content;
  if (f.truncated && f.raw_url) {
    const r = await fetch(f.raw_url);
    if (!r.ok) throw new SyncError('Could not read the full sync file from GitHub.', r.status);
    text = await r.text();
  }
  try { return JSON.parse(text); } catch { throw new SyncError('The sync file on GitHub is damaged. Restore from a backup in Settings.', 0); }
}

export async function writeGist(token, id, data) {
  await gh(token, `/gists/${id}`, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify(data) } } }) });
}

export async function whoami(token) { const u = await gh(token, '/user'); return u.login; }
