#!/usr/bin/env python3
"""
Trees Pinyin Static SEO Page Generator (build_mnemonics_seo.py)
----------------------------------------------------------------
Reads `data/mnemonics.json` and `data/tone_chains.json` and generates:
  - `mnemonics/index.html` (full directory grouped by chapter)
  - `mnemonics/<slug>.html` (one static SEO page per vocabulary entry)
  - `sitemap.xml` and `robots.txt` at repository root

Usage:
    python3 build_mnemonics_seo.py
"""

from __future__ import annotations

import html
import json
import re
import unicodedata
from pathlib import Path

SITE_URL = "https://treespinyin.com"
ROOT = Path(__file__).resolve().parent
DATA_FILE = ROOT / "data" / "mnemonics.json"
TONE_CHAINS_FILE = ROOT / "data" / "tone_chains.json"
OUT_DIR = ROOT / "mnemonics"


def slugify_pinyin(pinyin: str, fallback_id: str) -> str:
    norm = unicodedata.normalize("NFKD", pinyin or "")
    ascii_str = "".join(ch for ch in norm if not unicodedata.combining(ch))
    ascii_str = ascii_str.lower()
    ascii_str = re.sub(r"[^a-z0-9]+", "-", ascii_str).strip("-")
    id_part = re.sub(r"[^a-z0-9]+", "-", (fallback_id or "").lower()).strip("-")
    if ascii_str and id_part:
        return f"{ascii_str}-{id_part}"
    return ascii_str or id_part or "word"


def esc(val: object) -> str:
    return html.escape(str(val or ""), quote=True)


def format_tone_scene_html(text: str) -> str:
    escaped = esc(text)
    return re.sub(r"\[([^\]]+)\]", r"<mark>\1</mark>", escaped)


def build_tone_chain_html(tones: str, english: str, tone_chains: dict) -> str:
    key = (tones or "").strip()
    entry = tone_chains.get(key)
    if not entry:
        return ""
    scenes = entry.get("scenes") or []
    if not scenes:
        return ""
    # If multiple scenes exist, put any scene mentioning a keyword from English first
    words = [w.lower() for w in re.findall(r"[a-zA-Z]{3,}", english or "")]
    if len(scenes) > 1 and words:
        matched = [s for s in scenes if any(w in s.lower() for w in words)]
        if matched:
            scenes = matched + [s for s in scenes if s not in matched]
    scenes_html = "".join(f"<p>{format_tone_scene_html(s)}</p>" for s in scenes[:3])
    return (
        f'<div class="tone-popup" id="tonePopup" hidden>'
        f'<div class="tone-popup-head">'
        f'<span>🎵 Tone Chain ({esc(key)})</span>'
        f'<button type="button" class="tone-close" onclick="toggleTonePopup(false)">✕</button>'
        f'</div>'
        f'<div class="tone-popup-body">{scenes_html}</div>'
        f'</div>'
    )


def render_word_page(
    item: dict,
    slug: str,
    prev_item: tuple[dict, str] | None,
    next_item: tuple[dict, str] | None,
    tone_chains: dict,
) -> str:
    hanzi = item.get("hanzi", "")
    hanzi_trad = item.get("hanzi_trad", hanzi)
    pinyin = item.get("pinyin", "")
    trees = item.get("trees_pinyin", "")
    tones = item.get("tones", "")
    english = item.get("english", "")
    chapter_title = item.get("chapter_title", "Mandarin Vocabulary")

    easy_obj = item.get("easy") or {}
    strict_obj = item.get("strict") or {}
    easy_html = easy_obj.get("html") or ""
    strict_html = strict_obj.get("html") or ""
    easy_plain = easy_obj.get("plain") or strict_obj.get("plain") or ""
    same_as_strict = item.get("same_as_strict", easy_html == strict_html)

    page_url = f"{SITE_URL}/mnemonics/{slug}.html"
    title = f"{english} — {trees} ({hanzi} / {pinyin}) | Trees Pinyin"
    desc = f"{english} — Trees Pinyin: {trees} ({hanzi} / {pinyin} / {tones}). {easy_plain}"[:158]

    hz_display = f"{esc(hanzi)}/{esc(hanzi_trad)}" if hanzi_trad and hanzi_trad != hanzi else esc(hanzi)

    ld_json = json.dumps(
        {
            "@context": "https://schema.org",
            "@type": "DefinedTerm",
            "name": f"{english} — {trees} ({hanzi})",
            "description": f"{hanzi} ({pinyin} / {tones}). {easy_plain}",
            "inDefinedTermSet": f"{SITE_URL}/mnemonics/",
            "url": page_url,
        },
        ensure_ascii=False,
    )

    prev_link = (
        f'<a class="nav-card" href="{esc(prev_item[1])}.html"><small>← Previous</small><b>{esc(prev_item[0].get("english"))} · {esc(prev_item[0].get("hanzi"))}</b></a>'
        if prev_item
        else "<span></span>"
    )
    next_link = (
        f'<a class="nav-card" style="text-align:right;" href="{esc(next_item[1])}.html"><small>Next →</small><b>{esc(next_item[0].get("english"))} · {esc(next_item[0].get("hanzi"))}</b></a>'
        if next_item
        else "<span></span>"
    )

    strict_block = ""
    if strict_html and not same_as_strict:
        strict_block = f'\n      <div class="mnemonic-strict"><small>Strict:</small> {strict_html}</div>'

    tone_popup_html = build_tone_chain_html(tones, english, tone_chains)
    tones_el = (
        f'<button type="button" class="tone-trigger" onclick="toggleTonePopup()" title="Click for tone memory story">{esc(tones)}</button>'
        if tone_popup_html
        else esc(tones)
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(desc)}">
  <link rel="canonical" href="{esc(page_url)}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:url" content="{esc(page_url)}">
  <link rel="icon" type="image/png" href="../icon.png">
  <script type="application/ld+json">{ld_json}</script>
  <style>
    * {{ box-sizing: border-box; }}
    body {{ margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f4f7f5; color: #1b241e; line-height: 1.6; }}
    .topbar {{ background: #fff; border-bottom: 1px solid #d9e4dc; padding: 10px 20px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }}
    .brand {{ display: inline-flex; align-items: center; gap: 8px; font-weight: 800; color: #1b5e20; text-decoration: none; font-size: 16px; }}
    .brand img {{ width: 28px; height: 28px; border-radius: 6px; }}
    .top-links {{ display: flex; gap: 8px; font-size: 13px; flex-wrap: wrap; }}
    .top-links a {{ color: #222; text-decoration: none; font-weight: 700; padding: 6px 11px; border-radius: 8px; border: 1px solid #d0d7de; background: #fff; }}
    .top-links a.active {{ background: #2e7d32; color: #fff; border-color: #2e7d32; }}
    .wrap {{ max-width: 760px; margin: 28px auto; padding: 0 16px 48px; }}
    .crumb {{ font-size: 13px; color: #526358; margin-bottom: 14px; }}
    .crumb a {{ color: #2e7d32; text-decoration: none; }}
    .card {{ background: #fff; border: 1px solid #d5e2d8; border-radius: 16px; padding: 24px; box-shadow: 0 6px 24px rgba(27, 94, 32, 0.06); }}
    .entry-header {{ font-size: 22px; line-height: 1.45; margin: 0 0 16px; color: #111827; font-weight: 400; }}
    .speak-btn {{ display: inline-flex; align-items: center; justify-content: center; border: 1px solid #c8e6c9; background: #eef7f0; color: #1b5e20; border-radius: 8px; padding: 2px 8px; font-size: 16px; cursor: pointer; vertical-align: middle; margin-right: 6px; }}
    .speak-btn:hover {{ background: #dcfce7; }}
    .entry-en {{ font-weight: 800; color: #0f172a; }}
    .entry-tp {{ font-weight: 800; font-style: italic; color: #1b5e20; }}
    .entry-meta {{ font-size: 16px; color: #475569; font-weight: 500; }}
    .tone-trigger {{ border: 1px solid #fde68a; background: #fffbeb; color: #92400e; border-radius: 6px; padding: 1px 7px; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }}
    .tone-trigger:hover {{ background: #fef3c7; }}
    .mnemonic-box {{ background: #fffbeb; border: 1px solid #fde68a; border-radius: 12px; padding: 16px 18px; }}
    .mnemonic-text {{ font-size: 19px; color: #111827; }}
    .mnemonic-text u {{ text-decoration-color: #16a34a; text-decoration-thickness: 2px; text-underline-offset: 3px; }}
    .mnemonic-strict {{ margin-top: 10px; font-size: 15px; color: #475569; padding: 10px 14px; background: #f8fafc; border-radius: 10px; border: 1px solid #e2e8f0; }}
    .mnemonic-strict u {{ text-decoration-color: #16a34a; }}
    .tone-popup {{ margin-top: 14px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 14px 16px; }}
    .tone-popup-head {{ display: flex; justify-content: space-between; align-items: center; font-weight: 800; font-size: 13px; color: #166534; margin-bottom: 8px; }}
    .tone-close {{ border: none; background: transparent; color: #166534; font-size: 15px; cursor: pointer; font-weight: 800; }}
    .tone-popup-body p {{ margin: 6px 0; font-size: 14.5px; color: #1e293b; }}
    .tone-popup-body mark {{ background: #dcfce7; color: #14532d; font-weight: 700; padding: 0 3px; border-radius: 4px; }}
    .nav-row {{ display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 20px; }}
    .nav-card {{ background: #fff; border: 1px solid #d5e2d8; border-radius: 12px; padding: 12px 14px; text-decoration: none; color: #1b241e; display: flex; flex-direction: column; gap: 3px; }}
    .nav-card small {{ color: #526358; font-size: 12px; }}
    .nav-card b {{ font-size: 14px; color: #1b5e20; }}
    @media (max-width: 600px) {{ .entry-header {{ font-size: 19px; }} .nav-row {{ grid-template-columns: 1fr; }} }}
  </style>
</head>
<body>
  <header class="topbar">
    <a class="brand" href="../index.html"><img src="../icon.png" alt="Trees Pinyin"><span>Trees Pinyin™</span></a>
    <nav class="top-links">
      <a href="../index.html">🌳 Trees Pinyin Converter</a>
      <a href="../sounds/index.html">🔤 Sound Chart</a>
      <a href="./index.html" class="active">🃏 Memory Tricks</a>
      <a href="../stories/index.html">📚 Storybooks</a>
      <a href="../classics/index.html">📜 Classics</a>
      <a href="../index.html?tab=funhub">🔥 Challenges</a>
    </nav>
  </header>

  <main class="wrap">
    <div class="crumb">
      <a href="../index.html">Home</a> › <a href="./index.html">Memory Tricks</a> › <span>{esc(chapter_title)}</span>
    </div>

    <article class="card">
      <h1 class="entry-header">
        <button type="button" class="speak-btn" id="speakWordBtn" data-speak="{esc(hanzi)}" title="Listen (Taiwan Mandarin)">🔊</button>
        <span class="entry-en">{esc(english)}</span> — <span class="entry-tp">{esc(trees)}</span>
        <span class="entry-meta">({hz_display} / {esc(pinyin)} / {tones_el})</span>
      </h1>

      <div class="mnemonic-box">
        <div class="mnemonic-text">{easy_html or strict_html}</div>
      </div>{strict_block}{tone_popup_html}
    </article>

    <nav class="nav-row" aria-label="Adjacent vocabulary">
      {prev_link}
      {next_link}
    </nav>
  </main>

  <script defer src="../js/pinyin-pro.js"></script>
  <script defer src="../js/compiler.js"></script>
  <script defer src="../js/text-utils.js"></script>
  <script defer src="../js/selection-popover.js"></script>
  <script>
    let twVoice = null;
    function pickTwVoice() {{
      if (!('speechSynthesis' in window)) return null;
      if (window.TreesTextUtils && typeof window.TreesTextUtils.pickTaiwanFemaleVoice === 'function') {{
        const picked = window.TreesTextUtils.pickTaiwanFemaleVoice();
        if (picked) {{ twVoice = picked; return twVoice; }}
      }}
      const vs = window.speechSynthesis.getVoices() || [];
      twVoice = vs.find(v => /meijia|hsiaochen|國語/i.test(v.name || '')) ||
                vs.find(v => /zh[-_]?tw|cmn[-_]?tw/i.test(v.lang || '')) ||
                vs.find(v => /^zh|cmn/i.test(v.lang || '')) || null;
      return twVoice;
    }}
    if ('speechSynthesis' in window) {{
      pickTwVoice();
      window.speechSynthesis.onvoiceschanged = pickTwVoice;
    }}
    function speakZh(text) {{
      if (!('speechSynthesis' in window) || !text) return;
      window.speechSynthesis.cancel();
      if (!twVoice) pickTwVoice();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = (twVoice && twVoice.lang) || 'zh-TW';
      if (twVoice) u.voice = twVoice;
      u.rate = 0.86;
      u.pitch = 1.05;
      window.speechSynthesis.speak(u);
    }}
    const speakBtn = document.getElementById('speakWordBtn');
    if (speakBtn) {{
      speakBtn.addEventListener('click', () => speakZh(speakBtn.getAttribute('data-speak') || ''));
    }}
    function toggleTonePopup(force) {{
      const el = document.getElementById('tonePopup');
      if (!el) return;
      el.hidden = typeof force === 'boolean' ? !force : !el.hidden;
    }}
  </script>
  <script defer src="../js/pinyin-pro.js"></script>
  <script defer src="../js/compiler.js"></script>
  <script defer src="../js/text-utils.js"></script>
  <script defer src="../js/selection-popover.js"></script>
</body>
</html>
"""


def render_index_page(entries: list[tuple[dict, str]]) -> str:
    by_chapter: dict[str, list[tuple[dict, str]]] = {}
    for item, slug in entries:
        ch = item.get("chapter_title") or "Vocabulary"
        by_chapter.setdefault(ch, []).append((item, slug))

    sections_html = []
    for ch, group in by_chapter.items():
        cards = []
        for item, slug in group:
            hz = esc(item.get("hanzi", ""))
            py = esc(item.get("pinyin", ""))
            tp = esc(item.get("trees_pinyin", ""))
            en = esc(item.get("english", ""))
            tones = esc(item.get("tones", ""))
            search_blob = esc(f"{item.get('hanzi','')} {item.get('pinyin','')} {item.get('trees_pinyin','')} {item.get('english','')}".lower())
            cards.append(
                f'<a class="item-card" data-q="{search_blob}" href="{esc(slug)}.html">'
                f'<div class="item-en">{en}</div>'
                f'<div class="item-tp">{tp}</div>'
                f'<div class="item-meta">{hz} / {py} / {tones}</div>'
                f'</a>'
            )
        sections_html.append(
            f'<section class="chapter-sec"><h2>{esc(ch)} <small>({len(group)})</small></h2>'
            f'<div class="grid">{"".join(cards)}</div></section>'
        )

    total = len(entries)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mandarin Memory Tricks &amp; English Phonics Dictionary ({total} Words) | Trees Pinyin</title>
  <meta name="description" content="Browse {total} Mandarin Chinese words with intuitive Trees Pinyin English-sound spelling and funny memory tricks.">
  <link rel="canonical" href="{SITE_URL}/mnemonics/">
  <link rel="icon" type="image/png" href="../icon.png">
  <style>
    * {{ box-sizing: border-box; }}
    body {{ margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f4f7f5; color: #1b241e; }}
    .topbar {{ background: #fff; border-bottom: 1px solid #d9e4dc; padding: 10px 20px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }}
    .brand {{ display: inline-flex; align-items: center; gap: 8px; font-weight: 800; color: #1b5e20; text-decoration: none; font-size: 16px; }}
    .brand img {{ width: 28px; height: 28px; border-radius: 6px; }}
    .top-links {{ display: flex; gap: 8px; font-size: 13px; flex-wrap: wrap; }}
    .top-links a {{ color: #222; text-decoration: none; font-weight: 700; padding: 6px 11px; border-radius: 8px; border: 1px solid #d0d7de; background: #fff; }}
    .top-links a.active {{ background: #2e7d32; color: #fff; border-color: #2e7d32; }}
    .wrap {{ max-width: 1080px; margin: 24px auto; padding: 0 16px 48px; }}
    .hero {{ background: #fff; border: 1px solid #d5e2d8; border-radius: 16px; padding: 24px; margin-bottom: 22px; }}
    .hero h1 {{ margin: 0 0 8px; color: #1b5e20; font-size: 26px; }}
    .hero p {{ margin: 0 0 14px; color: #4a5a50; }}
    .search-input {{ width: 100%; max-width: 420px; padding: 10px 14px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 15px; }}
    .chapter-sec {{ margin-top: 26px; }}
    .chapter-sec h2 {{ font-size: 19px; color: #1b5e20; border-bottom: 2px solid #d9e4dc; padding-bottom: 6px; }}
    .chapter-sec h2 small {{ color: #64748b; font-weight: 500; }}
    .grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; margin-top: 12px; }}
    .item-card {{ background: #fff; border: 1px solid #d5e2d8; border-radius: 12px; padding: 12px 14px; text-decoration: none; color: inherit; transition: transform 0.12s, border-color 0.12s; }}
    .item-card:hover {{ transform: translateY(-2px); border-color: #2e7d32; }}
    .item-en {{ font-size: 15px; font-weight: 800; color: #0f172a; }}
    .item-tp {{ font-size: 14px; font-weight: 700; font-style: italic; color: #1b5e20; margin-top: 3px; }}
    .item-meta {{ font-size: 12.5px; color: #64748b; margin-top: 3px; }}
  </style>
</head>
<body>
  <header class="topbar">
    <a class="brand" href="../index.html"><img src="../icon.png" alt="Trees Pinyin"><span>Trees Pinyin™</span></a>
    <nav class="top-links">
      <a href="../index.html">🌳 Trees Pinyin Converter</a>
      <a href="../sounds/index.html">🔤 Sound Chart</a>
      <a href="./index.html" class="active">🃏 Memory Tricks</a>
      <a href="../stories/index.html">📚 Storybooks</a>
      <a href="../classics/index.html">📜 Classics</a>
      <a href="../index.html?tab=funhub">🔥 Challenges</a>
    </nav>
  </header>

  <main class="wrap">
    <div class="hero">
      <h1>🌳 Trees Pinyin Memory Tricks ({total} Words)</h1>
      <p>Learn Mandarin Chinese through intuitive English sound cues and memorable stories.</p>
      <input id="filterInput" class="search-input" type="search" placeholder="Filter by English, Hanzi, or Pinyin...">
    </div>
    {"".join(sections_html)}
  </main>

  <script>
    const input = document.getElementById('filterInput');
    input.addEventListener('input', () => {{
      const q = input.value.trim().toLowerCase();
      document.querySelectorAll('.item-card').forEach(el => {{
        el.style.display = (!q || el.dataset.q.includes(q)) ? '' : 'none';
      }});
      document.querySelectorAll('.chapter-sec').forEach(sec => {{
        const anyVisible = Array.from(sec.querySelectorAll('.item-card')).some(c => c.style.display !== 'none');
        sec.style.display = anyVisible ? '' : 'none';
      }});
    }});
  </script>
  <script defer src="../js/pinyin-pro.js"></script>
  <script defer src="../js/compiler.js"></script>
  <script defer src="../js/text-utils.js"></script>
  <script defer src="../js/selection-popover.js"></script>
</body>
</html>
"""


def write_sitemap_and_robots(slugs: list[str]) -> None:
    urls = [
        f"{SITE_URL}/",
        f"{SITE_URL}/sounds/",
        f"{SITE_URL}/mnemonics/",
        f"{SITE_URL}/stories/",
        f"{SITE_URL}/classics/",
    ] + [f"{SITE_URL}/mnemonics/{s}.html" for s in slugs]

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for u in urls:
        lines.append(f"  <url><loc>{esc(u)}</loc></url>")
    lines.append("</urlset>")
    (ROOT / "sitemap.xml").write_text("\n".join(lines) + "\n", encoding="utf-8")

    (ROOT / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}/sitemap.xml\n",
        encoding="utf-8",
    )


def main() -> None:
    raw = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    items = raw.get("items", []) if isinstance(raw, dict) else raw
    tone_chains = json.loads(TONE_CHAINS_FILE.read_text(encoding="utf-8")) if TONE_CHAINS_FILE.exists() else {}

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for old in OUT_DIR.glob("*.html"):
        old.unlink()

    entries: list[tuple[dict, str]] = []
    seen_slugs: set[str] = set()
    for it in items:
        raw_slug = re.sub(r"[^a-z0-9-]+", "-", str(it.get("slug") or "").lower()).strip("-")
        base_slug = raw_slug or slugify_pinyin(it.get("pinyin", ""), it.get("id", str(it.get("index", ""))))
        slug = base_slug
        n = 2
        while slug in seen_slugs or slug == "index":
            slug = f"{base_slug}-{n}"
            n += 1
        seen_slugs.add(slug)
        entries.append((it, slug))

    for idx, (item, slug) in enumerate(entries):
        prev_item = entries[idx - 1] if idx > 0 else None
        next_item = entries[idx + 1] if idx + 1 < len(entries) else None
        html_out = render_word_page(item, slug, prev_item, next_item, tone_chains)
        (OUT_DIR / f"{slug}.html").write_text(html_out, encoding="utf-8")

    (OUT_DIR / "index.html").write_text(render_index_page(entries), encoding="utf-8")
    write_sitemap_and_robots([s for _, s in entries])
    print(f"Generated {len(entries)} word pages + index.html in {OUT_DIR}, plus sitemap.xml & robots.txt")


if __name__ == "__main__":
    main()
