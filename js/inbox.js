// Inbox: projects Claude sends from the Mac. Each handoff is a branch "h/<name>" in your PRIVATE
// GitHub repo holding project.json + media files. The token you paste stays in this phone's storage.
import { addMedia, put, uid, clipDefaults } from './store.js';

export const cfg = () => JSON.parse(localStorage.getItem('cf.inbox') || '{}');
export const saveCfg = c => localStorage.setItem('cf.inbox', JSON.stringify(c));
const done = () => JSON.parse(localStorage.getItem('cf.imported') || '[]');

async function gh(path, raw) {
  const c = cfg();
  const r = await fetch(`https://api.github.com/repos/${c.owner}/${c.repo}/${path}`, {
    headers: { Authorization: `Bearer ${c.token}`, Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json' }, cache: 'no-store',
  });
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${r.status === 401 ? 'token is wrong or expired' : r.status === 404 ? 'repo or file not found (check name and token access)' : r.statusText}`);
  return raw ? r.blob() : r.json();
}

export async function list() {
  const c = cfg(); if (!c.owner || !c.repo || !c.token) return null;
  const br = await gh('branches?per_page=100');
  const seen = done();
  return br.filter(b => b.name.startsWith('h/')).map(b => ({ name: b.name, title: b.name.slice(2), sha: b.commit.sha, isNew: !seen.includes(b.commit.sha) }));
}

// Download one handoff and turn it into a local project.
export async function importHandoff(h, onStep = () => { }) {
  const ref = encodeURIComponent(h.name);
  const spec = JSON.parse(await (await gh(`contents/project.json?ref=${ref}`, true)).text());
  const map = {}, entries = Object.entries(spec.media || {});
  let i = 0;
  for (const [key, m] of entries) {
    onStep(`Downloading ${++i}/${entries.length}: ${m.file}`);
    const blob = await gh(`contents/${m.file.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`, true);
    const typed = new Blob([blob], { type: m.mime || (m.type === 'image' ? 'image/jpeg' : m.type === 'audio' ? 'audio/mp4' : 'video/mp4') });
    map[key] = (await addMedia(typed, m.file)).id;
  }
  const fix = it => clipDefaults({ ...it, id: uid(), media: map[it.media] });
  const p = {
    id: uid(), name: spec.name || h.title, width: spec.width || 1080, height: spec.height || 1920, fps: spec.fps || 30, bg: spec.bg || '#000000',
    filter: spec.filter || 'none', clips: (spec.clips || []).map(fix), overlays: (spec.overlays || []).map(fix),
    texts: (spec.texts || []).map(t => ({ ...t, id: uid() })), audio: (spec.audio || []).map(fix),
    from: 'claude', notes: spec.notes || '', updated: Date.now(),
  };
  await put('projects', p.id, p);
  localStorage.setItem('cf.imported', JSON.stringify([...done(), h.sha]));
  return p;
}
