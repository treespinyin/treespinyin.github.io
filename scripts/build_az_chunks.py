#!/usr/bin/env python3
"""
Build normalized A–Z JSON chunks from data/mnemonics.json for the
Trees Pinyin Public Web Dictionary (/mnemonics/).

Outputs:
  - data/mnemonics_az/manifest.json
  - data/mnemonics_az/a.json ... z.json
"""

import json
import os
import re
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_PATH = os.path.join(ROOT, "data", "mnemonics.json")
OUT_DIR = os.path.join(ROOT, "data", "mnemonics_az")


def sort_key_for_english(en: str) -> str:
    s = (en or "").strip().lower()
    s = re.sub(r'^(to|a|an|the)\s+', '', s)
    s = re.sub(r'^[^a-z0-9]+', '', s)
    return s or (en or "").strip().lower()


def letter_for_english(en: str) -> str:
    sk = sort_key_for_english(en)
    for ch in sk:
        if 'a' <= ch <= 'z':
            return ch.upper()
    return 'Z'


def main():
    with open(SRC_PATH, "r", encoding="utf-8") as f:
        raw = json.load(f)

    items = raw.get("items", []) if isinstance(raw, dict) else raw
    os.makedirs(OUT_DIR, exist_ok=True)

    buckets = {chr(c): [] for c in range(ord("A"), ord("Z") + 1)}

    for item in items:
        en = (item.get("english") or "").strip()
        zh = (item.get("hanzi") or "").strip()
        if not en or not zh:
            continue

        letter = letter_for_english(en)
        easy_html = ""
        if isinstance(item.get("easy"), dict):
            easy_html = (item["easy"].get("html") or "").strip()
        elif isinstance(item.get("easy"), str):
            easy_html = item["easy"].strip()

        strict_html = ""
        if isinstance(item.get("strict"), dict):
            strict_html = (item["strict"].get("html") or "").strip()
        elif isinstance(item.get("strict"), str):
            strict_html = item["strict"].strip()

        entry = {
            "id": item.get("id") or "",
            "letter": letter,
            "en": en,
            "zh": zh,
            "py": (item.get("pinyin") or "").strip(),
            "tp": (item.get("trees_pinyin") or "").strip(),
            "tones": (item.get("tones") or "").strip(),
            "html": easy_html or strict_html,
        }

        zh_trad = (item.get("hanzi_trad") or "").strip()
        if zh_trad and zh_trad != zh:
            entry["zh_trad"] = zh_trad
        if strict_html and strict_html != entry["html"]:
            entry["strict_html"] = strict_html
        cat = (item.get("chapter_title") or "").strip()
        if cat:
            entry["cat"] = cat
        slug = (item.get("slug") or "").strip()
        if slug:
            entry["slug"] = slug

        buckets[letter].append(entry)

    letter_counts = {}
    total = 0
    for letter in sorted(buckets.keys()):
        arr = buckets[letter]
        arr.sort(key=lambda x: (sort_key_for_english(x["en"]), x["en"].lower(), x["zh"]))
        letter_counts[letter] = len(arr)
        total += len(arr)
        out_path = os.path.join(OUT_DIR, f"{letter.lower()}.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(arr, f, ensure_ascii=False, separators=(",", ":"))

    manifest = {
        "version": "3.2",
        "updated": date.today().isoformat(),
        "total": total,
        "letters": letter_counts,
    }
    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print(f"Built {len(letter_counts)} A–Z chunks totaling {total} entries in {OUT_DIR}")
    sizes = [
        (ltr, os.path.getsize(os.path.join(OUT_DIR, f"{ltr.lower()}.json")))
        for ltr in sorted(letter_counts.keys())
    ]
    max_ltr, max_sz = max(sizes, key=lambda x: x[1])
    min_ltr, min_sz = min(sizes, key=lambda x: x[1])
    print(f"Chunk sizes: min {min_ltr}={min_sz/1024:.1f} KB, max {max_ltr}={max_sz/1024:.1f} KB")


if __name__ == "__main__":
    main()
