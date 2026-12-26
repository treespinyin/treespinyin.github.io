#!/usr/bin/env python3
"""
Fetch latest videos from @TreesPinyin official YouTube RSS feed
and save them cleanly to data/youtube-feed.json (zero third-party deps).
"""
import json
import os
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

CHANNEL_ID = "UCP4hwf2HxtAgRvm_rhcglkw"
FEED_URL = f"https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL_ID}"
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(REPO_ROOT, "data", "youtube-feed.json")

NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}


def fetch_feed() -> dict:
    req = urllib.request.Request(
        FEED_URL,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; TreesPinyinFeedBot/1.0; +https://treespinyin.com)"
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        xml_bytes = resp.read()

    root = ET.fromstring(xml_bytes)
    channel_title_el = root.find("atom:title", NS)
    channel_title = (channel_title_el.text or "Trees Pinyin").strip() if channel_title_el is not None else "Trees Pinyin"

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

    return {
        "channel_id": CHANNEL_ID,
        "channel_title": channel_title,
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "count": len(videos),
        "videos": videos,
    }


def main() -> int:
    data = fetch_feed()
    if not data["videos"]:
        print("Warning: RSS feed returned 0 videos; keeping existing file.", file=sys.stderr)
        return 1
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"Saved {len(data['videos'])} videos to {OUT_PATH}")
    for v in data["videos"][:5]:
        print(f"  - {v['id']} | {v['published'][:10]} | {v['title']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
