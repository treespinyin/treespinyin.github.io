# AGENTS.md — Trees Pinyin™ Site-Wide Conventions

All changes to `treespinyin.github.io` (`treespinyin.com`) must follow these core architectural and product standards:

## 1. Architecture & Media Hosting
- **Pure Static Frontend (GitHub Pages)**: Zero backend, no server-side runtime, no login or user account walls. Persist learner progress, streaks, and custom lists locally in `localStorage` (with JSON export/import backup and URL-hash sharing where applicable).
- **Cloudflare R2 for Media (`treespinyin-media` / `https://media.treespinyin.com/`)**: Store large assets, images (`.webp`/`.png`), and audio files in Cloudflare R2. **Never commit large binary media files into this Git repository.**

## 2. Site-Wide Core Modules & Linguistic Parity
- **Reuse Official Core JS Modules** across all pages (`/`, `/sounds/`, `/mnemonics/`, `/dialogues/`, `/kids/`, `/stories/`, `/classics/`):
  - `js/site-nav.js` — unified top navigation bar & global language/script selector (`tp-lang-change` event).
  - `js/pinyin-pro.js` + `js/compiler.js` + `js/text-utils.js` — Trees Pinyin™ compiler, standard Hanyu Pinyin tone marks, and Simplified ↔ Traditional (TW) conversion.
- **Script Mode**: Support seamless **简体中文 / 繁體中文 (TW)** switching site-wide (defaulting to Traditional where configured by `TreesSiteNav.getScriptMode()`).
- **Audio**: Use **Taiwan Female Mandarin** (`zh-TW` TTS / R2 audio) consistently for Mandarin pronunciation, with US English (`en-US`) for English prompts.
- **6,734-Word Lexicon**: Reuse `data/mnemonics.json` (and `data/tone_chains.json`) for English meanings, Trees Pinyin™ memory trick sentences (`easy.html` / `strict.html` with `<u><b>` bold-underline and `(silent)` / `(O-lips)` formatting), and tone stories.

## 3. Character Tracing & Stroke Order
- **CDN-Only Hanzi Writer Data**: Load interactive tracing (`hanzi-writer@3.5` via jsDelivr) and stroke-by-stroke vector JSON (`hanzi-writer-data@2.0` / `@latest` via jsDelivr with `unpkg` and Simplified fallback) directly from CDN—never bundle the full stroke dataset into this repo.
- **Tracing UX & Progress**:
  - Printable worksheets (`/kids/worksheet/`) render red active stroke (`#dc2626`) + gray prior strokes (`#94a3b8`) SVGs, include clickable memory bars, printable memory sentence toggle, and bottom `treespinyin.com` promo watermark + offline inline SVG QR code.
  - Interactive tracing modals (`/kids/`) place the `💡 记忆条` toggle at the top with anti-accidental-touch protection (reserving two rows: `🔊 读音记忆句` + `🧩 字形拆解`) and automatically mark completed words `mastered`, syncing with Today's Plan and Learning Path progress.

## 4. Automated Site-Wide QA Audit (`scripts/audit_site.py`)
- Before pushing major frontend or data changes, run the Playwright-based local audit script (starts a local server on port `8000` to match R2 CORS):
  - **Full deep audit (default)**: `.venv/bin/python scripts/audit_site.py --full` — verifies all discovered HTML pages, dead internal links, console/pageerror/HTTP≥400 & R2 CORS, all repository JSON files, Trees Pinyin™ rules, E2E interactions across every module, 简/繁 switching, and Desktop (`1280×800`) + Mobile (`390×844`) zero-overflow layouts.
  - **Fast smoke check**: `.venv/bin/python scripts/audit_site.py --fast` — quick check on core pages, JSON integrity, Trees Pinyin™ rules, and dual-viewport layouts.

