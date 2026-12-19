#!/usr/bin/env python3
"""
Reusable HTML -> Trees Pinyin Dialogue JSON importer.
Parses KDP-formatted bilingual dialogue HTML files (<section class="scenario-section">)
into clean book JSON files under data/dialogues/ and updates data/dialogues/catalog.json.
"""

import html as htmllib
import json
import os
import re
import sys


def clean_text(s):
    s = re.sub(r'<[^>]+>', '', s or '')
    s = htmllib.unescape(s)
    return re.sub(r'\s+', ' ', s).strip()


def slugify(s):
    s = re.sub(r'[^a-z0-9]+', '-', (s or '').lower()).strip('-')
    return s[:48] or 'scene'


def parse_html_to_units(html_path):
    text = open(html_path, encoding='utf-8').read()
    secs = re.findall(r'<section class="scenario-section">([\s\S]*?)</section>', text)
    units = []
    cur_unit = None

    for idx, sec in enumerate(secs, 1):
        um = re.search(r'<h1 class="unit-en">([\s\S]*?)</h1>', sec)
        if um:
            unit_title = clean_text(um.group(1))
            cur_unit = {
                'unitTitle': unit_title,
                'dialogues': []
            }
            units.append(cur_unit)
        elif cur_unit is None:
            cur_unit = {'unitTitle': 'Unit One', 'dialogues': []}
            units.append(cur_unit)

        sm = re.search(r'<h3 class="scenario-en">([\s\S]*?)</h3>', sec)
        raw_sc_title = clean_text(sm.group(1)) if sm else f'Scenario {idx}'
        # Strip leading "Scenario One: " prefix for cleaner sidebar display, keep category tag
        sc_short = re.sub(r'^Scenario\s+[A-Za-z0-9]+:\s*', '', raw_sc_title).strip() or raw_sc_title

        turns_raw = re.findall(r'<div class="dialogue-turn">([\s\S]*?)</div>', sec)
        lines = []
        role_side = {}  # speaker role name -> 'A' or 'B'
        for tr in turns_raw:
            em = re.search(r'<p class="line-en">([\s\S]*?)</p>', tr)
            zm = re.search(r'<p class="line-zh">([\s\S]*?)</p>', tr)
            if not em or not zm:
                continue
            en_block = em.group(1)
            sp_m = re.search(r'<span class="speaker">([\s\S]*?)</span>', en_block)
            role_name = clean_text(sp_m.group(1)).rstrip(':：').strip() if sp_m else 'Speaker'
            en_only = clean_text(re.sub(r'<span class="speaker">[\s\S]*?</span>', '', en_block))
            zh_only = clean_text(zm.group(1))
            if not zh_only and not en_only:
                continue

            if role_name not in role_side:
                role_side[role_name] = 'A' if len(role_side) % 2 == 0 else 'B'
            side = role_side[role_name]

            lines.append({
                'speaker': side,
                'name': role_name,
                'zh': zh_only,
                'en': en_only,
                'audioUrl': ''
            })

        unit_short = re.sub(r'^Unit\s+[A-Za-z0-9]+:\s*', '', cur_unit['unitTitle']).strip()
        dlg_id = f"u{len(units)}-s{len(cur_unit['dialogues'])+1}-{slugify(sc_short)}"
        cur_unit['dialogues'].append({
            'id': dlg_id,
            'category': unit_short,
            'level': 'Intermediate · Real-Life Practical',
            'titleEn': sc_short,
            'titleZh': '',
            'scenarioEn': f"{raw_sc_title} ({len(lines)} turns)",
            'audioUrl': '',
            'lines': lines
        })

    return units


def main():
    if len(sys.argv) < 2:
        print("Usage: python3 scripts/import_dialogues_html.py <path/to/combined.html>")
        sys.exit(1)

    html_path = sys.argv[1]
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = os.path.join(root, 'data', 'dialogues')
    os.makedirs(out_dir, exist_ok=True)

    units = parse_html_to_units(html_path)

    # Write each Unit as its own clean JSON file so loading is fast & modular
    new_catalog_books = []
    total_dlgs = 0
    total_lines = 0

    for u_idx, unit in enumerate(units, 1):
        book_id = f"practical-life-unit-{u_idx}"
        unit_title = unit['unitTitle']
        file_name = f"{book_id}.json"
        file_path = os.path.join(out_dir, file_name)

        book_json = {
            'bookId': book_id,
            'titleEn': unit_title,
            'titleZh': '',
            'dialogues': unit['dialogues']
        }
        with open(file_path, 'w', encoding='utf-8') as f:
            json.dump(book_json, f, ensure_ascii=False, indent=2)

        total_dlgs += len(unit['dialogues'])
        total_lines += sum(len(d['lines']) for d in unit['dialogues'])

        new_catalog_books.append({
            'id': book_id,
            'titleEn': unit_title,
            'titleZh': '',
            'level': f"Unit {u_idx} · {len(unit['dialogues'])} Scenarios",
            'description': unit_title,
            'dataUrl': f"../data/dialogues/{file_name}",
            'dialogues': [
                {
                    'id': d['id'],
                    'category': f"Scenario {i}",
                    'level': d['level'],
                    'titleEn': d['titleEn'],
                    'titleZh': d['titleZh']
                }
                for i, d in enumerate(unit['dialogues'], 1)
            ]
        })

    # Merge with existing catalog.json (preserve beginner starter book at the bottom)
    cat_path = os.path.join(out_dir, 'catalog.json')
    existing = {}
    if os.path.exists(cat_path):
        existing = json.load(open(cat_path, encoding='utf-8'))
    existing_books = [
        b for b in existing.get('books', [])
        if not b.get('id', '').startswith('practical-life-unit-')
    ]

    catalog = {
        'version': '1.1',
        'updated': '2026-12-18',
        'books': new_catalog_books + existing_books
    }
    with open(cat_path, 'w', encoding='utf-8') as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)

    print(f"Imported {len(units)} units, {total_dlgs} scenarios, {total_lines} dialogue turns into {out_dir}")


if __name__ == '__main__':
    main()
