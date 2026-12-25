#!/usr/bin/env python3
"""Builds the drawing engine's data from open packages (run in a folder that has them in node_modules):
  drawings  @iconify-json/noto (Apache-2.0, Google)  +  @iconify-json/fluent-emoji-flat (MIT, Microsoft)
  words     Unicode CLDR annotations ar/en (ar.json, en.json)
  map       world-atlas countries-110m (Natural Earth, public domain) + i18n-iso-countries names (MIT)
  fonts     @fontsource/* Arabic families (SIL OFL 1.1)
usage: python3 build-engine-data.py <packages folder> <engine folder>"""
import json, re, sys, os, shutil, glob
SRC, OUT = sys.argv[1], sys.argv[2]
P = f'{SRC}/node_modules/'
load = lambda p: json.load(open(p, encoding='utf8'))
F, N = load(P + '@iconify-json/fluent-emoji-flat/icons.json')['icons'], load(P + '@iconify-json/noto/icons.json')['icons']
fc, nc = load(P + '@iconify-json/fluent-emoji-flat/chars.json'), load(P + '@iconify-json/noto/chars.json')
norm = lambda cp: '-'.join(x for x in cp.lower().split('-') if x != 'fe0f')
fc, nc = {norm(k): v for k, v in fc.items()}, {norm(k): v for k, v in nc.items()}
TONES = {'1f3fb', '1f3fc', '1f3fd', '1f3fe', '1f3ff'}
def trim(body, dec):
    # cut decimals (never round up: compact arc flags like "01.53" must stay readable)
    body = re.sub(r'(\d*)\.(\d+)', lambda m: f'{m[1]}.{m[2][:dec]}', body)
    return re.sub(r'\s+', ' ', body)
def ann(lang):
    a = load(f'{SRC}/{lang}.json')['annotations']['annotations']
    return {norm('-'.join(f'{ord(c):x}' for c in k)): v for k, v in a.items()}
AR, EN = ann('ar'), ann('en')
art, words = {}, {}
for cp in dict.fromkeys(list(nc) + list(fc)):
    parts = cp.split('-')
    if set(parts) & TONES or parts[0].startswith('1f1') or re.match(r'^(23|2a|3\d)-', cp + '-'): continue
    n, f = nc.get(cp), fc.get(cp)
    nb, fb = (N.get(n) or {}).get('body', ''), (F.get(f) or {}).get('body', '')
    if len(nb) > 22000 and fb: nb = ''
    if not nb and not fb: continue
    if cp not in EN and cp not in AR: continue
    i = (n or f)
    if i in art: continue
    art[i] = [trim(nb, 1) if nb else 0, trim(fb, 2) if fb else 0]
    a, e = AR.get(cp, {}), EN.get(cp, {})
    words[i] = [(a.get('tts') or [''])[0], '|'.join(a.get('default', [])), (e.get('tts') or [''])[0], '|'.join(e.get('default', []))]
js = lambda name, o: open(f'{OUT}/data/{name}.js', 'w', encoding='utf8').write(f'(window.SE_DATA=window.SE_DATA||{{}}).{name}=' + json.dumps(o, ensure_ascii=False, separators=(',', ':')) + ';\n')
js('art', art); js('words', words)
print('drawings', len(art), 'MB', round(os.path.getsize(f'{OUT}/data/art.js') / 1e6, 1), '| words KB', round(os.path.getsize(f'{OUT}/data/words.js') / 1e3))
# ---- world ----
T = load(P + 'world-atlas/countries-110m.json'); sx, sy = T['transform']['scale']; tx, ty = T['transform']['translate']
arcs = []
for a in T['arcs']:
    x = y = 0; o = []
    for dx, dy in a: x += dx; y += dy; o.append((round(x * sx + tx, 1), round(y * sy + ty, 1)))
    arcs.append(o)
def ring(r):
    o = []
    for i in r:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]; o += a[1:] if o else a
    return o
codes = {c[2]: c[0] for c in load(P + 'i18n-iso-countries/codes.json')}
ar, en = load(P + 'i18n-iso-countries/langs/ar.json')['countries'], load(P + 'i18n-iso-countries/langs/en.json')['countries']
world = []
for g in T['objects']['countries']['geometries']:
    c2 = codes.get(str(g.get('id', '')).zfill(3), ''); ps = g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']]
    rings = [ring(r) for p in ps for r in p]
    first = lambda v: v[0] if isinstance(v, list) else v or ''
    world.append([c2, first(ar.get(c2)) , first(en.get(c2)) or g['properties']['name'], [[v for pt in r for v in pt] for r in rings]])
js('world', world); print('countries', len(world), 'KB', round(os.path.getsize(f'{OUT}/data/world.js') / 1e3))
# ---- fonts ----
FONTS = {'playpen-sans-arabic': (600, 800), 'marhey': (700,), 'lemonada': (700,), 'baloo-bhaijaan-2': (800,), 'handjet': (700,), 'blaka': (400,), 'jomhuria': (400,), 'rubik': (900,), 'readex-pro': (700,), 'alexandria': (800,), 'kufam': (800,), 'noto-kufi-arabic': (900,), 'mirza': (700,), 'markazi-text': (700,), 'gulzar': (400,), 'katibeh': (400,), 'zain': (900,), 'beiruti': (900,), 'reem-kufi-fun': (700,), 'qahiri': (400,), 'vibes': (400,), 'ruwudu': (700,)}
tot = 0; lic = []
for fam, ws in FONTS.items():
    for w in ws:
        for sub in ('arabic', 'latin'):
            s = f'{P}@fontsource/{fam}/files/{fam}-{sub}-{w}-normal.woff2'
            if os.path.exists(s): shutil.copy(s, f'{OUT}/fonts/{fam}-{sub}-{w}.woff2'); tot += os.path.getsize(s)
            else: print('no', fam, sub, w)
    l = f'{P}@fontsource/{fam}/LICENSE'; lic.append(fam + ': ' + (open(l, encoding='utf8').read().split('\n')[0] if os.path.exists(l) else 'SIL OFL 1.1'))
open(f'{OUT}/fonts/LICENSES.txt', 'w', encoding='utf8').write('All fonts here are under the SIL Open Font License 1.1 (https://openfontlicense.org), copied from fontsource.org packages.\n\n' + '\n'.join(lic) + '\n')
print('fonts', len(glob.glob(f'{OUT}/fonts/*.woff2')), 'KB', round(tot / 1e3))
