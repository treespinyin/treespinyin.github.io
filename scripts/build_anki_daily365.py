#!/usr/bin/env python3
"""
Build an offline-ready Anki deck (.apkg) for Trees Pinyin™ 365 Daily Mandarin Phrases.

Features:
- Generates 100% standard Anki `collection.anki2` SQLite package (.apkg) with deterministic GUIDs
  (upgrading from Trial 20 -> Full 365 preserves learner review history in Anki).
- Synthesizes crisp Taiwan Female Mandarin MP3 audio (`Meijia` zh_TW + ffmpeg) cached locally
  under `.r2-cache/anki_audio/`.
- Fetches & embeds ancient character evolution SVGs (Oracle Bone 甲骨文 -> Bronze 金文 -> Seal 小篆 -> Modern)
  from `https://media.treespinyin.com/etymology/` (cached under `.r2-cache/etymology/`) so cards work 100% offline.
- Auto-prioritizes the character with the richest ancient SVG evolution (e.g. `上` in `早上好`) first.
- Produces 2 card templates per note:
    1) Sight-Read (Trees Pinyin™ + Hanzi -> English + Audio + Memory Hint + Character Breakdown)
    2) Speak Mandarin (English -> Trees Pinyin™ + Hanzi + Audio + Memory Hint + Character Breakdown)
- Also outputs an interactive browser preview HTML alongside the `.apkg`.

Usage:
    python3 scripts/build_anki_daily365.py --limit 20
    python3 scripts/build_anki_daily365.py --all
"""

import argparse
import hashlib
import html
import json
import os
import re
import sqlite3
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DAILY365_PATH = os.path.join(ROOT, "data", "daily365.json")
MNEMONICS_PATH = os.path.join(ROOT, "data", "mnemonics.json")
CACHE_DIR = os.path.join(ROOT, ".r2-cache")
AUDIO_CACHE_DIR = os.path.join(CACHE_DIR, "anki_audio")
ETYM_CACHE_DIR = os.path.join(CACHE_DIR, "etymology")
OUT_DIR = os.path.join(ROOT, "exports", "anki")

R2_ETYM_BASE = "https://media.treespinyin.com/etymology/"
FFMPEG_BIN = "/Users/cuigang/.local/bin/ffmpeg" if os.path.exists("/Users/cuigang/.local/bin/ffmpeg") else "ffmpeg"

# Fixed Model & Deck IDs so Trial 20 and Full 365 share the exact Note Type & upgrade seamlessly
MODEL_ID = 1735584365001
DECK_ID_TRIAL = 1735584365020
DECK_ID_FULL = 1735584365365

HAS_ZH = re.compile(r"[\u4e00-\u9fff]")

CAT_LABELS = {
    "greetings": "👋 Greetings",
    "daily": "💬 Daily Talk",
    "dining": "🍜 Dining",
    "shopping": "🛍️ Shopping",
    "travel": "🧭 Travel & Hotel",
    "feelings": "😊 Feelings",
    "help": "🆘 Help",
    "wishes": "🎉 Wishes",
}

STAGE_MAP = {
    "oracle": "Oracle Bone (甲骨文)",
    "bronze": "Bronze (金文)",
    "seal": "Seal (小篆)",
    "clerical": "Clerical (隶书)",
    "regular": "Modern (现代)",
}

STRUCT_MAP = {
    "左右结构": "Left-Right (左右)",
    "上下结构": "Top-Bottom (上下)",
    "独体字": "Single (独体)",
    "左中右结构": "Left-Mid-Right (左中右)",
    "上中下结构": "Top-Mid-Bottom (上中下)",
    "半包围结构": "Half-Enclosed (半包围)",
    "全包围结构": "Enclosed (全包围)",
    "品字结构": "Triangular (品字)",
}

TYPE_MAP = {
    "pictographic": "Pictograph (象形)",
    "ideographic": "Ideograph (会意)",
    "pictophonetic": "Phono-Semantic (形声)",
    "indicative": "Indicative (指事)",
}

TONE_NUM_MAP = {
    "1": "*", "*": "*", "0": "*",
    "2": "10", "10": "10",
    "3": "5", "5": "5",
    "4": "4",
}

TONE_DESC_MAP = {
    "*": '* · High flat ("Do me a favor")',
    "10": '10 · Rising ("Will it do?")',
    "5": '5 · Low dip ("Do you like…?")',
    "4": '4 · Sharp fall ("Yes, I do!")',
}


def esc(s):
    return html.escape(str(s or ""), quote=True)


def format_mnemonic_html(raw_str):
    if not raw_str:
        return ""
    s = str(raw_str)
    if "tp-mn-pron" in s or "tp-mn-beat" in s:
        return s

    decoded = (
        s.replace("&amp;", "&")
        .replace("&#x27;", "'")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&quot;", '"')
    )
    safe = re.sub(r"&lt;(/?)(u|b|i)&gt;", lambda m: f"<{m.group(1)}{m.group(2).lower()}>", esc(decoded))

    pron_st = "font-weight:800;color:#0f172a;border-bottom:2px solid #000000;padding-bottom:1px;text-decoration:none;"
    mid_st = "font-weight:400;color:#94a3b8;border-bottom:1.5px dashed #94a3b8;padding-bottom:1px;text-decoration:none;"
    ext_st = "font-weight:400;color:#94a3b8;text-decoration:none;border-bottom:none;"
    olips_st = "color:#0369a1;font-weight:700;font-size:0.92em;text-decoration:none;border-bottom:none;"

    def wrap_outer(seg):
        seg = re.sub(r"\(O-lips\)", f'<span class="tp-olips" style="{olips_st}">(O-lips)</span>', seg, flags=re.I)
        def _p(m):
            if m.group(1).lower() == "o-lips":
                return m.group(0)
            return f'<span class="tp-mn-ext" style="{ext_st}">({m.group(1)})</span>'
        return re.sub(r"\(([^()]+)\)", _p, seg)

    chunks = re.split(r"(<u>[\s\S]*?</u>)", safe, flags=re.I)
    out = []
    for chunk in chunks:
        if not re.match(r"^<u>[\s\S]*</u>$", chunk, flags=re.I):
            sub = re.split(r"(<[^>]+>)", chunk)
            out.append("".join(sp if sp.startswith("<") else wrap_outer(sp) for sp in sub))
            continue
        raw_inner = re.sub(r"</?(?:b|i|u)>", "", chunk[3:-4], flags=re.I)
        core = raw_inner
        lead_raw = ""
        trail_raw = ""
        lm = re.match(r"^(\s*(?:\((?!O-lips\))[^()]+\)\s*)+)", core, flags=re.I)
        if lm and len(lm.group(1)) < len(core):
            lead_raw = lm.group(1)
            core = core[len(lead_raw):]
        tm = re.search(r"((?:\s*\((?!O-lips\))[^()]+\))+\s*)$", core, flags=re.I)
        if tm and len(tm.group(1)) < len(core):
            trail_raw = tm.group(1)
            core = core[:len(core) - len(trail_raw)]
        if not core.strip():
            out.append(wrap_outer(raw_inner))
            continue
        segs = re.split(r"([,\s]*\((?!O-lips\))[^()]*\)(?:[,\s]*\((?!O-lips\))[^()]*\))*[,\s]*)", core, flags=re.I)
        rendered = []
        for idx, seg in enumerate(segs):
            if not seg:
                continue
            if idx % 2 == 1:
                rendered.append(f'<span class="tp-mn-mid" style="{mid_st}">{seg}</span>')
            else:
                rendered.append(f'<b class="tp-mn-pron" style="{pron_st}">{seg}</b>')
        out.append(
            f'{wrap_outer(lead_raw) if lead_raw else ""}'
            f'<span class="tp-mn-beat" style="text-decoration:none;">{"".join(rendered)}</span>'
            f'{wrap_outer(trail_raw) if trail_raw else ""}'
        )
    return "".join(out)


def render_tp_with_arrows(tp_str):
    out = []
    for syl in str(tp_str or "").strip().split():
        m = re.match(r"^(.+?)([234])([.,!?;:]*)$", syl)
        if not m:
            out.append(esc(syl))
        else:
            arrow = "↗" if m.group(2) == "2" else ("↘↗" if m.group(2) == "3" else "↘")
            out.append(f'{esc(m.group(1))}{m.group(2)}<span class="tp-arr">{arrow}</span>{esc(m.group(3))}')
    return " ".join(out)


def ensure_etym_index():
    os.makedirs(ETYM_CACHE_DIR, exist_ok=True)
    idx_file = os.path.join(ETYM_CACHE_DIR, "index.json")
    if not os.path.exists(idx_file):
        url = R2_ETYM_BASE + "index.json"
        req = urllib.request.Request(url, headers={"User-Agent": "TreesPinyinAnkiBuilder/1.0"})
        with urllib.request.urlopen(req, timeout=15) as r:
            data = r.read()
        with open(idx_file, "wb") as f:
            f.write(data)
    with open(idx_file, encoding="utf-8") as f:
        raw = json.load(f)
    mapping = {}
    chars = raw.get("chars", raw) if isinstance(raw, dict) else raw
    if isinstance(chars, list):
        for entry in chars:
            if isinstance(entry, str):
                mapping[entry] = entry
            elif isinstance(entry, dict):
                c = entry.get("char") or entry.get("simp")
                t = entry.get("trad") or entry.get("traditional")
                if c:
                    mapping[c] = c
                if t and c:
                    mapping[t] = c
    elif isinstance(chars, dict):
        for k, v in chars.items():
            if isinstance(v, str):
                mapping[k] = v
            elif isinstance(v, dict):
                c = v.get("char") or k
                mapping[k] = c
                if v.get("traditional"):
                    mapping[v["traditional"]] = c
    return mapping


def fetch_char_etymology(ch, idx_map):
    canon = idx_map.get(ch, ch)
    cache_path = os.path.join(ETYM_CACHE_DIR, f"{canon}.json")
    if os.path.exists(cache_path):
        with open(cache_path, encoding="utf-8") as f:
            txt = f.read()
        return json.loads(txt) if txt.strip() else None

    url = R2_ETYM_BASE + urllib.parse.quote(canon) + ".json"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "TreesPinyinAnkiBuilder/1.0"})
        with urllib.request.urlopen(req, timeout=10) as r:
            if r.status != 200:
                return None
            raw = r.read().decode("utf-8")
        with open(cache_path, "w", encoding="utf-8") as f:
            f.write(raw)
        return json.loads(raw)
    except Exception:
        # Cache negative miss cleanly
        with open(cache_path, "w", encoding="utf-8") as f:
            f.write("")
        return None


def score_etym(d):
    if not d:
        return -1
    evos = [e for e in (d.get("evolution") or []) if isinstance(e, dict) and e.get("svg")]
    stages = {str(e.get("stage") or "").lower() for e in evos}
    score = 1 + len(evos) * 10
    if "oracle" in stages:
        score += 100
    if "bronze" in stages:
        score += 40
    if "seal" in stages:
        score += 20
    return score


def generate_tw_audio(day_num, spoken_trad_text):
    os.makedirs(AUDIO_CACHE_DIR, exist_ok=True)
    fname = f"tp_daily365_{day_num:03d}.mp3"
    out_mp3 = os.path.join(AUDIO_CACHE_DIR, fname)
    if os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 1000:
        return fname, out_mp3

    with tempfile.NamedTemporaryFile(suffix=".aiff", delete=False) as tmp:
        aiff_path = tmp.name
    try:
        subprocess.run(
            ["/usr/bin/say", "-v", "Meijia", "-r", "162", "-o", aiff_path, spoken_trad_text],
            check=True,
        )
        subprocess.run(
            [FFMPEG_BIN, "-y", "-loglevel", "error", "-i", aiff_path, "-ac", "1", "-ar", "24000", "-b:a", "48k", out_mp3],
            check=True,
        )
    finally:
        if os.path.exists(aiff_path):
            os.remove(aiff_path)
    return fname, out_mp3


def build_char_breakdown_html(item, single_char_map, idx_map):
    simp_chars = [c for c in item["hanzi"] if HAS_ZH.match(c)]
    trad_chars = [c for c in (item.get("hanzi_trad") or item["hanzi"]) if HAS_ZH.match(c)]
    if not simp_chars:
        return "", ""

    py_tokens = str(item.get("pinyin") or "").strip().split()
    tp_tokens = str(item.get("trees_pinyin") or "").strip().split()
    tone_tokens = [t.strip() for t in str(item.get("tones") or "").split(",") if t.strip()]

    char_entries = []
    for idx, ch in enumerate(simp_chars):
        disp_trad = trad_chars[idx] if idx < len(trad_chars) else ch
        lex = single_char_map.get(ch) or single_char_map.get(disp_trad) or {}
        etym = fetch_char_etymology(ch, idx_map)
        c_tp = tp_tokens[idx] if idx < len(tp_tokens) else (lex.get("trees_pinyin") or "")
        c_py = py_tokens[idx] if idx < len(py_tokens) else (lex.get("pinyin") or "")
        raw_t = tone_tokens[idx] if idx < len(tone_tokens) else str(lex.get("tones") or "*").split(",")[0].strip()
        t_num = TONE_NUM_MAP.get(raw_t, "*")
        c_en = lex.get("english") or lex.get("meaning") or ""
        c_hint = ((lex.get("strict") or {}).get("html")) or ((lex.get("easy") or {}).get("html")) or ""
        char_entries.append({
            "idx": idx,
            "simp": ch,
            "trad": disp_trad,
            "tp": c_tp,
            "py": c_py,
            "tone_num": t_num,
            "tone_desc": TONE_DESC_MAP.get(t_num, TONE_DESC_MAP["*"]),
            "en": c_en,
            "hint": c_hint,
            "etym": etym,
            "score": score_etym(etym),
        })

    # Find best visual evolution character as default active tab (just like homepage!)
    best_pos = 0
    best_sc = -1
    for i, ce in enumerate(char_entries):
        if ce["score"] > best_sc:
            best_sc = ce["score"]
            best_pos = i

    uid = f"d{item['day']:03d}"
    tabs_html = []
    panels_html = []
    featured_badge = ""

    for i, ce in enumerate(char_entries):
        is_best = (i == best_pos)
        et = ce["etym"]
        evos = [e for e in ((et or {}).get("evolution") or []) if isinstance(e, dict) and e.get("svg")]
        has_ancient = len(evos) > 0
        if is_best and has_ancient:
            first_stage = STAGE_MAP.get(str(evos[0].get("stage") or "").lower(), "Origin")
            featured_badge = f" · Featured: {ce['trad']} ({first_stage.split(' ')[0]})"

        star = " 🏛️" if has_ancient else ""
        tabs_html.append(
            f'<button type="button" class="tp-ctab{" active" if is_best else ""}" '
            f'onclick="tpSwitchChar(\'{uid}\', {i}, this)">{esc(ce["trad"])}{star}</button>'
        )

        # Etymology block
        etym_block = ""
        if et:
            pills = []
            if et.get("structure"):
                pills.append(f'<span class="tp-epill">{esc(STRUCT_MAP.get(et["structure"], et["structure"]))}</span>')
            if et.get("type"):
                pills.append(f'<span class="tp-epill">{esc(TYPE_MAP.get(str(et["type"]).lower(), et["type"]))}</span>')

            evo_strip = ""
            if evos:
                cards = []
                for e in evos:
                    lbl = STAGE_MAP.get(str(e.get("stage") or "").lower(), e.get("label") or "")
                    cards.append(
                        f'<div class="tp-ecard"><div class="tp-esvg">{e["svg"]}</div>'
                        f'<div class="tp-elbl">{esc(lbl)}</div></div>'
                    )
                cards.append(
                    f'<div class="tp-ecard"><div class="tp-esvg"><span class="tp-emod">{esc(ce["trad"])}</span></div>'
                    f'<div class="tp-elbl">Modern (现代)</div></div>'
                )
                evo_strip = '<div class="tp-erow">' + '<span class="tp-earr">→</span>'.join(cards) + '</div>'

            comps = [c for c in (et.get("components") or []) if isinstance(c, dict) and c.get("char")]
            comp_html = ""
            if comps:
                chips = [
                    f'<span class="tp-cchip"><b>{esc(c["char"])}</b>'
                    f'{(" " + esc(c["gloss"])) if c.get("gloss") else ""}</span>'
                    for c in comps
                ]
                comp_html = '<div class="tp-eline"><span class="tp-esub">Components:</span> ' + " ".join(chips) + "</div>"

            fam = [f for f in (et.get("family") or []) if isinstance(f, str) and HAS_ZH.match(f)][:8]
            fam_html = ""
            if fam:
                fchips = [f'<span class="tp-fchip">{esc(f)}</span>' for f in fam]
                fam_html = '<div class="tp-eline"><span class="tp-esub">Family:</span> ' + " ".join(fchips) + "</div>"

            ehint = f'<div class="tp-ehint">{esc(et["hint"])}</div>' if et.get("hint") else ""
            etym_block = (
                f'<div class="tp-ebox">'
                f'<div class="tp-ehdr"><span>🏛️ Origin (字源)</span><span class="tp-epills">{"".join(pills)}</span></div>'
                f'{evo_strip}{ehint}{comp_html}{fam_html}'
                f'</div>'
            )

        simp_note = f' / 简: {esc(ce["simp"])}' if ce["simp"] != ce["trad"] else ""
        hint_row = f'<div class="tp-chint">💡 {format_mnemonic_html(ce["hint"])}</div>' if ce["hint"] else ""

        panels_html.append(
            f'<div class="tp-cpanel{" active" if is_best else ""}" data-panel="{uid}-{i}">'
            f'  <div class="tp-ctop">'
            f'    <div class="tp-cmain">'
            f'      <div class="tp-cen">{esc(ce["en"] or ce["trad"])}</div>'
            f'      <div class="tp-ctp-row">'
            f'        <span class="tp-ctp">{render_tp_with_arrows(ce["tp"])}</span>'
            f'        <span class="tp-cstd">(<b>{esc(ce["trad"])}</b>{simp_note}{(" · " + esc(ce["py"])) if ce["py"] else ""})</span>'
            f'      </div>'
            f'    </div>'
            f'    <span class="tp-ctone">🎵 {esc(ce["tone_desc"])}</span>'
            f'  </div>'
            f'  {hint_row}'
            f'  {etym_block}'
            f'</div>'
        )

    summary_txt = f"🧩 Character Breakdown &amp; Origin ({len(char_entries)} chars{esc(featured_badge)})"
    full_html = (
        f'<div class="tp-cwrap" id="wrap-{uid}">'
        f'  <div class="tp-ctabs">{"".join(tabs_html)}</div>'
        f'  <div class="tp-cpanels">{"".join(panels_html)}</div>'
        f'</div>'
    )
    return summary_txt, full_html


CARD_CSS = """
.card {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang TC", "Noto Sans TC", sans-serif;
  background: #f4f8f5;
  color: #0f172a;
  margin: 0;
  padding: 14px 12px 24px;
  line-height: 1.45;
}
.tp-shell {
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.tp-card-box {
  background: #ffffff;
  border: 1.5px solid #cde5d2;
  border-radius: 16px;
  padding: 16px 18px;
  box-shadow: 0 3px 14px rgba(21, 128, 61, 0.06);
  text-align: left;
}
.tp-meta-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  font-size: 12px;
  font-weight: 800;
}
.tp-day-badge {
  background: #dcfce7;
  color: #166534;
  border: 1px solid #bbf7d0;
  border-radius: 999px;
  padding: 2px 9px;
}
.tp-cat-badge {
  color: #475569;
  font-weight: 700;
}
.tp-front-prompt {
  margin-top: 12px;
  padding-top: 9px;
  border-top: 1px dashed #d8eadc;
  font-size: 12.5px;
  color: #64748b;
  font-weight: 600;
}
.tp-en {
  font-size: 18px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.35;
}
.tp-en-hero {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.32;
  margin: 4px 0;
}
.tp-trees {
  font-size: 27px;
  font-weight: 900;
  font-style: italic;
  color: #15803d;
  line-height: 1.25;
  margin-top: 3px;
}
.tp-arr {
  font-style: normal;
  font-size: 0.72em;
  opacity: 0.85;
  margin-left: 1px;
}
.tp-py-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.tp-py {
  font-size: 13.5px;
  font-weight: 600;
  color: #64748b;
}
.tp-tone-pill {
  font-size: 11.5px;
  font-weight: 800;
  color: #92400e;
  background: #fef3c7;
  border: 1px solid #fde68a;
  border-radius: 999px;
  padding: 1px 8px;
}
.tp-hz-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 5px;
}
.tp-hz {
  font-size: 28px;
  font-weight: 800;
  color: #0f172a;
  letter-spacing: 0.03em;
}
.tp-simp-sub {
  font-size: 13px;
  font-weight: 600;
  color: #64748b;
  margin-left: 6px;
}
.tp-hint-box {
  background: #f9fdf9;
  border: 1.5px dashed #86efac;
  border-radius: 13px;
  padding: 11px 14px;
  text-align: left;
}
.tp-hint-lbl {
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #15803d;
  margin-bottom: 4px;
}
.tp-hint-txt {
  font-size: 15px;
  color: #1e293b;
  line-height: 1.48;
}
.tp-hint-txt u, .tp-chint u {
  text-decoration-color: #16a34a;
  text-underline-offset: 2px;
  color: #14532d;
}
.tp-alts-details {
  margin-top: 7px;
  font-size: 13px;
  color: #475569;
}
.tp-alts-details summary {
  cursor: pointer;
  color: #15803d;
  font-weight: 700;
  font-size: 12px;
}
.tp-alt-item {
  margin-top: 5px;
  padding-top: 5px;
  border-top: 1px dotted #d5e8d9;
}

/* Collapsible Character Breakdown & Oracle Bone Showcase */
.tp- char-details, details.tp-char-details {
  background: #ffffff;
  border: 1.5px solid #cde5d2;
  border-radius: 14px;
  padding: 10px 14px;
  text-align: left;
}
details.tp-char-details > summary {
  cursor: pointer;
  font-size: 13.5px;
  font-weight: 800;
  color: #14532d;
  list-style: none;
}
details.tp-char-details > summary::-webkit-details-marker { display: none; }
details.tp-char-details > summary::before {
  content: "▸ ";
  color: #16a34a;
}
details.tp-char-details[open] > summary::before {
  content: "▾ ";
}
.tp-cwrap { margin-top: 10px; }
.tp-ctabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 9px;
}
.tp-ctab {
  border: 1px solid #c6e2cc;
  background: #f8fcf9;
  color: #1f3d28;
  border-radius: 999px;
  padding: 4px 12px;
  font-size: 13.5px;
  font-weight: 800;
  cursor: pointer;
}
.tp-ctab.active {
  background: #15803d;
  border-color: #15803d;
  color: #ffffff;
}
.tp-cpanel { display: none; }
.tp-cpanel.active { display: block; }
.tp-ctop {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.tp-cen { font-size: 14.5px; font-weight: 800; color: #0f172a; }
.tp-ctp-row { display: flex; align-items: baseline; gap: 7px; flex-wrap: wrap; margin-top: 2px; }
.tp-ctp { font-size: 18px; font-weight: 900; font-style: italic; color: #15803d; }
.tp-cstd { font-size: 12.5px; color: #475569; }
.tp-ctone {
  font-size: 11px;
  font-weight: 700;
  color: #92400e;
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-radius: 999px;
  padding: 2px 8px;
}
.tp-chint {
  margin-top: 8px;
  background: #f9fdf9;
  border: 1px dashed #86efac;
  border-radius: 9px;
  padding: 7px 10px;
  font-size: 13px;
  color: #1e293b;
}
.tp-ebox {
  margin-top: 9px;
  background: #132217;
  color: #e2f5e6;
  border: 1px solid #264a30;
  border-radius: 12px;
  padding: 11px 12px;
}
.tp-ehdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12.5px;
  font-weight: 800;
  color: #86efac;
  margin-bottom: 8px;
}
.tp-epills { display: inline-flex; gap: 5px; flex-wrap: wrap; }
.tp-epill {
  font-size: 10.5px;
  font-weight: 700;
  background: rgba(134, 239, 172, 0.14);
  border: 1px solid rgba(134, 239, 172, 0.35);
  color: #bbf7d0;
  border-radius: 999px;
  padding: 1px 7px;
}
.tp-erow {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 10px;
  padding: 8px;
}
.tp-ecard {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}
.tp-esvg {
  width: 46px;
  height: 46px;
  border-radius: 9px;
  background: #1c2e21;
  border: 1px solid #2f573a;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #f0fdf4;
}
.tp-esvg svg {
  width: 34px;
  height: 34px;
  fill: currentColor;
  stroke: currentColor;
}
.tp-emod {
  font-size: 25px;
  font-weight: 800;
  color: #86efac;
}
.tp-elbl {
  font-size: 10px;
  color: #cbd5e1;
}
.tp-earr { color: #64748b; font-size: 13px; }
.tp-ehint {
  margin-top: 8px;
  font-size: 12.5px;
  line-height: 1.45;
  color: #e2e8f0;
}
.tp-eline {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 11.5px;
}
.tp-esub { color: #94a3b8; font-weight: 700; }
.tp-cchip, .tp-fchip {
  background: rgba(134, 239, 172, 0.12);
  border: 1px solid rgba(134, 239, 172, 0.3);
  color: #dcfce7;
  border-radius: 999px;
  padding: 1px 8px;
}
.tp-footer-brand {
  text-align: center;
  font-size: 11px;
  color: #94a3b8;
  margin-top: 2px;
}

/* Anki Night Mode Support */
.nightMode.card, .night_mode.card {
  background: #0b150e;
  color: #f1f5f9;
}
.nightMode .tp-card-box, .night_mode .tp-card-box,
.nightMode details.tp-char-details, .night_mode details.tp-char-details {
  background: #132217;
  border-color: #264a30;
  color: #f1f5f9;
}
.nightMode .tp-en, .nightMode .tp-en-hero, .nightMode .tp-hz, .nightMode .tp-cen {
  color: #f8fafc;
}
.nightMode .tp-trees, .nightMode .tp-ctp { color: #4ade80; }
.nightMode .tp-hint-box, .nightMode .tp-chint {
  background: #172b1d;
  border-color: #2f683f;
  color: #e2e8f0;
}
.nightMode .tp-hint-txt, .nightMode .tp-hint-txt u, .nightMode .tp-chint u {
  color: #e2e8f0;
}
.nightMode .tp-mn-pron, .night_mode .tp-mn-pron {
  color: #f8fafc !important;
  border-bottom-color: #f8fafc !important;
}
.nightMode details.tp-char-details > summary { color: #86efac; }
"""

CARD_JS = """
<script>
function tpSwitchChar(uid, idx, btn) {
  var wrap = document.getElementById('wrap-' + uid);
  if (!wrap) return;
  var tabs = wrap.querySelectorAll('.tp-ctab');
  for (var i = 0; i < tabs.length; i++) tabs[i].classList.remove('active');
  if (btn) btn.classList.add('active');
  var panels = wrap.querySelectorAll('.tp-cpanel');
  for (var j = 0; j < panels.length; j++) {
    panels[j].classList.toggle('active', panels[j].getAttribute('data-panel') === (uid + '-' + idx));
  }
}
</script>
"""

CARD1_QFMT = """
<div class="tp-shell">
  <div class="tp-card-box">
    <div class="tp-meta-bar">
      <span class="tp-day-badge">Day {{Day}}</span>
      <span class="tp-cat-badge">{{Category}} · Sight-Read</span>
    </div>
    <div class="tp-trees">{{TreesPinyin}}</div>
    <div class="tp-hz-row">
      <div class="tp-hz">{{Hanzi_Trad}}{{#Hanzi_Simp_Diff}}<span class="tp-simp-sub">({{Hanzi_Simp_Diff}})</span>{{/Hanzi_Simp_Diff}}</div>
    </div>
    <div class="tp-front-prompt">🗣️ Read aloud like English using Trees Pinyin™, then flip to verify!</div>
  </div>
</div>
"""

SHARED_AFMT_BODY = """
<div class="tp-shell">
  <div class="tp-card-box">
    <div class="tp-meta-bar">
      <span class="tp-day-badge">Day {{Day}}</span>
      <span class="tp-cat-badge">{{Category}}</span>
    </div>
    <div class="tp-en">{{English}}</div>
    <div class="tp-trees">{{TreesPinyin}}</div>
    <div class="tp-py-row">
      <span class="tp-py">{{Pinyin}}</span>
      {{#Tones}}<span class="tp-tone-pill">🎵 {{Tones}}</span>{{/Tones}}
    </div>
    <div class="tp-hz-row">
      <div class="tp-hz">{{Hanzi_Trad}}{{#Hanzi_Simp_Diff}}<span class="tp-simp-sub">({{Hanzi_Simp_Diff}})</span>{{/Hanzi_Simp_Diff}}</div>
      <div>{{Audio}}</div>
    </div>
  </div>

  {{#MemoryHint}}
  <div class="tp-hint-box">
    <div class="tp-hint-lbl">💡 Memory Hint</div>
    <div class="tp-hint-txt">{{MemoryHint}}</div>
    {{#AltHints}}
    <details class="tp-alts-details">
      <summary>+ Alternate Memory Hints</summary>
      {{AltHints}}
    </details>
    {{/AltHints}}
  </div>
  {{/MemoryHint}}

  {{#CharBreakdownHTML}}
  <details class="tp-char-details">
    <summary>{{CharSummary}}</summary>
    {{CharBreakdownHTML}}
  </details>
  {{/CharBreakdownHTML}}

  <div class="tp-footer-brand">treespinyin.com · Trees Pinyin™ 365 Daily Mandarin</div>
</div>
""" + CARD_JS

CARD2_QFMT = """
<div class="tp-shell">
  <div class="tp-card-box">
    <div class="tp-meta-bar">
      <span class="tp-day-badge">Day {{Day}}</span>
      <span class="tp-cat-badge">{{Category}} · Speak Mandarin</span>
    </div>
    <div class="tp-en-hero">{{English}}</div>
    <div class="tp-front-prompt">💬 Say this in Mandarin, then flip to check Trees Pinyin™ &amp; audio!</div>
  </div>
</div>
"""


def deterministic_guid(day_num):
    h = hashlib.sha256(f"TreesPinyin-Daily365-v1-{day_num:03d}".encode("utf-8")).hexdigest()
    return h[:10]


def field_checksum(first_field_val):
    plain = re.sub(r"<[^>]+>", "", str(first_field_val or ""))
    return int(hashlib.sha1(plain.encode("utf-8")).hexdigest()[:8], 16)


def build_apkg(limit=20):
    with open(DAILY365_PATH, encoding="utf-8") as f:
        daily_all = json.load(f)["items"]
    with open(MNEMONICS_PATH, encoding="utf-8") as f:
        mn_all = json.load(f)["items"]

    single_char_map = {}
    for it in mn_all:
        hz = str(it.get("hanzi") or "").strip()
        if len(hz) == 1:
            single_char_map.setdefault(hz, it)
            trad = str(it.get("hanzi_trad") or "").strip()
            if len(trad) == 1:
                single_char_map.setdefault(trad, it)

    idx_map = ensure_etym_index()
    selected = daily_all[:limit] if limit else daily_all
    is_trial = bool(limit and limit < len(daily_all))
    deck_id = DECK_ID_TRIAL if is_trial else DECK_ID_FULL
    deck_name = (
        f"Trees Pinyin™ 365 Daily Mandarin (Trial {len(selected)})"
        if is_trial
        else "Trees Pinyin™ 365 Daily Mandarin"
    )

    os.makedirs(OUT_DIR, exist_ok=True)
    out_filename = (
        f"TreesPinyin_Daily365_Trial{len(selected)}.apkg"
        if is_trial
        else "TreesPinyin_Daily365_Full365.apkg"
    )
    out_apkg = os.path.join(OUT_DIR, out_filename)

    field_names = [
        "Day",
        "Category",
        "English",
        "TreesPinyin",
        "Pinyin",
        "Tones",
        "Hanzi_Trad",
        "Hanzi_Simp_Diff",
        "Audio",
        "MemoryHint",
        "AltHints",
        "CharSummary",
        "CharBreakdownHTML",
    ]

    now_sec = int(time.time())
    now_ms = now_sec * 1000

    notes_rows = []
    cards_rows = []
    media_files = []  # list of (media_filename, local_filepath)
    preview_cards = []

    for pos, it in enumerate(selected):
        day_num = int(it["day"])
        day_str = f"#{day_num:03d}"
        cat_label = CAT_LABELS.get(it.get("category") or "", "💬 Daily")
        trad_hz = it.get("hanzi_trad") or it["hanzi"]
        simp_hz = it["hanzi"]
        simp_diff = f"简: {simp_hz}" if simp_hz != trad_hz else ""

        mp3_name, mp3_path = generate_tw_audio(day_num, trad_hz)
        media_files.append((mp3_name, mp3_path))

        tp_html = render_tp_with_arrows(it.get("trees_pinyin") or "")
        raw_main_hint = ((it.get("strict") or {}).get("html")) or ((it.get("easy") or {}).get("html")) or ""
        main_hint = format_mnemonic_html(raw_main_hint)

        # Collect distinct alternate hints
        alts_list = []
        seen_h = {re.sub(r"<[^>]+>", "", raw_main_hint).strip().lower()}
        easy_h = ((it.get("easy") or {}).get("html") or "").strip()
        if easy_h:
            ek = re.sub(r"<[^>]+>", "", easy_h).strip().lower()
            if ek and ek not in seen_h:
                seen_h.add(ek)
                alts_list.append(f'<div class="tp-alt-item">💡 {format_mnemonic_html(easy_h)}</div>')
        for a in (it.get("alts") or []):
            ah = str(a.get("html") or "").strip()
            ak = re.sub(r"<[^>]+>", "", ah).strip().lower()
            if ak and ak not in seen_h:
                seen_h.add(ak)
                alts_list.append(f'<div class="tp-alt-item">💡 {format_mnemonic_html(ah)}</div>')
        alts_html = "".join(alts_list)

        char_summary, char_html = build_char_breakdown_html(it, single_char_map, idx_map)

        flds_values = [
            day_str,
            cat_label,
            esc(it.get("english") or ""),
            tp_html,
            esc(it.get("pinyin") or ""),
            esc(it.get("tones") or ""),
            esc(trad_hz),
            esc(simp_diff),
            f"[sound:{mp3_name}]",
            main_hint,
            alts_html,
            char_summary,
            char_html,
        ]

        nid = 1735584000000 + day_num
        guid = deterministic_guid(day_num)
        tags_str = f" TreesPinyin Daily365 {it.get('category', 'daily')} Day{day_num:03d} "
        notes_rows.append((
            nid,
            guid,
            MODEL_ID,
            now_sec,
            -1,
            tags_str,
            "\x1f".join(flds_values),
            day_str,
            field_checksum(day_str),
            0,
            "",
        ))

        # Two cards per note: ord 0 (Sight-Read), ord 1 (Speak Mandarin)
        for ord_idx in (0, 1):
            cid = nid * 10 + ord_idx
            due_order = pos * 2 + ord_idx + 1
            cards_rows.append((
                cid, nid, deck_id, ord_idx, now_sec, -1,
                0, 0, due_order, 0, 0, 0, 0, 0, 0, 0, 0, ""
            ))

        if len(preview_cards) < 5:
            preview_cards.append({
                "day": day_str,
                "cat": cat_label,
                "en": esc(it.get("english") or ""),
                "tp": tp_html,
                "py": esc(it.get("pinyin") or ""),
                "tones": esc(it.get("tones") or ""),
                "trad": esc(trad_hz),
                "simp_diff": esc(simp_diff),
                "hint": main_hint,
                "alts": alts_html,
                "char_summary": char_summary,
                "char_html": char_html,
            })

    # Write SQLite collection.anki2
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = os.path.join(tmpdir, "collection.anki2")
        conn = sqlite3.connect(db_path)
        cur = conn.cursor()
        cur.executescript("""
            CREATE TABLE col (
                id integer primary key, crt integer not null, mod integer not null,
                scm integer not null, ver integer not null, dty integer not null,
                usn integer not null, ls integer not null, conf text not null,
                models text not null, decks text not null, dconf text not null, tags text not null
            );
            CREATE TABLE notes (
                id integer primary key, guid text not null, mid integer not null,
                mod integer not null, usn integer not null, tags text not null,
                flds text not null, sfld integer not null, csum integer not null,
                flags integer not null, data text not null
            );
            CREATE TABLE cards (
                id integer primary key, nid integer not null, did integer not null,
                ord integer not null, mod integer not null, usn integer not null,
                type integer not null, queue integer not null, due integer not null,
                ivl integer not null, factor integer not null, reps integer not null,
                lapses integer not null, left integer not null, odue integer not null,
                odid integer not null, flags integer not null, data text not null
            );
            CREATE TABLE revlog (
                id integer primary key, cid integer not null, usn integer not null,
                ease integer not null, ivl integer not null, lastIvl integer not null,
                factor integer not null, time integer not null, type integer not null
            );
            CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
            CREATE INDEX ix_notes_usn on notes (usn);
            CREATE INDEX ix_cards_usn on cards (usn);
            CREATE INDEX ix_revlog_usn on revlog (usn);
            CREATE INDEX ix_cards_nid on cards (nid);
            CREATE INDEX ix_cards_sched on cards (did, queue, due);
            CREATE INDEX ix_revlog_cid on revlog (cid);
            CREATE INDEX ix_notes_csum on notes (csum);
        """)

        conf = {
            "nextPos": 1, "estTimes": True, "activeDecks": [deck_id],
            "sortType": "noteFld", "timeLim": 0, "sortBackwards": False,
            "addToCur": True, "curDeck": deck_id, "newBury": True,
            "newSpread": 0, "dueCounts": True, "curModel": str(MODEL_ID),
            "collapseTime": 1200,
        }
        models = {
            str(MODEL_ID): {
                "id": MODEL_ID,
                "name": "Trees Pinyin™ Daily 365",
                "type": 0,
                "mod": now_sec,
                "usn": -1,
                "sortf": 0,
                "did": deck_id,
                "tmpls": [
                    {
                        "name": "1 · Sight-Read (见词能读)",
                        "ord": 0,
                        "qfmt": CARD1_QFMT,
                        "afmt": SHARED_AFMT_BODY,
                        "bqfmt": "",
                        "bafmt": "",
                        "did": None,
                        "bfont": "",
                        "bsize": 0,
                    },
                    {
                        "name": "2 · Speak Mandarin (看英文说中文)",
                        "ord": 1,
                        "qfmt": CARD2_QFMT,
                        "afmt": SHARED_AFMT_BODY,
                        "bqfmt": "",
                        "bafmt": "",
                        "did": None,
                        "bfont": "",
                        "bsize": 0,
                    },
                ],
                "flds": [
                    {"name": fn, "ord": idx, "sticky": False, "rtl": False, "font": "Arial", "size": 20, "media": []}
                    for idx, fn in enumerate(field_names)
                ],
                "css": CARD_CSS,
                "latexPre": "",
                "latexPost": "",
                "latexsvg": False,
                "req": [[0, "any", [3]], [1, "any", [2]]],
            }
        }
        decks = {
            "1": {
                "id": 1, "mod": 0, "name": "Default", "usn": 0,
                "lrnToday": [0, 0], "revToday": [0, 0], "newToday": [0, 0], "timeToday": [0, 0],
                "collapsed": False, "browserCollapsed": False, "desc": "", "dyn": 0, "conf": 1,
                "extendNew": 10, "extendRev": 50,
            },
            str(deck_id): {
                "id": deck_id, "mod": now_sec, "name": deck_name, "usn": -1,
                "lrnToday": [0, 0], "revToday": [0, 0], "newToday": [0, 0], "timeToday": [0, 0],
                "collapsed": False, "browserCollapsed": False,
                "desc": "Sight-read & speak everyday Mandarin with Trees Pinyin™, Taiwan female audio, memory hints, and Oracle Bone character origins.",
                "dyn": 0, "conf": 1, "extendNew": 10, "extendRev": 50,
            },
        }
        dconf = {
            "1": {
                "id": 1, "mod": 0, "name": "Default", "usn": 0, "maxTaken": 60,
                "autoplay": True, "timer": 0, "replayq": True,
                "new": {"bury": True, "delays": [1, 10], "initialFactor": 2500, "ints": [1, 4, 7], "order": 1, "perDay": 20, "separate": True},
                "rev": {"bury": True, "ease4": 1.3, "fuzz": 0.05, "ivlFct": 1, "maxIvl": 36500, "minSpace": 1, "perDay": 100},
                "lapse": {"delays": [10], "leechAction": 0, "leechFails": 8, "minInt": 1, "mult": 0},
            }
        }

        cur.execute(
            "INSERT INTO col VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                1, now_sec, now_ms, now_ms, 11, 0, 0, 0,
                json.dumps(conf), json.dumps(models, ensure_ascii=False),
                json.dumps(decks, ensure_ascii=False), json.dumps(dconf), "{}"
            ),
        )
        cur.executemany("INSERT INTO notes VALUES (?,?,?,?,?,?,?,?,?,?,?)", notes_rows)
        cur.executemany("INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", cards_rows)
        conn.commit()
        conn.close()

        media_map = {}
        with zipfile.ZipFile(out_apkg, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(db_path, "collection.anki2")
            for idx, (mname, mpath) in enumerate(media_files):
                key = str(idx)
                media_map[key] = mname
                zf.write(mpath, key)
            zf.writestr("media", json.dumps(media_map, ensure_ascii=False))

    # Write browser preview HTML for instant visual QA
    preview_path = os.path.join(OUT_DIR, "preview_trial20.html")
    cards_preview_html = []
    for c in preview_cards:
        simp_span = f'<span class="tp-simp-sub">({c["simp_diff"]})</span>' if c["simp_diff"] else ""
        alts_block = (
            f'<details class="tp-alts-details"><summary>+ Alternate Memory Hints</summary>{c["alts"]}</details>'
            if c["alts"] else ""
        )
        cards_preview_html.append(f"""
        <div class="card" style="border-radius:18px;margin-bottom:22px;border:1px solid #cbd5e1;">
          <div class="tp-shell">
            <div class="tp-card-box">
              <div class="tp-meta-bar">
                <span class="tp-day-badge">Day {c['day']}</span>
                <span class="tp-cat-badge">{c['cat']} · Back Preview</span>
              </div>
              <div class="tp-en">{c['en']}</div>
              <div class="tp-trees">{c['tp']}</div>
              <div class="tp-py-row">
                <span class="tp-py">{c['py']}</span>
                <span class="tp-tone-pill">🎵 {c['tones']}</span>
              </div>
              <div class="tp-hz-row">
                <div class="tp-hz">{c['trad']}{simp_span}</div>
                <div>🔊 Taiwan Female MP3</div>
              </div>
            </div>
            <div class="tp-hint-box">
              <div class="tp-hint-lbl">💡 Memory Hint</div>
              <div class="tp-hint-txt">{c['hint']}</div>
              {alts_block}
            </div>
            <details class="tp-char-details" open>
              <summary>{c['char_summary']}</summary>
              {c['char_html']}
            </details>
          </div>
        </div>
        """)

    with open(preview_path, "w", encoding="utf-8") as f:
        f.write(
            f"<!doctype html><html><head><meta charset='utf-8'>"
            f"<meta name='viewport' content='width=device-width,initial-scale=1'>"
            f"<title>Anki Preview — {esc(deck_name)}</title><style>{CARD_CSS}</style></head>"
            f"<body style='background:#e2e8f0;padding:24px;max-width:660px;margin:0 auto;'>"
            f"<h2 style='font-family:sans-serif;color:#14532d;'>🃏 {esc(deck_name)} — Visual Preview (First 5 Cards)</h2>"
            f"{''.join(cards_preview_html)}{CARD_JS}</body></html>"
        )

    size_kb = os.path.getsize(out_apkg) / 1024.0
    print(f"✅ Built Anki package: {out_apkg} ({size_kb:.1f} KB)")
    print(f"   Notes: {len(notes_rows)} | Cards: {len(cards_rows)} (Sight-Read + Speak) | Audio MP3s: {len(media_files)}")
    print(f"   Preview HTML: {preview_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=20, help="Number of phrases to include (default 20)")
    parser.add_argument("--all", action="store_true", help="Build all 365 phrases")
    args = parser.parse_args()
    build_apkg(0 if args.all else args.limit)
