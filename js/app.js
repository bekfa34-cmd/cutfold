// Cutfold UI: home (projects + Claude inbox), editor (preview, timeline, context toolbar, sheets), export.
import { Engine, FILTERS, TRANSITIONS, TEXT_ANIMS, layout, renderText } from './engine.js';
import { put, del, all, uid, addMedia, loadMedia, poster, clipDefaults } from './store.js';
import * as inbox from './inbox.js';

const VERSION = '1.1.0';
const $ = s => document.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v;
    else if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmt = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60), f = Math.floor((t % 1) * 10); return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${f}`; };
const short = t => t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}` : `${+t.toFixed(1)}s`;
const clone = o => JSON.parse(JSON.stringify(o));

const RATIOS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350], '3:4': [1080, 1440] };
const FONTS = { System: 'Inter, system-ui, -apple-system, sans-serif', Rounded: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif', Serif: '"New York", Georgia, serif', Mono: 'ui-monospace, Menlo, monospace', Condensed: '"Avenir Next Condensed", "Arial Narrow", sans-serif' };
const PRESETS = {
  Clean: { color: '#ffffff', stroke: '', box: '', shadow: true, weight: 800 },
  'Bek pink': { color: '#C1798D', stroke: '#ffffff', box: '', shadow: false, weight: 900, size: 120 },
  Chip: { color: '#C1798D', stroke: '', box: '#ffffff', shadow: false, weight: 800 },
  Bold: { color: '#ffffff', stroke: '#000000', box: '', shadow: false, weight: 900 },
  'Dark box': { color: '#ffffff', stroke: '', box: '#53393A', shadow: false, weight: 700 },
  Caption: { color: '#ffffff', stroke: '#000000', box: '', shadow: true, weight: 800, size: 44 },
};
const SWATCHES = ['#ffffff', '#000000', '#C1798D', '#F7EDEE', '#53393A', '#835965', '#FFD84D', '#4DD8FF'];
const ARR = { main: 'clips', ov: 'overlays', text: 'texts', au: 'audio' };

let p = null, media = {}, eng = null, sel = null, zoom = 60, undo = [], redo = [], saveT = 0, busy = false, sheetName = null;
const thumbs = {};
const cv = $('#cv'), tl = $('#tl'), inner = $('#tl-inner'), stage = $('#stage');

// ---------- small UI helpers ----------
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600); }
function modal(...kids) { $('#modal-box').replaceChildren(...kids.filter(k => k != null)); $('#modal').hidden = false; }
function closeModal() { $('#modal').hidden = true; $('#modal-box').replaceChildren(); }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && !busy) closeModal(); });
function ask(title, value, cb) {
  const inp = h('input', { class: 'field', value });
  modal(h('h3', {}, title), inp, h('button', { class: 'primary', onclick: () => { closeModal(); cb(inp.value.trim()); } }, 'Save'));
  setTimeout(() => inp.focus(), 50);
}
function confirmBox(title, text, yes, cb) {
  modal(h('h3', {}, title), h('p', { class: 'muted' }, text), h('button', { class: 'danger', onclick: () => { closeModal(); cb(); } }, yes), h('button', { class: 'ghost', onclick: closeModal }, 'Cancel'));
}
function pick(input) { return new Promise(res => { input.value = ''; input.onchange = () => res([...input.files]); input.click(); }); }
async function importFiles(files) {
  busy = true; const msg = h('p', {}, 'Importing…'); modal(h('h3', {}, 'Adding media'), msg);
  const out = [];
  try {
    for (const [i, f] of files.entries()) { msg.textContent = `Importing ${i + 1}/${files.length}: ${f.name}`; const m = await addMedia(f, f.name); media[m.id] = m; out.push(m); }
  } finally { busy = false; closeModal(); }
  return out;
}
const mediaIds = q => [...q.clips, ...q.overlays, ...q.audio].map(i => i.media);
const newClip = m => clipDefaults({ id: uid(), media: m.id, dur: m.type === 'image' ? 3 : m.duration });
const blank = (w, hh) => ({ id: uid(), name: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' edit', width: w, height: hh, fps: 30, bg: '#000000', filter: 'none', clips: [], overlays: [], texts: [], audio: [], notes: '', updated: Date.now() });

// ---------- home ----------
async function showHome() {
  if (eng) eng.pause(); closeSheet();
  $('#editor').hidden = true; $('#home').hidden = false;
  const ps = (await all('projects')).sort((a, b) => b.updated - a.updated);
  $('#projects').replaceChildren(...ps.map(card)); $('#empty').hidden = ps.length > 0;
  refreshInbox();
}
function card(q) {
  const dur = layout(q);
  return h('div', { class: 'card' },
    h('button', { class: 'thumb', style: q.thumb ? `background-image:url("${q.thumb}")` : '', onclick: () => openEditor(q), 'aria-label': 'Open ' + q.name },
      q.from === 'claude' ? h('span', { class: 'badge' }, 'Claude') : null, h('span', { class: 'dur' }, short(dur))),
    h('div', { class: 'card-meta' }, h('b', {}, q.name), h('button', { class: 'icon-btn sm', onclick: () => projectMenu(q), 'aria-label': 'Project options' }, '⋯')));
}
function projectMenu(q) {
  modal(h('h3', {}, q.name),
    h('button', { class: 'ghost', onclick: () => ask('Rename', q.name, async v => { if (v) { q.name = v; await put('projects', q.id, q); showHome(); } }) }, 'Rename'),
    h('button', { class: 'ghost', onclick: async () => { const c = clone(q); c.id = uid(); c.name += ' copy'; c.updated = Date.now(); await put('projects', c.id, c); closeModal(); showHome(); } }, 'Duplicate'),
    h('button', { class: 'danger', onclick: () => confirmBox('Delete project?', `"${q.name}" and its media will be removed from this phone. This can't be undone.`, 'Delete', () => deleteProject(q)) }, 'Delete'));
}
async function deleteProject(q) {
  await del('projects', q.id);
  const used = new Set((await all('projects')).flatMap(mediaIds));
  for (const id of new Set(mediaIds(q))) if (!used.has(id)) await del('media', id);
  showHome();
}
function newProject() {
  let ratio = '9:16';
  const go = async withClips => {
    const [w, hh] = RATIOS[ratio], q = blank(w, hh);
    if (withClips) { const files = await pick($('#file')); if (!files.length) return; q.clips = (await importFiles(files)).map(newClip); }
    closeModal(); await put('projects', q.id, q); openEditor(q);
  };
  modal(h('h3', {}, 'New project'), h('p', { class: 'muted' }, 'Shape'), chips(Object.keys(RATIOS), () => ratio, v => ratio = v),
    h('button', { class: 'primary', onclick: () => go(true) }, 'Choose clips'), h('button', { class: 'ghost', onclick: () => go(false) }, 'Start empty'));
}
async function refreshInbox() {
  const sub = $('#inbox-sub'), lst = $('#inbox-list');
  const file = h('button', { class: 'ghost sm', onclick: openFile }, 'Open a .cutfold file');
  if (!inbox.cfg().token) { sub.textContent = 'Send footage to Claude and get the edit back here.'; lst.replaceChildren(h('button', { class: 'ghost sm', onclick: settings }, 'Set up'), file); return; }
  sub.textContent = 'Checking…'; lst.replaceChildren();
  try {
    const [l, sent] = await Promise.all([inbox.list(), inbox.list('r/')]), n = l.filter(x => x.isNew).length;
    sub.textContent = l.length ? `${n} new · ${l.length} total` : 'No edits back yet.';
    lst.replaceChildren(...l.map(x => h('button', { class: 'inbox-item' + (x.isNew ? ' new' : ''), onclick: () => takeHandoff(x) }, h('span', {}, x.title), h('small', {}, x.isNew ? 'New' : 'Get again'))),
      ...sent.map(x => h('button', { class: 'inbox-item', onclick: () => sentMenu(x.name) }, h('span', {}, x.title), h('small', {}, 'Footage sent'))), file);
  } catch (e) { sub.textContent = e.message; lst.replaceChildren(h('button', { class: 'ghost sm', onclick: settings }, 'Settings'), file); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy && !$('#home').hidden) refreshInbox(); });
async function runImport(title, job) {
  busy = true; const msg = h('p', {}, 'Starting…');
  modal(h('h3', {}, `Importing "${title}"`), msg, h('p', { class: 'muted' }, 'Keep the app open until it finishes.'));
  try { const q = await job(s => msg.textContent = s); busy = false; closeModal(); openEditor(q); }
  catch (e) { busy = false; msg.textContent = 'Failed: ' + e.message; }
}
const takeHandoff = x => runImport(x.title, s => inbox.importHandoff(x, s));
async function openFile() { const [f] = await pick($('#file-cutfold')); if (f) runImport(f.name, s => inbox.importFile(f, s)); }
function sendFootage() {
  if (!inbox.cfg().token) { settings(); return; }
  const job = { kind: 'Short-form', files: [] };
  const name = h('input', { class: 'field', placeholder: 'Gym day' }), notes = h('textarea', { class: 'field', rows: 4, placeholder: 'What it is, the vibe, what must be in it, how long' });
  const files = h('div', { class: 'muted sm' }), msg = h('p', { class: 'muted', role: 'status' }), bar = h('i'), send = h('button', { class: 'primary', onclick: go }, 'Send to Claude');
  const size = () => job.files.reduce((n, f) => n + f.size, 0);
  const draw = () => {
    files.replaceChildren(job.files.length ? `${job.files.length} files · ${Math.ceil(size() / 1e6)} MB ` : 'Nothing picked yet.', job.files.length ? h('button', { class: 'ghost sm', onclick: () => { if (!busy) { job.files = []; job.sent = {}; draw(); } } }, 'Clear') : '');
    send.disabled = !job.files.length;
  };
  const add = async input => { const f = await pick(input); if (busy) return; job.files.push(...f); draw(); };
  async function go() {
    if (size() > inbox.MAX_SEND) { msg.textContent = 'That is over 2 GB. Send fewer or shorter clips.'; return; }
    Object.assign(job, { name: name.value.trim() || job.kind, notes: notes.value.trim() });
    busy = true; send.disabled = true;
    const lock = await navigator.wakeLock?.request('screen').catch(() => null); // a sleeping phone stops the upload
    try {
      const branch = await inbox.sendRaw(job, (f, s) => { bar.style.width = f * 100 + '%'; msg.textContent = s + ' · Keep the app open.'; });
      busy = false; refreshInbox(); sentMenu(branch);
    } catch (e) { busy = false; send.disabled = false; send.textContent = 'Try again'; msg.textContent = 'Stopped: ' + e.message + '. Trying again continues where it stopped.'; }
    finally { lock?.release(); }
  }
  draw();
  modal(h('h3', {}, 'Send footage to Claude'), chips(Object.keys(inbox.KINDS), () => job.kind, v => job.kind = v),
    h('label', {}, 'Name', name), h('label', {}, 'Notes for Claude', notes),
    h('button', { class: 'ghost', onclick: () => add($('#file')) }, 'Add clips or photos'), h('button', { class: 'ghost', onclick: () => add($('#file-audio')) }, 'Add a song'),
    files, h('div', { class: 'bar' }, bar), msg, send, h('button', { class: 'ghost', onclick: () => { if (!busy) closeModal(); } }, 'Cancel'));
}
function sentMenu(branch) {
  const text = h('textarea', { class: 'field', rows: 5, readOnly: true, value: inbox.promptFor(branch) });
  modal(h('h3', {}, 'Footage sent'), h('p', { class: 'muted' }, 'Paste this into Claude Duet. The edit shows up here under "From Claude" when it is done.'), text,
    h('button', { class: 'primary', onclick: async () => { try { await navigator.clipboard.writeText(text.value); toast('Copied'); } catch { text.select(); toast('Hold the text to copy it'); } } }, 'Copy message'),
    h('button', { class: 'danger', onclick: () => confirmBox('Remove sent footage?', `The uploaded copy "${branch.slice(2)}" is deleted from GitHub. Your phone's own clips stay. This can't be undone.`, 'Remove', async () => { try { await inbox.removeSent(branch); } catch (e) { toast(e.message); } refreshInbox(); }) }, 'Remove uploaded footage'),
    h('button', { class: 'ghost', onclick: closeModal }, 'Done'));
}
function settings() {
  const c = inbox.cfg();
  const o = h('input', { class: 'field', value: c.owner || 'bekfa34-cmd', autocapitalize: 'off' }), r = h('input', { class: 'field', value: c.repo || 'cutfold-inbox', autocapitalize: 'off' });
  const t = h('input', { class: 'field', type: 'password', value: c.token || '', placeholder: 'github_pat_…', autocomplete: 'off' });
  modal(h('h3', {}, 'Claude inbox'),
    h('p', { class: 'muted' }, 'Paste a fine-grained GitHub token with Contents: Read and write, for your private inbox repo only. It stays on this phone.'),
    h('label', {}, 'Owner', o), h('label', {}, 'Repo', r), h('label', {}, 'Token', t),
    h('button', { class: 'primary', onclick: () => { inbox.saveCfg({ owner: o.value.trim(), repo: r.value.trim(), token: t.value.trim() }); closeModal(); refreshInbox(); } }, 'Save'),
    h('p', { class: 'muted sm' }, `Cutfold ${VERSION}`));
}
$('#btn-new').onclick = newProject;
$('#btn-send').onclick = sendFootage;
$('#btn-settings').onclick = settings;

// ---------- editor ----------
async function openEditor(q) {
  Object.values(media).forEach(m => URL.revokeObjectURL(m.url));
  p = q; undo = []; redo = []; sel = null;
  media = await loadMedia([...new Set(mediaIds(p))]);
  if (!eng) { eng = new Engine(cv, media); eng.onTime = onTime; eng.onEnd = () => $('#btn-play').textContent = '▶'; }
  else { eng.pause(); for (const id of [...eng.els.keys()]) eng.dropItem(id); eng.media = media; }
  eng.setProject(p); eng.seek(0);
  $('#home').hidden = true; $('#editor').hidden = false; $('#btn-play').textContent = '▶';
  $('#proj-name').textContent = p.name;
  const n = $('#notes'); n.hidden = !p.notes;
  if (p.notes) n.replaceChildren(h('span', {}, '✦ Claude: ' + p.notes), h('button', { onclick: () => n.hidden = true, 'aria-label': 'Hide note' }, '✕'));
  fitCanvas(); renderTL(); tools(); updateTC(); scrollTo(0);
  for (const m of Object.values(media)) if (thumbs[m.id] == null) { thumbs[m.id] = ''; poster(m).then(u => { thumbs[m.id] = u; if (p) renderTL(); }); }
}
function changed() {
  eng.p = p;
  if (cv.width !== p.width || cv.height !== p.height) { eng.setProject(p); fitCanvas(); } else { eng.dur = layout(p); eng.dirty = true; }
  if (eng.t > eng.dur) eng.seek(eng.dur); else eng._sync(false);
  renderTL(); updateTC(); drawBox();
  clearTimeout(saveT); saveT = setTimeout(save, 400);
}
const quick = () => { eng.p = p; eng.dur = layout(p); eng.dirty = true; updateTC(); };
function save() { if (!p) return; p.updated = Date.now(); p.thumb = thumbs[p.clips[0]?.media] || p.thumb || ''; return put('projects', p.id, p); }
function snap() { const s = JSON.stringify(p); if (undo[undo.length - 1] === s) return; undo.push(s); if (undo.length > 80) undo.shift(); redo = []; }
function step(from, to) { if (!from.length) return; to.push(JSON.stringify(p)); p = JSON.parse(from.pop()); if (sel && !cur()) sel = null; closeSheet(); changed(); tools(); }
const cur = () => sel && p[ARR[sel.kind]].find(i => i.id === sel.id);
const isOn = it => eng.t >= it.start && eng.t < it.start + it.dur;
function select(s) { sel = s; closeSheet(); renderTL(); tools(); drawBox(); }
function updateTC() { $('#tc').textContent = `${fmt(eng.t)} / ${fmt(eng.dur)}`; }
function onTime(t) { updateTC(); scrollTo(t); drawBox(); }
function fitCanvas() {
  const r = stage.getBoundingClientRect(), s = Math.min(r.width / p.width, r.height / p.height);
  cv.style.width = p.width * s + 'px'; cv.style.height = p.height * s + 'px'; drawBox();
}
window.addEventListener('resize', () => { if (p && !$('#editor').hidden) { fitCanvas(); renderTL(); scrollTo(eng.t); } });

function togglePlay() {
  if (eng.playing) { eng.pause(); $('#btn-play').textContent = '▶'; }
  else { eng.play(); $('#btn-play').textContent = '❚❚'; }
}
$('#btn-play').onclick = togglePlay;
$('#btn-undo').onclick = () => step(undo, redo);
$('#btn-redo').onclick = () => step(redo, undo);
$('#btn-full').onclick = () => { zoom = clamp((tl.clientWidth - 40) / Math.max(1, eng.dur), 8, 400); renderTL(); scrollTo(eng.t); };
$('#btn-back').onclick = async () => { clearTimeout(saveT); await save(); p = null; showHome(); };
$('#proj-name').onclick = () => ask('Project name', p.name, v => { if (v) { p.name = v; $('#proj-name').textContent = v; save(); } });
$('#btn-export').onclick = exportVideo;
document.addEventListener('keydown', e => {
  if (!p || $('#editor').hidden || e.target.matches('input,textarea')) return;
  if (e.key === ' ') { e.preventDefault(); togglePlay(); }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); }
});

// ---------- timeline ----------
let progScroll = false;
function scrollTo(t) { const x = t * zoom; if (Math.abs(tl.scrollLeft - x) < 1) return; progScroll = true; tl.scrollLeft = x; }
tl.addEventListener('scroll', () => {
  if (progScroll) { progScroll = false; return; }
  if (!eng || eng.playing || !p) return;
  eng.seek(tl.scrollLeft / zoom); updateTC(); drawBox();
});
tl.addEventListener('pointerdown', () => { if (eng && eng.playing) togglePlay(); });
tl.addEventListener('click', e => { if (sel && !e.target.closest('.it,.tr-btn,.add-btn')) select(null); });
let pz = null;
const dist = ts => Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY);
tl.addEventListener('touchstart', e => { if (e.touches.length === 2) pz = { d: dist(e.touches), z: zoom }; }, { passive: true });
tl.addEventListener('touchmove', e => { if (pz && e.touches.length === 2) { e.preventDefault(); setZoom(pz.z * dist(e.touches) / pz.d); } }, { passive: false });
tl.addEventListener('touchend', e => { if (e.touches.length < 2) pz = null; });
tl.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY / 100)); } }, { passive: false });
function setZoom(z) { const t = eng.t; zoom = clamp(z, 8, 400); renderTL(); scrollTo(t); }

function renderTL() {
  if (!p) return;
  const dur = eng.dur || 0;
  inner.style.width = dur * zoom + 80 + 'px';
  const stepS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * zoom >= 56) || 600, ticks = [];
  for (let t = 0; t <= dur + stepS; t += stepS) ticks.push(h('span', { style: `left:${t * zoom}px` }, short(t)));
  $('#ruler').replaceChildren(...ticks);
  $('#tr-main').replaceChildren(...p.clips.flatMap((c, i) => [item('main', c), i > 0 ? h('button', {
    class: 'tr-btn' + (c._td ? ' on' : ''), style: `left:${(c.start + (c._td || 0) / 2) * zoom}px`, 'aria-label': 'Transition',
    onclick: e => { e.stopPropagation(); select({ kind: 'main', id: c.id }); openSheet('Transition'); },
  }, '⇄') : []].flat()), h('button', { class: 'add-btn', style: `left:${dur * zoom + 10}px`, onclick: e => { e.stopPropagation(); addClips(); }, 'aria-label': 'Add clips' }, '+'));
  $('#tr-ov').replaceChildren(...p.overlays.map(o => item('ov', o)));
  $('#tr-text').replaceChildren(...p.texts.map(x => item('text', x)));
  $('#tr-au').replaceChildren(...p.audio.map(a => item('au', a)));
}
function item(kind, it) {
  const m = media[it.media], isSel = sel && sel.id === it.id;
  const e = h('div', { class: `it ${kind}${isSel ? ' sel' : ''}`, style: `left:${it.start * zoom}px;width:${Math.max(6, it.dur * zoom)}px` });
  if ((kind === 'main' || kind === 'ov') && thumbs[it.media]) e.style.backgroundImage = `url("${thumbs[it.media]}")`;
  const lbl = kind === 'text' ? it.content.split('\n')[0] : kind === 'au' ? '♪ ' + (m?.name || 'audio') : (it.speed && it.speed !== 1 ? it.speed + 'x' : '');
  e.append(h('span', { class: 'lbl' }, lbl));
  if (it.muted || (kind === 'main' && p.muteVideo)) e.append(h('span', { class: 'mute' }, '🔇'));
  e.onclick = ev => { ev.stopPropagation(); if (e._moved) return; select(isSel ? null : { kind, id: it.id }); };
  if (isSel) { e.append(handle(e, kind, it, 'l'), handle(e, kind, it, 'r')); if (kind !== 'main') dragBody(e, it); }
  return e;
}
function handle(box, kind, it, side) {
  const e = h('b', { class: 'hd ' + side, onclick: ev => ev.stopPropagation() });
  e.onpointerdown = ev => {
    ev.stopPropagation(); ev.preventDefault(); e.setPointerCapture(ev.pointerId); snap();
    const x0 = ev.clientX, o = { start: it.start, dur: it.dur, trim: it.trim || 0 }, m = media[it.media], sp = it.speed || 1;
    const hasSrc = kind !== 'text' && m && m.type !== 'image';
    e.onpointermove = mv => {
      let d = (mv.clientX - x0) / zoom;
      if (side === 'l') {
        let lo = -Infinity; if (kind !== 'main') lo = -o.start; if (hasSrc) lo = Math.max(lo, -o.trim / sp);
        d = clamp(d, lo, o.dur - 0.2); it.dur = o.dur - d;
        if (hasSrc) it.trim = o.trim + d * sp; if (kind !== 'main') it.start = o.start + d;
      } else it.dur = clamp(o.dur + d, 0.2, hasSrc ? (m.duration - o.trim) / sp : 36000);
      box.style.left = it.start * zoom + 'px'; box.style.width = it.dur * zoom + 'px';
      quick(); eng.seek(side === 'l' ? it.start : it.start + it.dur - 0.04);
    };
    e.onpointerup = e.onpointercancel = () => { e.onpointermove = null; setTimeout(() => { changed(); scrollTo(eng.t); }, 0); };
  };
  return e;
}
function dragBody(e, it) {
  e.style.touchAction = 'none';
  e.onpointerdown = ev => {
    if (ev.target.classList.contains('hd')) return;
    const x0 = ev.clientX, s0 = it.start; let moved = false; e.setPointerCapture(ev.pointerId);
    e.onpointermove = mv => {
      if (!moved && Math.abs(mv.clientX - x0) < 5) return;
      if (!moved) { snap(); moved = true; }
      it.start = Math.max(0, s0 + (mv.clientX - x0) / zoom); e.style.left = it.start * zoom + 'px'; quick();
    };
    e.onpointerup = e.onpointercancel = () => { e.onpointermove = null; if (moved) { e._moved = true; setTimeout(changed, 0); } };
  };
}

// ---------- preview: tap to select, drag to move, pinch to scale/rotate ----------
function boxOf(kind, it) {
  const W = p.width, H = p.height, cx = W * (0.5 + (it.x || 0)), cy = H * (0.5 + (it.y || 0)), s = it.scale || 1;
  if (kind === 'text') { const c = eng.textCache.get(it.id) || renderText(it); return { cx, cy, w: c.width * s, h: c.height * s }; }
  const m = media[it.media]; if (!m) return null;
  const mw = m.w || W, mh = m.h || H, b = (kind === 'main' && (it.fit || 'cover') === 'cover') ? Math.max(W / mw, H / mh) : Math.min(W / mw, H / mh);
  return { cx, cy, w: mw * b * s, h: mh * b * s };
}
function hitTest(x, y) {
  for (const [kind, arr] of [['text', p.texts], ['ov', p.overlays]]) for (const it of [...arr].reverse()) {
    if (!isOn(it)) continue; const b = boxOf(kind, it);
    if (b && Math.abs(x - b.cx) <= Math.max(b.w / 2, 50) && Math.abs(y - b.cy) <= Math.max(b.h / 2, 50)) return { kind, id: it.id };
  }
  return null;
}
function drawBox() {
  const hd = $('#handles'), it = cur();
  if (!p || !it || (sel.kind !== 'text' && sel.kind !== 'ov') || !isOn(it)) return hd.replaceChildren();
  const b = boxOf(sel.kind, it); if (!b) return hd.replaceChildren();
  const r = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect(), k = r.width / p.width;
  const el = hd.firstChild || hd.appendChild(h('div', { class: 'box' }));
  el.style.cssText = `left:${r.left - sr.left + b.cx * k}px;top:${r.top - sr.top + b.cy * k}px;width:${b.w * k}px;height:${b.h * k}px;transform:translate(-50%,-50%) rotate(${it.rot || 0}deg)`;
}
const ptrs = new Map(); let drag = null;
const toCanvas = (x, y) => { const r = cv.getBoundingClientRect(); return [(x - r.left) / r.width * p.width, (y - r.top) / r.height * p.height]; };
const pinchOf = () => { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), ang: Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
function startDrag(it, cx, cy) { const [x, y] = toCanvas(cx, cy); drag = { it, x0: x, y0: y, cx0: cx, cy0: cy, ox: it.x || 0, oy: it.y || 0, moved: drag?.moved || false }; }
stage.addEventListener('pointerdown', ev => {
  if (!p || ev.target.closest('.notes')) return;
  ptrs.set(ev.pointerId, [ev.clientX, ev.clientY]); stage.setPointerCapture(ev.pointerId);
  if (ptrs.size === 2 && drag) { const q = pinchOf(); drag.pinch = { ...q, s: drag.it.scale || 1, r: drag.it.rot || 0 }; return; }
  if (ptrs.size > 1) return;
  if (eng.playing) togglePlay();
  const hit = hitTest(...toCanvas(ev.clientX, ev.clientY));
  if (!hit) { drag = null; if (sel) select(null); return; }
  if (!sel || sel.id !== hit.id) select(hit);
  drag = null; startDrag(cur(), ev.clientX, ev.clientY);
});
stage.addEventListener('pointermove', ev => {
  if (!ptrs.has(ev.pointerId)) return; ptrs.set(ev.pointerId, [ev.clientX, ev.clientY]); if (!drag) return;
  const it = drag.it;
  if (!drag.moved) { if (!drag.pinch && Math.hypot(ev.clientX - drag.cx0, ev.clientY - drag.cy0) < 4) return; snap(); drag.moved = true; }
  if (drag.pinch && ptrs.size === 2) {
    const q = pinchOf(); it.scale = clamp(drag.pinch.s * q.d / drag.pinch.d, 0.05, 10);
    let r = drag.pinch.r + (q.ang - drag.pinch.ang) * 180 / Math.PI; const n = Math.round(r / 90) * 90; if (Math.abs(r - n) < 4) r = n; it.rot = Math.round(r);
  } else if (ptrs.size === 1) {
    const [x, y] = toCanvas(ev.clientX, ev.clientY);
    let nx = drag.ox + (x - drag.x0) / p.width, ny = drag.oy + (y - drag.y0) / p.height;
    if (Math.abs(nx) < 0.012) nx = 0; if (Math.abs(ny) < 0.012) ny = 0; // snap to center
    it.x = nx; it.y = ny;
  }
  eng.dirty = true; drawBox();
});
const ptrUp = ev => {
  ptrs.delete(ev.pointerId); if (!drag) return;
  if (drag.pinch && ptrs.size < 2) { drag.pinch = null; if (ptrs.size === 1) { const [c] = ptrs.values(); startDrag(drag.it, c[0], c[1]); } }
  if (!ptrs.size) { if (drag.moved) changed(); drag = null; }
};
stage.addEventListener('pointerup', ptrUp); stage.addEventListener('pointercancel', ptrUp);

// ---------- context toolbar ----------
function tools() {
  const it = cur(), k = it ? sel.kind : 'none', S = n => () => openSheet(n);
  const common = [['✂', 'Split', split], ['⧉', 'Duplicate', duplicate], ['🗑', 'Delete', remove]];
  const defs = {
    none: [['＋', 'Clips', addClips], ['♪', 'Audio', addAudio], ['T', 'Text', () => editText(null)], ['▣', 'Overlay', addOverlay],
      ['◐', 'Filters', S('Filters')], ['▭', 'Ratio', S('Ratio')], ['■', 'Canvas', S('Canvas')], [p?.muteVideo ? '🔇' : '🔊', p?.muteVideo ? 'Clips muted' : 'Clip sound', toggleMuteAll]],
    main: [['✂', 'Split', split], ['⏩', 'Speed', S('Speed')], ['🔊', 'Volume', S('Volume')], ['◑', 'Fade', S('Fade')], ['◐', 'Filters', S('Filters')],
      ['☀', 'Adjust', S('Adjust')], ['⤧', 'Transform', S('Transform')], ['⛶', it?.fit === 'contain' ? 'Fit: whole' : 'Fit: fill', toggleFit], ['⇄', 'Transition', S('Transition')],
      ['◀', 'Move', () => move(-1)], ['▶', 'Move', () => move(1)], ['⧉', 'Duplicate', duplicate], ['🗑', 'Delete', remove]],
    ov: [['⤧', 'Transform', S('Transform')], ['◍', 'Opacity', S('Opacity')], ['✦', 'Anim', S('Anim')], ['◐', 'Filters', S('Filters')], ['☀', 'Adjust', S('Adjust')], ['🔊', 'Volume', S('Volume')], ['⏩', 'Speed', S('Speed')], ...common],
    text: [['✎', 'Edit', () => editText(it)], ['Aa', 'Style', S('Style')], ['✦', 'Anim', S('Anim')], ['⤧', 'Transform', S('Transform')], ...common],
    au: [['🔊', 'Volume', S('Volume')], ['◑', 'Fade', S('Fade')], ['⏩', 'Speed', S('Speed')], ...common],
  }[k];
  const back = it ? [h('button', { class: 'tool back', onclick: () => select(null), 'aria-label': 'Deselect' }, h('span', { class: 'ti' }, '‹'), h('small', {}, { main: 'Clip', ov: 'Overlay', text: 'Text', au: 'Audio' }[k]))] : [];
  $('#tools').replaceChildren(...back, ...defs.map(([icon, label, fn]) => h('button', { class: 'tool', onclick: fn }, h('span', { class: 'ti' }, icon), h('small', {}, label))));
}
async function addClips() {
  const files = await pick($('#file')); if (!files.length) return;
  const ms = await importFiles(files); snap();
  let i = p.clips.findIndex(c => eng.t < c.start + c.dur); i = i < 0 ? p.clips.length : i + 1;
  const cs = ms.map(newClip); p.clips.splice(i, 0, ...cs); fetchThumbs(ms); changed();
}
async function addOverlay() {
  const files = await pick($('#file')); if (!files.length) return;
  const ms = await importFiles(files); snap();
  for (const m of ms) { const o = { ...newClip(m), start: eng.t, scale: 0.5, anim: 'fade', animOut: 'none' }; delete o.transition; p.overlays.push(o); sel = { kind: 'ov', id: o.id }; }
  fetchThumbs(ms); changed(); tools();
}
async function addAudio() {
  const files = await pick($('#file-audio')); if (!files.length) return;
  const [m] = await importFiles(files); snap();
  const rest = eng.dur - eng.t, a = { id: uid(), media: m.id, start: eng.t, dur: rest > 1 ? Math.min(m.duration, rest) : m.duration, trim: 0, speed: 1, volume: 1, fadeIn: 0, fadeOut: 1 };
  p.audio.push(a); sel = { kind: 'au', id: a.id }; changed(); tools();
}
function fetchThumbs(ms) { for (const m of ms) poster(m).then(u => { thumbs[m.id] = u; renderTL(); }); }
function editText(it) {
  const ta = h('textarea', { class: 'field', rows: 3, value: it ? it.content : '', placeholder: 'Type something' });
  modal(h('h3', {}, it ? 'Edit text' : 'Add text'), ta, h('button', {
    class: 'primary', onclick: () => {
      const v = ta.value.replace(/\s+$/, ''); closeModal(); if (!v.trim()) return; snap();
      if (it) it.content = v;
      else {
        const rest = eng.dur - eng.t;
        const x = { id: uid(), content: v, start: eng.t, dur: rest > 1 ? Math.min(3, rest) : 3, size: 72, ...PRESETS.Clean, font: FONTS.System, x: 0, y: 0.25, scale: 1, rot: 0, anim: 'pop', animOut: 'fade' };
        p.texts.push(x); sel = { kind: 'text', id: x.id };
      }
      changed(); tools();
    },
  }, 'Done'));
  setTimeout(() => ta.focus(), 50);
}
function split() {
  const it = cur(), t = eng.t;
  if (!it || t <= it.start + 0.1 || t >= it.start + it.dur - 0.1) return toast('Move the playhead inside the clip to split');
  snap(); const arr = p[ARR[sel.kind]], b = clone(it), d = t - it.start;
  b.id = uid(); b.start = t; b.dur = it.dur - d; it.dur = d;
  if (sel.kind !== 'text') b.trim = (it.trim || 0) + d * (it.speed || 1);
  if (sel.kind === 'main') b.transition = { type: 'none', dur: 0.5 };
  it.fadeOut = it.vFadeOut = 0; b.fadeIn = b.vFadeIn = 0; it.animOut = 'none'; b.anim = 'none';
  arr.splice(arr.indexOf(it) + 1, 0, b); sel = { kind: sel.kind, id: b.id }; changed(); tools();
}
function duplicate() {
  const it = cur(); if (!it) return; snap();
  const arr = p[ARR[sel.kind]], b = clone(it); b.id = uid();
  if (sel.kind !== 'main') b.start = it.start + it.dur;
  arr.splice(arr.indexOf(it) + 1, 0, b); sel = { kind: sel.kind, id: b.id }; changed(); tools();
}
function remove() {
  const it = cur(); if (!it) return; snap();
  const arr = p[ARR[sel.kind]]; arr.splice(arr.indexOf(it), 1); eng.dropItem(it.id); sel = null; changed(); tools();
}
function move(dir) {
  const i = p.clips.indexOf(cur()), j = i + dir; if (j < 0 || j >= p.clips.length) return;
  snap(); [p.clips[i], p.clips[j]] = [p.clips[j], p.clips[i]]; changed();
}
function toggleFit() { const it = cur(); snap(); it.fit = it.fit === 'contain' ? 'cover' : 'contain'; changed(); tools(); }
function toggleMuteAll() { snap(); p.muteVideo = !p.muteVideo; changed(); tools(); toast(p.muteVideo ? 'Clip sound off (music only)' : 'Clip sound on'); }

// ---------- bottom sheets ----------
function openSheet(name) { snap(); sheetName = name; $('#sheet-title').textContent = name; renderSheet(); $('#sheet').hidden = false; }
function renderSheet() { if (sheetName) $('#sheet-body').replaceChildren(...SHEETS[sheetName](cur()).filter(Boolean)); }
function closeSheet() { $('#sheet').hidden = true; sheetName = null; }
$('#sheet-done').onclick = closeSheet;
function chips(opts, get, set, label = v => v) {
  const row = h('div', { class: 'chips' });
  const draw = () => row.replaceChildren(...opts.map(v => h('button', { class: 'chip' + (get() === v ? ' on' : ''), onclick: () => { set(v); draw(); } }, label(v))));
  draw(); return row;
}
function swatches(get, set, withNone) {
  const row = h('div', { class: 'chips' });
  const draw = () => row.replaceChildren(...[...(withNone ? [''] : []), ...SWATCHES].map(c => h('button', {
    class: 'sw' + (get() === c ? ' on' : '') + (c ? '' : ' none'), style: c ? `background:${c}` : '', 'aria-label': c || 'none', onclick: () => { set(c); draw(); changed(); },
  })));
  draw(); return row;
}
function slider(label, val, min, max, stepV, set, show = v => (+v).toFixed(2)) {
  const out = h('output', {}, show(val));
  const r = h('input', { type: 'range', min, max, step: stepV, value: val, oninput: () => { set(+r.value); out.textContent = show(+r.value); changed(); } });
  return h('label', { class: 'sl' }, h('span', {}, label), r, out);
}
const pct = v => Math.round(v * 100) + '%';
const live = fn => v => { fn(v); changed(); renderSheet(); };
const SHEETS = {
  Speed: it => [
    chips([0.25, 0.5, 1, 1.5, 2, 3, 4], () => it.speed || 1, live(v => setSpeed(it, v)), v => v + 'x'),
    slider('Speed', it.speed || 1, 0.1, 5, 0.05, v => setSpeed(it, v), v => (+v).toFixed(2) + 'x'),
  ],
  Volume: it => [
    slider('Volume', it.volume ?? 1, 0, 2, 0.01, v => it.volume = v, pct),
    chips([false, true], () => !!it.muted, live(v => it.muted = v), v => v ? 'Muted' : 'Sound on'),
  ],
  Fade: it => [
    slider('Fade in', it.fadeIn || 0, 0, 3, 0.1, v => { it.fadeIn = v; if (sel.kind === 'main') it.vFadeIn = v; }, v => (+v).toFixed(1) + 's'),
    slider('Fade out', it.fadeOut || 0, 0, 3, 0.1, v => { it.fadeOut = v; if (sel.kind === 'main') it.vFadeOut = v; }, v => (+v).toFixed(1) + 's'),
    sel.kind === 'main' ? h('p', { class: 'muted sm' }, 'Fades both picture and sound of this clip.') : null,
  ],
  Filters: it => [
    chips(Object.keys(FILTERS), () => it ? (it.filter || p.filter || 'none') : (p.filter || 'none'), live(v => { if (it) it.filter = v; else p.filter = v; })),
    it ? h('button', { class: 'ghost sm', onclick: () => { p.filter = it.filter || 'none'; [...p.clips, ...p.overlays].forEach(c => delete c.filter); changed(); toast('Filter applied to everything'); } }, 'Apply to all clips') : null,
  ],
  Adjust: it => {
    it.adj = it.adj || {}; const a = it.adj;
    return [
      slider('Brightness', a.bright || 0, -0.3, 0.3, 0.01, v => a.bright = v), slider('Contrast', a.contrast || 0, -0.5, 0.5, 0.01, v => a.contrast = v),
      slider('Saturation', a.sat || 0, -1, 1, 0.01, v => a.sat = v), slider('Warmth', a.temp || 0, -0.6, 0.6, 0.01, v => a.temp = v),
      slider('Fade', a.fade || 0, 0, 0.3, 0.01, v => a.fade = v),
      h('button', { class: 'ghost sm', onclick: live(() => it.adj = {}) }, 'Reset'),
    ];
  },
  Transform: it => [
    slider('Scale', it.scale || 1, 0.1, 4, 0.01, v => it.scale = v, pct), slider('Left/right', it.x || 0, -0.6, 0.6, 0.005, v => it.x = v),
    slider('Up/down', it.y || 0, -0.6, 0.6, 0.005, v => it.y = v), slider('Rotate', it.rot || 0, -180, 180, 1, v => it.rot = v, v => Math.round(v) + '°'),
    h('button', { class: 'ghost sm', onclick: live(() => Object.assign(it, { scale: sel.kind === 'ov' ? 0.5 : 1, x: 0, y: 0, rot: 0 })) }, 'Reset'),
  ],
  Opacity: it => [slider('Opacity', it.opacity ?? 1, 0, 1, 0.01, v => it.opacity = v, pct)],
  Transition: it => {
    if (p.clips.indexOf(it) < 1) return [h('p', { class: 'muted' }, 'Transitions go between two clips. Tap the ⇄ between clips, or select the second clip.')];
    it.transition = it.transition || { type: 'none', dur: 0.5 }; const tr = it.transition;
    return [
      h('p', { class: 'muted sm' }, 'Into this clip from the one before.'),
      chips(TRANSITIONS, () => tr.type, live(v => tr.type = v)),
      slider('Length', tr.dur, 0.1, 1.5, 0.05, v => tr.dur = v, v => (+v).toFixed(2) + 's'),
      h('button', { class: 'ghost sm', onclick: () => { p.clips.slice(1).forEach(c => c.transition = { ...tr }); changed(); toast('Applied to every cut'); } }, 'Apply to all cuts'),
    ];
  },
  Anim: it => [
    h('p', { class: 'muted sm' }, 'In'), chips(sel.kind === 'text' ? TEXT_ANIMS : TEXT_ANIMS.filter(a => a !== 'type'), () => it.anim || 'none', live(v => it.anim = v)),
    h('p', { class: 'muted sm' }, 'Out'), chips(['none', 'fade'], () => it.animOut || 'none', live(v => it.animOut = v)),
  ],
  Style: it => [
    chips(Object.keys(PRESETS), () => null, live(v => Object.assign(it, PRESETS[v]))),
    h('p', { class: 'muted sm' }, 'Color'), swatches(() => it.color, c => it.color = c),
    h('p', { class: 'muted sm' }, 'Outline'), swatches(() => it.stroke || '', c => it.stroke = c, true),
    h('p', { class: 'muted sm' }, 'Background'), swatches(() => it.box || '', c => it.box = c, true),
    slider('Size', it.size || 72, 20, 240, 1, v => it.size = v, v => Math.round(v)),
    chips(Object.keys(FONTS), () => Object.keys(FONTS).find(k => FONTS[k] === it.font) || 'System', live(v => it.font = FONTS[v])),
    chips([false, true], () => !!it.shadow, live(v => it.shadow = v), v => v ? 'Shadow' : 'No shadow'),
  ],
  Ratio: () => [chips(Object.keys(RATIOS), () => Object.keys(RATIOS).find(k => RATIOS[k][0] === p.width && RATIOS[k][1] === p.height), live(v => [p.width, p.height] = RATIOS[v]))],
  Canvas: () => [h('p', { class: 'muted sm' }, 'Background color (shows behind "Fit: whole" clips)'), swatches(() => p.bg, c => p.bg = c)],
};
function setSpeed(it, v) { if (sel.kind !== 'text') { it.dur = Math.max(0.1, it.dur * (it.speed || 1) / v); it.speed = v; } }

// ---------- export ----------
async function exportVideo() {
  if (!p.clips.length && !p.overlays.length) return toast('Add a clip first');
  closeSheet(); if (sel) select(null);
  busy = true; const bar = h('div', { class: 'bar' }, h('i')), msg = h('p', {}, '0%');
  modal(h('h3', {}, 'Exporting'), bar, msg, h('p', { class: 'muted' }, 'It plays through once in real time. Keep the app open and the screen on.'));
  try {
    const blob = await eng.export({ fps: p.fps || 30, onProgress: k => { const v = Math.round(clamp(k, 0, 1) * 100); bar.firstChild.style.width = v + '%'; msg.textContent = v + '%'; } });
    busy = false; $('#btn-play').textContent = '▶';
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm', name = (p.name || 'cutfold').replace(/[^\w\- ]+/g, '').trim() || 'cutfold';
    const file = new File([blob], `${name}.${ext}`, { type: blob.type }), url = URL.createObjectURL(blob);
    modal(h('h3', {}, 'Done'), h('video', { src: url, controls: true, playsInline: true, class: 'outv' }),
      h('p', { class: 'muted' }, `${(blob.size / 1e6).toFixed(1)} MB · ${ext.toUpperCase()} · ${p.width}×${p.height}`),
      navigator.canShare && navigator.canShare({ files: [file] }) ? h('button', { class: 'primary', onclick: () => navigator.share({ files: [file] }).catch(() => { }) }, 'Save to Photos / Share') : null,
      h('a', { class: 'ghost btn', href: url, download: file.name }, 'Download'), h('button', { class: 'ghost', onclick: closeModal }, 'Close'));
  } catch (e) { busy = false; modal(h('h3', {}, 'Export failed'), h('p', {}, String(e.message || e)), h('button', { class: 'primary', onclick: closeModal }, 'OK')); }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
showHome();
