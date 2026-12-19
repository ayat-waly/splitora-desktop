#!/usr/bin/env python3
"""Builds renderer/reels/styles/ from local clones of three MIT-licensed repos:

  cpp-3d-styles        https://github.com/petergpt/cpp-3d-styles           (630 looks)
  explainer-video      https://github.com/doorlessai/explainer-video       (132 styles)
  huashu-art-motion    https://github.com/alchaincyf/huashu-art-motion     (art-history recipes + explainer grammars)

Output:
  index.json            compact list for the gallery (id, names, category, mood, tags, palette, thumb)
  recipes/<id>.json     the full recipe text that is sent to the AI with each sentence
  thumbs/<id>.webp      400px preview (from the repos' own stills / cards / rendered scenes)
  CREDITS.md            licences + third-party asset credits listed by explainer-video styles

Usage:
  python3 scripts/build-style-library.py --cpp ../cpp-3d-styles --explainer ../explainer-video \
      --huashu ../huashu-art-motion --huashu-thumbs /path/to/rendered/pngs
"""
import argparse, json, os, re, shutil, sys
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("--cpp", required=True)
ap.add_argument("--explainer", required=True)
ap.add_argument("--huashu", required=True)
ap.add_argument("--huashu-thumbs", required=True, help="folder of <scene_id>.png rendered from huashu scenes")
ap.add_argument("--out", default="renderer/reels/styles")
a = ap.parse_args()

OUT = a.out
if os.path.isdir(OUT):
    shutil.rmtree(OUT)
os.makedirs(f"{OUT}/recipes")
os.makedirs(f"{OUT}/thumbs")

THUMB_W = 400


def thumb(src, sid, crop169=True):
    try:
        im = Image.open(src).convert("RGB")
    except Exception as e:
        print("thumb failed", sid, e, file=sys.stderr)
        return None
    if crop169:
        w, h = im.size
        tw, th = w, int(w * 9 / 16)
        if th > h:
            th, tw = h, int(h * 16 / 9)
        im = im.crop(((w - tw) // 2, (h - th) // 2, (w - tw) // 2 + tw, (h - th) // 2 + th))
    im = im.resize((THUMB_W, int(THUMB_W * im.size[1] / im.size[0])), Image.LANCZOS)
    im.save(f"{OUT}/thumbs/{sid}.webp", "WEBP", quality=72, method=6)
    return f"thumbs/{sid}.webp"


# ---------- Arabic vocabulary ----------
CAT_AR = {
    "art": "فن ولوحات", "cinema": "سينما وتصوير", "animation": "رسوم وتحريك", "nature": "طبيعة",
    "science": "علوم وتقنية", "design": "تصميم وعمارة", "surreal": "سريالي وخيالي", "life": "حياة يومية",
    "explain": "شرح وتعليم", "documentary": "وثائقي وتحقيقات", "maps": "خرائط واقتصاد", "viral": "ريلز سريعة",
    "launch": "إطلاق منتجات", "brand": "هوية وإبداع",
}
CPP_CAT = {
    "Fine art": "art", "Painting": "art", "Cinematography": "cinema", "Cinema": "cinema", "Optics": "cinema",
    "Atmosphere": "cinema", "Animation": "animation", "Puppetry": "animation", "Graphics": "animation",
    "Print": "animation", "Paper": "animation", "Nature": "nature", "Science": "science", "Design": "design",
    "Architecture": "design", "Sculpture": "design", "Materials": "design", "Craft": "design",
    "Surrealism": "surreal", "Everyday life": "life",
}
EXP_CAT = {
    "01-product-launch": "launch", "02-viral-shorts": "viral", "03-ai-tech": "science", "04-documentary": "documentary",
    "05-finance-maps": "maps", "06-science-3d": "science", "07-courses-books": "explain", "08-creative-brand": "brand",
}
MOOD_AR = {
    "Playful": "مرح", "Mischievous": "شقي", "Kinetic": "حركي", "Elegant": "أنيق", "Awe": "مهيب", "Tense": "متوتر",
    "Tender": "رقيق", "Dreamlike": "حالم", "Quiet": "هادئ", "Eerie": "غامض",
}

index = []


def add(entry, recipe):
    index.append(entry)
    with open(f"{OUT}/recipes/{entry['id']}.json", "w", encoding="utf-8") as f:
        json.dump(recipe, f, ensure_ascii=False, indent=0)


# ---------- 1) cpp-3d-styles ----------
lib = os.path.join(a.cpp, "skills/code-to-video-cpp/library")
n_cpp = 0
for fn in sorted(os.listdir(f"{lib}/recipes"), key=lambda s: int(s.split(".")[0])):
    d = json.load(open(f"{lib}/recipes/{fn}", encoding="utf-8"))
    r = d["recipe"]
    num = d["number"]
    sid = f"c{num}"
    pal = (d.get("visual") or {}).get("palette") or []
    still = f"{lib}/stills/{num}.webp"
    t = thumb(still, sid) if os.path.exists(still) else None
    cat = CPP_CAT.get(d["collection"], CPP_CAT.get(r.get("family"), "design"))
    add(
        {
            "id": sid, "src": "cpp", "name": d["style"], "title": d["title"], "cat": cat,
            "mood": MOOD_AR.get(r.get("mood"), ""), "tags": (r.get("tags") or [])[:12] + (d.get("styleAliases") or [])[:6],
            "palette": pal[:5], "thumb": t,
        },
        {
            "id": sid, "source": "cpp-3d-styles #%d" % num, "style": d["style"], "example": d["description"],
            "look": r.get("signature"), "mechanism": d.get("mechanism"),
            "form": r.get("form"), "surface": r.get("surface"), "optics_and_light": r.get("optics"),
            "timing": r.get("timing"), "quality_check": r.get("check"), "cheaper_fallback": r.get("bypass"),
            "mood": r.get("mood"), "scale": r.get("scale"), "camera": r.get("camera"), "movement": r.get("movement"),
            "light": r.get("light"), "palette": pal, "tags": r.get("tags"),
        },
    )
    n_cpp += 1

# ---------- 2) explainer-video ----------
# Cards that are built around a real product or company look: keep the recipe, skip the picture.
NO_CARD = {
    "iphone-spatial-reel", "macbook-3d-showcase", "github-3d-skyline", "product-hunt-teaser",  # product look-alikes
    "coldfusion-empire", "crash-physics-3d", "kinetic-data-poster", "polymatter-vector-econ", "system-arch-iso",  # brand marks
    "rich-vs-broke-cashflow",  # book title
    "casually-minimal-doodle", "sports-telestrator", "sunnyv2-rise-fall",  # faces that may be real people
}
credits = []
n_exp = 0
sdir = os.path.join(a.explainer, "styles")
for sid0 in sorted(os.listdir(sdir)):
    p = os.path.join(sdir, sid0, "style.json")
    if not os.path.exists(p):
        continue
    d = json.load(open(p, encoding="utf-8"))
    md = open(os.path.join(sdir, sid0, "STYLE.md"), encoding="utf-8").read()
    # credits stay with the gallery, not in the prompt
    parts = re.split(r"\n## ", md)
    body = [parts[0]] + ["## " + x for x in parts[1:] if not x.lower().startswith("sources")]
    src = [x for x in parts[1:] if x.lower().startswith("sources")]
    if src:
        credits.append(f"### {d['titleEn']} (`{sid0}`)\n\n" + src[0].split("\n", 1)[1].strip() + "\n")
    sid = f"e-{sid0}"
    card = os.path.join(a.explainer, "docs/cards", f"{sid0}.webp")
    t = thumb(card, sid) if os.path.exists(card) and sid0 not in NO_CARD else None
    cat = EXP_CAT.get(d.get("station"), "explain")
    add(
        {
            "id": sid, "src": "explainer", "name": d["titleEn"], "title": d.get("taglineEn", ""), "cat": cat,
            "mood": "", "tags": (d.get("bestForEn") or []) + (d.get("tech") or [])[:4], "palette": (d.get("palette") or [])[:5],
            "thumb": t,
        },
        {
            "id": sid, "source": f"explainer-video/{sid0}", "style": d["titleEn"], "tagline": d.get("taglineEn"),
            "best_for": d.get("bestForEn"), "palette": d.get("palette"), "techniques": d.get("tech"),
            "art_direction": "\n".join(body).strip(),
        },
    )
    n_exp += 1

# ---------- 3) huashu-art-motion ----------
# Arabic/English names. Styles named after a studio or a TV show are listed by a neutral description.
HUASHU = {
    "01_cave": ("رسوم الكهوف", "Cave painting", "art"),
    "02_egypt": ("جدارية فرعونية", "Egyptian tomb mural", "art"),
    "03_greek": ("فخار إغريقي أسود", "Greek black-figure pottery", "art"),
    "04_roman": ("فسيفساء رومانية", "Roman mosaic", "art"),
    "05_gothic": ("مخطوطة قوطية مذهّبة", "Gothic illuminated manuscript", "art"),
    "06_renaissance": ("عصر النهضة", "High Renaissance", "art"),
    "08_impressionism": ("الانطباعية", "Impressionism", "art"),
    "09_postimp": ("ضربات فان جوخ", "Van Gogh post-impressionism", "art"),
    "10_nouveau": ("ملصق الفن الحديث", "Art Nouveau poster", "art"),
    "11_cubism": ("التكعيبية", "Analytic Cubism", "art"),
    "12_bauhaus": ("ملصق باوهاوس", "Bauhaus poster", "design"),
    "13_pop": ("بوب آرت كوميكس", "Pop art comic", "art"),
    "14_8bit": ("بكسل 8-بت", "8-bit pixel game", "animation"),
    "15_raytrace": ("CGI التسعينات", "Early ray-traced CGI", "animation"),
    "16_2026": ("رسم مسطح حديث", "Flat vector illustration", "animation"),
    "17_ink": ("حبر صيني", "Chinese ink wash", "art"),
    "18_klimt": ("كليمت الذهبي", "Klimt golden period", "art"),
    "19_munch": ("تعبيرية مونك", "Munch expressionism", "art"),
    "20_dunhuang": ("جداريات دونهوانغ", "Dunhuang cave murals (Tang)", "art"),
    "21_kusama": ("نقاط لا نهائية", "Infinity polka dots", "art"),
    "22_constructivism": ("ملصق بنائي", "Constructivist poster", "design"),
    "23_dali": ("سريالية دالي", "Dali surrealism", "surreal"),
    "24_hopper": ("واقعية هوبر", "Hopper American realism", "art"),
    "25_ghibli": ("أنمي ريفي حالم", "Pastoral hand-painted anime", "animation"),
    "26_vaporwave": ("فيبرويف نيون", "Vaporwave neon", "design"),
    "27_kirby": ("كوميكس الستينات", "1960s cosmic comics", "animation"),
    "28_monet": ("زنابق مونيه", "Monet water lilies", "art"),
    "29_seurat": ("تنقيطية سورا", "Seurat pointillism", "art"),
    "30_matisse": ("قصاصات ماتيس", "Matisse paper cut-outs", "art"),
    "31_haring": ("جرافيتي هارينج", "Keith Haring graffiti", "art"),
    "32_rembrandt": ("ظلال رامبرانت", "Rembrandt chiaroscuro", "art"),
    "33_rubberhose": ("كرتون الثلاثينات", "1930s rubber-hose cartoon", "animation"),
    "34_shadowpuppet": ("خيال الظل", "Shadow puppet theatre", "animation"),
    "35_shinkai": ("ضوء أنمي سينمائي", "Cinematic anime light", "animation"),
    "36_picasso_blue": ("بيكاسو الأزرق", "Picasso blue period", "art"),
    "38_giotto": ("جوتو", "Giotto", "art"),
    "39_piero": ("بييرو ديلا فرانشيسكا", "Piero della Francesca", "art"),
    "40_raphael": ("رافائيل", "Raphael", "art"),
    "41_michelangelo": ("مايكل أنجلو", "Michelangelo", "art"),
    "42_guardi": ("جواردي", "Guardi", "art"),
    "43_lorenzetti": ("لورنزيتي", "Lorenzetti", "art"),
    "44_cortona": ("الباروك (كورتونا)", "Cortona baroque", "art"),
    "45_renoir": ("رينوار", "Renoir", "art"),
    "46_pissarro": ("بيسارو", "Pissarro", "art"),
    "47_sisley": ("سيسلي", "Sisley", "art"),
    "48_gauguin": ("جوجان", "Gauguin", "art"),
    "49_chagall": ("شاجال", "Chagall", "art"),
    "50_ma_yuan": ("ما يوان", "Ma Yuan ink landscape", "art"),
    "51_persian_miniature": ("منمنمة فارسية", "Persian miniature", "art"),
    "55_dunhuang": ("دونهوانغ الشمالية", "Dunhuang murals (Northern dynasties)", "art"),
    "t1_3b1b": ("رياضيات بصرية", "Math concept visualisation", "explain"),
    "t2_keynote_ui": ("واجهات عرض منتجات", "Keynote-style UI motion", "launch"),
    "t3_finance_chart": ("رسوم مالية متحركة", "Finance chart animation", "maps"),
    "y1_kurzgesagt": ("علوم مسطحة ملونة", "Flat colourful science explainer", "explain"),
    "y2_vox": ("كولاج تحريري", "Editorial collage explainer", "documentary"),
    "y3_whiteboard": ("سبورة بيضاء", "Whiteboard explainer", "explain"),
    "y4_storytime": ("حكايات بشخصيات بسيطة", "Storytime character animation", "animation"),
    "y5_kinetic_type": ("تايبوجرافي متحرك", "Kinetic typography", "brand"),
    "y6_presenter_explainer": ("مقدّم يشرح", "Presenter explainer", "explain"),
}
SKIP = {"37_rick_morty", "52_south_park", "53_pixar"}  # built around a specific show/studio's characters
hroot = os.path.join(a.huashu, "references")
n_hs = 0
for folder in ["风格配方", "动画语法"]:
    for fn in sorted(os.listdir(os.path.join(hroot, folder))):
        key = fn[:-3]
        if not fn.endswith(".md") or key not in HUASHU or key in SKIP:
            continue
        ar, en, cat = HUASHU[key]
        md = open(os.path.join(hroot, folder, fn), encoding="utf-8").read()
        sid = f"h-{key}"
        png = os.path.join(a.huashu_thumbs, f"{key}.png")
        t = thumb(png, sid) if os.path.exists(png) else None
        add(
            {"id": sid, "src": "huashu", "name": en, "name_ar": ar, "title": "", "cat": cat, "mood": "", "tags": [en, ar], "palette": [], "thumb": t},
            {"id": sid, "source": f"huashu-art-motion/{folder}/{fn}", "style": en, "style_ar": ar,
             "notes_language": "Chinese (technical notes on how this look was drawn in Canvas 2D)", "art_direction": md},
        )
        n_hs += 1

# ---------- outputs ----------
index.sort(key=lambda e: (e["thumb"] is None, e["src"] != "huashu", e["cat"], e["name"]))
with open(f"{OUT}/index.json", "w", encoding="utf-8") as f:
    json.dump({"categories": CAT_AR, "styles": index}, f, ensure_ascii=False, separators=(",", ":"))

lic = {}
for name, root in [("cpp-3d-styles", a.cpp), ("explainer-video", a.explainer), ("huashu-art-motion", a.huashu)]:
    lic[name] = open(os.path.join(root, "LICENSE"), encoding="utf-8").read().strip()
with open(f"{OUT}/CREDITS.md", "w", encoding="utf-8") as f:
    f.write("# Style library credits\n\nRecipes and preview images come from three MIT-licensed projects. Their licences follow.\n\n")
    for name, text in lic.items():
        f.write(f"## {name}\n\n```\n{text}\n```\n\n")
    f.write("## Third-party material credited by explainer-video\n\nSome explainer-video preview cards show material that the project credits below.\n\n")
    f.write("\n".join(credits))

no_thumb = [e["id"] for e in index if not e["thumb"]]
print(f"cpp {n_cpp}, explainer {n_exp}, huashu {n_hs}, total {len(index)}; without thumbnail: {len(no_thumb)} {no_thumb}")
