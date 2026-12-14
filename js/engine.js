// Cutfold engine: timeline math, WebGL compositor, playback clock, MP4 export.
// Project times are seconds. Main track is magnetic (clips back to back, transitions overlap).

export const FILTERS = {
  none:  {},
  warm:  { temp: 0.25, sat: 1.1 },
  cool:  { temp: -0.25, sat: 1.05 },
  vivid: { sat: 1.45, contrast: 1.12 },
  mono:  { sat: 0, contrast: 1.15 },
  fade:  { lift: 0.12, contrast: 0.9, sat: 0.85 },
  film:  { lift: 0.06, contrast: 1.12, temp: 0.12, sat: 0.9 },
  pink:  { tint: [0.757, 0.475, 0.553], tintAmt: 0.22, lift: 0.04, sat: 0.95 }, // bek. faye #C1798D
  noir:  { sat: 0, contrast: 1.45, bright: -0.05 },
  dream: { bright: 0.06, lift: 0.08, sat: 1.2, tint: [0.97, 0.93, 0.93], tintAmt: 0.15 },
};
export const TRANSITIONS = ['none', 'fade', 'black', 'white', 'slide', 'zoom', 'whip'];
export const TEXT_ANIMS = ['none', 'fade', 'pop', 'rise', 'type'];

// ---------- timeline math ----------
export function layout(p) {
  let t = 0;
  p.clips.forEach((c, i) => {
    const td = i > 0 && c.transition && c.transition.type !== 'none' ? Math.min(c.transition.dur, c.dur / 2, p.clips[i - 1].dur / 2) : 0;
    c._td = td; c.start = Math.max(0, t - td); t = c.start + c.dur;
  });
  const ends = [t, ...p.overlays.map(o => o.start + o.dur), ...p.texts.map(o => o.start + o.dur), ...p.audio.map(o => o.start + o.dur)];
  return Math.max(0, ...ends);
}
export const srcTime = (it, t) => (it.trim || 0) + (t - it.start) * (it.speed || 1);
const active = (it, t) => t >= it.start && t < it.start + it.dur;
function fadeGain(it, t) {
  let g = 1; const a = t - it.start, b = it.start + it.dur - t;
  if (it.fadeIn > 0 && a < it.fadeIn) g *= a / it.fadeIn;
  if (it.fadeOut > 0 && b < it.fadeOut) g *= b / it.fadeOut;
  return Math.max(0, Math.min(1, g));
}

// ---------- WebGL ----------
const VS = `attribute vec2 a;uniform vec2 res,ctr,size;uniform float rot;varying vec2 uv;
void main(){uv=a;vec2 p=(a-.5)*size;float c=cos(rot),s=sin(rot);p=vec2(p.x*c-p.y*s,p.x*s+p.y*c)+ctr;
vec2 q=p/res*2.-1.;gl_Position=vec4(q.x,-q.y,0,1);}`;
const FS = `precision mediump float;varying vec2 uv;uniform sampler2D tex;uniform float op,br,ct,sa,tp,lf,ta;uniform vec3 tn;
void main(){vec4 c=texture2D(tex,uv);vec3 r=c.a>0.?c.rgb/c.a:c.rgb;
r+=br;r=(r-.5)*ct+.5;float l=dot(r,vec3(.299,.587,.114));r=mix(vec3(l),r,sa);
r+=vec3(tp,tp*.2,-tp)*.25;r=r*(1.-lf)+lf;r=mix(r,r*tn*1.6,ta);
r=clamp(r,0.,1.);gl_FragColor=vec4(r*c.a,c.a)*op;}`;

export class Engine {
  constructor(canvas, media) {
    this.canvas = canvas; this.media = media; // media: id -> {type,url,w,h,duration}
    this.els = new Map(); this.texs = new Map(); this.textCache = new Map();
    this.t = 0; this.playing = false; this.p = null; this.onTime = null; this.onEnd = null;
    const gl = this.gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: false });
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = this.prog = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ['res', 'ctr', 'size', 'rot', 'op', 'br', 'ct', 'sa', 'tp', 'lf', 'ta', 'tn']) this.u[n] = gl.getUniformLocation(pr, n);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.ac = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ac.createGain(); this.master.connect(this.ac.destination);
    this.recDest = this.ac.createMediaStreamDestination(); this.master.connect(this.recDest);
    this._loop = this._loop.bind(this); requestAnimationFrame(this._loop);
  }

  setProject(p) {
    this.p = p; this.canvas.width = p.width; this.canvas.height = p.height;
    this.dur = layout(p); this.dirty = true;
  }
  items() { const p = this.p; return [...p.clips.map(c => ['main', c]), ...p.overlays.map(c => ['ov', c]), ...p.audio.map(c => ['au', c])]; }

  el(it) { // one media element per timeline item so overlaps/transitions can play at once
    let e = this.els.get(it.id); const m = this.media[it.media];
    if (!m || m.type === 'image') return null;
    if (e && e._src === m.url) return e;
    e = document.createElement(m.type === 'audio' ? 'audio' : 'video');
    e.src = m.url; e._src = m.url; e.preload = 'auto'; e.playsInline = true; e.setAttribute('playsinline', ''); e.crossOrigin = 'anonymous';
    e.addEventListener('seeked', () => this.dirty = true); e.addEventListener('loadeddata', () => this.dirty = true);
    try { const src = this.ac.createMediaElementSource(e); e._gain = this.ac.createGain(); src.connect(e._gain); e._gain.connect(this.master); } catch { }
    this.els.set(it.id, e); return e;
  }
  img(m) { if (!m._img) { m._img = new Image(); m._img.onload = () => this.dirty = true; m._img.src = m.url; } return m._img.complete ? m._img : null; }

  seek(t) { this.t = Math.max(0, Math.min(t, this.dur || 0)); this._sync(false); this.dirty = true; }
  async play() {
    if (this.ac.state !== 'running') await this.ac.resume();
    if (this.t >= this.dur - 0.05) this.t = 0;
    this.playing = true; this._t0 = this.t; this._wall = performance.now(); this._sync(true);
  }
  pause() { this.playing = false; for (const e of this.els.values()) e.pause(); this.dirty = true; }

  _sync(hard) {
    const t = this.t, live = new Set();
    for (const [kind, it] of this.items()) {
      const near = t >= it.start - 1.5 && t < it.start + it.dur; // preload what's coming up
      if (!near) continue;
      const e = this.el(it); if (!e) continue; live.add(it.id);
      const on = active(it, t), want = on ? srcTime(it, t) : (it.trim || 0);
      if (e._gain) e._gain.gain.value = on && !it.muted ? (it.volume ?? 1) * fadeGain(it, t) * (kind === 'au' || !this.p.muteVideo ? 1 : 0) : 0;
      e.playbackRate = it.speed || 1;
      if (this.playing && on) {
        if (e.paused) { e.currentTime = want; e.play().catch(() => { }); }
        else if (hard || Math.abs(e.currentTime - want) > 0.3) e.currentTime = want;
      } else {
        if (!e.paused) e.pause();
        if (Math.abs(e.currentTime - want) > 0.02) e.currentTime = want;
      }
    }
    for (const [id, e] of this.els) if (!live.has(id) && !e.paused) e.pause();
  }

  _loop(now) {
    requestAnimationFrame(this._loop);
    if (!this.p) return;
    if (this.playing) {
      this.t = this._t0 + (now - this._wall) / 1000;
      if (this.t >= this.dur) { this.t = this.dur; this.pause(); this.onEnd && this.onEnd(); }
      else this._sync(false);
      this.onTime && this.onTime(this.t);
      this.draw();
    } else if (this.dirty) { this.dirty = false; this.draw(); }
  }

  tex(key, source) {
    const gl = this.gl; let tx = this.texs.get(key);
    if (!tx) {
      tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      this.texs.set(key, tx);
    } else gl.bindTexture(gl.TEXTURE_2D, tx);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); } catch { return false; }
    return true;
  }

  quad(key, src, sw, sh, { x = 0, y = 0, scale = 1, rot = 0, op = 1, fit = 'cover', filter = 'none', adj = {}, dx = 0, zoom = 1 }) {
    const gl = this.gl, u = this.u, W = this.p.width, H = this.p.height;
    if (!sw || !sh || !this.tex(key, src)) return;
    const base = fit === 'none' ? 1 : fit === 'cover' ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
    const f = { bright: 0, contrast: 1, sat: 1, temp: 0, lift: 0, tint: [1, 1, 1], tintAmt: 0, ...FILTERS[filter] };
    const s = base * scale * zoom;
    gl.uniform2f(u.res, W, H); gl.uniform2f(u.ctr, W * (0.5 + x + dx), H * (0.5 + y)); gl.uniform2f(u.size, sw * s, sh * s);
    gl.uniform1f(u.rot, rot * Math.PI / 180); gl.uniform1f(u.op, op);
    gl.uniform1f(u.br, f.bright + (adj.bright || 0)); gl.uniform1f(u.ct, f.contrast * (1 + (adj.contrast || 0)));
    gl.uniform1f(u.sa, f.sat * (1 + (adj.sat || 0))); gl.uniform1f(u.tp, f.temp + (adj.temp || 0));
    gl.uniform1f(u.lf, f.lift + (adj.fade || 0)); gl.uniform3fv(u.tn, f.tint); gl.uniform1f(u.ta, f.tintAmt);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  layer(kind, it, t, extra = {}) {
    const m = this.media[it.media]; if (!m) return;
    let src, w, h;
    if (m.type === 'image') { src = this.img(m); w = m.w; h = m.h; if (!src) return; }
    else { src = this.el(it); if (!src || src.readyState < 2) return; w = src.videoWidth; h = src.videoHeight; }
    const anim = kind === 'ov' ? animIn(it, t) : { op: 1, zoom: 1, dy: 0 };
    // Ken Burns-style slow push on stills so photos don't feel frozen
    const kb = m.type === 'image' && it.kenburns !== false ? 1 + 0.06 * (t - it.start) / Math.max(1, it.dur) : 1;
    this.quad(it.id, src, w, h, {
      x: it.x || 0, y: (it.y || 0) + anim.dy, scale: it.scale || 1, rot: it.rot || 0,
      op: (it.opacity ?? 1) * anim.op * (extra.op ?? 1), fit: kind === 'main' ? (it.fit || 'cover') : 'contain',
      filter: it.filter || this.p.filter || 'none', adj: it.adj || {}, dx: extra.dx || 0, zoom: (extra.zoom || 1) * anim.zoom * kb,
    });
  }

  draw() {
    const gl = this.gl, p = this.p, t = this.t;
    const bg = hex(p.bg || '#000000'); gl.viewport(0, 0, p.width, p.height); gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const cs = p.clips;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i]; if (!active(c, t)) continue;
      const nx = cs[i + 1], inT = nx && nx._td && t >= nx.start; // c is outgoing in nx's transition
      const tr = c._td && t < c.start + c._td ? { type: c.transition.type, k: (t - c.start) / c._td } : null;
      if (inT) continue; // drawn by the incoming clip's transition below, underneath
      if (tr) {
        const prev = cs[i - 1], k = ease(tr.k);
        if (tr.type === 'fade') { this.layer('main', prev, t); this.layer('main', c, t, { op: k }); }
        else if (tr.type === 'black' || tr.type === 'white') {
          if (k < 0.5) this.layer('main', prev, t, { op: 1 - k * 2 }); else this.layer('main', c, t, { op: (k - 0.5) * 2 });
          if (tr.type === 'white') this.flash(1 - Math.abs(k - 0.5) * 2);
        }
        else if (tr.type === 'slide') { this.layer('main', prev, t, { dx: -k }); this.layer('main', c, t, { dx: 1 - k }); }
        else if (tr.type === 'zoom') { this.layer('main', prev, t, { zoom: 1 + k * 0.6, op: 1 - k }); this.layer('main', c, t, { zoom: 1.3 - 0.3 * k, op: k }); }
        else if (tr.type === 'whip') { const s = k < 0.5; this.layer('main', s ? prev : c, t, { dx: s ? -k * 1.4 : (1 - k) * 1.4 }); }
        else this.layer('main', c, t);
      } else this.layer('main', c, t, { op: fadeGain({ ...c, fadeIn: c.vFadeIn, fadeOut: c.vFadeOut }, t) });
    }
    for (const o of p.overlays) if (active(o, t)) this.layer('ov', o, t);
    for (const x of p.texts) if (active(x, t)) this.text(x, t);
  }

  flash(a) { // white dip for the 'white' transition
    if (!this._white) { const c = document.createElement('canvas'); c.width = c.height = 2; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 2, 2); this._white = c; }
    this.quad('__white', this._white, 2, 2, { fit: 'cover', op: a });
  }

  text(x, t) {
    const a = animIn(x, t), n = x.anim === 'type' ? Math.ceil(x.content.length * Math.min(1, (t - x.start) / Math.max(0.2, Math.min(x.dur * 0.6, x.content.length * 0.05)))) : x.content.length;
    const key = JSON.stringify([x.content, x.size, x.color, x.stroke, x.box, x.font, x.weight, x.align, x.shadow, n]);
    let c = this.textCache.get(x.id);
    if (!c || c._key !== key) { c = renderText(x, n, c); c._key = key; this.textCache.set(x.id, c); this.texs.delete('t' + x.id + 'old'); }
    this.quad('t' + x.id, c, c.width, c.height, { x: x.x || 0, y: (x.y || 0) + a.dy, scale: x.scale || 1, rot: x.rot || 0, op: a.op, fit: 'none', zoom: a.zoom });
  }

  // Real-time render to MP4 (Safari/iOS) or WebM fallback, video+audio together.
  async export({ onProgress, fps = 30, bitrate = 12e6 } = {}) {
    this.pause(); this.seek(0); await this.ready();
    const stream = this.canvas.captureStream(fps);
    this.recDest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
    const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
    const mimeType = types.find(x => window.MediaRecorder && MediaRecorder.isTypeSupported(x)) || '';
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate, audioBitsPerSecond: 192000 });
    const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const done = new Promise(r => rec.onstop = r);
    const prevEnd = this.onEnd, prevTime = this.onTime;
    this.onTime = t => { prevTime && prevTime(t); onProgress && onProgress(t / this.dur); };
    const ended = new Promise(r => this.onEnd = r);
    rec.start(500); await this.play(); await ended;
    await new Promise(r => setTimeout(r, 250)); rec.stop(); await done;
    this.onEnd = prevEnd; this.onTime = prevTime;
    const type = (rec.mimeType || mimeType || 'video/mp4').split(';')[0];
    return new Blob(chunks, { type });
  }
  ready() { // wait until every element needed at the playhead has a frame
    const es = this.items().filter(([, it]) => active(it, this.t)).map(([, it]) => this.el(it)).filter(Boolean);
    return Promise.all(es.map(e => e.readyState >= 2 && !e.seeking ? 0 : new Promise(r => { const f = () => { if (e.readyState >= 2 && !e.seeking) r(); }; e.addEventListener('seeked', f); e.addEventListener('loadeddata', f); setTimeout(r, 3000); })));
  }
  frameAt(t) { this.seek(t); return this.ready().then(() => { this.draw(); return this.canvas.toDataURL('image/jpeg', 0.7); }); }
  dropItem(id) { const e = this.els.get(id); if (e) { e.pause(); e.removeAttribute('src'); e.load(); this.els.delete(id); } this.textCache.delete(id); }
}

function animIn(it, t) {
  const a = t - it.start, b = it.start + it.dur - t, D = 0.35; let op = 1, zoom = 1, dy = 0;
  const k = Math.min(1, a / D), e = ease(k);
  if (it.anim === 'fade') op = e;
  if (it.anim === 'pop') { zoom = k < 1 ? 0.6 + 0.4 * backOut(k) : 1; op = Math.min(1, k * 3); }
  if (it.anim === 'rise') { dy = (1 - e) * 0.04; op = e; }
  if (it.animOut === 'fade' && b < D) op *= Math.max(0, b / D);
  return { op, zoom, dy };
}
const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
const backOut = k => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
function hex(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }

export function renderText(x, n = x.content.length, c) {
  c = c || document.createElement('canvas'); const g = c.getContext('2d');
  const size = x.size || 72, font = `${x.weight || 800} ${size}px ${x.font || 'Inter, system-ui, -apple-system, sans-serif'}`;
  g.font = font; const lines = x.content.slice(0, n).split('\n'), full = x.content.split('\n');
  const pad = Math.round(size * (x.box ? 0.35 : 0.2)), lh = size * 1.15, sw = x.stroke ? Math.max(2, size * 0.09) : 0;
  const w = Math.ceil(Math.max(...full.map(l => g.measureText(l).width), 1) + pad * 2 + sw * 2), h = Math.ceil(lh * full.length + pad * 2 + sw * 2);
  c.width = w; c.height = h; g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center'; g.lineJoin = 'round';
  if (x.box) { g.fillStyle = x.box; roundRect(g, 0, 0, w, h, size * 0.25); g.fill(); }
  lines.forEach((l, i) => {
    const ty = pad + sw + lh * (i + 0.5);
    if (x.shadow) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = size * 0.18; g.shadowOffsetY = size * 0.05; }
    if (sw) { g.strokeStyle = x.stroke; g.lineWidth = sw * 2; g.strokeText(l, w / 2, ty); }
    g.shadowColor = 'transparent'; g.fillStyle = x.color || '#fff'; g.fillText(l, w / 2, ty);
  });
  return c;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
