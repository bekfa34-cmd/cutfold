#!/usr/bin/env python3
"""Get raw footage from the Cutfold phone app, and send edits back to it.

  cutfold_send.py --fetch [r/branch] [dir]     # download footage (newest by default), print the brief
  cutfold_send.py edit.json                    # build proxies + push to the private inbox repo
  cutfold_send.py edit.json --dry-run          # build only, print the folder
  cutfold_send.py edit.json --file x.cutfold   # one file instead of a push, opened by hand in Cutfold
  cutfold_send.py --selftest

edit.json (times in seconds; x/y are fractions offset from frame centre):
  {"name": "Gym recap", "width": 1080, "height": 1920, "notes": "Swap the 3rd clip if you have a better one",
   "clips":    [{"src": "/abs/a.mov", "trim": 1.2, "dur": 2.5, "speed": 1, "transition": {"type": "fade", "dur": 0.4}}],
   "overlays": [{"src": "/abs/logo.png", "start": 0, "dur": 3, "scale": 0.3, "x": 0.3, "y": -0.4}],
   "audio":    [{"src": "/abs/song.m4a", "start": 0, "trim": 12, "dur": 15, "volume": 0.8, "fadeOut": 1}],
   "texts":    [{"content": "DAY 1", "start": 0, "dur": 2, "y": -0.3}]}
Anything left out gets the phone app's defaults. Media goes ONLY to the private repo.
"""
import json, os, re, shutil, struct, subprocess, sys, tempfile, time, urllib.error, urllib.request

OWNER = os.environ.get('CUTFOLD_OWNER', 'bekfa34-cmd')
REPO = os.environ.get('CUTFOLD_REPO', 'cutfold-inbox')
URL = f'https://github.com/{OWNER}/{REPO}.git'
FF = shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg'
FP = shutil.which('ffprobe') or '/opt/homebrew/bin/ffprobe'
LIMIT = 95e6  # GitHub rejects files over 100 MB
IMG = {'.jpg', '.jpeg', '.png', '.heic', '.webp'}
AUD = {'.mp3', '.m4a', '.wav', '.aac', '.flac', '.ogg'}
TEXT = dict(size=72, color='#ffffff', stroke='', box='', shadow=True, weight=800,
            font='Inter, system-ui, -apple-system, sans-serif', x=0, y=0.25, scale=1, rot=0, anim='pop', animOut='fade')


def run(*a, **k):
    return subprocess.run(a, check=True, capture_output=True, text=True, **k).stdout


def duration(path):
    return float(run(FP, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path).strip() or 0)


def proxy(src, out_base, long_side=1280):
    """720p H.264/AAC proxy (or jpg / m4a). Returns (filename, type, mime)."""
    ext = os.path.splitext(src)[1].lower()
    if ext in IMG:
        out = out_base + '.jpg'
        run(FF, '-y', '-v', 'error', '-i', src, '-vf', f"scale='min({long_side},iw)':-2", '-q:v', '3', '-frames:v', '1', out)
        return out, 'image', 'image/jpeg'
    if ext in AUD:
        out = out_base + '.m4a'
        run(FF, '-y', '-v', 'error', '-i', src, '-vn', '-c:a', 'aac', '-b:a', '192k', out)
        return out, 'audio', 'audio/mp4'
    out = out_base + '.mp4'
    for crf in (23, 28, 33):
        run(FF, '-y', '-v', 'error', '-i', src, '-vf', f"scale='if(gt(iw,ih),min({long_side},iw),-2)':'if(gt(iw,ih),-2,min({long_side},ih))'",
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', str(crf), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
            '-movflags', '+faststart', out)
        if os.path.getsize(out) < LIMIT:
            return out, 'video', 'video/mp4'
    raise SystemExit(f'{src}: still over 95 MB at 720p. Trim it before sending.')


def build(spec, folder):
    """Make proxies + project.json in folder. Returns the project dict."""
    keys, media = {}, {}
    os.makedirs(os.path.join(folder, 'media'), exist_ok=True)

    def key_for(src):
        src = os.path.abspath(os.path.expanduser(src))
        if not os.path.exists(src):
            raise SystemExit(f'missing file: {src}')
        if src not in keys:
            k = f'm{len(keys)}'
            out, typ, mime = proxy(src, os.path.join(folder, 'media', k))
            keys[src] = k
            media[k] = {'file': os.path.relpath(out, folder), 'name': os.path.basename(src), 'type': typ, 'mime': mime, 'len': 0 if typ == 'image' else duration(out)}
        return keys[src]

    p = {k: spec[k] for k in ('name', 'width', 'height', 'fps', 'bg', 'filter', 'notes') if k in spec}
    p.setdefault('name', 'Claude edit')
    for kind in ('clips', 'overlays', 'audio'):
        items = []
        for it in spec.get(kind, []):
            it = dict(it)
            k = key_for(it.pop('src'))
            m = media[k]
            trim, speed = float(it.get('trim', 0)), float(it.get('speed', 1))
            avail = 3 if m['type'] == 'image' else max(0.1, (m['len'] - trim) / speed)
            it['dur'] = min(float(it.get('dur', avail)), avail) if m['type'] != 'image' else float(it.get('dur', 3))
            it['media'] = k
            items.append(it)
        p[kind] = items
    p['texts'] = [{**TEXT, 'start': 0, 'dur': 2, **t} for t in spec.get('texts', [])]
    p['media'] = {k: {kk: v[kk] for kk in ('file', 'name', 'type', 'mime')} for k, v in media.items()}
    with open(os.path.join(folder, 'project.json'), 'w') as f:
        json.dump(p, f, indent=1)
    return p


def slug(name):
    s = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')[:40] or 'edit'
    return f"{s}-{time.strftime('%m%d-%H%M')}"


def ensure_repo():
    if not shutil.which('gh'):  # cloud computer: a private repo is a 404 to anyone signed out
        try:
            urllib.request.urlopen(f'https://api.github.com/repos/{OWNER}/{REPO}', timeout=20)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return
            raise SystemExit(f'Could not confirm {OWNER}/{REPO} is private (GitHub {e.code}). Use --file instead.')
        raise SystemExit(f'{OWNER}/{REPO} is public. Refusing to push personal media to it.')
    try:
        run('gh', 'repo', 'view', f'{OWNER}/{REPO}', '--json', 'visibility')
    except subprocess.CalledProcessError:
        run('gh', 'repo', 'create', f'{OWNER}/{REPO}', '--private', '--description', 'Cutfold handoffs (private)')
    vis = json.loads(run('gh', 'repo', 'view', f'{OWNER}/{REPO}', '--json', 'visibility'))['visibility']
    if vis != 'PRIVATE':
        raise SystemExit(f'{OWNER}/{REPO} is {vis}. Refusing to push personal media to a non-private repo.')


def push(folder, branch):
    ensure_repo()
    g = lambda *a: run('git', '-C', folder, *a)
    g('init', '-q', '-b', branch)
    g('add', '-A')
    g('-c', 'user.name=Claude', '-c', 'user.email=noreply@anthropic.com', 'commit', '-q', '-m', f'handoff {branch}')
    g('push', '-q', '-f', URL, f'{branch}:{branch}')


def pack(folder, out):
    """project.json + media as one file: "CUTFOLD1", 4-byte length, json, media back to back."""
    p = json.load(open(os.path.join(folder, 'project.json')))
    at = 0
    for m in p['media'].values():
        m['at'], m['size'] = at, os.path.getsize(os.path.join(folder, m['file']))
        at += m['size']
    head = json.dumps(p).encode()
    with open(out, 'wb') as f:
        f.write(b'CUTFOLD1' + struct.pack('>I', len(head)) + head)
        for m in p['media'].values():
            with open(os.path.join(folder, m['file']), 'rb') as g:
                shutil.copyfileobj(g, f)


def join(repo, dest):
    """Put the phone's file parts back together. Returns the brief."""
    brief = json.load(open(os.path.join(repo, 'raw.json')))
    os.makedirs(dest, exist_ok=True)
    for f in brief['files']:
        out = os.path.join(dest, os.path.basename(f['name']))
        with open(out, 'wb') as w:
            for part in f.pop('parts'):
                with open(os.path.join(repo, 'media', os.path.basename(part)), 'rb') as r:
                    shutil.copyfileobj(r, w)
        if os.path.getsize(out) != f['size']:
            raise SystemExit(f'{out}: size does not match what the phone sent')
        f['src'] = os.path.abspath(out)
    return brief


def fetch(branch=None, dest=None):
    if not branch:
        refs = [l.split('refs/heads/')[1] for l in run('git', 'ls-remote', URL, 'refs/heads/r/*').splitlines()]
        if not refs:
            raise SystemExit('No footage waiting. Send some from Cutfold first.')
        # shortcut: names end in MMDD-HHMMSS with no year, so "newest" is wrong across New Year; pass the branch then
        branch = max(refs, key=lambda b: b[-11:])
    with tempfile.TemporaryDirectory() as d:
        run('git', 'clone', '-q', '--depth', '1', '--branch', branch, URL, d + '/r')
        return join(d + '/r', dest or branch[2:])


def selftest():
    with tempfile.TemporaryDirectory() as d:
        a = os.path.join(d, 'a.mov')
        run(FF, '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=30:d=3', '-f', 'lavfi', '-i', 'sine=d=3',
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', a)
        out = os.path.join(d, 'out')
        p = build({'name': 'T', 'clips': [{'src': a, 'trim': 1, 'dur': 9}, {'src': a, 'speed': 2}], 'texts': [{'content': 'hi'}]}, out)
        assert p['clips'][0]['media'] == p['clips'][1]['media'] == 'm0', 'same source shares one proxy'
        assert abs(p['clips'][0]['dur'] - 2) < 0.15, p['clips'][0]['dur']  # clamped to source after trim
        assert abs(p['clips'][1]['dur'] - 1.5) < 0.15, p['clips'][1]['dur']  # speed 2 halves it
        assert p['texts'][0]['size'] == 72 and p['texts'][0]['content'] == 'hi'
        assert 'src' not in p['clips'][0] and p['media']['m0']['type'] == 'video'
        w, h = run(FP, '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0',
                   os.path.join(out, p['media']['m0']['file'])).strip().split(',')
        assert (int(w), int(h)) == (720, 1280), (w, h)
        assert slug('Gym Recap!').startswith('gym-recap-')
        blob = os.path.join(d, 'x.cutfold')
        pack(out, blob)
        raw = open(blob, 'rb').read()
        n = struct.unpack('>I', raw[8:12])[0]
        m = json.loads(raw[12:12 + n])['media']['m0']
        assert raw[12 + n + m['at']:][:m['size']] == open(os.path.join(out, m['file']), 'rb').read()
        os.makedirs(d + '/r/media')
        for i, part in enumerate((b'abc', b'de')):
            open(f'{d}/r/media/00-a.mov.00{i}', 'wb').write(part)
        json.dump({'files': [{'name': '00-a.mov', 'size': 5, 'parts': ['media/00-a.mov.000', 'media/00-a.mov.001']}]}, open(d + '/r/raw.json', 'w'))
        assert open(join(d + '/r', d + '/j')['files'][0]['src'], 'rb').read() == b'abcde'
    print('selftest ok')


if __name__ == '__main__':
    if '--selftest' in sys.argv:
        selftest(); sys.exit()
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--fetch' in sys.argv:
        branch = next((a for a in args if a.startswith('r/')), None)
        dest = next((a for a in args if not a.startswith('r/')), None)
        print(json.dumps(fetch(branch, dest), indent=1)); sys.exit()
    if not args:
        sys.exit(__doc__)
    spec = json.load(open(args[0]))
    folder = tempfile.mkdtemp(prefix='cutfold-')
    p = build(spec, folder)
    branch = 'h/' + slug(p['name'])
    if '--dry-run' in sys.argv:
        print(folder); sys.exit()
    if '--file' in sys.argv:
        pack(folder, args[1]); shutil.rmtree(folder)
        print(f'made {args[1]}'); sys.exit()
    push(folder, branch)
    shutil.rmtree(folder)
    print(f'sent {branch}  ({len(p["media"])} media files). Open Cutfold on your phone, then tap it under "From Claude".')
