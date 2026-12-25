#!/usr/bin/env python3
"""Draws the gallery pictures (renderer/reels/styles/thumbs) with the engine itself, so a customer sees what he will get.
Run it after adding or changing a style:  pip install playwright  →  python3 scripts/build-style-thumbs.py [id id …]"""
import base64, functools, http.server, json, os, re, shutil, sys, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'renderer'); ST = f'{ROOT}/reels/styles/'
class Files(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript; charset=utf-8', '.txt': 'text/html; charset=utf-8'}
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Files, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{srv.server_address[1]}/reels/'; scripts = re.findall(r'<script src="(engine/[^"]+)"', open(f'{ROOT}/reels/index.html', encoding='utf8').read())
d = json.load(open(ST + 'index.json', encoding='utf8')); S = {s['id']: s for s in d['styles']}
D = lambda *a: [{'id': x} for x in a]
PLANS = [dict(layout='hero', title='الوقت بيضيع منك', key='الوقت', draw=D('hourglass-not-done', 'alarm-clock')), dict(layout='pair', title='فكرة وراها نجاح', key='نجاح', draw=D('light-bulb', 'rocket')), dict(layout='question', title='ليه فلوسك بتخلص؟', key='فلوسك', mood='question', draw=D('woman', 'money-bag')), dict(layout='hero', title='سافر واكتشف العالم', key='العالم', draw=D('globe-showing-europe-africa', 'airplane')), dict(layout='orbit', title='قهوتك بتصحّيك', key='قهوتك', draw=D('hot-beverage', 'brain', 'sun')), dict(layout='hero', title='افتح قلبك للناس', key='قلبك', draw=D('red-heart', 'people-hugging')), dict(layout='pair', title='ازرع النهارده', key='النهارده', draw=D('seedling', 'deciduous-tree'))]
JS = '''async ([ids, P, k0]) => { const E = new SE.Engine(), out = []; for (let i = 0; i < ids.length; i++) { const p = { ...P[(i + k0) % P.length], i }, c = SE.cv(400, 225), g = SE.G(c), pal = SE.style(ids[i]).pal; p.text = p.title; await E.load('x', { plan: p, style: ids[i], W: 1920, H: 1080, dur: 4, words: [], captions: false, seed: ((i + k0) % 5) + 1 }); const f = await E.frameAt('x', 3.6); g.imageSmoothingQuality = 'high'; g.drawImage(f, 0, 0, 400, 225); out.push([c.toDataURL('image/webp', 0.82).split(',')[1], [...pal.bg.slice(0, 2), ...pal.acc].slice(0, 5)]); E.done(f); E.unload('x'); } return out; }'''
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chrome')); g = b.new_page(viewport={'width': 800, 'height': 600}); g.goto(base + 'engine/fonts/LICENSES.txt'); g.set_content(f'<!doctype html><base href="{base}"><meta charset="utf-8"><body></body>')
    for s in scripts: g.add_script_tag(url=base + s)
    have = set(g.evaluate('Object.keys(SE.STYLES)')); ids = [i for i in (sys.argv[1:] or S) if i in S]; print('without an engine style:', [i for i in ids if i not in have]); ids = [i for i in ids if i in have]
    for k in range(0, len(ids), 12):
        for i, (img, pal) in zip(ids[k:k + 12], g.evaluate(JS, [ids[k:k + 12], PLANS, k])):
            open(f'{ST}thumbs/{i}.webp', 'wb').write(base64.b64decode(img)); S[i]['thumb'] = f'thumbs/{i}.webp'; S[i]['palette'] = pal
json.dump(d, open(ST + 'index.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':')); print(len(ids), 'pictures')
