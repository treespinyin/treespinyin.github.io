(() => {
  'use strict';

  const KIDS_CATALOG_URL = '../data/catalog.json';
  const LEXICON_URL = '../../data/mnemonics.json';
  const HAS_ZH = /[\u4e00-\u9fff]/;

  const state = {
    mode: 'topic', // 'topic' | 'custom'
    catalog: null,
    topicCache: new Map(),
    activeTopicId: null,
    activeTopicCards: [],
    selectedCardIds: new Set(), // card ids selected in topic mode
    lexiconMap: new Map(), // single/multi hanzi -> { english, pinyin, trees_pinyin, easy, strict }
    lexiconItems: [], // full list for compound-word fallback lookup
    strokeDataCache: new Map(), // char -> { strokes: [...] }
    scriptMode: 'trad', // 'trad' | 'simp'
    paperSize: 'letter', // 'letter' | 'a4'
    gridType: 'mi', // 'mi' | 'tian'
    rowsPerChar: 1,
    shade: 'medium', // 'light' | 'medium' | 'dark'
    showTp: true,
    showPy: true,
    showEn: true,
    showStrokes: true,
    showMnemonic: true,
    dedupe: true,
    dockChar: null,
    renderSeq: 0
  };

  const $ = (id) => document.getElementById(id);
  const elPrintBtn = $('printBtn');
  const elTabTopicBtn = $('tabTopicBtn');
  const elTabCustomBtn = $('tabCustomBtn');
  const elModeTopicBox = $('modeTopicBox');
  const elModeCustomBox = $('modeCustomBox');
  const elTopicSelect = $('topicSelect');
  const elSelectAllBtn = $('selectAllBtn');
  const elClearAllBtn = $('clearAllBtn');
  const elWordChipsPool = $('wordChipsPool');
  const elCustomInput = $('customCharsInput');
  const elChkDedupe = $('chkDedupe');
  const elClearCustomBtn = $('clearCustomBtn');
  const elSheetTitleInput = $('sheetTitleInput');
  const elChkStudentMeta = $('chkStudentMeta');
  const elPaperSizeSelect = $('paperSizeSelect');
  const elGridTypeSelect = $('gridTypeSelect');
  const elScriptSelect = $('scriptSelect');
  const elRowsPerCharSelect = $('rowsPerCharSelect');
  const elShadeSelect = $('shadeSelect');
  const elChkShowTp = $('chkShowTp');
  const elChkShowPy = $('chkShowPy');
  const elChkShowEn = $('chkShowEn');
  const elChkShowStrokes = $('chkShowStrokes');
  const elChkShowMnemonic = $('chkShowMnemonic');
  const elPreviewCount = $('previewCount');
  const elWorksheetSheet = $('worksheetSheet');
  const elSheetTitleDisplay = $('sheetTitleDisplay');
  const elSheetStudentMeta = $('sheetStudentMeta');
  const elSheetRows = $('sheetRows');
  const elDynamicPageSize = $('dynamicPageSize');
  const elWsTrickDock = $('wsTrickDock');
  const elWsDockSpeakBtn = $('wsDockSpeakBtn');
  const elWsDockCh = $('wsDockCh');
  const elWsDockTp = $('wsDockTp');
  const elWsDockPy = $('wsDockPy');
  const elWsDockEn = $('wsDockEn');
  const elWsDockMnemonic = $('wsDockMnemonic');
  const elWsDockShapeRow = $('wsDockShapeRow');
  const elWsDockShape = $('wsDockShape');
  const elWsDockCloseBtn = $('wsDockCloseBtn');

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toSimp(s) {
    return (window.TreesTextUtils && typeof window.TreesTextUtils.toSimplified === 'function')
      ? window.TreesTextUtils.toSimplified(s)
      : String(s || '');
  }

  function toTrad(s) {
    return (window.TreesTextUtils && typeof window.TreesTextUtils.toTraditional === 'function')
      ? window.TreesTextUtils.toTraditional(s)
      : String(s || '');
  }

  function convertScript(s) {
    return state.scriptMode === 'trad' ? toTrad(s) : toSimp(s);
  }

  function compileSingleChar(ch) {
    let pyNum = '';
    try {
      if (window.pinyinPro && typeof window.pinyinPro.pinyin === 'function') {
        const arr = window.pinyinPro.pinyin(ch, { toneType: 'num', type: 'array', v: true });
        if (Array.isArray(arr) && arr[0]) pyNum = String(arr[0]).trim();
      }
    } catch {}
    const tp = (pyNum && window.TreesCompiler && typeof window.TreesCompiler.compile === 'function')
      ? (window.TreesCompiler.compile(pyNum) || pyNum)
      : pyNum;
    const py = (pyNum && window.TreesTextUtils && typeof window.TreesTextUtils.toStandardToneMarks === 'function')
      ? (window.TreesTextUtils.toStandardToneMarks(pyNum) || pyNum)
      : pyNum;
    return { tp, py };
  }

  function buildGridSvg(type) {
    const diag = type === 'mi'
      ? '<line x1="0" y1="0" x2="100" y2="100" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="3 3"/><line x1="100" y1="0" x2="0" y2="100" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="3 3"/>'
      : '';
    return `<svg class="grid-bg-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <line x1="50" y1="0" x2="50" y2="100" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="3 3"/>
      <line x1="0" y1="50" x2="100" y2="50" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="3 3"/>
      ${diag}
    </svg>`;
  }

  // Direct fetch of standard stroke vector JSON from jsDelivr (with @latest + unpkg backup + Simplified fallback)
  const STROKE_CDN_BASES = [
    'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/',
    'https://cdn.jsdelivr.net/npm/hanzi-writer-data@latest/',
    'https://unpkg.com/hanzi-writer-data@2.0/'
  ];

  async function fetchStrokeJsonForChar(c) {
    const encoded = encodeURIComponent(c);
    for (const base of STROKE_CDN_BASES) {
      try {
        const res = await fetch(`${base}${encoded}.json`);
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.strokes) && data.strokes.length > 0) return data;
        }
      } catch (err) {
        console.warn(`[Worksheet] Stroke fetch failed for ${c} from ${base}:`, err);
      }
    }
    return null;
  }

  async function loadCharStrokeData(ch) {
    if (state.strokeDataCache.has(ch)) return state.strokeDataCache.get(ch);
    let data = await fetchStrokeJsonForChar(ch);
    if (!data) {
      const simp = toSimp(ch);
      if (simp && simp !== ch) data = await fetchStrokeJsonForChar(simp);
    }
    if (data) state.strokeDataCache.set(ch, data);
    return data;
  }

  function renderStrokeStepSvgs(strokeData) {
    if (!strokeData || !Array.isArray(strokeData.strokes) || strokeData.strokes.length === 0) {
      return '';
    }
    const strokes = strokeData.strokes;
    const parts = [];
    for (let step = 0; step < strokes.length; step++) {
      let pathsHtml = '';
      for (let j = 0; j <= step; j++) {
        const fill = j === step ? '#dc2626' : '#94a3b8';
        pathsHtml += `<path d="${strokes[j]}" fill="${fill}"></path>`;
      }
      // MakeMeAHanzi coordinate system: 1024x1024, y-flipped around baseline 900
      parts.push(`
        <span class="stroke-step-box" title="Stroke ${step + 1} of ${strokes.length}">
          <svg viewBox="0 0 1024 1024" aria-hidden="true">
            <g transform="scale(1, -1) translate(0, -900)">${pathsHtml}</g>
          </svg>
        </span>`);
    }
    return parts.join('');
  }

  function formatMnemonicHtml(rawHtml) {
    if (!rawHtml) return '';
    let html = String(rawHtml);
    if (html.includes('tp-silent') || html.includes('tp-olips')) return html;
    const parts = html.split(/(<[^>]+>)/g);
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].startsWith('<')) continue;
      parts[i] = parts[i]
        .replace(/\(O-lips\)/gi, '<span class="tp-olips">(O-lips)</span>')
        .replace(/\(([^()]+)\)/g, (m, inner) => {
          if (/^O-lips$/i.test(inner)) return m;
          return `<span class="tp-silent">(${inner})</span>`;
        });
    }
    return parts.join('');
  }

  function lookupMnemonicForChar(ch) {
    const simp = toSimp(ch);
    const trad = toTrad(ch);
    const direct = state.lexiconMap.get(ch) || state.lexiconMap.get(simp) || state.lexiconMap.get(trad);
    if (direct && ((direct.easy && direct.easy.html) || (direct.strict && direct.strict.html))) {
      return {
        html: formatMnemonicHtml((direct.easy && direct.easy.html) || (direct.strict && direct.strict.html)),
        word: convertScript(direct.hanzi || ch),
        english: direct.english || '',
        isCompound: false
      };
    }
    // Fallback: find a short 2-char compound word containing this character in our 6,734 lexicon
    let fallback = null;
    for (const it of state.lexiconItems) {
      if (!it || !it.hanzi) continue;
      const hz = it.hanzi.trim();
      const hzSimp = toSimp(hz);
      if (hz.includes(ch) || hzSimp.includes(simp)) {
        const rawHtml = (it.easy && it.easy.html) || (it.strict && it.strict.html);
        if (!rawHtml) continue;
        if (!fallback || hz.length < fallback.hanzi.length) {
          fallback = it;
          if (hz.length <= 2) break;
        }
      }
    }
    if (fallback) {
      return {
        html: formatMnemonicHtml((fallback.easy && fallback.easy.html) || (fallback.strict && fallback.strict.html)),
        word: convertScript(fallback.hanzi),
        english: fallback.english || '',
        isCompound: true
      };
    }
    return null;
  }

  function buildShapeHint(ch, strokeData) {
    const strokesCount = (strokeData && Array.isArray(strokeData.strokes)) ? strokeData.strokes.length : 0;
    const radCount = (strokeData && Array.isArray(strokeData.radStrokes)) ? strokeData.radStrokes.length : 0;
    if (strokesCount > 0 && radCount > 0) {
      return `共 ${strokesCount} 画（部首 ${radCount} 画）· 字形拆解故事即将上线`;
    }
    if (strokesCount > 0) {
      return `共 ${strokesCount} 画 · 字形拆解故事即将上线`;
    }
    return `字形拆解故事即将上线（预留位置）`;
  }

  function speakCharMandarin(ch) {
    if (!ch) return;
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(ch);
        u.lang = 'zh-TW';
        u.rate = 0.88;
        const voices = window.speechSynthesis.getVoices() || [];
        const tw = voices.find((v) => /zh[-_]TW/i.test(v.lang)) || voices.find((v) => /zh/i.test(v.lang));
        if (tw) u.voice = tw;
        window.speechSynthesis.speak(u);
      }
    } catch {}
  }

  async function openWsTrickDock(ch, enHint = '') {
    if (!elWsTrickDock || !ch) return;
    state.dockChar = ch;
    const comp = compileSingleChar(ch);
    const enText = lookupEnglishForChar(ch, enHint);
    const mn = lookupMnemonicForChar(ch);
    const strokeData = state.strokeDataCache.get(ch) || await loadCharStrokeData(ch);

    elWsDockCh.textContent = ch;
    elWsDockTp.textContent = comp.tp || '';
    elWsDockPy.textContent = comp.py || '';
    elWsDockEn.textContent = enText || '';
    elWsDockEn.style.display = enText ? 'inline-block' : 'none';

    if (mn && mn.html) {
      elWsDockMnemonic.innerHTML = mn.isCompound
        ? `<span style="color:#475569;font-size:12px;margin-right:4px;">[${escHtml(mn.word)} · ${escHtml(mn.english.split('/')[0].trim())}]</span>${mn.html}`
        : mn.html;
    } else {
      elWsDockMnemonic.textContent = comp.tp
        ? `Sound it out with Trees Pinyin™: ${comp.tp}`
        : 'Sound mnemonic coming soon.';
    }
    if (elWsDockShapeRow) elWsDockShapeRow.style.display = 'none';
    elWsDockShape.innerHTML = '';
    elWsTrickDock.classList.add('open');

    if (window.TreesEtymology && typeof window.TreesEtymology.renderKidsCompact === 'function') {
      const ok = await window.TreesEtymology.renderKidsCompact(elWsDockShape, ch, { displayChar: ch });
      if (state.dockChar === ch && elWsDockShapeRow) {
        elWsDockShapeRow.style.display = ok ? 'flex' : 'none';
      }
    }
  }

  function closeWsTrickDock() {
    if (elWsTrickDock) elWsTrickDock.classList.remove('open');
    state.dockChar = null;
  }

  // Collect ordered list of { ch, enHint } items to render
  function getActiveCharList() {
    const items = [];
    const seen = new Set();

    const pushChar = (rawCh, enHint = '') => {
      if (!HAS_ZH.test(rawCh)) return;
      const ch = convertScript(rawCh);
      if (state.dedupe && seen.has(ch)) return;
      seen.add(ch);
      items.push({ ch, enHint });
    };

    if (state.mode === 'topic') {
      for (const card of state.activeTopicCards) {
        if (!state.selectedCardIds.has(card.id)) continue;
        const chars = Array.from(String(card.zh || '')).filter((c) => HAS_ZH.test(c));
        for (const c of chars) {
          // If it's a 1-char word, pass card's English directly; otherwise check lexicon for single char & show word context
          const hint = chars.length === 1 ? card.en : `${card.en} (${convertScript(card.zh)})`;
          pushChar(c, hint);
        }
      }
    } else {
      const raw = String(elCustomInput.value || '');
      for (const c of Array.from(raw)) {
        if (HAS_ZH.test(c)) pushChar(c, '');
      }
    }
    return items;
  }

  function lookupEnglishForChar(ch, fallbackHint) {
    const hit = state.lexiconMap.get(ch) || state.lexiconMap.get(toSimp(ch)) || state.lexiconMap.get(toTrad(ch));
    if (hit && hit.english) {
      const shortEn = hit.english.split('/')[0].trim();
      return fallbackHint && fallbackHint.includes('(') ? `${shortEn} · ${fallbackHint}` : shortEn;
    }
    return fallbackHint || '';
  }

  function buildTraceRowsHtml(ch) {
    const gridSvg = buildGridSvg(state.gridType);
    const shadeClass = `trace-${state.shade}`;
    const rows = [];

    // Row 1: Box 1 solid example + Boxes 2..6 light tracing + Boxes 7..8 blank practice
    let row1 = '';
    for (let i = 0; i < 8; i++) {
      let charHtml = '';
      let extraCls = '';
      if (i === 0) {
        extraCls = ' example-cell';
        charHtml = `<span class="trace-char solid">${escHtml(ch)}</span>`;
      } else if (i >= 1 && i <= 5) {
        charHtml = `<span class="trace-char ${shadeClass}">${escHtml(ch)}</span>`;
      }
      const clickAttr = i === 0 ? ` data-trick-ch="${escHtml(ch)}" title="Click for Memory Trick (点击出记忆条)"` : '';
      row1 += `<div class="trace-cell${extraCls}"${clickAttr}>${gridSvg}${charHtml}</div>`;
    }
    rows.push(`<div class="trace-row">${row1}</div>`);

    // Optional Row 2: Boxes 1..3 tracing + Boxes 4..8 blank practice
    if (state.rowsPerChar >= 2) {
      let row2 = '';
      for (let i = 0; i < 8; i++) {
        const charHtml = i < 3 ? `<span class="trace-char ${shadeClass}">${escHtml(ch)}</span>` : '';
        row2 += `<div class="trace-cell">${gridSvg}${charHtml}</div>`;
      }
      rows.push(`<div class="trace-row">${row2}</div>`);
    }

    return rows.join('');
  }

  async function renderWorksheet() {
    const seq = ++state.renderSeq;
    const list = getActiveCharList();

    elSheetTitleDisplay.textContent = elSheetTitleInput.value.trim() || 'My Chinese Practice Sheet';
    elSheetStudentMeta.style.display = elChkStudentMeta.checked ? 'block' : 'none';
    elWorksheetSheet.classList.toggle('size-a4', state.paperSize === 'a4');
    elDynamicPageSize.textContent = state.paperSize === 'a4'
      ? '@page { size: A4 portrait; margin: 12mm; }'
      : '@page { size: letter portrait; margin: 0.45in; }';

    elPreviewCount.textContent = `Live Preview · ${list.length} character${list.length === 1 ? '' : 's'} · ${state.paperSize === 'a4' ? 'A4' : 'US Letter'}`;

    if (list.length === 0) {
      elSheetRows.innerHTML = `<div class="empty-sheet"><h3>No characters selected yet</h3><p>Pick words from a Kids Topic on the left, or switch to <strong>✍️ Free Input</strong> and type any Chinese characters!</p></div>`;
      return;
    }

    elSheetRows.innerHTML = list.map((item, idx) => {
      const comp = compileSingleChar(item.ch);
      const enText = state.showEn ? lookupEnglishForChar(item.ch, item.enHint) : '';
      const infoPieces = [];
      if (state.showTp && comp.tp) infoPieces.push(`<span class="cm-tp">${escHtml(comp.tp)}</span>`);
      if (state.showPy && comp.py) infoPieces.push(`<span class="cm-py">${escHtml(comp.py)}</span>`);
      if (enText) infoPieces.push(`<span class="cm-en">${escHtml(enText)}</span>`);

      let mnemonicHtml = '';
      if (state.showMnemonic) {
        const mn = lookupMnemonicForChar(item.ch);
        if (mn && mn.html) {
          const prefix = mn.isCompound ? `💡 ${escHtml(mn.word)}: ` : '💡 ';
          mnemonicHtml = `<div class="char-mnemonic-line tp-trick"><span class="mn-tag">${prefix}</span>${mn.html}</div>`;
        }
      }

      const strokeBoxHtml = state.showStrokes
        ? `<div class="stroke-strip" data-stroke-idx="${idx}" data-stroke-ch="${escHtml(item.ch)}"><span class="stroke-loading">Loading stroke order…</span></div>`
        : '';

      return `
        <section class="char-block" data-block-ch="${escHtml(item.ch)}" data-block-en="${escHtml(item.enHint || '')}">
          <div class="char-info-row">
            <div class="char-meta-left">${infoPieces.join('')}</div>
            <div class="char-meta-right">
              <button class="char-trick-trigger no-print" type="button" data-trick-ch="${escHtml(item.ch)}" data-trick-en="${escHtml(item.enHint || '')}" title="Show Memory Trick &amp; Audio">💡 记忆条</button>
              <span class="cm-strokes-count" data-stroke-cnt="${idx}"></span>
            </div>
          </div>
          ${mnemonicHtml}
          ${strokeBoxHtml}
          ${buildTraceRowsHtml(item.ch)}
        </section>`;
    }).join('');

    // Asynchronously populate Hanzi Writer stroke-by-stroke vector SVGs
    if (state.showStrokes) {
      const strips = Array.from(elSheetRows.querySelectorAll('.stroke-strip'));
      await Promise.all(strips.map(async (stripEl) => {
        const ch = stripEl.dataset.strokeCh;
        const idx = stripEl.dataset.strokeIdx;
        const data = await loadCharStrokeData(ch);
        if (seq !== state.renderSeq) return;
        const cntEl = elSheetRows.querySelector(`[data-stroke-cnt="${idx}"]`);
        if (data && data.strokes && data.strokes.length) {
          stripEl.innerHTML = renderStrokeStepSvgs(data);
          if (cntEl) cntEl.textContent = `${data.strokes.length} strokes`;
        } else {
          stripEl.remove();
        }
      }));
    }
  }

  function renderWordChipsPool() {
    elWordChipsPool.innerHTML = state.activeTopicCards.map((card) => {
      const isSel = state.selectedCardIds.has(card.id);
      return `
        <button class="pool-chip${isSel ? ' selected' : ''}" type="button" data-card-id="${escHtml(card.id)}">
          <span>${escHtml(card.emoji || '')}</span>
          <span>${escHtml(convertScript(card.zh))}</span>
          <span style="opacity:0.8;font-weight:600;">${escHtml(card.en)}</span>
        </button>`;
    }).join('');
  }

  async function selectTopic(topicId) {
    const meta = ((state.catalog && state.catalog.topics) || []).find((t) => t.id === topicId);
    if (!meta) return;
    let data = state.topicCache.get(topicId);
    if (!data) {
      const url = meta.dataUrl.startsWith('./') ? `../${meta.dataUrl.slice(2)}` : meta.dataUrl;
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) return;
      data = await r.json();
      state.topicCache.set(topicId, data);
    }
    state.activeTopicId = topicId;
    state.activeTopicCards = Array.isArray(data.cards) ? data.cards : [];
    // Default select first 4 words (clean 1-page printable worksheet right away!)
    state.selectedCardIds = new Set(state.activeTopicCards.slice(0, 4).map((c) => c.id));
    renderWordChipsPool();
    renderWorksheet();
  }

  async function loadLexicon() {
    try {
      const r = await fetch(LEXICON_URL);
      if (!r.ok) return;
      const data = await r.json();
      const items = (data && Array.isArray(data.items)) ? data.items : [];
      state.lexiconItems = items;
      for (const it of items) {
        if (!it || !it.hanzi) continue;
        const hz = it.hanzi.trim();
        const simp = toSimp(hz);
        const trad = it.hanzi_trad ? it.hanzi_trad.trim() : toTrad(hz);
        if (!state.lexiconMap.has(hz)) state.lexiconMap.set(hz, it);
        if (simp && !state.lexiconMap.has(simp)) state.lexiconMap.set(simp, it);
        if (trad && !state.lexiconMap.has(trad)) state.lexiconMap.set(trad, it);
      }
    } catch {}
  }

  // Event bindings
  elPrintBtn.addEventListener('click', () => window.print());

  elTabTopicBtn.addEventListener('click', () => {
    state.mode = 'topic';
    elTabTopicBtn.classList.add('active');
    elTabCustomBtn.classList.remove('active');
    elModeTopicBox.style.display = 'block';
    elModeCustomBox.style.display = 'none';
    renderWorksheet();
  });

  elTabCustomBtn.addEventListener('click', () => {
    state.mode = 'custom';
    elTabCustomBtn.classList.add('active');
    elTabTopicBtn.classList.remove('active');
    elModeCustomBox.style.display = 'block';
    elModeTopicBox.style.display = 'none';
    renderWorksheet();
  });

  elTopicSelect.addEventListener('change', () => selectTopic(elTopicSelect.value));

  elSelectAllBtn.addEventListener('click', () => {
    state.selectedCardIds = new Set(state.activeTopicCards.map((c) => c.id));
    renderWordChipsPool();
    renderWorksheet();
  });

  elClearAllBtn.addEventListener('click', () => {
    state.selectedCardIds.clear();
    renderWordChipsPool();
    renderWorksheet();
  });

  elWordChipsPool.addEventListener('click', (ev) => {
    const chip = ev.target.closest('.pool-chip');
    if (!chip) return;
    const id = chip.dataset.cardId;
    if (state.selectedCardIds.has(id)) state.selectedCardIds.delete(id);
    else state.selectedCardIds.add(id);
    renderWordChipsPool();
    renderWorksheet();
  });

  let customTimer = null;
  elCustomInput.addEventListener('input', () => {
    clearTimeout(customTimer);
    customTimer = setTimeout(renderWorksheet, 150);
  });
  elChkDedupe.addEventListener('change', () => {
    state.dedupe = elChkDedupe.checked;
    renderWorksheet();
  });
  elClearCustomBtn.addEventListener('click', () => {
    elCustomInput.value = '';
    renderWorksheet();
    elCustomInput.focus();
  });

  elSheetTitleInput.addEventListener('input', () => {
    elSheetTitleDisplay.textContent = elSheetTitleInput.value.trim() || 'My Chinese Practice Sheet';
  });
  elChkStudentMeta.addEventListener('change', () => {
    elSheetStudentMeta.style.display = elChkStudentMeta.checked ? 'block' : 'none';
  });

  elPaperSizeSelect.addEventListener('change', () => {
    state.paperSize = elPaperSizeSelect.value;
    renderWorksheet();
  });
  elGridTypeSelect.addEventListener('change', () => {
    state.gridType = elGridTypeSelect.value;
    renderWorksheet();
  });
  elScriptSelect.addEventListener('change', () => {
    state.scriptMode = elScriptSelect.value;
    renderWordChipsPool();
    renderWorksheet();
  });
  elRowsPerCharSelect.addEventListener('change', () => {
    state.rowsPerChar = Number(elRowsPerCharSelect.value) || 1;
    renderWorksheet();
  });
  elShadeSelect.addEventListener('change', () => {
    state.shade = elShadeSelect.value;
    renderWorksheet();
  });
  elChkShowTp.addEventListener('change', () => { state.showTp = elChkShowTp.checked; renderWorksheet(); });
  elChkShowPy.addEventListener('change', () => { state.showPy = elChkShowPy.checked; renderWorksheet(); });
  elChkShowEn.addEventListener('change', () => { state.showEn = elChkShowEn.checked; renderWorksheet(); });
  elChkShowStrokes.addEventListener('change', () => { state.showStrokes = elChkShowStrokes.checked; renderWorksheet(); });
  if (elChkShowMnemonic) {
    elChkShowMnemonic.addEventListener('change', () => { state.showMnemonic = elChkShowMnemonic.checked; renderWorksheet(); });
  }

  // Click any character's 💡 记忆条 button or solid example box to open the Memory Bar
  elSheetRows.addEventListener('click', (ev) => {
    const trigger = ev.target.closest('[data-trick-ch]');
    if (!trigger) return;
    const ch = trigger.dataset.trickCh;
    const block = trigger.closest('.char-block');
    const enHint = trigger.dataset.trickEn || (block ? block.dataset.blockEn : '') || '';
    openWsTrickDock(ch, enHint);
    speakCharMandarin(ch);
  });

  if (elWsDockSpeakBtn) {
    elWsDockSpeakBtn.addEventListener('click', () => {
      if (state.dockChar) speakCharMandarin(state.dockChar);
    });
  }
  if (elWsDockCloseBtn) {
    elWsDockCloseBtn.addEventListener('click', closeWsTrickDock);
  }
  document.addEventListener('mousedown', (ev) => {
    if (!elWsTrickDock || !elWsTrickDock.classList.contains('open')) return;
    if (ev.target && ev.target.closest && ev.target.closest('#wsTrickDock, [data-trick-ch]')) return;
    closeWsTrickDock();
  }, true);
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeWsTrickDock();
  });

  // Sync with global topbar language/script dropdown
  window.addEventListener('tp-lang-change', (ev) => {
    const lang = ev && ev.detail && ev.detail.lang;
    const nextScript = lang === 'zh-CN' ? 'simp' : 'trad';
    if (state.scriptMode !== nextScript) {
      state.scriptMode = nextScript;
      elScriptSelect.value = nextScript;
      renderWordChipsPool();
      renderWorksheet();
    }
  });

  // Boot
  async function init() {
    if (window.TreesSiteNav) {
      state.scriptMode = window.TreesSiteNav.getScriptMode();
      elScriptSelect.value = state.scriptMode;
    }

    const [catRes] = await Promise.all([
      fetch(KIDS_CATALOG_URL, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      loadLexicon()
    ]);

    if (catRes && Array.isArray(catRes.topics) && catRes.topics.length > 0) {
      state.catalog = catRes;
      elTopicSelect.innerHTML = catRes.topics.map((t) =>
        `<option value="${escHtml(t.id)}">${escHtml(t.icon || '')} ${escHtml(t.titleEn)} (${escHtml(convertScript(t.titleZh || ''))})</option>`
      ).join('');
    }

    // Support direct pre-fill from Kids Today's Plan or Custom Lists (?chars=...&title=...)
    const params = new URLSearchParams(window.location.search);
    const urlChars = (params.get('chars') || '').trim();
    const urlTitle = (params.get('title') || '').trim();
    if (urlTitle) {
      elSheetTitleInput.value = urlTitle.slice(0, 60);
    }
    if (urlChars && HAS_ZH.test(urlChars)) {
      elCustomInput.value = urlChars;
      state.mode = 'custom';
      elTabCustomBtn.classList.add('active');
      elTabTopicBtn.classList.remove('active');
      elModeCustomBox.style.display = 'block';
      elModeTopicBox.style.display = 'none';
      renderWorksheet();
      return;
    }

    if (state.catalog && state.catalog.topics && state.catalog.topics.length > 0) {
      await selectTopic(state.catalog.topics[0].id);
    } else {
      state.mode = 'custom';
      elTabCustomBtn.click();
    }
  }

  init();
})();
