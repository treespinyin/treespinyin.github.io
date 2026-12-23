#!/usr/bin/env python3
"""
Trees Pinyin™ Full-Site Automated Deep Audit Script (scripts/audit_site.py)

Usage:
  .venv/bin/python scripts/audit_site.py --full   # Full 5-module deep audit (default)
  .venv/bin/python scripts/audit_site.py --fast   # Fast core smoke check

Covers:
  1. Auto-discovery of HTML pages, dead internal links, console/pageerror & HTTP >= 400 checks (incl. R2 CORS)
  2. Full JSON integrity & Trees Pinyin™ rules (no tone-1 "1", no neutral "0", no raw pinyin; hero & navbar checks)
  3. End-to-end functional regression across /sounds/, /mnemonics/, /dialogues/, /classics/, /stories/, /kids/, /kids/worksheet/, /?tab=funhub
  4. Site-wide Simplified / Traditional switching (homepage, /classics/ etymology family, /kids/worksheet/)
  5. Desktop (1280x800) & Mobile (390x844) horizontal overflow check (scrollWidth <= innerWidth)
"""

import argparse
import functools
import http.server
import json
import os
import re
import socketserver
import sys
import threading
import time
from pathlib import Path
from urllib.parse import urljoin, urlparse

from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
EXCLUDE_DIRS = {".git", ".venv", "node_modules", "__pycache__", ".agents"}

# Known local-only third-party worker endpoints that intentionally restrict CORS to treespinyin.com
LOCAL_DEV_IGNORED_CORS_HOSTS = {
    "api.treespinyin.com",
    "treespinyin-api.treespinyin.workers.dev",
    "classics-api.treespinyin.com",
}


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def start_local_server(port: int):
    handler = functools.partial(QuietHandler, directory=str(REPO_ROOT))
    server = ThreadedHTTPServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


class AuditReport:
    def __init__(self):
        self.sections = {}
        self.current = "General"

    def section(self, name: str):
        self.current = name
        self.sections.setdefault(name, [])

    def ok(self, label: str, detail: str = ""):
        self.sections.setdefault(self.current, []).append((True, label, detail))

    def fail(self, label: str, detail: str = ""):
        self.sections.setdefault(self.current, []).append((False, label, detail))

    def print_summary(self) -> int:
        total = 0
        passed = 0
        failed_items = []
        print("\n" + "=" * 72)
        print("🌳 Trees Pinyin™ Automated Site Audit Report")
        print("=" * 72)
        for sec, items in self.sections.items():
            sec_ok = sum(1 for ok, _, _ in items if ok)
            sec_tot = len(items)
            icon = "✅" if sec_ok == sec_tot else "❌"
            print(f"\n{icon} {sec} ({sec_ok}/{sec_tot})")
            for ok, label, detail in items:
                total += 1
                if ok:
                    passed += 1
                    suffix = f" — {detail}" if detail else ""
                    print(f"   ✅ {label}{suffix}")
                else:
                    suffix = f" — {detail}" if detail else ""
                    print(f"   ❌ {label}{suffix}")
                    failed_items.append((sec, label, detail))

        print("\n" + "-" * 72)
        print(f"SUMMARY: {passed}/{total} checks passed, {len(failed_items)} failed.")
        print("-" * 72)
        if failed_items:
            print("\n🚨 Issues to fix:")
            for sec, label, detail in failed_items:
                print(f"  • [{sec}] {label}: {detail}")
        return 0 if not failed_items else 1


def discover_html_pages(full_mode: bool):
    """Discover all core HTML pages plus representative SEO detail pages in --full mode."""
    core_pages = []
    seo_mnemonics = []

    for root, dirs, files in os.walk(REPO_ROOT):
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
        for fname in sorted(files):
            if not fname.endswith(".html"):
                continue
            rel = Path(root, fname).relative_to(REPO_ROOT).as_posix()
            if rel.startswith("mnemonics/") and rel != "mnemonics/index.html":
                seo_mnemonics.append(rel)
            else:
                core_pages.append(rel)

    core_pages.sort()
    urls = []
    for p in core_pages:
        if p == "stories/reader.html":
            urls.append("stories/reader.html?book=nine-colored-deer")
        else:
            urls.append(p)

    # Include Challenges tab view explicitly
    urls.append("index.html?tab=funhub")

    if full_mode and seo_mnemonics:
        # Sample 3 representative generated SEO pages
        for sample in seo_mnemonics[:3]:
            urls.append(sample)

    return urls, core_pages, len(seo_mnemonics)


def attach_listeners(page):
    bucket = {
        "console_errors": [],
        "page_errors": [],
        "http_errors": [],
        "r2_requests": [],
        "r2_failures": [],
        "failed_requests": [],
    }

    def on_console(msg):
        if msg.type == "error":
            txt = msg.text or ""
            # Ignore known local-dev-only CORS errors from api.treespinyin.com
            if any(h in txt for h in LOCAL_DEV_IGNORED_CORS_HOSTS):
                return
            # Also ignore generic Chrome CORS text when triggered only by api.treespinyin.com
            bucket["console_errors"].append(txt)

    def on_pageerror(err):
        bucket["page_errors"].append(str(err))

    def on_response(resp):
        url = resp.url
        status = resp.status
        host = urlparse(url).hostname or ""
        if host == "media.treespinyin.com":
            bucket["r2_requests"].append((status, url))
            if status >= 400:
                bucket["r2_failures"].append(f"HTTP {status} {url}")
        if status >= 400 and host not in LOCAL_DEV_IGNORED_CORS_HOSTS:
            # Ignore favicon 404 or optional R2 kids card images that gracefully fall back to emoji
            if "/kids/cards/" in url and status == 404:
                return
            bucket["http_errors"].append(f"HTTP {status} {url}")

    def on_req_failed(req):
        url = req.url
        host = urlparse(url).hostname or ""
        err_txt = (req.failure or "")
        if host in LOCAL_DEV_IGNORED_CORS_HOSTS:
            return
        if "ERR_ABORTED" in err_txt:
            return
        if "/kids/cards/" in url:
            return
        if host == "media.treespinyin.com":
            bucket["r2_failures"].append(f"FAILED ({err_txt}) {url}")
        bucket["failed_requests"].append(f"{err_txt} {url}")

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)
    page.on("response", on_response)
    page.on("requestfailed", on_req_failed)
    return bucket


def check_internal_links(page, base_url: str, page_rel: str):
    """Verify all internal relative/localhost <a href> links resolve to existing files in repo."""
    hrefs = page.evaluate("""() => {
        return Array.from(document.querySelectorAll('a[href]')).map(a => a.getAttribute('href') || '');
    }""")
    dead = []
    page_url = f"{base_url}/{page_rel}"
    for raw in hrefs:
        h = raw.strip()
        if not h or h.startswith("#") or h.startswith("mailto:") or h.startswith("javascript:") or h.startswith("tel:"):
            continue
        resolved = urljoin(page_url, h)
        parsed = urlparse(resolved)
        if parsed.hostname not in ("localhost", "127.0.0.1"):
            continue
        path_part = parsed.path.lstrip("/")
        if not path_part:
            target = REPO_ROOT / "index.html"
        else:
            target = REPO_ROOT / path_part
            if target.is_dir():
                target = target / "index.html"
        if not target.exists():
            dead.append(f"{h} -> {path_part}")
    return sorted(set(dead))


def audit_module_1_pages(report: AuditReport, context, base_url: str, urls: list, seo_count: int):
    report.section("1. Page Discovery, Dead Links & Resource Health")
    report.ok("Auto-discovered site HTML pages", f"{len(urls)} audited (+ {seo_count} SEO detail pages under /mnemonics/)")

    for rel in urls:
        page = context.new_page()
        bucket = attach_listeners(page)
        try:
            resp = page.goto(f"{base_url}/{rel}", wait_until="domcontentloaded", timeout=20000)
            page.wait_for_timeout(1600)
            status = resp.status if resp else 0
            dead_links = check_internal_links(page, base_url, rel.split("?")[0])

            # Filter out generic CORS / companion net::ERR_FAILED console messages caused ONLY by ignored local-dev worker hosts
            real_console_errs = []
            for c in bucket["console_errors"]:
                if ("blocked by CORS policy" in c or "Failed to load resource: net::ERR_FAILED" in c) and not bucket["r2_failures"] and not bucket["failed_requests"] and not bucket["http_errors"]:
                    continue
                real_console_errs.append(c)

            problems = []
            if status >= 400 or status == 0:
                problems.append(f"HTTP {status}")
            if bucket["page_errors"]:
                problems.append(f"pageerror: {bucket['page_errors'][0][:120]}")
            if real_console_errs:
                problems.append(f"console.error: {real_console_errs[0][:120]}")
            if bucket["http_errors"]:
                problems.append(f"resource: {bucket['http_errors'][0][:120]}")
            if bucket["r2_failures"]:
                problems.append(f"R2 CORS/fetch: {bucket['r2_failures'][0][:120]}")
            if dead_links:
                problems.append(f"dead links: {', '.join(dead_links[:3])}")

            if problems:
                report.fail(f"Page /{rel}", " | ".join(problems))
            else:
                r2_note = f", {len(bucket['r2_requests'])} R2 OK" if bucket["r2_requests"] else ""
                report.ok(f"Page /{rel}", f"HTTP {status}, 0 errors, 0 dead links{r2_note}")
        except Exception as exc:
            report.fail(f"Page /{rel}", f"Exception: {exc}")
        finally:
            page.close()


def audit_module_2_json_and_rules(report: AuditReport, context, base_url: str):
    report.section("2. JSON Integrity & Trees Pinyin™ Rules")

    # 2A. Validate all JSON files in repo
    json_files = []
    bad_json = []
    for root, dirs, files in os.walk(REPO_ROOT):
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
        for fname in files:
            if fname.endswith(".json"):
                fp = Path(root, fname)
                json_files.append(fp)
                try:
                    with open(fp, "r", encoding="utf-8") as fh:
                        json.load(fh)
                except Exception as exc:
                    bad_json.append(f"{fp.relative_to(REPO_ROOT)}: {exc}")

    if bad_json:
        report.fail("All repository JSON files valid", "; ".join(bad_json[:5]))
    else:
        report.ok("All repository JSON files valid", f"{len(json_files)} JSON files parsed cleanly")

    # 2B. Homepage Hero, Navbar & Trees Pinyin™ Rules
    page = context.new_page()
    try:
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1800)

        h1_text = (page.locator(".hub-hero h1").inner_text() or "").strip()
        if "Trees Pinyin" in h1_text:
            report.ok("Homepage Hero spotlights Trees Pinyin™", f'"{h1_text}"')
        else:
            report.fail("Homepage Hero spotlights Trees Pinyin™", f'Got "{h1_text}"')

        # Navbar must NOT have visible API Key button
        api_key_visible = page.evaluate("""() => {
            const top = document.querySelector('.tp-unified-topbar');
            if (!top) return false;
            const els = Array.from(top.querySelectorAll('button, a'));
            return els.some(el => {
                if (!/API Key/i.test(el.textContent || '')) return false;
                const st = getComputedStyle(el);
                return st.display !== 'none' && st.visibility !== 'hidden' && el.offsetParent !== null;
            });
        }""")
        if not api_key_visible:
            report.ok("Top navbar clean (no visible API Key button)")
        else:
            report.fail("Top navbar clean (no visible API Key button)", "Found visible API Key in .tp-unified-topbar")

        # Verify streamlined See-It-Say-It navbar (Read Anything + More ▾ dropdown tucking Memory Tricks & Challenges)
        nav_state = page.evaluate("""() => {
            const readTxt = (document.querySelector('[data-tp-nav="converter"]')?.textContent || '').trim();
            const moreBtn = document.getElementById('tpNavMoreBtn');
            const moreMenu = document.getElementById('tpNavMoreMenu');
            const tuckedCount = moreMenu ? moreMenu.querySelectorAll('[data-tp-nav]').length : 0;
            const hiddenByDefault = moreMenu ? getComputedStyle(moreMenu).display === 'none' : false;
            return { readTxt, hasMoreBtn: !!moreBtn, tuckedCount, hiddenByDefault };
        }""")
        if "Read Anything" in nav_state["readTxt"] and nav_state["hasMoreBtn"] and nav_state["tuckedCount"] == 2 and nav_state["hiddenByDefault"]:
            report.ok("Streamlined topbar (🌳 Read Anything + ✨ More ▾ secondary menu)", f"Primary focused, {nav_state['tuckedCount']} auxiliary items tucked")
        else:
            report.fail("Streamlined topbar", str(nav_state))

        # Check 4-Pinyin-Trap comparison strip Trees Pinyin™ output rules
        pills = page.evaluate("""() => {
            return Array.from(document.querySelectorAll('#hubCompareStrip .compare-pill')).map(p => ({
                hz: (p.querySelector('[data-cmp-disp]')?.textContent || '').trim(),
                py: (p.querySelector('[data-cmp-py]')?.textContent || '').trim(),
                tp: (p.querySelector('[data-cmp-tp]')?.textContent || '').trim()
            }));
        }""")
        bad_pills = []
        for p in pills:
            tp = p["tp"]
            py = p["py"]
            if not tp or re.search(r"[015]\b", tp) or re.search(r"\b(xie|zhi|chi|shi|de|qing)\d", tp, re.I):
                bad_pills.append(f"{p['hz']} tp='{tp}'")
            if re.search(r"[05]\b", py):
                bad_pills.append(f"{p['hz']} py='{py}'")
        if len(pills) >= 4 and not bad_pills:
            summary = " | ".join(f"{p['hz']}: {p['py']} -> {p['tp']}" for p in pills)
            expected_tps = [p["tp"] for p in pills]
            if expected_tps[:4] == ["seer4 seer", "(r)ds daw", "(r)ts fan4", "tsing3"]:
                report.ok("4 Pinyin Trap Comparison Cards curated spoken readings & tone rules", summary)
            else:
                report.fail("4 Pinyin Trap Comparison Cards", f"Expected ['seer4 seer', '(r)ds daw', '(r)ts fan4', 'tsing3'], got {expected_tps}")
        else:
            report.fail("4 Pinyin Trap Comparison Cards", f"pills={pills}, bad={bad_pills}")

        # Verify Centerpiece Instant Read-Aloud Box (scenes + bidirectional ZH & EN live translation + 🔊 / 🐢 0.75x / 🎤 controls)
        page.click('#irbScenes [data-scene="holiday"]')
        page.wait_for_timeout(300)
        holiday_cols = page.locator("#instantRubyStage .irb-col").count()
        holiday_tp_punct = page.locator("#instantRubyStage .irb-tp-punct").count()
        page.click('#irbScenes [data-scene="names"]')
        page.wait_for_timeout(200)
        page.fill("#irbNameInput", "Bruce Lee")
        page.click("#irbNameGoBtn")
        page.wait_for_timeout(200)
        celeb_hz = "".join(page.locator("#instantRubyStage .irb-hz").all_inner_texts())
        page.click('#irbScenes [data-scene="custom"]')
        page.wait_for_timeout(200)
        # 1) Chinese custom input -> instant Trees Pinyin™ + English translation
        page.fill("#instantCustomInput", "谢谢朋友")
        page.click("#irbGoBtn")
        try:
            page.wait_for_function("() => { const t = (document.getElementById('instantEnLine')?.innerText || '').trim(); return t.length > 0 && !t.includes('Translating'); }", timeout=8000)
        except Exception:
            pass
        custom_tps = page.evaluate("() => Array.from(document.querySelectorAll('#instantRubyStage .irb-tp')).map(e => e.textContent.trim())")
        zh_to_en = (page.locator("#instantEnLine").inner_text() or "").strip()
        # 2) English custom input -> Chinese translation + Trees Pinyin™ ruby columns
        page.fill("#instantCustomInput", "Thank you very much for your help.")
        page.click("#irbGoBtn")
        try:
            page.wait_for_function("() => document.querySelectorAll('#instantRubyStage .irb-col').length >= 4", timeout=8000)
        except Exception:
            pass
        en_to_zh_cols = page.locator("#instantRubyStage .irb-col").count()
        en_to_zh_tps = page.evaluate("() => Array.from(document.querySelectorAll('#instantRubyStage .irb-tp')).map(e => e.textContent.trim()).join(' ')")
        en_line_after = (page.locator("#instantEnLine").inner_text() or "").strip()
        # 3) Verify English-First Hierarchy (Layer 1: English ABOVE Layer 2/3: Trees Pinyin + Hanzi) & English word click opens #tpCharMnemonicBar
        en_above_ruby = page.evaluate("""() => {
            const enRect = document.getElementById('instantEnLine')?.getBoundingClientRect();
            const rbRect = document.getElementById('instantRubyStage')?.getBoundingClientRect();
            return !!(enRect && rbRect && enRect.top < rbRect.top);
        }""")
        en_word_clicked_bar = False
        en_words = page.locator("#instantEnLine .tp-en-word")
        if en_words.count() > 0:
            en_words.first.click()
            try:
                page.wait_for_function("() => { const b = document.getElementById('tpCharMnemonicBar'); return !!(b && getComputedStyle(b).display !== 'none' && b.querySelector('.tp-cmb-en')); }", timeout=5000)
                en_word_clicked_bar = True
            except Exception:
                pass
        has_irb_btns = (
            page.locator("#irbListenBtn").is_visible()
            and page.locator("#irbSlowBtn").is_visible()
            and page.locator("#irbMicTestBtn").is_visible()
        )
        if (
            holiday_cols >= 12
            and holiday_tp_punct >= 2
            and "李小" in celeb_hz
            and custom_tps == ["seer4", "seer", "per-ng2", "yoh"]
            and bool(zh_to_en) and "Translating" not in zh_to_en
            and en_to_zh_cols >= 4
            and "Thank you very much" in en_line_after
            and en_above_ruby
            and en_word_clicked_bar
            and has_irb_btns
        ):
            report.ok("Above-the-fold Instant Read-Aloud Box (Holiday, Say a Name, TP punctuation & EN-first)", f"Holiday={holiday_cols}ch/{holiday_tp_punct}punct | Bruce Lee={celeb_hz} | EN click->bar OK")
        else:
            report.fail("Above-the-fold Instant Read-Aloud Box", f"holiday={holiday_cols}/{holiday_tp_punct}, celeb={celeb_hz}, zh_tps={custom_tps}, zh_to_en='{zh_to_en}', en_to_zh_cols={en_to_zh_cols}, en_above={en_above_ruby}, en_click={en_word_clicked_bar}")

        # Test Quick Pinyin Converter with neutral tone & tone-1 chars
        page.fill("#userInput", "说是朱都头赏赐的")
        page.press("#userInput", "Enter")
        page.wait_for_timeout(1200)
        conv_tp = page.evaluate("""() => {
            const cells = Array.from(document.querySelectorAll('#sentencesContainer .tp-cell-trees, #sentencesContainer .trees-text, #sentencesContainer rt.tp-rt'));
            if (cells.length) return cells.map(c => (c.getAttribute('data-rt') || c.textContent || '').trim()).filter(Boolean).join(' ');
            return (document.querySelector('#sentencesContainer')?.innerText || '').trim();
        }""")
        raw_leak = re.search(r"\b(shuo1|shi4|zhu1|de0|dou1|tou2)\b", conv_tp, re.I)
        tone1_leak = re.search(r"[a-z\)][10]\b", conv_tp)
        if conv_tp and not raw_leak and not tone1_leak:
            report.ok("Quick Pinyin Converter Trees Pinyin™ rules", f"Output sample: {conv_tp[:70]}")
        else:
            report.fail("Quick Pinyin Converter Trees Pinyin™ rules", f"Raw/invalid output: '{conv_tp[:100]}'")
    except Exception as exc:
        report.fail("Homepage rules check", f"Exception: {exc}")
    finally:
        page.close()


def audit_module_3_e2e(report: AuditReport, context, base_url: str):
    report.section("3. Core Module E2E Functional Regression")

    # 3A. Homepage 3-Second Demo: Slim Layer 1 + 🐢 0.75x + Progressive Disclosure Origin Drawer (馬 -> 马)
    page = context.new_page()
    try:
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1500)
        page.click('[data-demo-zh="马"]')
        page.wait_for_timeout(1800)
        has_slow = page.locator("#tpBarSlowPhraseBtn").is_visible()
        has_arrow = page.locator("#tpCharMnemonicBar .tp-tone-dir").count() >= 1
        drawer_collapsed_default = not page.locator("#tpBarEtymologyDrawer").is_visible()
        if page.locator("#tpBarToggleEtymBtn").is_visible():
            page.click("#tpBarToggleEtymBtn")
            page.wait_for_timeout(300)
        etym_txt = page.locator("#tpBarEtymology").inner_text() if page.locator("#tpBarEtymology").count() else ""
        if has_slow and has_arrow and drawer_collapsed_default and "Etymology" in etym_txt and "Traditional (繁)" in etym_txt and "Simplified (简)" in etym_txt and "馬" in etym_txt and "马" in etym_txt:
            report.ok("Homepage 3-sec demo slim Layer 1 (🐢 0.75x + tone arrow) & 🏛️ Origin drawer (馬 → 马)", "Collapsed by default, expands Oracle/Bronze/Seal → 馬 → 马")
        else:
            report.fail("Homepage 3-sec demo & Traditional Bridge (馬 → 马)", f"slow={has_slow}, arrow={has_arrow}, collapsed={drawer_collapsed_default}, etym={etym_txt[:100]}")

        # Verify click-outside auto-closes #tpCharMnemonicBar
        page.mouse.click(10, 10)
        page.wait_for_timeout(300)
        bar_visible = page.locator("#tpCharMnemonicBar").is_visible()
        if not bar_visible:
            report.ok("Click-outside auto-closes floating memory bar")
        else:
            report.fail("Click-outside auto-closes floating memory bar", "#tpCharMnemonicBar remained visible")
    except Exception as exc:
        report.fail("Homepage 3-sec demo E2E", f"Exception: {exc}")
    finally:
        page.close()

    # 3B. /sounds/
    page = context.new_page()
    try:
        page.goto(f"{base_url}/sounds/", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1200)
        cards_cnt = page.evaluate("() => document.querySelectorAll('.sound-card, .syl-card, .card, button[data-sound], .sound-item, tbody tr').length")
        if cards_cnt >= 10:
            report.ok("/sounds/ sound chart renders", f"{cards_cnt} items")
        else:
            report.fail("/sounds/ sound chart renders", f"Only {cards_cnt} items found")
    except Exception as exc:
        report.fail("/sounds/ E2E", f"Exception: {exc}")
    finally:
        page.close()

    # 3C. /mnemonics/
    page = context.new_page()
    try:
        page.goto(f"{base_url}/mnemonics/", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1800)
        search_in = page.locator("input[type='search'], input[type='text']").first
        if search_in.count() > 0:
            search_in.fill("明")
            page.wait_for_timeout(600)
        body_txt = page.locator("body").inner_text()
        if "明" in body_txt and len(body_txt) > 300:
            report.ok("/mnemonics/ lexicon renders & search works")
        else:
            report.fail("/mnemonics/ lexicon renders & search works", "Search result for 明 not found")
    except Exception as exc:
        report.fail("/mnemonics/ E2E", f"Exception: {exc}")
    finally:
        page.close()

    # 3D. /dialogues/
    page = context.new_page()
    try:
        page.goto(f"{base_url}/dialogues/", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1800)
        # Switch to 2nd scene if available
        scene_btns = page.locator(".scene-item")
        if scene_btns.count() >= 2:
            scene_btns.nth(1).click()
            page.wait_for_timeout(800)
        # Click a Chinese word token to open #wordModal
        toks = page.locator(".word-token[data-word]")
        tok_cnt = toks.count()
        clicked_etym = False
        for i in range(min(tok_cnt, 15)):
            toks.nth(i).click()
            page.wait_for_timeout(900)
            if page.locator("#wordModal.open").count() > 0 and page.locator("#wmToggleEtymBtn").is_visible():
                collapsed_first = not page.locator("#wmEtymologyDrawer").is_visible()
                has_slow_wm = page.locator("#wmSlowBtn").is_visible()
                page.click("#wmToggleEtymBtn")
                page.wait_for_timeout(250)
                if collapsed_first and has_slow_wm and page.locator("#wmEtymology .tp-etym-panel").is_visible():
                    clicked_etym = True
                    break
            if page.locator("#closeWordModal").is_visible():
                page.locator("#closeWordModal").click()
                page.wait_for_timeout(200)
        if clicked_etym:
            report.ok("/dialogues/ slim word modal (🐢 0.75x) & collapsible 🏛️ Origin drawer", "Collapsed by default, expands #wmEtymology .tp-etym-panel")
        else:
            report.fail("/dialogues/ scene switch & word modal Etymology", f"Checked {min(tok_cnt, 15)} tokens, no collapsible etymology panel appeared")
    except Exception as exc:
        report.fail("/dialogues/ E2E", f"Exception: {exc}")
    finally:
        page.close()

    # 3E. /classics/
    page = context.new_page()
    try:
        page.goto(f"{base_url}/classics/?book=dao-de-jing&ch=1", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(2200)
        # Click character 道 or 常
        clicked = page.evaluate("""() => {
            const els = Array.from(document.querySelectorAll('.hz-char, .char-col, .tp-char-col, ruby, span'));
            const hit = els.find(el => (el.textContent || '').trim() === '常' || (el.textContent || '').trim() === '道');
            if (hit) { hit.click(); return (hit.textContent || '').trim(); }
            return '';
        }""")
        page.wait_for_timeout(1800)
        if page.locator("#tpBarToggleEtymBtn").is_visible():
            page.click("#tpBarToggleEtymBtn")
            page.wait_for_timeout(250)
        etym_ok = page.locator("#tpBarEtymology .tp-etym-panel").is_visible()
        if clicked and etym_ok:
            report.ok("/classics/ character click & collapsible 🏛️ Origin drawer", f"Clicked 「{clicked}」, Etymology expanded")
        else:
            report.fail("/classics/ character click & Etymology panel", f"clicked='{clicked}', etym_ok={etym_ok}")
    except Exception as exc:
        report.fail("/classics/ E2E", f"Exception: {exc}")
    finally:
        page.close()

    # 3F. /stories/ & reader.html
    page = context.new_page()
    try:
        page.goto(f"{base_url}/stories/", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1500)
        books_cnt = page.locator(".book-card, a[href*='reader.html']").count()
        page.goto(f"{base_url}/stories/reader.html?book=nine-colored-deer", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1800)
        reader_txt = page.locator("body").inner_text()
        if books_cnt >= 1 and ("Nine-Colored Deer" in reader_txt or "九色鹿" in reader_txt):
            report.ok("/stories/ catalog & storybook reader", f"{books_cnt} catalog links, reader loaded 九色鹿")
        else:
            report.fail("/stories/ catalog & storybook reader", f"books_cnt={books_cnt}")
    except Exception as exc:
        report.fail("/stories/ E2E", f"Exception: {exc}")
    finally:
        page.close()

    # 3G. /kids/ (Learning Path + Today's Plan + Interactive Tracing Modal + 2-row Memory Bar)
    page = context.new_page()
    try:
        page.goto(f"{base_url}/kids/", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(2000)
        path_cnt = page.locator("#pathGrid .path-card").count()
        today_cnt = page.locator("#todayWordsRow .today-word-chip").count()
        page.click("#todayInteractiveTraceBtn")
        page.wait_for_timeout(1800)
        has_canvas_svg = page.locator("#tmCanvas svg").count() > 0
        page.click("#tmMemoryBtn")
        page.wait_for_timeout(1200)
        drawer_open = page.locator("#tmMemoryDrawer.open").count() > 0
        if path_cnt >= 3 and today_cnt >= 1 and has_canvas_svg and drawer_open:
            report.ok("/kids/ Path, Today's Plan, Hanzi Writer Tracing & 💡 Memory Drawer", f"{path_cnt} levels, {today_cnt} today words")
        else:
            report.fail("/kids/ E2E", f"path={path_cnt}, today={today_cnt}, svg={has_canvas_svg}, drawer={drawer_open}")
    except Exception as exc:
        report.fail("/kids/ E2E", f"Exception: {exc}")
    finally:
        page.close()

    # 3H. /kids/worksheet/?chars=明清馬
    page = context.new_page()
    try:
        page.goto(f"{base_url}/kids/worksheet/?chars=%E6%98%8E%E6%B8%85%E9%A6%AC", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(2600)
        blocks_cnt = page.locator(".char-block").count()
        stroke_svgs = page.locator(".stroke-step-box svg").count()
        mn_before = page.locator(".char-mnemonic-line").count()
        page.uncheck("#chkShowMnemonic")
        page.wait_for_timeout(300)
        mn_after = page.locator(".char-mnemonic-line").count()
        page.check("#chkShowMnemonic")
        page.wait_for_timeout(300)
        # Click 💡 记忆条 on 馬 (3rd char)
        page.locator(".char-trick-trigger").nth(2).click()
        page.wait_for_timeout(1500)
        dock_txt = page.locator("#wsTrickDock").inner_text()
        has_bridge = ("Trad 繁" in dock_txt and "Simp 简" in dock_txt and "馬" in dock_txt and "马" in dock_txt)
        if blocks_cnt == 3 and stroke_svgs >= 20 and mn_before >= 2 and mn_after == 0 and has_bridge:
            report.ok("/kids/worksheet/ grids, stroke SVGs, mnemonic toggle & Trad bridge", f"{blocks_cnt} blocks, {stroke_svgs} stroke SVGs")
        else:
            report.fail("/kids/worksheet/ E2E", f"blocks={blocks_cnt}, svgs={stroke_svgs}, mn={mn_before}->{mn_after}, bridge={has_bridge}")
    except Exception as exc:
        report.fail("/kids/worksheet/ E2E", f"Exception: {exc}")
    finally:
        page.close()

    # 3I. Challenges (/?tab=funhub)
    page = context.new_page()
    try:
        page.goto(f"{base_url}/index.html?tab=funhub", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1600)
        fun_vis = page.locator("#panel-funhub").is_visible()
        cat_sel = page.locator("#tpChCatSelect")
        has_cat = cat_sel.count() > 0
        fun_btns = 0
        if has_cat:
            cat_sel.select_option("funny")
            page.wait_for_timeout(500)
            item_sel = page.locator("#tpChItemSelect")
            if item_sel.count() > 0:
                opts = item_sel.locator("option").all()
                if len(opts) > 1:
                    val = opts[1].get_attribute("value") or ""
                    if val:
                        item_sel.select_option(val)
                        page.wait_for_timeout(500)
            fun_btns = page.locator("#panel-funhub button").count()
        if fun_vis and has_cat and fun_btns >= 1:
            report.ok("/?tab=funhub Challenges panel renders & interactive", f"Category & item selected, {fun_btns} interactive buttons")
        else:
            report.fail("/?tab=funhub Challenges panel", f"visible={fun_vis}, has_cat={has_cat}, buttons={fun_btns}")
    except Exception as exc:
        report.fail("/?tab=funhub E2E", f"Exception: {exc}")
    finally:
        page.close()


def audit_module_4_script_switching(report: AuditReport, context, base_url: str):
    report.section("4. Site-Wide Simplified / Traditional Switching")

    # 4A. Homepage script switch
    page = context.new_page()
    try:
        page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1200)
        page.select_option("#tpGlobalLangSelect", "zh-TW")
        page.wait_for_timeout(400)
        tw_ma = page.locator('[data-demo-zh="马"] [data-demo-disp]').inner_text().strip()
        page.select_option("#tpGlobalLangSelect", "zh-CN")
        page.wait_for_timeout(400)
        cn_ma = page.locator('[data-demo-zh="马"] [data-demo-disp]').inner_text().strip()
        page.select_option("#tpGlobalLangSelect", "en")
        if tw_ma == "馬" and cn_ma == "马":
            report.ok("Homepage 简/繁 switch syncs demo & comparison strip", f"zh-TW={tw_ma}, zh-CN={cn_ma}")
        else:
            report.fail("Homepage 简/繁 switch", f"Expected 馬/马, got {tw_ma}/{cn_ma}")
    except Exception as exc:
        report.fail("Homepage 简/繁 switch", f"Exception: {exc}")
    finally:
        page.close()

    # 4B. /classics/ Etymology Character Family follows 简/繁
    page = context.new_page()
    try:
        page.goto(f"{base_url}/classics/?book=dao-de-jing&ch=1", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(2000)
        page.select_option("#tpGlobalLangSelect", "zh-TW")
        page.wait_for_timeout(400)
        page.evaluate("() => window.TreesFunHub && window.TreesFunHub.showCharBar('常', '(r)tsang2', 'cháng', '')")
        page.wait_for_timeout(1600)
        tw_fam = page.locator("#tpBarEtymology").text_content() or ""
        page.select_option("#tpGlobalLangSelect", "zh-CN")
        page.wait_for_timeout(400)
        page.evaluate("() => window.TreesFunHub && window.TreesFunHub.showCharBar('常', '(r)tsang2', 'cháng', '')")
        page.wait_for_timeout(1600)
        cn_fam = page.locator("#tpBarEtymology").text_content() or ""
        if ("黨" in tw_fam and "賞" in tw_fam) and ("党" in cn_fam and "赏" in cn_fam):
            report.ok("/classics/ Etymology Character Family syncs 简/繁", "TW: 黨/賞 ↔ CN: 党/赏")
        else:
            report.fail("/classics/ Etymology Character Family syncs 简/繁", f"TW_has_黨={'黨' in tw_fam}, CN_has_党={'党' in cn_fam}")
    except Exception as exc:
        report.fail("/classics/ 简/繁 switch", f"Exception: {exc}")
    finally:
        page.close()

    # 4C. /kids/worksheet/ script switch
    page = context.new_page()
    try:
        page.goto(f"{base_url}/kids/worksheet/?chars=%E9%A6%AC%E6%84%9B", wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1500)
        page.select_option("#scriptSelect", "trad")
        page.wait_for_timeout(500)
        tw_chars = "".join(page.locator(".trace-char.solid").all_inner_texts())
        page.select_option("#scriptSelect", "simp")
        page.wait_for_timeout(500)
        cn_chars = "".join(page.locator(".trace-char.solid").all_inner_texts())
        if "馬" in tw_chars and "愛" in tw_chars and "马" in cn_chars and "爱" in cn_chars:
            report.ok("/kids/worksheet/ 简/繁 switch updates tracing grids", f"trad={tw_chars}, simp={cn_chars}")
        else:
            report.fail("/kids/worksheet/ 简/繁 switch", f"trad={tw_chars}, simp={cn_chars}")
    except Exception as exc:
        report.fail("/kids/worksheet/ 简/繁 switch", f"Exception: {exc}")
    finally:
        page.close()


def audit_module_5_layout(report: AuditReport, browser, base_url: str, core_pages: list):
    report.section("5. Dual-Viewport Layout (Desktop 1280x800 & Mobile 390x844)")

    check_urls = [p if p != "stories/reader.html" else "stories/reader.html?book=nine-colored-deer" for p in core_pages if p != "privacy.html"]
    viewports = [("Desktop", 1280, 800), ("Mobile", 390, 844)]

    for vp_name, w, h in viewports:
        ctx = browser.new_context(viewport={"width": w, "height": h})
        overflows = []
        for rel in check_urls:
            page = ctx.new_page()
            try:
                page.goto(f"{base_url}/{rel}", wait_until="domcontentloaded", timeout=20000)
                page.wait_for_timeout(1200)
                metrics = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
                if metrics["sw"] > metrics["iw"] + 2:
                    overflows.append(f"/{rel} (scrollWidth={metrics['sw']} > innerWidth={metrics['iw']})")
            except Exception as exc:
                overflows.append(f"/{rel} (err: {exc})")
            finally:
                page.close()
        ctx.close()

        if overflows:
            report.fail(f"{vp_name} ({w}x{h}) zero horizontal overflow", "; ".join(overflows))
        else:
            report.ok(f"{vp_name} ({w}x{h}) zero horizontal overflow", f"{len(check_urls)} core pages clean")


def main():
    parser = argparse.ArgumentParser(description="Trees Pinyin™ Full-Site Deep Automated Audit")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--fast", action="store_true", help="Run fast core smoke audit")
    group.add_argument("--full", action="store_true", help="Run full 5-module deep audit (default)")
    parser.add_argument("--port", type=int, default=8000, help="Local static server port (default: 8000 for R2 CORS)")
    args = parser.parse_args()

    full_mode = not args.fast
    mode_label = "FULL" if full_mode else "FAST"
    print(f"🚀 Starting Trees Pinyin™ Site Audit [{mode_label}] on http://localhost:{args.port} ...")
    t0 = time.time()

    server = start_local_server(args.port)
    base_url = f"http://localhost:{args.port}"
    report = AuditReport()

    try:
        urls, core_pages, seo_count = discover_html_pages(full_mode=full_mode)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 800})

            audit_module_1_pages(report, context, base_url, urls if full_mode else [u for u in urls if not u.startswith("mnemonics/") or u == "mnemonics/index.html"], seo_count)
            audit_module_2_json_and_rules(report, context, base_url)
            if full_mode:
                audit_module_3_e2e(report, context, base_url)
                audit_module_4_script_switching(report, context, base_url)
            audit_module_5_layout(report, browser, base_url, core_pages)

            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()

    elapsed = time.time() - t0
    exit_code = report.print_summary()
    print(f"\n⏱️  Completed in {elapsed:.1f}s")
    sys.exit(exit_code)


if __name__ == "__main__":
    main()
