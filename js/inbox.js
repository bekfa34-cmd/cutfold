// Inbox: footage you send to Claude and edits it sends back, through your PRIVATE GitHub repo.
// "h/<name>" branches are edits (project.json + media), "r/<name>" are raw footage (raw.json + file parts). The token you paste stays in this phone's storage.
import { addMedia, put, uid, clipDefaults } from './store.js';

export const cfg = () => JSON.parse(localStorage.getItem('cf.inbox') || '{}');
export const saveCfg = c => localStorage.setItem('cf.inbox', JSON.stringify(c));
const done = () => JSON.parse(localStorage.getItem('cf.imported') || '[]');

async function gh(path, { raw, method = 'GET', body } = {}) {
  const c = cfg();
  const r = await fetch(`https://api.github.com/repos/${c.owner}/${c.repo}${path && '/' + path}`, {
    method, body: body && JSON.stringify(body), cache: 'no-store',
    headers: { Authorization: `Bearer ${c.token}`, Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json' },
  });
  if (!r.ok) throw Object.assign(new Error(`GitHub ${r.status}: ${r.status === 401 ? 'token is wrong or expired' : r.status === 403 && method !== 'GET' ? 'token needs Contents: Read and write' : r.status === 404 ? 'repo or file not found (check name and token access)' : r.statusText}`), { status: r.status });
  return raw ? r.blob() : r.status === 204 ? null : r.json();
}

const removed = new Set(); // GitHub's branch list lags a few seconds behind a delete
export async function list(prefix = 'h/') {
  const br = await gh('branches?per_page=100');
  const seen = done();
  return br.filter(b => b.name.startsWith(prefix) && !removed.has(b.name)).map(b => ({ name: b.name, title: b.name.slice(2), sha: b.commit.sha, isNew: !seen.includes(b.commit.sha) }));
}

// ---------- phone → Claude ----------
export const PART = 20 * 1024 * 1024; // GitHub refuses very large API uploads, so big clips go up in parts
export const MAX_SEND = 2e9;
export const KINDS = { 'Short-form': 'short-form-content', 'Long-form': 'long-form-content', 'Music video': 'music-video' };
const b64 = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => rej(f.error); f.readAsDataURL(blob); });
async function sendPart(blob) {
  const body = { content: await b64(blob), encoding: 'base64' };
  for (let n = 0; ; n++) {
    try { return (await gh('git/blobs', { method: 'POST', body })).sha; }
    catch (e) { if (n === 3 || (e.status >= 400 && e.status < 500)) throw e; await new Promise(r => setTimeout(r, 1500 * 2 ** n)); }
  }
}
// job: {name, kind, notes, files}. Finished parts are remembered on the job, so calling this again after a failure resumes.
export async function sendRaw(job, onProgress = () => { }) {
  if (!(await gh('')).private) throw new Error('That repo is public. Footage only goes to a private repo.');
  job.sent ||= {};
  const total = job.files.reduce((n, f) => n + f.size, 0), tree = [], files = [];
  let up = 0;
  for (const [i, f] of job.files.entries()) {
    const name = `${String(i).padStart(2, '0')}-${f.name.replace(/[^\w.-]+/g, '_').slice(-60)}`, parts = [];
    for (let at = 0, n = 0; at < f.size; at += PART, n++) {
      const path = `media/${name}.${String(n).padStart(3, '0')}`, slice = f.slice(at, at + PART);
      onProgress(up / total, `Sending ${i + 1}/${job.files.length}: ${f.name}`);
      job.sent[path] ||= await sendPart(slice);
      parts.push(path); tree.push({ path, mode: '100644', type: 'blob', sha: job.sent[path] });
      up += slice.size;
    }
    files.push({ name, size: f.size, parts });
  }
  onProgress(1, 'Finishing…');
  const manifest = { name: job.name, style: KINDS[job.kind], notes: job.notes, files };
  tree.push({ path: 'raw.json', mode: '100644', type: 'blob', content: JSON.stringify(manifest, null, 1) });
  const t = await gh('git/trees', { method: 'POST', body: { tree } });
  const c = await gh('git/commits', { method: 'POST', body: { message: 'raw footage', tree: t.sha, parents: [] } });
  const d = new Date(), two = n => String(n).padStart(2, '0');
  const slug = job.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'footage';
  const branch = `r/${slug}-${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  await gh('git/refs', { method: 'POST', body: { ref: 'refs/heads/' + branch, sha: c.sha } });
  return branch;
}
export const removeSent = async branch => { await gh('git/refs/heads/' + branch, { method: 'DELETE' }); removed.add(branch); };
export const promptFor = branch => { const c = cfg(); return `Use the cutfold-handoff skill. My raw footage is in the private GitHub repo ${c.owner}/${c.repo}, branch ${branch}. Get it, follow the style and notes in raw.json, make the edit, and send it back to Cutfold.`; };

// ---------- Claude → phone ----------
// Turn one handoff branch into a local project.
export async function importHandoff(h, onStep) {
  const ref = encodeURIComponent(h.name);
  const read = path => gh(`contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`, { raw: true });
  const p = await toProject(JSON.parse(await (await read('project.json')).text()), m => read(m.file), h.title, onStep);
  localStorage.setItem('cf.imported', JSON.stringify([...done(), h.sha]));
  return p;
}
// Same thing from one .cutfold file: "CUTFOLD1", 4-byte length, project.json, then the media back to back.
export async function importFile(file, onStep) {
  const head = await file.slice(0, 12).arrayBuffer();
  if (new TextDecoder().decode(head.slice(0, 8)) !== 'CUTFOLD1') throw new Error('That is not a Cutfold file.');
  const start = 12 + new DataView(head).getUint32(8);
  const spec = JSON.parse(await file.slice(12, start).text());
  if (Object.values(spec.media || {}).some(m => start + m.at + m.size > file.size)) throw new Error('The file is incomplete. Download it again.');
  return toProject(spec, m => file.slice(start + m.at, start + m.at + m.size), file.name, onStep);
}
async function toProject(spec, read, title, onStep = () => { }) {
  const map = {}, entries = Object.entries(spec.media || {});
  let i = 0;
  for (const [key, m] of entries) {
    onStep(`Loading ${++i}/${entries.length}: ${m.file}`);
    const typed = new Blob([await read(m)], { type: m.mime || (m.type === 'image' ? 'image/jpeg' : m.type === 'audio' ? 'audio/mp4' : 'video/mp4') });
    map[key] = (await addMedia(typed, m.name || m.file)).id;
  }
  const fix = it => clipDefaults({ ...it, id: uid(), media: map[it.media] });
  const p = {
    id: uid(), name: spec.name || title, width: spec.width || 1080, height: spec.height || 1920, fps: spec.fps || 30, bg: spec.bg || '#000000',
    filter: spec.filter || 'none', clips: (spec.clips || []).map(fix), overlays: (spec.overlays || []).map(fix),
    texts: (spec.texts || []).map(t => ({ ...t, id: uid() })), audio: (spec.audio || []).map(fix),
    from: 'claude', notes: spec.notes || '', updated: Date.now(),
  };
  await put('projects', p.id, p);
  return p;
}
