/**
 * Trees Pinyin™ Shared Character Etymology Loader & Renderer (js/etymology-loader.js)
 * - On-demand fetch from Cloudflare R2: https://media.treespinyin.com/etymology/{char}.json
 * - Lightweight memory + localStorage LRU cache (zero backend, zero console noise for unlisted chars)
 * - Bilingual stage/structure/role mapping for overseas learners
 * - Provides both Kids Compact view (tracing modal & worksheet memory bar) and Adult Deep view (site-wide word modals)
 */
(function (global) {
  'use strict';
  if (global.TreesEtymology) return;

  const BASE_URL = 'https://media.treespinyin.com/etymology/';
  const INDEX_STORAGE_KEY = 'tp_etym_index_v1';
  const CHAR_CACHE_KEY = 'tp_etym_chars_v1';
  const INDEX_TTL_MS = 24 * 60 * 60 * 1000;
  const MAX_CACHED_CHARS = 60;
  const HAS_ZH = /[\u4e00-\u9fff]/;

  const STAGE_MAP = {
    oracle: 'Oracle Bone (甲骨文)',
    bronze: 'Bronze (金文)',
    seal: 'Seal (小篆)',
    clerical: 'Clerical (隶书)',
    regular: 'Modern (现代)'
  };

  const STAGE_SHORT_MAP = {
    oracle: 'Oracle 甲骨',
    bronze: 'Bronze 金文',
    seal: 'Seal 小篆'
  };

  const STRUCTURE_MAP = {
    '左右结构': 'Left-Right (左右)',
    '上下结构': 'Top-Bottom (上下)',
    '独体字': 'Single (独体)',
    '左中右结构': 'Left-Mid-Right (左中右)',
    '上中下结构': 'Top-Mid-Bottom (上中下)',
    '半包围结构': 'Half-Enclosed (半包围)',
    '全包围结构': 'Enclosed (全包围)',
    '品字结构': 'Triangular (品字)'
  };

  const TYPE_MAP = {
    pictographic: 'Pictograph (象形)',
    ideographic: 'Ideograph (会意)',
    pictophonetic: 'Phono-Semantic (形声)',
    indicative: 'Indicative (指事)'
  };

  const ROLE_MAP = {
    meaning: { label: 'Meaning 意符', cls: 'meaning' },
    sound: { label: 'Sound 声符', cls: 'sound' },
    iconic: { label: 'Iconic 象形', cls: 'iconic' },
    simplified: { label: 'Simplified 简符', cls: 'other' },
    distinguishing: { label: 'Marker 记号', cls: 'other' }
  };

  const memCache = new Map(); // canonicalChar -> data | null
  const simpToTradMap = new Map(); // simp -> trad from index.json
  let indexMap = null; // anyChar (simp or trad) -> canonical simp char in R2
  let indexPromise = null;
  let stylesInjected = false;

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toSimp(ch) {
    return (global.TreesTextUtils && typeof global.TreesTextUtils.toSimplified === 'function')
      ? global.TreesTextUtils.toSimplified(ch)
      : String(ch || '');
  }

  function toTrad(ch) {
    const raw = String(ch || '');
    let out = (global.TreesTextUtils && typeof global.TreesTextUtils.toTraditional === 'function')
      ? global.TreesTextUtils.toTraditional(raw)
      : raw;
    if (out === raw && simpToTradMap.has(raw)) {
      out = simpToTradMap.get(raw);
    }
    return out;
  }

  function getActiveScriptMode() {
    if (global.TreesSiteNav && typeof global.TreesSiteNav.getScriptMode === 'function') {
      return global.TreesSiteNav.getScriptMode();
    }
    return 'trad';
  }

  function formatDisplayChar(ch) {
    return getActiveScriptMode() === 'simp' ? toSimp(ch) : toTrad(ch);
  }

  function mapStage(stage, fallbackLabel, shortMode) {
    const key = String(stage || '').toLowerCase();
    if (shortMode && STAGE_SHORT_MAP[key]) return STAGE_SHORT_MAP[key];
    return STAGE_MAP[key] || fallbackLabel || stage || '';
  }

  function mapStructure(raw) {
    const key = String(raw || '').trim();
    return STRUCTURE_MAP[key] || key;
  }

  function mapType(raw) {
    const key = String(raw || '').toLowerCase().trim();
    return TYPE_MAP[key] || raw || '';
  }

  function mapRole(raw) {
    const key = String(raw || '').toLowerCase().trim();
    return ROLE_MAP[key] || { label: raw ? `${raw}` : 'Part 部件', cls: 'other' };
  }

  function loadCharStore() {
    try {
      const obj = JSON.parse(localStorage.getItem(CHAR_CACHE_KEY) || '{}');
      return (obj && typeof obj === 'object') ? obj : {};
    } catch {
      return {};
    }
  }

  function saveCharToStore(key, data) {
    try {
      const store = loadCharStore();
      store[key] = { ts: Date.now(), data };
      const keys = Object.keys(store);
      if (keys.length > MAX_CACHED_CHARS) {
        keys.sort((a, b) => (store[a].ts || 0) - (store[b].ts || 0));
        for (const oldKey of keys.slice(0, keys.length - MAX_CACHED_CHARS)) {
          delete store[oldKey];
        }
      }
      localStorage.setItem(CHAR_CACHE_KEY, JSON.stringify(store));
    } catch {}
  }

  function readCharFromStore(key) {
    const store = loadCharStore();
    return (store[key] && store[key].data) ? store[key].data : null;
  }

  async function ensureIndex() {
    if (indexMap) return indexMap;
    if (indexPromise) return indexPromise;

    indexPromise = (async () => {
      // Try fresh localStorage index first
      try {
        const cached = JSON.parse(localStorage.getItem(INDEX_STORAGE_KEY) || 'null');
        if (cached && cached.ts && (Date.now() - cached.ts < INDEX_TTL_MS) && Array.isArray(cached.chars)) {
          const m = new Map();
          for (const item of cached.chars) {
            if (!item || !item.char) continue;
            m.set(item.char, item.char);
            if (item.traditional) {
              m.set(item.traditional, item.char);
              if (item.traditional !== item.char) simpToTradMap.set(item.char, item.traditional);
            }
          }
          indexMap = m;
          return indexMap;
        }
      } catch {}

      try {
        const res = await fetch(`${BASE_URL}index.json`);
        if (res.ok) {
          const json = await res.json();
          if (json && Array.isArray(json.chars)) {
            const m = new Map();
            for (const item of json.chars) {
              if (!item || !item.char) continue;
              m.set(item.char, item.char);
              if (item.traditional) {
                m.set(item.traditional, item.char);
                if (item.traditional !== item.char) simpToTradMap.set(item.char, item.traditional);
              }
            }
            indexMap = m;
            try {
              localStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify({
                ts: Date.now(),
                chars: json.chars.map((c) => ({ char: c.char, traditional: c.traditional || c.char }))
              }));
            } catch {}
            return indexMap;
          }
        }
      } catch {}
      return null;
    })();

    return indexPromise;
  }

  async function fetchCharData(rawChar) {
    const clean = Array.from(String(rawChar || '')).find((c) => HAS_ZH.test(c));
    if (!clean) return null;

    const simp = toSimp(clean);
    const idx = await ensureIndex();
    let canonical = simp || clean;

    if (idx) {
      canonical = idx.get(clean) || idx.get(simp) || null;
      if (!canonical) return null; // Not in the 300-char index -> zero 404 noise!
    }

    if (memCache.has(canonical)) return memCache.get(canonical);

    const stored = readCharFromStore(canonical);
    if (stored) {
      memCache.set(canonical, stored);
      return stored;
    }

    const candidates = Array.from(new Set([canonical, simp, clean].filter(Boolean)));
    for (const c of candidates) {
      try {
        const res = await fetch(`${BASE_URL}${encodeURIComponent(c)}.json`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.char) {
            memCache.set(canonical, data);
            saveCharToStore(canonical, data);
            return data;
          }
        }
      } catch {}
    }

    memCache.set(canonical, null);
    return null;
  }

  function injectStyles() {
    if (stylesInjected || document.getElementById('tpEtymologyStyles')) return;
    stylesInjected = true;
    const style = document.createElement('style');
    style.id = 'tpEtymologyStyles';
    style.textContent = `
      /* Kids Compact Etymology Row (Tracing Modal & Worksheet Memory Bar) */
      .tp-etym-kids {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .tp-etym-kids-top {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .tp-etym-mini-chain {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        background: #ffffff;
        border: 1px solid #fed7aa;
        border-radius: 9px;
        padding: 3px 7px;
        color: #7c2d12;
      }
      .tp-etym-mini-step {
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        line-height: 1;
      }
      .tp-etym-mini-step svg {
        width: 24px;
        height: 24px;
        display: block;
      }
      .tp-etym-mini-modern {
        font-size: 18px;
        font-weight: 800;
        color: #1b5e20;
        line-height: 24px;
        padding: 0 2px;
      }
      .tp-etym-mini-lbl {
        font-size: 9px;
        font-weight: 700;
        color: #9a3412;
        margin-top: 1px;
      }
      .tp-etym-mini-arrow {
        font-size: 11px;
        color: #cbd5e1;
        font-weight: 800;
      }
      .tp-etym-blocks {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
        font-size: 12.5px;
        font-weight: 700;
        color: #1f2937;
      }
      .tp-etym-blk-chip {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        background: #fff7ed;
        border: 1px solid #fed7aa;
        color: #7c2d12;
        padding: 1px 7px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 700;
      }
      .tp-etym-kids-hint {
        font-size: 12px;
        color: #475569;
        line-height: 1.4;
      }

      /* Adult Deep Etymology Panel (Dialogues / Classics / Stories / Kids Word Modal) */
      .tp-etym-panel {
        margin-top: 12px;
        background: #fbfdfb;
        border: 1.5px solid #cfe3d4;
        border-radius: 14px;
        padding: 12px 14px;
        color: #15221a;
        text-align: left;
      }
      .tp-etym-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 9px;
      }
      .tp-etym-title {
        font-size: 13px;
        font-weight: 900;
        color: #1b5e20;
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .tp-etym-meta-pills {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        flex-wrap: wrap;
      }
      .tp-etym-pill {
        font-size: 11px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: #eef7f0;
        color: #1b5e20;
        border: 1px solid #c6e2cc;
      }
      .tp-etym-char-tabs {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        margin-bottom: 9px;
      }
      .tp-etym-char-tab {
        padding: 3px 10px;
        border-radius: 8px;
        border: 1px solid #c7d9cb;
        background: #fff;
        color: #1f3326;
        font-size: 14px;
        font-weight: 800;
        cursor: pointer;
      }
      .tp-etym-char-tab.active {
        background: #1b5e20;
        border-color: #1b5e20;
        color: #fff;
      }
      .tp-etym-evo-row {
        display: flex;
        align-items: center;
        gap: 7px;
        flex-wrap: wrap;
        margin-bottom: 10px;
        padding: 8px 10px;
        background: #ffffff;
        border: 1px solid #e2ece5;
        border-radius: 11px;
      }
      .tp-etym-evo-card {
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        min-width: 56px;
        color: #2c1e16;
      }
      .tp-etym-evo-svg {
        width: 44px;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #fafaf7;
        border: 1px solid #e5e7eb;
        border-radius: 9px;
        padding: 4px;
      }
      .tp-etym-evo-svg svg {
        width: 100%;
        height: 100%;
        display: block;
      }
      .tp-etym-evo-modern {
        font-size: 28px;
        font-weight: 800;
        color: #1b5e20;
        line-height: 1;
      }
      .tp-etym-evo-lbl {
        font-size: 10px;
        font-weight: 700;
        color: #64748b;
        text-align: center;
        line-height: 1.2;
      }
      .tp-etym-evo-arrow {
        font-size: 14px;
        font-weight: 800;
        color: #94a3b8;
      }
      .tp-etym-hint {
        font-size: 13px;
        line-height: 1.5;
        color: #1f2937;
        margin-bottom: 9px;
      }
      .tp-etym-sub-row {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        margin-top: 7px;
      }
      .tp-etym-sub-lbl {
        font-size: 11.5px;
        font-weight: 800;
        color: #5b6d61;
        margin-right: 2px;
      }
      .tp-etym-comp-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 9px;
        border-radius: 999px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #0f172a;
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
        transition: transform 0.12s, box-shadow 0.12s;
      }
      .tp-etym-comp-btn:hover {
        transform: translateY(-1px);
        box-shadow: 0 3px 8px rgba(15, 23, 42, 0.08);
      }
      .tp-etym-comp-btn.role-meaning { border-color: #86efac; background: #f0fdf4; }
      .tp-etym-comp-btn.role-sound   { border-color: #93c5fd; background: #eff6ff; }
      .tp-etym-comp-btn.role-iconic  { border-color: #fcd34d; background: #fffbeb; }
      .tp-etym-comp-ch { font-size: 15px; font-weight: 900; }
      .tp-etym-role-tag {
        font-size: 10px;
        font-weight: 800;
        padding: 1px 6px;
        border-radius: 999px;
      }
      .role-meaning .tp-etym-role-tag { background: #dcfce7; color: #15803d; }
      .role-sound   .tp-etym-role-tag { background: #dbeafe; color: #1d4ed8; }
      .role-iconic  .tp-etym-role-tag { background: #fef3c7; color: #b45309; }
      .role-other   .tp-etym-role-tag { background: #f1f5f9; color: #475569; }

      .tp-etym-fam-btn {
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px solid #c6e2cc;
        background: #ffffff;
        color: #1b5e20;
        font-size: 13px;
        font-weight: 800;
        cursor: pointer;
      }
      .tp-etym-fam-btn:hover {
        background: #1b5e20;
        border-color: #1b5e20;
        color: #ffffff;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  /**
   * Kids Compact Renderer (for /kids/ tracing modal & /kids/worksheet/ memory bar)
   */
  async function renderKidsCompact(containerEl, charStr, opts = {}) {
    if (!containerEl) return false;
    injectStyles();
    const seq = (Number(containerEl.dataset.etymSeq) || 0) + 1;
    containerEl.dataset.etymSeq = String(seq);

    const data = await fetchCharData(charStr);
    if (String(seq) !== containerEl.dataset.etymSeq) return false;

    if (!data) {
      if (opts.fallbackText) {
        containerEl.textContent = opts.fallbackText;
      } else {
        containerEl.textContent = '';
      }
      return false;
    }

    const displayFn = typeof opts.displayCharFn === 'function' ? opts.displayCharFn : formatDisplayChar;
    const dispModern = opts.displayChar || displayFn(data.char || charStr);
    const hasTradBridge = Boolean(data.traditional && data.char && data.traditional !== data.char);
    const evos = Array.isArray(data.evolution) ? data.evolution.filter((e) => e && e.svg) : [];
    let chainHtml = '';
    if (evos.length > 0) {
      // Pick up to 2 ancient stages: prefer oracle + seal, else first + last
      const oracle = evos.find((e) => e.stage === 'oracle');
      const seal = evos.find((e) => e.stage === 'seal');
      let picked = [];
      if (oracle && seal) picked = [oracle, seal];
      else if (evos.length === 1) picked = [evos[0]];
      else picked = [evos[0], evos[evos.length - 1]];

      const stepsHtml = picked.map((e) => `
        <span class="tp-etym-mini-step" title="${escHtml(mapStage(e.stage, e.label, false))}">
          ${e.svg}
          <span class="tp-etym-mini-lbl">${escHtml(mapStage(e.stage, e.label, true))}</span>
        </span>
        <span class="tp-etym-mini-arrow">→</span>
      `).join('');

      const modernEndHtml = hasTradBridge
        ? `<span class="tp-etym-mini-step" title="Traditional (繁體)">
            <span class="tp-etym-mini-modern">${escHtml(data.traditional)}</span>
            <span class="tp-etym-mini-lbl">Trad 繁</span>
          </span>
          <span class="tp-etym-mini-arrow">→</span>
          <span class="tp-etym-mini-step" title="Simplified (简体)">
            <span class="tp-etym-mini-modern">${escHtml(data.char)}</span>
            <span class="tp-etym-mini-lbl">Simp 简</span>
          </span>`
        : `<span class="tp-etym-mini-step">
            <span class="tp-etym-mini-modern">${escHtml(dispModern)}</span>
            <span class="tp-etym-mini-lbl">Now</span>
          </span>`;

      chainHtml = `
        <span class="tp-etym-mini-chain">
          ${stepsHtml}
          ${modernEndHtml}
        </span>`;
    }

    const comps = Array.isArray(data.components) ? data.components.filter((c) => c && c.char) : [];
    let blocksHtml = '';
    if (comps.length > 0) {
      const parts = comps.map((c) => {
        const gloss = c.gloss ? `(${escHtml(c.gloss)})` : '';
        return `<span class="tp-etym-blk-chip">${escHtml(displayFn(c.char))}${gloss}</span>`;
      }).join('<span>+</span>');
      blocksHtml = `<span class="tp-etym-blocks"><span>${escHtml(dispModern)} =</span>${parts}</span>`;
    }

    const hintHtml = data.hint ? `<div class="tp-etym-kids-hint">${escHtml(data.hint)}</div>` : '';

    containerEl.innerHTML = `
      <div class="tp-etym-kids">
        ${(chainHtml || blocksHtml) ? `<div class="tp-etym-kids-top">${chainHtml}${blocksHtml}</div>` : ''}
        ${hintHtml}
      </div>`;
    return true;
  }

  /**
   * Adult Deep Renderer (for /dialogues/, /classics/, /stories/, /kids/ #wordModal)
   */
  async function renderAdultPanel(containerEl, wordOrChar, opts = {}) {
    if (!containerEl) return false;
    injectStyles();
    const seq = (Number(containerEl.dataset.etymSeq) || 0) + 1;
    containerEl.dataset.etymSeq = String(seq);

    const uniqueChars = Array.from(new Set(Array.from(String(wordOrChar || '')).filter((c) => HAS_ZH.test(c))));
    if (uniqueChars.length === 0) {
      containerEl.style.display = 'none';
      containerEl.innerHTML = '';
      return false;
    }

    const results = await Promise.all(uniqueChars.map(async (c) => ({ ch: c, data: await fetchCharData(c) })));
    if (String(seq) !== containerEl.dataset.etymSeq) return false;

    const valid = results.filter((r) => r.data);
    if (valid.length === 0) {
      containerEl.style.display = 'none';
      containerEl.innerHTML = '';
      return false;
    }

    const displayFn = typeof opts.displayCharFn === 'function' ? opts.displayCharFn : formatDisplayChar;
    const onSelectChar = typeof opts.onSelectChar === 'function' ? opts.onSelectChar : null;
    let activeIdx = 0;

    const draw = () => {
      const curr = valid[activeIdx] || valid[0];
      const d = curr.data;
      const dispModern = displayFn(curr.ch);
      const hasTradBridge = Boolean(d.traditional && d.char && d.traditional !== d.char);

      const metaPills = [];
      if (d.structure) metaPills.push(`<span class="tp-etym-pill">${escHtml(mapStructure(d.structure))}</span>`);
      if (d.type) metaPills.push(`<span class="tp-etym-pill">${escHtml(mapType(d.type))}</span>`);

      const tabsHtml = valid.length > 1
        ? `<div class="tp-etym-char-tabs">${valid.map((v, i) =>
            `<button type="button" class="tp-etym-char-tab${i === activeIdx ? ' active' : ''}" data-etym-tab="${i}">${escHtml(displayFn(v.ch))}</button>`
          ).join('')}</div>`
        : '';

      const evos = Array.isArray(d.evolution) ? d.evolution.filter((e) => e && e.svg) : [];
      let evoHtml = '';
      if (evos.length > 0) {
        const items = evos.map((e) => `
          <div class="tp-etym-evo-card">
            <div class="tp-etym-evo-svg">${e.svg}</div>
            <div class="tp-etym-evo-lbl">${escHtml(mapStage(e.stage, e.label, false))}</div>
          </div>
          <span class="tp-etym-evo-arrow">→</span>
        `).join('');
        const modernCardsHtml = hasTradBridge
          ? `<div class="tp-etym-evo-card">
              <div class="tp-etym-evo-svg"><span class="tp-etym-evo-modern">${escHtml(d.traditional)}</span></div>
              <div class="tp-etym-evo-lbl">Traditional (繁)</div>
            </div>
            <span class="tp-etym-evo-arrow">→</span>
            <div class="tp-etym-evo-card">
              <div class="tp-etym-evo-svg"><span class="tp-etym-evo-modern">${escHtml(d.char)}</span></div>
              <div class="tp-etym-evo-lbl">Simplified (简)</div>
            </div>`
          : `<div class="tp-etym-evo-card">
              <div class="tp-etym-evo-svg"><span class="tp-etym-evo-modern">${escHtml(dispModern)}</span></div>
              <div class="tp-etym-evo-lbl">Modern (现代)</div>
            </div>`;
        evoHtml = `
          <div class="tp-etym-evo-row">
            ${items}
            ${modernCardsHtml}
          </div>`;
      }

      const hintHtml = d.hint ? `<div class="tp-etym-hint">${escHtml(d.hint)}</div>` : '';

      const comps = Array.isArray(d.components) ? d.components.filter((c) => c && c.char) : [];
      const compsHtml = comps.length > 0
        ? `<div class="tp-etym-sub-row">
            <span class="tp-etym-sub-lbl">Components (部件):</span>
            ${comps.map((c) => {
              const role = mapRole(c.role);
              const gloss = c.gloss ? `<span>${escHtml(c.gloss)}</span>` : '';
              return `<button type="button" class="tp-etym-comp-btn role-${role.cls}" data-etym-jump="${escHtml(displayFn(c.char))}" title="Click to explore ${escHtml(displayFn(c.char))}">
                <span class="tp-etym-comp-ch">${escHtml(displayFn(c.char))}</span>
                ${gloss}
                <span class="tp-etym-role-tag">${escHtml(role.label)}</span>
              </button>`;
            }).join('')}
          </div>`
        : '';

      const fam = Array.isArray(d.family) ? d.family.filter((f) => f && HAS_ZH.test(f)) : [];
      const famHtml = fam.length > 0
        ? `<div class="tp-etym-sub-row">
            <span class="tp-etym-sub-lbl">Character Family (字族亲戚):</span>
            ${fam.slice(0, 12).map((f) => {
              const df = displayFn(f);
              return `<button type="button" class="tp-etym-fam-btn" data-etym-jump="${escHtml(df)}" title="Jump to ${escHtml(df)}">${escHtml(df)}</button>`;
            }).join('')}
          </div>`
        : '';

      containerEl.innerHTML = `
        <div class="tp-etym-panel">
          <div class="tp-etym-hdr">
            <span class="tp-etym-title">🏛️ Etymology (字源)</span>
            <span class="tp-etym-meta-pills">${metaPills.join('')}</span>
          </div>
          ${tabsHtml}
          ${evoHtml}
          ${hintHtml}
          ${compsHtml}
          ${famHtml}
        </div>`;
      containerEl.style.display = 'block';
    };

    draw();

    // Bind delegated clicks once per render
    containerEl.onclick = (ev) => {
      const tabBtn = ev.target.closest('[data-etym-tab]');
      if (tabBtn) {
        activeIdx = Number(tabBtn.dataset.etymTab) || 0;
        draw();
        return;
      }
      const jumpBtn = ev.target.closest('[data-etym-jump]');
      if (jumpBtn) {
        const targetCh = jumpBtn.dataset.etymJump;
        if (!targetCh) return;
        if (onSelectChar) {
          onSelectChar(targetCh);
        } else {
          renderAdultPanel(containerEl, targetCh, opts);
        }
      }
    };

    return true;
  }

  global.TreesEtymology = {
    BASE_URL,
    fetchCharData,
    ensureIndex,
    mapStage,
    mapStructure,
    mapType,
    mapRole,
    renderKidsCompact,
    renderAdultPanel
  };
})(window);
