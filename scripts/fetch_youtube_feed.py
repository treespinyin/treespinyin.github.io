#!/usr/bin/env python3
"""
Incremental YouTube RSS fetcher + auto-categorizer for @TreesPinyin.
- Reads existing data/youtube-feed.json so historical videos are NEVER lost.
- Prepends newly published RSS videos at the front (deduplicated by video id).
- Auto-assigns `category` from title keywords ONLY when a video has no category yet,
  preserving any manually edited categories in data/youtube-feed.json.
- Optional `--backfill` flag uses `yt-dlp --flat-playlist --dump-json` to pull
  all historical /videos and /shorts and merge them cleanly.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

CHANNEL_ID = "UCP4hwf2HxtAgRvm_rhcglkw"
CHANNEL_HANDLE_URL = "https://www.youtube.com/@TreesPinyin"
FEED_URL = f"https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL_ID}"
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(REPO_ROOT, "data", "youtube-feed.json")

NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
}

CAT_KIDS = "Kids & Stories"
CAT_MEMORY = "Memory & Vocab"
CAT_START = "Start Here"
CAT_DAILY = "Daily & Holidays"


def classify_video(title: str) -> str:
    t = (title or "").lower()
    # 1. Animated Kids Stories & Classic Myths
    if any(k in t for k in (
        "bedtime", "story", "stories", "myth", "myths", "deer", "monkey", "legend",
        "nezha", "nuwa", "changefliestothemoon", "peachgarden", "cartoon", "animation", "storybook"
    )):
        return CAT_KIDS
    # 2. Holidays & Daily Greetings
    if any(k in t for k in (
        "christmas", "new year", "holiday", "festival", "good morning", "good night",
        "hello", "你好", "每逢佳节", "thank you"
    )):
        return CAT_DAILY
    # 3. Core Onboarding / Start Here
    if any(k in t for k in ("3 seconds", "60 seconds", "master trees pinyin", "tone", "hack", "beginner", "with trees pinyin")):
        return CAT_START
    # 4. Digital-Human Vocabulary & Sound-Alike Memory Explanations (default for word lessons)
    if any(k in t for k in ("sounds like", "mnemonic", "memory", "vocab", "in chinese", "pronunciation", "tofu", "sentence")):
        return CAT_MEMORY
    return CAT_MEMORY


def load_existing() -> dict:
    if not os.path.exists(OUT_PATH):
        return {"channel_id": CHANNEL_ID, "channel_title": "Trees Pinyin - Easy Mandarin", "videos": []}
    try:
        with open(OUT_PATH, "r", encoding="utf-8") as f:
            d = json.load(f)
        if isinstance(d, dict) and isinstance(d.get("videos"), list):
            return d
    except Exception:
        pass
    return {"channel_id": CHANNEL_ID, "channel_title": "Trees Pinyin - Easy Mandarin", "videos": []}


def fetch_rss() -> tuple[str, list[dict]]:
    req = urllib.request.Request(
        FEED_URL,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; TreesPinyinFeedBot/1.0; +https://treespinyin.com)"
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        xml_bytes = resp.read()

    root = ET.fromstring(xml_bytes)
    ch_el = root.find("atom:title", NS)
    ch_title = (ch_el.text or "Trees Pinyin - Easy Mandarin").strip() if ch_el is not None else "Trees Pinyin - Easy Mandarin"

    videos = []
    for entry in root.findall("atom:entry", NS):
        vid_el = entry.find("yt:videoId", NS)
        title_el = entry.find("atom:title", NS)
        pub_el = entry.find("atom:published", NS)
        if vid_el is None or not (vid_el.text or "").strip():
            continue
        vid_id = vid_el.text.strip()
        title = (title_el.text or "").strip() if title_el is not None else ""
        published = (pub_el.text or "").strip() if pub_el is not None else ""
        videos.append({
            "id": vid_id,
            "title": title,
            "published": published,
        })
    return ch_title, videos


def fetch_ytdlp_tab(tab_url: str, ytdlp_cmd: list[str]) -> list[dict]:
    cmd = ytdlp_cmd + ["--flat-playlist", "--dump-json", tab_url]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if proc.returncode != 0 and not proc.stdout.strip():
        print(f"Warning: yt-dlp failed for {tab_url}: {proc.stderr[:240]}", file=sys.stderr)
        return []
    out = []
    for line in proc.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except Exception:
            continue
        vid_id = str(obj.get("id") or "").strip()
        if not vid_id or len(vid_id) != 11:
            continue
        title = str(obj.get("title") or "").strip()
        # Extract date if available (upload_date YYYYMMDD or timestamp)
        published = ""
        ud = str(obj.get("upload_date") or "").strip()
        if re.fullmatch(r"\d{8}", ud):
            published = f"{ud[:4]}-{ud[4:6]}-{ud[6:8]}T00:00:00+00:00"
        elif obj.get("timestamp"):
            try:
                dt = datetime.fromtimestamp(float(obj["timestamp"]), tz=timezone.utc)
                published = dt.strftime("%Y-%m-%dT%H:%M:%S+00:00")
            except Exception:
                pass
        out.append({
            "id": vid_id,
            "title": title,
            "published": published,
        })
    return out


def resolve_ytdlp_cmd() -> list[str]:
    if shutil.which("yt-dlp"):
        return ["yt-dlp"]
    venv_yt = os.path.join(REPO_ROOT, ".venv", "bin", "yt-dlp")
    if os.path.exists(venv_yt):
        return [venv_yt]
    return [sys.executable, "-m", "yt_dlp"]


def main() -> int:
    do_backfill = "--backfill" in sys.argv
    existing_doc = load_existing()
    existing_list = existing_doc.get("videos") or []
    existing_by_id = {}
    for v in existing_list:
        vid = str(v.get("id") or "").strip()
        if vid and vid not in existing_by_id:
            # Ensure existing entries have a category (preserve manual edits!)
            entry = {
                "id": vid,
                "title": str(v.get("title") or "").strip(),
                "published": str(v.get("published") or "").strip(),
                "category": str(v.get("category") or "").strip() or classify_video(v.get("title", "")),
            }
            existing_by_id[vid] = entry

    ch_title, rss_videos = fetch_rss()

    # 1. Prepend new RSS videos (preserving order of RSS newest-first); refresh title/published for existing ones without overwriting manual category
    new_front = []
    seen = set()
    for rv in rss_videos:
        vid = rv["id"]
        if vid in seen:
            continue
        seen.add(vid)
        if vid in existing_by_id:
            prev = existing_by_id[vid]
            if rv["title"]:
                prev["title"] = rv["title"]
            if rv["published"]:
                prev["published"] = rv["published"]
            if not prev.get("category"):
                prev["category"] = classify_video(prev["title"])
        else:
            new_front.append({
                "id": vid,
                "title": rv["title"],
                "published": rv["published"],
                "category": classify_video(rv["title"]),
            })

    merged = list(new_front)
    merged_ids = {v["id"] for v in merged}

    # 2. Keep all existing historical videos in their existing order
    for v in existing_list:
        vid = str(v.get("id") or "").strip()
        if not vid or vid in merged_ids:
            continue
        merged_ids.add(vid)
        merged.append(existing_by_id[vid])

    # 3. Optional one-time full historical backfill via yt-dlp (/videos + /shorts)
    if do_backfill:
        ytdlp_cmd = resolve_ytdlp_cmd()
        hist_videos = fetch_ytdlp_tab(f"{CHANNEL_HANDLE_URL}/videos", ytdlp_cmd)
        hist_shorts = fetch_ytdlp_tab(f"{CHANNEL_HANDLE_URL}/shorts", ytdlp_cmd)
        print(f"yt-dlp fetched: {len(hist_videos)} videos, {len(hist_shorts)} shorts")
        for hv in hist_videos + hist_shorts:
            vid = hv["id"]
            if vid in merged_ids:
                # Fill missing published date if any
                for item in merged:
                    if item["id"] == vid and not item.get("published") and hv.get("published"):
                        item["published"] = hv["published"]
                continue
            merged_ids.add(vid)
            merged.append({
                "id": vid,
                "title": hv["title"],
                "published": hv["published"],
                "category": classify_video(hv["title"]),
            })

    # Count categories for summary
    cat_counts = {}
    for v in merged:
        c = v.get("category") or classify_video(v.get("title", ""))
        v["category"] = c
        cat_counts[c] = cat_counts.get(c, 0) + 1

    out_doc = {
        "channel_id": CHANNEL_ID,
        "channel_title": ch_title or existing_doc.get("channel_title") or "Trees Pinyin - Easy Mandarin",
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "count": len(merged),
        "categories": cat_counts,
        "videos": merged,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(out_doc, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"Saved {len(merged)} total videos to {OUT_PATH} (+{len(new_front)} new from RSS)")
    print("Categories:", json.dumps(cat_counts, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
