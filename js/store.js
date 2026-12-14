// IndexedDB: media blobs + project JSON. Everything stays on the phone.
const db = new Promise((res, rej) => {
  const r = indexedDB.open('cutfold', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('media'); r.result.createObjectStore('projects'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (store, mode, fn) => { const d = await db; return new Promise((res, rej) => { const t = d.transaction(store, mode), s = t.objectStore(store), r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
export const put = (store, key, val) => tx(store, 'readwrite', s => s.put(val, key));
export const get = (store, key) => tx(store, 'readonly', s => s.get(key));
export const del = (store, key) => tx(store, 'readwrite', s => s.delete(key));
export const all = store => tx(store, 'readonly', s => s.getAll());
export const keys = store => tx(store, 'readonly', s => s.getAllKeys());
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

export const uid = () => Math.random().toString(36).slice(2, 10);

// Read a file's size/duration and store it. Returns the media record (without blob).
export async function addMedia(blob, name = 'media', id = uid()) {
  const type = blob.type.startsWith('image') ? 'image' : blob.type.startsWith('audio') ? 'audio' : 'video';
  const url = URL.createObjectURL(blob);
  const meta = await probe(url, type);
  const rec = { id, type, name, ...meta };
  await put('media', id, { ...rec, blob });
  return { ...rec, url };
}
export function probe(url, type) {
  return new Promise(res => {
    if (type === 'image') { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight, duration: 3600 }); i.onerror = () => res({ w: 1080, h: 1920, duration: 3600 }); i.src = url; return; }
    const e = document.createElement(type === 'audio' ? 'audio' : 'video'); e.preload = 'metadata'; e.muted = true; e.playsInline = true;
    e.onloadedmetadata = () => res({ w: e.videoWidth || 0, h: e.videoHeight || 0, duration: isFinite(e.duration) ? e.duration : 10 });
    e.onerror = () => res({ w: 0, h: 0, duration: 10 }); e.src = url;
  });
}
export async function loadMedia(ids) {
  const out = {};
  for (const id of ids) { const r = await get('media', id); if (r) { const { blob, ...m } = r; out[id] = { ...m, url: URL.createObjectURL(blob) }; } }
  return out;
}
// Small poster frame for timeline thumbnails.
export function poster(m, t = 0.3) {
  return new Promise(res => {
    const c = document.createElement('canvas'), g = c.getContext('2d'), H = 96;
    const draw = (src, w, h) => { c.height = H; c.width = Math.max(1, Math.round(H * w / h)); g.drawImage(src, 0, 0, c.width, H); res(c.toDataURL('image/jpeg', 0.6)); };
    if (m.type === 'audio') return res('');
    if (m.type === 'image') { const i = new Image(); i.onload = () => draw(i, i.naturalWidth, i.naturalHeight); i.onerror = () => res(''); i.src = m.url; return; }
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = m.url;
    v.onloadeddata = () => { v.currentTime = Math.min(t, (v.duration || 1) / 2); };
    v.onseeked = () => draw(v, v.videoWidth, v.videoHeight); v.onerror = () => res('');
    setTimeout(() => res(''), 6000);
  });
}

// Every timeline item (main clip, overlay, audio) starts from these; also fills gaps in handoffs from the Mac.
export const clipDefaults = it => ({ start: 0, trim: 0, speed: 1, volume: 1, muted: false, scale: 1, x: 0, y: 0, rot: 0, opacity: 1, fit: 'cover', fadeIn: 0, fadeOut: 0, vFadeIn: 0, vFadeOut: 0, ...it, adj: { ...(it.adj || {}) }, transition: { type: 'none', dur: 0.5, ...(it.transition || {}) } });
