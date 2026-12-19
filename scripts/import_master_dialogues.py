#!/usr/bin/env python3
"""
Import 49 public topic batches (Batch01..Batch49, 613 dialogue lines) from
Master Dialogues CSV into 5 balanced Volume JSON files (10 topics per volume)
under data/dialogues/ and register them in data/dialogues/catalog.json.
Strictly excludes the 106 KDP Select seed book rows (Speaking/Tones).
"""

import csv
import json
import os
import re
from collections import OrderedDict

CSV_PATH = '/Users/cuigang/.gemini/antigravity/brain/4e3532c4-73d5-4c1e-bcc7-bf6d7439b641/scratch/master_dialogues_719.csv'
FOLDERS_PATH = '/Users/cuigang/.gemini/antigravity/brain/4e3532c4-73d5-4c1e-bcc7-bf6d7439b641/scratch/drive_folders.json'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'data', 'dialogues')

VOLUME_META = [
    (1, 1, 10, 'Daily Topics Vol. 1: Everyday Essentials', '日常主题第 1 册：生活高频基础', 'Beginner–Intermediate'),
    (2, 11, 20, 'Daily Topics Vol. 2: Travel, Work & Living', '日常主题第 2 册：出行职场与居家', 'Intermediate'),
    (3, 21, 30, 'Daily Topics Vol. 3: Lifestyle, Tech & Culture', '日常主题第 3 册：科技娱乐与文化', 'Intermediate'),
    (4, 31, 40, 'Daily Topics Vol. 4: Family, Arts & Career', '日常主题第 4 册：家庭艺术与职场进阶', 'Intermediate–Advanced'),
    (5, 41, 49, 'Daily Topics Vol. 5: Modern Life & Deep Talk', '日常主题第 5 册：现代生活与深度社交', 'Intermediate–Advanced'),
]


def prettify_en_title(raw):
    s = re.sub(r'_2000Milestone$', '', raw or '').strip('_')
    # Split camelCase like StudyAbroad -> Study Abroad
    s = re.sub(r'([a-z])([A-Z])', r'\1 \2', s)
    parts = [p.strip() for p in s.split('_') if p.strip()]
    if len(parts) <= 1:
        return s.replace('_', ' ')
    if len(parts) == 2:
        return f"{parts[0]} & {parts[1]}"
    return f"{', '.join(parts[:-1])} & {parts[-1]}"


def main():
    os.makedirs(OUT_DIR, exist_ok=True)

    # Parse folder names -> batch_num -> (zh_title, en_title)
    folders = json.load(open(FOLDERS_PATH, encoding='utf-8'))
    folder_meta = {}
    for f in folders:
        name = f.get('name', '')
        m = re.match(r'^\d+_Batch(\d+)_([^\x00-\x7F]+)_([A-Za-z0-9_]+)$', name)
        if m:
            num = int(m.group(1))
            zh_t = m.group(2).strip('_')
            en_t = prettify_en_title(m.group(3))
            folder_meta[num] = (zh_t, en_t)

    rows = list(csv.DictReader(open(CSV_PATH, encoding='utf-8-sig')))
    batches = OrderedDict()
    skipped_kdp = 0
    anomalies = []

    for row_idx, r in enumerate(rows, 2):
        src = (r.get('出处') or '').strip()
        m = re.match(r'^Batch(\d+)_(.+)$', src)
        if not m:
            skipped_kdp += 1
            continue
        num = int(m.group(1))
        zh_fallback = m.group(2).strip()
        en_line = (r.get('英文对话') or '').strip()
        zh_line = (r.get('中文_简体') or '').strip()
        sub_scene = (r.get('场景分类') or '').strip()
        if not en_line or not zh_line:
            anomalies.append(f"Row {row_idx} ({src}): missing en or zh")
            continue

        batches.setdefault(num, {
            'num': num,
            'zh_title': folder_meta.get(num, (zh_fallback, f'Topic {num}'))[0],
            'en_title': folder_meta.get(num, (zh_fallback, f'Topic {num}'))[1],
            'rows': []
        })['rows'].append({
            'id': (r.get('ID') or '').strip(),
            'sub_scene': sub_scene,
            'en': en_line,
            'zh': zh_line,
        })

    new_catalog_books = []
    total_topics = 0
    total_lines = 0

    for vol_num, start_b, end_b, vol_en, vol_zh, vol_level in VOLUME_META:
        book_id = f"daily-topics-vol-{vol_num}"
        file_name = f"{book_id}.json"
        file_path = os.path.join(OUT_DIR, file_name)

        vol_dialogues = []
        cat_entries = []
        for b_num in range(start_b, end_b + 1):
            b = batches.get(b_num)
            if not b:
                anomalies.append(f"Batch{b_num:02d}: missing from CSV")
                continue

            lines = []
            for idx, item in enumerate(b['rows']):
                # Extract clean short sub-scene label (after '—' if present)
                sub_lbl = item['sub_scene'].split('—')[-1].strip() if '—' in item['sub_scene'] else ''
                sp = 'A' if idx % 2 == 0 else 'B'
                lines.append({
                    'speaker': sp,
                    'name': sub_lbl or ('Speaker A' if sp == 'A' else 'Speaker B'),
                    'zh': item['zh'],
                    'en': item['en'],
                    'audioUrl': ''
                })

            dlg_id = f"batch-{b_num:02d}"
            vol_dialogues.append({
                'id': dlg_id,
                'category': f"Topic {b_num:02d}",
                'level': vol_level,
                'titleEn': b['en_title'],
                'titleZh': b['zh_title'],
                'scenarioEn': f"Topic {b_num:02d}: {b['en_title']} ({len(lines)} essential sentences)",
                'audioUrl': '',
                'lines': lines
            })
            cat_entries.append({
                'id': dlg_id,
                'category': f"Topic {b_num:02d}",
                'level': vol_level,
                'titleEn': b['en_title'],
                'titleZh': b['zh_title']
            })
            total_topics += 1
            total_lines += len(lines)

        with open(file_path, 'w', encoding='utf-8') as f:
            json.dump({
                'bookId': book_id,
                'titleEn': vol_en,
                'titleZh': vol_zh,
                'dialogues': vol_dialogues
            }, f, ensure_ascii=False, indent=2)

        new_catalog_books.append({
            'id': book_id,
            'titleEn': vol_en,
            'titleZh': vol_zh,
            'level': f"{vol_level} · {len(vol_dialogues)} Topics",
            'description': f"{vol_en} ({vol_zh})",
            'dataUrl': f"../data/dialogues/{file_name}",
            'dialogues': cat_entries
        })
        print(f"Wrote {file_name}: {len(vol_dialogues)} topics, {sum(len(d['lines']) for d in vol_dialogues)} lines")

    # Merge into catalog.json: put the 5 Daily Topics volumes first, followed by the 3 Practical Life Units & starter book
    cat_path = os.path.join(OUT_DIR, 'catalog.json')
    existing = json.load(open(cat_path, encoding='utf-8')) if os.path.exists(cat_path) else {}
    keep_existing = [
        b for b in existing.get('books', [])
        if not b.get('id', '').startswith('daily-topics-vol-')
    ]
    catalog = {
        'version': '2.0',
        'updated': '2026-12-19',
        'books': new_catalog_books + keep_existing
    }
    with open(cat_path, 'w', encoding='utf-8') as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)

    print(f"\nSUMMARY: {len(new_catalog_books)} volumes, {total_topics} topics, {total_lines} lines imported.")
    print(f"Skipped KDP Select seed rows: {skipped_kdp}")
    print(f"Anomalies: {len(anomalies)}")
    for a in anomalies:
        print("  ANOMALY:", a)


if __name__ == '__main__':
    main()
