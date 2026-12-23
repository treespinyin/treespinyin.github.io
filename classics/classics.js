/**
 * Trees Pinyin™ — Chinese Classics Reader
 * Supports multi-book Cloudflare R2 classics following:
 *   https://media.treespinyin.com/classics/{book_slug}/meta.json
 *   https://media.treespinyin.com/classics/{book_slug}/chapters/XX.json
 * Reuses official ../js/studio-pinyin.js (appendSingleCharCol, 3-in-1 editor, script switch)
 * and ../js/fun-hub.js (TreesFunHub.showCharBar).
 */
(function () {
  'use strict';

  const DEFAULT_CDN_BASE = 'https://media.treespinyin.com/classics';
  const DEFAULT_BOOK_SLUG = 'dao-de-jing';
  const STORAGE_EN_MODE = 'tp_classics_en_mode_v1';
  const STORAGE_PROGRESS = 'tp_classics_progress_v1';
  const STORAGE_FONT_SIZE = 'tp_classics_font_size_v1';

  const UI_STRINGS = {
    en: {
      navTranslator: '🌳 Trees Pinyin Converter',
      navStories: '📚 Storybooks',
      navClassics: '📜 Classics',
      langBtn: '中文',
      tocLabel: 'All Chapters',
      prevLabel: 'Prev',
      nextLabel: 'Next',
      playChapter: 'Read Chapter',
      stopChapter: 'Stop',
      hint: '🔊 Tap 🔊 for HD sentence audio · Tap character to speak · ✍️ Right-click to edit polyphone',
      bigBtn: '🔄 Big Screen',
      printBtn: '🖨️ Print / PDF',
      exitBig: '✕ Exit Fullscreen',
      chkEn: 'English',
      chkPy: 'Standard Pinyin (ā á ǎ à)',
      chkTrad: 'Traditional Chinese',
      chkSimp: 'Simplified Chinese',
      enModern: 'Modern EN',
      enClassic: 'Classic (Legge)',
      enDual: 'Dual EN',
      fontLabel: 'Font:',
      prevChapterFull: '← Previous Chapter',
      nextChapterFull: 'Next Chapter →',
      tocTitle: '📖 Table of Contents',
      tocSearchPlaceholder: 'Filter chapters by number, Chinese, or English...',
      loadingBook: 'Loading classic book...',
      loadingChapter: 'Loading chapter...',
      playSentenceTitle: 'Play HD sentence audio',
      stopSentenceTitle: 'Stop audio',
      tagModern: 'Modern',
      tagClassic: 'Legge',
      chapterOf: (cur, total) => `Chapter ${cur} / ${total}`,
      errorLoad: 'Unable to load this classic from Cloudflare R2. Please check your connection and try again.',
      retry: '↻ Retry'
    },
    zh: {
      navTranslator: '✨ AI 翻譯與注音',
      navStories: '📚 雙語繪本館',
      navClassics: '📜 中華經典',
      langBtn: 'EN',
      tocLabel: '全書目錄',
      prevLabel: '上一章',
      nextLabel: '下一章',
      playChapter: '整章朗讀',
      stopChapter: '停止朗讀',
      hint: '🔊 點句首 🔊 聽逐句高清朗讀 · 點單字發音 · ✍️ 右鍵或長按修改多音字',
      bigBtn: '🔄 全螢幕大字',
      printBtn: '🖨️ 列印 / PDF',
      exitBig: '✕ 退出全螢幕',
      chkEn: '英文翻譯',
      chkPy: '漢語拼音 (ā á ǎ à)',
      chkTrad: '繁體中文',
      chkSimp: '簡體中文',
      enModern: '現代英譯',
      enClassic: '經典英譯 (Legge)',
      enDual: '雙英譯',
      fontLabel: '字號：',
      prevChapterFull: '← 上一章',
      nextChapterFull: '下一章 →',
      tocTitle: '📖 全書章節目錄',
      tocSearchPlaceholder: '搜尋章節編號、中文或英文標題...',
      loadingBook: '正在載入經典目錄...',
      loadingChapter: '正在載入本章正文...',
      playSentenceTitle: '播放本句高清朗讀',
      stopSentenceTitle: '停止播放',
      tagModern: '現代譯',
      tagClassic: 'Legge',
      chapterOf: (cur, total) => `第 ${cur} / ${total} 章`,
      errorLoad: '無法從 Cloudflare R2 載入經典資料，請檢查網路連線後重試。',
      retry: '↻ 重新載入'
    }
  };

  const state = {
    catalog: {
      cdnBaseUrl: DEFAULT_CDN_BASE,
      defaultBook: DEFAULT_BOOK_SLUG,
      books: []
    },
    bookSlug: DEFAULT_BOOK_SLUG,
    chapterNum: 1,
    selectedPoemRef: '',
    lineLimit: '4',
    hasUserPicked: false,
    meta: null,
    chapterData: null,
    visibleSentences: [],
    metaCache: new Map(),
    chapterCache: new Map(),
    enMode: loadEnMode(),
    // Audio playback state
    audio: new Audio(),
    activeSentenceId: null,
    isChapterReading: false,
    chapterQueueIdx: -1
  };

  state.audio.preload = 'none';

  function loadEnMode() {
    try {
      const v = localStorage.getItem(STORAGE_EN_MODE);
      if (v === 'modern' || v === 'classic' || v === 'dual') return v;
    } catch (e) {}
    return 'modern';
  }

  function saveEnMode(mode) {
    state.enMode = mode;
    try { localStorage.setItem(STORAGE_EN_MODE, mode); } catch (e) {}
  }

  function loadSavedChapter(slug) {
    try {
      const map = JSON.parse(localStorage.getItem(STORAGE_PROGRESS) || '{}') || {};
      const ch = parseInt(map[slug], 10);
      return Number.isFinite(ch) && ch >= 1 ? ch : 1;
    } catch (e) {
      return 1;
    }
  }

  function saveChapterProgress(slug, chNum) {
    try {
      const map = JSON.parse(localStorage.getItem(STORAGE_PROGRESS) || '{}') || {};
      map[slug] = chNum;
      localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(map));
    } catch (e) {}
  }

  function getBookBaseUrl(slug) {
    const base = (state.catalog.cdnBaseUrl || DEFAULT_CDN_BASE).replace(/\/+$/, '');
    return `${base}/${encodeURIComponent(slug)}`;
  }

  function t(key) {
    const pack = UI_STRINGS[currentLang] || UI_STRINGS.en;
    return pack[key];
  }

  function pickScript(trad, simp) {
    return currentScriptMode === 'simp' ? (simp || trad || '') : (trad || simp || '');
  }

  // ==================== Audio Controller ====================
  function clearPlayingHighlights() {
    document.querySelectorAll('.sentence-block.is-playing').forEach(el => el.classList.remove('is-playing'));
    document.querySelectorAll('.sentence-audio-btn.is-playing').forEach(btn => {
      btn.classList.remove('is-playing');
      btn.textContent = '🔊';
      btn.title = t('playSentenceTitle');
    });
  }

  function updatePlayChapterButton() {
    const btn = document.getElementById('btnPlayChapter');
    const lbl = document.getElementById('uiPlayChapterLabel');
    if (!btn || !lbl) return;
    if (state.isChapterReading) {
      btn.classList.add('is-playing');
      btn.firstChild.textContent = '⏹ ';
      lbl.textContent = t('stopChapter');
    } else {
      btn.classList.remove('is-playing');
      btn.firstChild.textContent = '▶ ';
      lbl.textContent = t('playChapter');
    }
  }

  function stopAudio() {
    try {
      state.audio.pause();
      state.audio.currentTime = 0;
    } catch (e) {}
    state.activeSentenceId = null;
    state.isChapterReading = false;
    state.chapterQueueIdx = -1;
    clearPlayingHighlights();
    updatePlayChapterButton();
  }

  window.ClassicsAudio = { stop: stopAudio };

  function playSentenceByIndex(idx, continueChapter) {
    const sentences = (state.visibleSentences && state.visibleSentences.length)
      ? state.visibleSentences
      : (state.chapterData?.sentences || []);
    const sent = sentences[idx];
    if (!sent) {
      stopAudio();
      return;
    }
    if (!sent.audio_url) {
      const zhTxt = pickScript(sent.zh_trad, sent.zh_simp);
      if (zhTxt && typeof speakNativeBrowserTTS === 'function') speakNativeBrowserTTS(zhTxt);
      stopAudio();
      return;
    }

    if (typeof window.speechSynthesis !== 'undefined') {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }

    clearPlayingHighlights();
    state.activeSentenceId = sent.id;
    state.isChapterReading = Boolean(continueChapter);
    state.chapterQueueIdx = continueChapter ? idx : -1;
    updatePlayChapterButton();

    const blockEl = document.querySelector(`.sentence-block[data-sentence-id="${CSS.escape(sent.id)}"]`);
    if (blockEl) {
      blockEl.classList.add('is-playing');
      const btn = blockEl.querySelector('.sentence-audio-btn');
      if (btn) {
        btn.classList.add('is-playing');
        btn.textContent = '⏹';
        btn.title = t('stopSentenceTitle');
      }
      if (continueChapter) {
        blockEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    const speedEl = document.getElementById('audioSpeedSelect');
    const rate = speedEl ? parseFloat(speedEl.value) || 1.0 : 1.0;

    state.audio.src = sent.audio_url;
    state.audio.playbackRate = rate;
    state.audio.play().catch(() => {
      const zhTxt = pickScript(sent.zh_trad, sent.zh_simp);
      if (zhTxt && typeof speakNativeBrowserTTS === 'function') speakNativeBrowserTTS(zhTxt);
      stopAudio();
    });
  }

  state.audio.addEventListener('ended', () => {
    const sentences = (state.visibleSentences && state.visibleSentences.length)
      ? state.visibleSentences
      : (state.chapterData?.sentences || []);
    if (state.isChapterReading && sentences.length) {
      const nextIdx = state.chapterQueueIdx + 1;
      if (nextIdx < sentences.length) {
        playSentenceByIndex(nextIdx, true);
        return;
      }
    }
    stopAudio();
  });

  state.audio.addEventListener('error', () => {
    stopAudio();
  });

  // ==================== Token Rendering (Native appendSingleCharCol) ====================
  const CLAUSE_BREAK_RE = /^[，；：。！？,;:!?]$/;
  const CLOSING_PUNCT_RE = /^[」』”’）》】\])"']$/;

  function appendTokenCol(targetRow, tok) {
    if (!tok) return;
    if (tok.punct) {
      const chTrad = tok.t || tok.s || '';
      const chSimp = tok.s || tok.t || '';
      const tpPunct = String(chTrad || chSimp)
        .replace(/[，、]/g, ',').replace(/。/g, '.').replace(/！/g, '!').replace(/？/g, '?')
        .replace(/：/g, ':').replace(/；/g, ';').replace(/[（【]/g, '(').replace(/[）】]/g, ')')
        .replace(/[「」『』“”]/g, '"').replace(/[‘’]/g, "'").replace(/——/g, '—').replace(/……/g, '…');
      appendSingleCharCol(targetRow, chTrad, tpPunct, tpPunct, '');
      const col = targetRow.lastElementChild;
      if (col) {
        col.classList.add('tp-punct-col');
        col.removeAttribute('title');
        const hSpan = col.querySelector('.tp-cell-hz');
        if (hSpan) {
          hSpan.dataset.trad = chTrad;
          hSpan.dataset.simp = chSimp;
          hSpan.textContent = pickScript(chTrad, chSimp) || '\u00A0';
        }
      }
    } else {
      const chTrad = tok.t || tok.s || '';
      const chSimp = tok.s || tok.t || '';
      appendSingleCharCol(targetRow, chTrad, tok.tp || '', tok.py || '', tok.pynum || '');
      const col = targetRow.lastElementChild;
      if (col) {
        if (tok.polyphone_note) {
          col.title = `${col.title ? col.title + ' · ' : ''}📌 ${tok.polyphone_note}`;
        }
        const hSpan = col.querySelector('.tp-cell-hz');
        if (hSpan) {
          hSpan.dataset.trad = chTrad;
          hSpan.dataset.simp = chSimp;
          hSpan.textContent = pickScript(chTrad, chSimp);
        }
      }
    }
  }

  function renderTokensIntoRow(tokens, matrixRow) {
    matrixRow.innerHTML = '';
    if (!Array.isArray(tokens) || tokens.length === 0) return;

    // Split into poetic clauses at punctuation (keeping trailing closing quotes attached to the same clause)
    const clauses = [];
    let current = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok) continue;
      current.push(tok);
      const ch = tok.t || tok.s || '';
      if (tok.punct && CLAUSE_BREAK_RE.test(ch)) {
        while (i + 1 < tokens.length && tokens[i + 1] && tokens[i + 1].punct && CLOSING_PUNCT_RE.test(tokens[i + 1].t || tokens[i + 1].s || '')) {
          i++;
          current.push(tokens[i]);
        }
        clauses.push(current);
        current = [];
      }
    }
    if (current.length > 0) clauses.push(current);

    for (const clauseTokens of clauses) {
      const group = document.createElement('div');
      group.className = 'tp-clause-group';
      for (const tok of clauseTokens) {
        appendTokenCol(group, tok);
      }
      matrixRow.appendChild(group);
    }
  }

  let fitRafId = null;
  function scheduleMatrixFit() {
    if (fitRafId !== null) cancelAnimationFrame(fitRafId);
    fitRafId = requestAnimationFrame(() => {
      fitRafId = null;
      fitMatrixRowsToSingleLine();
    });
  }

  function fitMatrixRowsToSingleLine() {
    const sheet = document.getElementById('printableSheet');
    if (!sheet) return;
    const isDesktopLike = window.innerWidth >= 680;
    const minSingleLinePx = 12.5;
    const minClausePx = 12;

    const rows = Array.from(sheet.querySelectorAll('.tp-matrix-row'));
    if (rows.length === 0) return;

    // Pass 1 (batched write): reset all rows and set single-line-fit for measurement (eliminates O(N) layout thrashing on 400+ sentence chapters)
    const items = rows.map(row => {
      row.style.removeProperty('--tp-font-size');
      row.classList.remove('clause-stacked');
      row.classList.add('single-line-fit');
      const groups = Array.from(row.querySelectorAll(':scope > .tp-clause-group'));
      for (const g of groups) {
        g.style.removeProperty('--tp-font-size');
        g.style.removeProperty('flex-wrap');
      }
      return { row, parent: row.parentElement, groups };
    });

    // Pass 2 (batched read): 1 single browser layout reflow for the entire page
    const sentenceBasePx = parseFloat(getComputedStyle(sheet).getPropertyValue('--tp-base-size')) || 18;
    const measurements = items.map(item => {
      const { row, parent } = item;
      if (!parent) return null;
      const parentStyle = getComputedStyle(parent);
      const padX = (parseFloat(parentStyle.paddingLeft) || 0) + (parseFloat(parentStyle.paddingRight) || 0);
      const audioBtn = parent.querySelector(':scope > .sentence-audio-btn');
      const audioReserve = audioBtn ? (audioBtn.offsetWidth + 14) : 0;
      const availableWidth = Math.max(180, parent.clientWidth - padX - audioReserve - 8);
      const naturalWidth = row.scrollWidth;
      let basePx = sentenceBasePx;
      if (parent.classList.contains('header-token-block')) {
        const sampleTrees = row.querySelector('.tp-cell-trees');
        const sampleHz = row.querySelector('.tp-cell-hz');
        basePx = (sampleTrees && parseFloat(getComputedStyle(sampleTrees).fontSize))
          || (sampleHz ? Math.max(14, parseFloat(getComputedStyle(sampleHz).fontSize) - 4) : sentenceBasePx)
          || sentenceBasePx;
      }
      return { availableWidth, naturalWidth, basePx };
    });

    // Pass 3 (batched write): apply single-line scaling or stack clauses
    const stackedItems = [];
    items.forEach((item, i) => {
      const m = measurements[i];
      if (!m || m.naturalWidth <= m.availableWidth) return;
      if (isDesktopLike) {
        const fittedPx = m.basePx * (m.availableWidth / m.naturalWidth) * 0.985;
        if (fittedPx >= minSingleLinePx) {
          item.row.style.setProperty('--tp-font-size', `${fittedPx.toFixed(2)}px`);
          return;
        }
      }
      item.row.classList.remove('single-line-fit');
      if (item.groups.length > 1) {
        item.row.classList.add('clause-stacked');
      }
      item.groups.forEach(g => { g.style.flexWrap = 'nowrap'; });
      stackedItems.push({ item, m });
    });

    // Pass 4 (only for the small number of stacked clauses): batched read then write
    if (stackedItems.length > 0) {
      const clauseWidths = stackedItems.map(({ item }) => item.groups.map(g => g.scrollWidth));
      stackedItems.forEach(({ item, m }, idx) => {
        item.groups.forEach((g, gi) => {
          const gWidth = clauseWidths[idx][gi];
          if (gWidth > m.availableWidth) {
            const gFitted = m.basePx * (m.availableWidth / gWidth) * 0.985;
            if (gFitted >= minClausePx) {
              g.style.setProperty('--tp-font-size', `${gFitted.toFixed(2)}px`);
            } else {
              g.style.flexWrap = 'wrap';
            }
          }
        });
      });
    }
  }

  function renderHeaderTokenBlock(containerEl, enText, tokens) {
    containerEl.innerHTML = '';
    if (enText) {
      const enDiv = document.createElement('div');
      enDiv.className = 'header-en-label';
      enDiv.textContent = enText;
      containerEl.appendChild(enDiv);
    }
    if (Array.isArray(tokens) && tokens.length > 0) {
      const row = document.createElement('div');
      row.className = 'tp-matrix-row';
      renderTokensIntoRow(tokens, row);
      containerEl.appendChild(row);
    }
  }

  function getClassicTranslatorTag() {
    const note = String(state.meta?.edition_note || '');
    if (/bynner|jade mountain/i.test(note)) return 'Bynner';
    if (/legge/i.test(note)) return 'Legge';
    return currentLang === 'zh' ? '經典譯' : 'Classic';
  }

  function updateClassicEnButtonLabel() {
    const btn = document.getElementById('btnEnClassic');
    if (!btn) return;
    const tag = getClassicTranslatorTag();
    if (currentLang === 'zh') {
      btn.textContent = (tag === '經典譯') ? '經典英譯' : `經典英譯 (${tag})`;
    } else {
      btn.textContent = (tag === 'Classic') ? 'Classic EN' : `Classic (${tag})`;
    }
  }

  function formatRefLabel(refStr) {
    const s = String(refStr || '').trim();
    if (!s) return '';
    if (s.startsWith('#')) {
      const n = s.slice(1);
      return currentLang === 'zh' ? `第 ${n} 首` : `Poem #${n}`;
    }
    return `§ ${s}`;
  }

  function renderPoemJumpSelect() {
    const sel = document.getElementById('poemJumpSelect');
    if (!sel) return;
    const sentences = state.chapterData?.sentences || [];
    const poems = [];
    let lastRef = null;
    for (const sent of sentences) {
      const ref = String(sent.ref || '').trim();
      if (ref && ref !== lastRef) {
        lastRef = ref;
        const enLabel = (sent.en_modern || sent.en_classic || '').trim().slice(0, 36);
        const zhLabel = (pickScript(sent.zh_trad, sent.zh_simp) || '').trim().slice(0, 14);
        poems.push({
          ref,
          id: sent.id,
          label: enLabel ? `${enLabel}${zhLabel ? ' (' + zhLabel + ')' : ''}` : (zhLabel || ref)
        });
      }
    }
    if (poems.length < 2) {
      sel.classList.add('hidden');
      sel.innerHTML = '';
      state.selectedPoemRef = '';
      return;
    }
    sel.classList.remove('hidden');
    sel.innerHTML = '';
    poems.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.ref;
      opt.textContent = `${p.ref} ${p.label}`;
      sel.appendChild(opt);
    });
    if (!state.selectedPoemRef || !poems.some(p => p.ref === state.selectedPoemRef)) {
      state.selectedPoemRef = poems[0].ref;
    }
    sel.value = state.selectedPoemRef;
  }

  function buildEnglishHtml(enEl, sent) {
    enEl.innerHTML = '';
    const modern = (sent.en_modern || '').trim();
    const classic = (sent.en_classic || '').trim();

    if (state.enMode === 'dual') {
      if (modern) {
        const rowM = document.createElement('div');
        rowM.className = 'en-variant';
        rowM.innerHTML = `<span class="en-tag en-tag-modern">${t('tagModern')}</span><span></span>`;
        rowM.lastElementChild.textContent = modern;
        enEl.appendChild(rowM);
      }
      if (classic) {
        const rowC = document.createElement('div');
        rowC.className = 'en-variant en-classic-text';
        rowC.innerHTML = `<span class="en-tag en-tag-classic">${getClassicTranslatorTag()}</span><span></span>`;
        rowC.lastElementChild.textContent = classic;
        enEl.appendChild(rowC);
      }
    } else if (state.enMode === 'classic') {
      const rowC = document.createElement('div');
      rowC.className = 'en-variant en-classic-text';
      rowC.textContent = classic || modern;
      enEl.appendChild(rowC);
    } else {
      const rowM = document.createElement('div');
      rowM.className = 'en-variant';
      rowM.textContent = modern || classic;
      enEl.appendChild(rowM);
    }
  }

  function refreshAllSentenceEnglish() {
    if (!state.chapterData?.sentences) return;
    const sentMap = new Map(state.chapterData.sentences.map(s => [s.id, s]));
    document.querySelectorAll('#sentencesContainer .sentence-block').forEach(block => {
      const sent = sentMap.get(block.dataset.sentenceId);
      const enEl = block.querySelector('.tp-line-en');
      if (sent && enEl) {
        buildEnglishHtml(enEl, sent);
      }
    });
  }

  // ==================== Render Book & Chapter ====================
  function renderBookHeader() {
    const headerBox = document.getElementById('bookHeaderBox');
    if (!headerBox || !state.meta) return;
    headerBox.innerHTML = '';

    const titleBlock = document.createElement('div');
    titleBlock.className = 'header-token-block is-book-title';
    renderHeaderTokenBlock(titleBlock, state.meta.title_en, state.meta.title_tokens);
    headerBox.appendChild(titleBlock);

    if (state.meta.source_en || (state.meta.source_tokens && state.meta.source_tokens.length)) {
      const sourceBlock = document.createElement('div');
      sourceBlock.className = 'header-token-block is-book-source';
      renderHeaderTokenBlock(sourceBlock, state.meta.source_en, state.meta.source_tokens);
      headerBox.appendChild(sourceBlock);
    }

    const noteEl = document.getElementById('editionNote');
    if (noteEl) {
      noteEl.textContent = state.meta.edition_note || '';
    }
    updateClassicEnButtonLabel();
    scheduleMatrixFit();
  }

  function renderChapterContent() {
    const chBox = document.getElementById('chapterTitleBox');
    const listEl = document.getElementById('sentencesContainer');
    const data = state.chapterData;
    if (!data || !listEl) return;

    if (chBox) {
      chBox.classList.add('hidden');
      chBox.style.display = 'none';
    }

    listEl.innerHTML = '';

    // 道德經／論語顯示「書名 · 作者 · 章節」標頭；唐詩直接從詩名與作者行開始顯示
    const curBook = (state.catalog.books || []).find(b => b.slug === state.bookSlug) || state.meta || {};
    const bookEn = curBook.title_en || '';
    const authorEn = curBook.author_en || '';
    const bookZh = pickScript(curBook.title_trad, curBook.title_simp) || '';
    const authorZh = pickScript(curBook.author_trad, curBook.author_simp) || '';
    const isTang = state.bookSlug === 'tang-shi-300';
    const chMeta = getChapterMeta(state.chapterNum) || {};
    const chTitleEn = (data.title_en || chMeta.title_en || '').trim();
    const chTitleZh = pickScript(chMeta.title_trad, chMeta.title_simp) || '';

    if (!isTang) {
      const topicHeader = document.createElement('div');
      topicHeader.className = 'sentence-block';
      topicHeader.style.cssText = 'border-bottom:2px solid #d9e4dc; padding-bottom:10px; margin-bottom:14px;';
      const enLine = `${bookEn}${authorEn ? ' · ' + authorEn : ''}${chTitleEn ? ' · ' + chTitleEn : ''}`;
      const zhLine = `${bookZh}${authorZh ? ' · ' + authorZh : ''}${chTitleZh ? ' · ' + chTitleZh : ''}`;
      const enHeadDiv = document.createElement('div');
      enHeadDiv.className = 'tp-line-en';
      enHeadDiv.style.cssText = 'font-weight:800; color:#1b5e20;';
      enHeadDiv.textContent = enLine;
      topicHeader.appendChild(enHeadDiv);
      const headRow = document.createElement('div');
      headRow.className = 'tp-matrix-row';
      if (typeof buildCharColumnsIntoRow === 'function') {
        buildCharColumnsIntoRow(zhLine, headRow);
      } else {
        headRow.textContent = zhLine;
      }
      topicHeader.appendChild(headRow);
      listEl.appendChild(topicHeader);
    }

    const allSentences = Array.isArray(data.sentences) ? data.sentences : [];
    let filtered = state.selectedPoemRef
      ? allSentences.filter(s => String(s.ref || '').trim() === state.selectedPoemRef)
      : allSentences;
    if (!filtered.length) filtered = allSentences;

    let sentences = filtered;
    if (state.lineLimit === '2' || state.lineLimit === '4') {
      const lim = parseInt(state.lineLimit, 10);
      const firstIsHeading = filtered[0] && String(filtered[0].ref || '').startsWith('#') && /·/.test(filtered[0].zh_trad || filtered[0].zh_simp || '');
      sentences = firstIsHeading ? filtered.slice(0, lim + 1) : filtered.slice(0, lim);
    }
    state.visibleSentences = sentences;
    let lastPassageRef = null;

    sentences.forEach((sent, idx) => {
      const refStr = String(sent.ref || '').trim();
      const isNewRef = Boolean(refStr && refStr !== lastPassageRef);
      if (isNewRef) {
        lastPassageRef = refStr;
      }

      const isPoemHeading = isNewRef && refStr.startsWith('#') && /·/.test(sent.zh_trad || sent.zh_simp || '');

      const block = document.createElement('div');
      block.className = 'sentence-block' + (isPoemHeading ? ' is-poem-heading' : '');
      block.dataset.sentenceId = sent.id || `sent-${idx}`;
      block.dataset.zh = pickScript(sent.zh_trad, sent.zh_simp);
      block.dataset.zhTrad = sent.zh_trad || '';
      block.dataset.zhSimp = sent.zh_simp || '';

      // 1. English line
      const enDiv = document.createElement('div');
      enDiv.className = 'tp-line-en';
      buildEnglishHtml(enDiv, sent);
      block.appendChild(enDiv);

      // 2. Main row: sentence-start audio button + 3-row token matrix
      const mainRow = document.createElement('div');
      mainRow.className = 'sentence-main-row';

      if (sent.audio_url) {
        const audioBtn = document.createElement('button');
        audioBtn.type = 'button';
        audioBtn.className = 'sentence-audio-btn no-print';
        audioBtn.textContent = '🔊';
        audioBtn.title = t('playSentenceTitle');
        audioBtn.setAttribute('aria-label', t('playSentenceTitle'));
        audioBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (state.activeSentenceId === sent.id && !state.audio.paused) {
            stopAudio();
          } else {
            playSentenceByIndex(idx, false);
          }
        });
        mainRow.appendChild(audioBtn);
      }

      const matrixRow = document.createElement('div');
      matrixRow.className = 'tp-matrix-row';
      renderTokensIntoRow(sent.tokens, matrixRow);
      mainRow.appendChild(matrixRow);

      block.appendChild(mainRow);
      listEl.appendChild(block);
    });

    renderPoemJumpSelect();
    updateChapterControls();
    updateDocumentTitle();
    scheduleMatrixFit();
  }

  function updateDocumentTitle() {
    if (!state.meta) return;
    const bookTitle = pickScript(state.meta.title_trad, state.meta.title_simp);
    const chMeta = getChapterMeta(state.chapterNum);
    const chTitle = chMeta ? pickScript(chMeta.title_trad, chMeta.title_simp) : '';
    document.title = `Trees Pinyin™ — ${bookTitle}${chTitle ? ' · ' + chTitle : ''}`;
  }

  function getChapterMeta(chNum) {
    const list = state.meta?.chapters || [];
    return list.find(c => Number(c.chapter) === Number(chNum)) || null;
  }

  function renderBookSelect() {
    const sel = document.getElementById('bookSelect');
    const pillsRow = document.getElementById('bookPillsRow');
    if (sel) sel.innerHTML = '';
    if (pillsRow) pillsRow.innerHTML = '';

    const books = (state.catalog.books || []).slice();
    const hasCurrent = books.some(b => b.slug === state.bookSlug);

    // Support direct ?book=<slug> deep link even before added to catalog.json
    if (!hasCurrent && state.meta) {
      books.push({
        slug: state.bookSlug,
        title_trad: state.meta.title_trad,
        title_simp: state.meta.title_simp,
        title_en: state.meta.title_en,
        chapters_count: (state.meta.chapters || []).length
      });
    }

    books.forEach(b => {
      const zhName = pickScript(b.title_trad, b.title_simp);
      const label = b.title_en ? `${b.title_en} (${zhName})` : zhName;
      if (sel) {
        const opt = document.createElement('option');
        opt.value = b.slug;
        opt.textContent = label;
        sel.appendChild(opt);
      }
      if (pillsRow && books.length > 1) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.role = 'tab';
        pill.className = 'book-pill' + (b.slug === state.bookSlug ? ' active' : '');
        pill.setAttribute('aria-selected', b.slug === state.bookSlug ? 'true' : 'false');
        const mainSpan = document.createElement('span');
        mainSpan.textContent = `📜 ${label}`;
        pill.appendChild(mainSpan);
        if (b.chapters_count) {
          const metaSpan = document.createElement('span');
          metaSpan.className = 'book-pill-meta';
          metaSpan.textContent = `(${b.chapters_count})`;
          pill.appendChild(metaSpan);
        }
        pill.addEventListener('click', () => {
          if (b.slug !== state.bookSlug) {
            loadBook(b.slug, null);
          }
        });
        pillsRow.appendChild(pill);
      }
    });

    if (sel) sel.value = state.bookSlug;
  }

  function renderChapterSelect() {
    const sel = document.getElementById('chapterSelect');
    if (!sel || !state.meta) return;
    sel.innerHTML = '';

    (state.meta.chapters || []).forEach(ch => {
      const opt = document.createElement('option');
      opt.value = String(ch.chapter);
      const zhTitle = pickScript(ch.title_trad, ch.title_simp);
      const cleanEn = ch.title_en ? ch.title_en.replace(/^(?:Chapter|Book)\s+\d+\s*[·\-:]\s*/i, '') : '';
      opt.textContent = cleanEn
        ? `Ch. ${ch.chapter} · ${cleanEn}${zhTitle ? ' (' + zhTitle + ')' : ''}`
        : `Ch. ${ch.chapter} · ${zhTitle}`;
      sel.appendChild(opt);
    });
    sel.value = String(state.chapterNum);
  }

  function renderTocGrid(filterText = '') {
    const grid = document.getElementById('tocGrid');
    if (!grid || !state.meta) return;
    const q = filterText.trim().toLowerCase();
    grid.innerHTML = '';

    (state.meta.chapters || []).forEach(ch => {
      const zhTitle = pickScript(ch.title_trad, ch.title_simp);
      const enTitle = ch.title_en || '';
      if (q) {
        const hay = `${ch.chapter} ${ch.title_trad || ''} ${ch.title_simp || ''} ${enTitle}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item' + (Number(ch.chapter) === Number(state.chapterNum) ? ' active' : '');
      btn.innerHTML = `<span class="toc-item-zh"></span><span class="toc-item-en"></span>`;
      btn.querySelector('.toc-item-zh').textContent = zhTitle;
      btn.querySelector('.toc-item-en').textContent = enTitle;
      btn.addEventListener('click', () => {
        closeTocModal();
        loadChapter(ch.chapter, true);
      });
      grid.appendChild(btn);
    });
  }

  function updateChapterControls() {
    const chapters = state.meta?.chapters || [];
    const total = chapters.length;
    const idx = chapters.findIndex(c => Number(c.chapter) === Number(state.chapterNum));
    const hasPrev = idx > 0;
    const hasNext = idx >= 0 && idx < total - 1;

    const sel = document.getElementById('chapterSelect');
    if (sel) sel.value = String(state.chapterNum);

    const prevBtns = [document.getElementById('btnPrevChapter'), document.getElementById('btnBottomPrev')];
    const nextBtns = [document.getElementById('btnNextChapter'), document.getElementById('btnBottomNext')];
    prevBtns.forEach(b => { if (b) b.disabled = !hasPrev; });
    nextBtns.forEach(b => { if (b) b.disabled = !hasNext; });

    const pagerCenter = document.getElementById('pagerCenter');
    if (pagerCenter && total > 0) {
      pagerCenter.textContent = t('chapterOf')(state.chapterNum, total);
    }
  }

  function syncUrlState() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('book', state.bookSlug);
      url.searchParams.set('ch', String(state.chapterNum));
      window.history.replaceState(null, '', url.toString());
    } catch (e) {}
  }

  // ==================== Data Fetching (Cloudflare R2) ====================
  async function fetchJson(url) {
    // Use ETag conditional revalidation (no-cache) so updated R2 classics appear immediately while returning 304 when unchanged
    const res = await fetch(url, { mode: 'cors', cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.json();
  }

  function showStatus(msg, isError, retryFn) {
    const listEl = document.getElementById('sentencesContainer');
    if (!listEl) return;
    listEl.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'status-box' + (isError ? ' is-error' : '');
    const p = document.createElement('div');
    p.textContent = msg;
    box.appendChild(p);
    if (isError && typeof retryFn === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-soft-sm';
      btn.textContent = t('retry');
      btn.addEventListener('click', retryFn);
      box.appendChild(btn);
    }
    listEl.appendChild(box);
  }

  async function loadCatalog() {
    try {
      const data = await fetchJson('./catalog.json');
      if (data && Array.isArray(data.books)) {
        state.catalog = {
          cdnBaseUrl: data.cdnBaseUrl || DEFAULT_CDN_BASE,
          defaultBook: data.defaultBook || DEFAULT_BOOK_SLUG,
          books: data.books
        };
      }
    } catch (e) {
      // Fallback when opened locally without catalog fetch
      state.catalog.books = [
        {
          slug: DEFAULT_BOOK_SLUG,
          title_trad: '道德經',
          title_simp: '道德经',
          title_en: 'Tao Te Ching',
          chapters_count: 81
        },
        {
          slug: 'analects',
          title_trad: '論語',
          title_simp: '论语',
          title_en: 'The Analects',
          chapters_count: 20
        },
        {
          slug: 'tang-shi-300',
          title_trad: '唐詩三百首',
          title_simp: '唐诗三百首',
          title_en: 'Three Hundred Tang Poems',
          chapters_count: 8
        }
      ];
    }
  }

  async function loadBook(bookSlug, requestedChapter) {
    stopAudio();
    const poemSel = document.getElementById('poemJumpSelect');
    if (poemSel) poemSel.classList.add('hidden');
    state.bookSlug = bookSlug || state.catalog.defaultBook || DEFAULT_BOOK_SLUG;
    showStatus(t('loadingBook'), false);

    try {
      let meta = state.metaCache.get(state.bookSlug);
      if (!meta) {
        const metaUrl = `${getBookBaseUrl(state.bookSlug)}/meta.json`;
        meta = await fetchJson(metaUrl);
        state.metaCache.set(state.bookSlug, meta);
      }
      state.meta = meta;

      const chapters = meta.chapters || [];
      let targetCh = parseInt(requestedChapter, 10);
      if (!Number.isFinite(targetCh) || !chapters.some(c => Number(c.chapter) === targetCh)) {
        const saved = loadSavedChapter(state.bookSlug);
        targetCh = chapters.some(c => Number(c.chapter) === saved)
          ? saved
          : (chapters[0] ? Number(chapters[0].chapter) : 1);
      }

      renderBookSelect();
      renderBookHeader();
      renderChapterSelect();
      if (state.hasUserPicked || requestedChapter) {
        await loadChapter(targetCh, false);
      } else {
        const chSel = document.getElementById('chapterSelect');
        if (chSel) {
          const ph = document.createElement('option');
          ph.value = '';
          ph.textContent = currentLang === 'zh' ? '📖 請選擇章節 / 卷次...' : '📖 Choose Chapter / Volume...';
          chSel.insertBefore(ph, chSel.firstChild);
          chSel.value = '';
        }
        const chBox = document.getElementById('chapterTitleBox');
        if (chBox) chBox.classList.add('hidden');
        const listEl = document.getElementById('sentencesContainer');
        if (listEl) {
          listEl.innerHTML = `<div style="text-align:center; padding:36px 16px; color:#526358; font-size:15px;">📖 ${currentLang === 'zh' ? '請在上方選擇經典、章節或詩作開始閱讀與朗讀。' : 'Choose a book, chapter, or poem above to start reading.'}</div>`;
        }
      }
    } catch (err) {
      console.error('[Classics] Failed to load book meta:', err);
      showStatus(t('errorLoad'), true, () => loadBook(state.bookSlug, requestedChapter));
    }
  }

  async function loadChapter(chNum, shouldScrollTop) {
    stopAudio();
    const num = Number(chNum);
    state.chapterNum = num;
    saveChapterProgress(state.bookSlug, num);
    syncUrlState();
    updateChapterControls();

    const chMeta = getChapterMeta(num);
    const relPath = (chMeta && chMeta.json_path)
      ? chMeta.json_path.replace(/^\/+/, '')
      : `chapters/${String(num).padStart(2, '0')}.json`;
    const cacheKey = `${state.bookSlug}:${relPath}`;

    if (!state.chapterCache.has(cacheKey)) {
      showStatus(t('loadingChapter'), false);
    }

    try {
      let data = state.chapterCache.get(cacheKey);
      if (!data) {
        const url = `${getBookBaseUrl(state.bookSlug)}/${relPath}`;
        data = await fetchJson(url);
        state.chapterCache.set(cacheKey, data);
      }
      state.chapterData = data;
      state.selectedPoemRef = '';
      renderPoemJumpSelect();
      renderChapterContent();
      if (shouldScrollTop) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      console.error('[Classics] Failed to load chapter:', err);
      showStatus(t('errorLoad'), true, () => loadChapter(num, shouldScrollTop));
    }
  }

  // ==================== Native Component Hooks (Script Switch & 3-in-1 Editor) ====================
  function syncProofreadScriptTokens() {
    document.querySelectorAll('.tp-cell-hz[data-trad][data-simp]').forEach(el => {
      el.textContent = currentScriptMode === 'simp' ? el.dataset.simp : el.dataset.trad;
    });
    document.querySelectorAll('#sentencesContainer .sentence-block').forEach(block => {
      block.dataset.zh = pickScript(block.dataset.zhTrad, block.dataset.zhSimp);
    });
    renderBookSelect();
    renderChapterSelect();
    renderPoemJumpSelect();
    updateDocumentTitle();
    const tocModal = document.getElementById('tocModal');
    if (tocModal && tocModal.classList.contains('open')) {
      const searchIn = document.getElementById('tocSearchInput');
      renderTocGrid(searchIn ? searchIn.value : '');
    }
  }

  // Wrap native switchScriptMode from ../js/studio-pinyin.js so exact proofread tok.t / tok.s are preserved
  const nativeSwitchScriptMode = window.switchScriptMode;
  window.switchScriptMode = function (mode) {
    if (typeof nativeSwitchScriptMode === 'function') {
      nativeSwitchScriptMode(mode);
    }
    syncProofreadScriptTokens();
  };

  // Wrap native saveThreeInOneEdit so user-edited characters keep their edited form across script switches
  const nativeSaveThreeInOneEdit = window.saveThreeInOneEdit;
  window.saveThreeInOneEdit = function () {
    const editedCol = activeEditCol;
    if (typeof nativeSaveThreeInOneEdit === 'function') {
      nativeSaveThreeInOneEdit();
    }
    if (editedCol) {
      const zhEl = editedCol.querySelector('.tp-cell-hz');
      if (zhEl && zhEl.dataset.raw) {
        delete zhEl.dataset.trad;
        delete zhEl.dataset.simp;
      }
    }
  };

  // ==================== UI Language & Controls ====================
  function applyUiLanguage() {
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('uiNavTranslator', t('navTranslator'));
    setText('uiNavStories', t('navStories'));
    setText('uiNavClassics', t('navClassics'));
    setText('uiLangBtn', t('langBtn'));
    setText('uiTocLabel', t('tocLabel'));
    setText('uiPrevLabel', t('prevLabel'));
    setText('uiNextLabel', t('nextLabel'));
    setText('uiHint', t('hint'));
    setText('uiBigBtn', t('bigBtn'));
    setText('uiPrintBtn', t('printBtn'));
    setText('uiExitBig', t('exitBig'));
    setText('uiChkEn', t('chkEn'));
    setText('uiChkPy', t('chkPy'));
    setText('uiChkTrad', t('chkTrad'));
    setText('uiChkSimp', t('chkSimp'));
    setText('btnEnModern', t('enModern'));
    updateClassicEnButtonLabel();
    setText('btnEnDual', t('enDual'));
    setText('uiFontLabel', t('fontLabel'));
    setText('btnBottomPrev', t('prevChapterFull'));
    setText('btnBottomNext', t('nextChapterFull'));
    setText('tocModalTitle', t('tocTitle'));

    const tocSearch = document.getElementById('tocSearchInput');
    if (tocSearch) tocSearch.placeholder = t('tocSearchPlaceholder');

    document.querySelectorAll('.passage-ref-badge[data-raw-ref]').forEach(badge => {
      badge.textContent = formatRefLabel(badge.dataset.rawRef);
    });
    renderPoemJumpSelect();
    updatePlayChapterButton();
    updateChapterControls();
    refreshAllSentenceEnglish();
  }

  function applyEnModeButtons() {
    document.querySelectorAll('.en-mode-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.enMode === state.enMode);
    });
  }

  function applyFontSize(px) {
    const clamped = Math.max(14, Math.min(30, Number(px) || 18));
    const sheet = document.getElementById('printableSheet');
    const range = document.getElementById('fontSizeRange');
    const valEl = document.getElementById('fontSizeVal');
    if (sheet) {
      sheet.style.setProperty('--tp-base-size', `${clamped}px`);
      sheet.style.setProperty('--tp-font-size', `${clamped}px`);
    }
    if (range) range.value = String(clamped);
    if (valEl) valEl.textContent = `${clamped}px`;
    try { localStorage.setItem(STORAGE_FONT_SIZE, String(clamped)); } catch (e) {}
    scheduleMatrixFit();
  }

  function openTocModal() {
    const modal = document.getElementById('tocModal');
    const search = document.getElementById('tocSearchInput');
    if (search) search.value = '';
    renderTocGrid('');
    if (modal) modal.classList.add('open');
    if (search) setTimeout(() => search.focus(), 40);
  }

  function closeTocModal() {
    const modal = document.getElementById('tocModal');
    if (modal) modal.classList.remove('open');
  }

  function stepChapter(delta) {
    const chapters = state.meta?.chapters || [];
    const idx = chapters.findIndex(c => Number(c.chapter) === Number(state.chapterNum));
    const next = chapters[idx + delta];
    if (next) loadChapter(next.chapter, true);
  }

  function bindEvents() {
    // Book & Chapter navigation
    document.getElementById('bookSelect')?.addEventListener('change', (e) => {
      state.hasUserPicked = true;
      loadBook(e.target.value, 1);
    });
    document.getElementById('chapterSelect')?.addEventListener('change', (e) => {
      if (!e.target.value) return;
      state.hasUserPicked = true;
      loadChapter(e.target.value, true);
    });
    document.getElementById('poemJumpSelect')?.addEventListener('change', (e) => {
      state.selectedPoemRef = e.target.value || '';
      renderChapterContent();
    });
    document.getElementById('classicsLenSelect')?.addEventListener('change', (e) => {
      state.lineLimit = e.target.value || '4';
      if (state.chapterData) renderChapterContent();
    });
    document.getElementById('btnPrevChapter')?.addEventListener('click', () => stepChapter(-1));
    document.getElementById('btnNextChapter')?.addEventListener('click', () => stepChapter(1));
    document.getElementById('btnBottomPrev')?.addEventListener('click', () => stepChapter(-1));
    document.getElementById('btnBottomNext')?.addEventListener('click', () => stepChapter(1));

    // TOC modal
    document.getElementById('btnOpenToc')?.addEventListener('click', openTocModal);
    document.getElementById('btnCloseToc')?.addEventListener('click', closeTocModal);
    document.getElementById('tocModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'tocModal') closeTocModal();
    });
    document.getElementById('tocSearchInput')?.addEventListener('input', (e) => {
      renderTocGrid(e.target.value);
    });

    // Audio controls
    document.getElementById('btnPlayChapter')?.addEventListener('click', () => {
      if (state.isChapterReading) {
        stopAudio();
      } else {
        playSentenceByIndex(0, true);
      }
    });
    document.getElementById('audioSpeedSelect')?.addEventListener('change', (e) => {
      const rate = parseFloat(e.target.value) || 1.0;
      state.audio.playbackRate = rate;
    });

    // 4-row visibility checkboxes
    const sheet = document.getElementById('printableSheet');
    document.getElementById('chkRowEn')?.addEventListener('change', (e) => {
      sheet?.classList.toggle('hide-en', !e.target.checked);
    });
    document.getElementById('chkRowTrees')?.addEventListener('change', (e) => {
      sheet?.classList.toggle('hide-trees', !e.target.checked);
      scheduleMatrixFit();
    });
    document.getElementById('chkRowPy')?.addEventListener('change', (e) => {
      sheet?.classList.toggle('hide-py', !e.target.checked);
      scheduleMatrixFit();
    });

    // Traditional / Simplified checkboxes (native switchScriptMode)
    const chkTrad = document.getElementById('chkTrad');
    const chkSimp = document.getElementById('chkSimp');
    if (chkTrad && chkSimp) {
      chkTrad.checked = currentScriptMode === 'trad';
      chkSimp.checked = currentScriptMode === 'simp';
      chkTrad.addEventListener('change', () => {
        window.switchScriptMode('trad');
        scheduleMatrixFit();
      });
      chkSimp.addEventListener('change', () => {
        window.switchScriptMode('simp');
        scheduleMatrixFit();
      });
    }

    // English translation style toggle (Modern / Classic / Dual)
    document.querySelectorAll('.en-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.enMode;
        if (!mode) return;
        saveEnMode(mode);
        if (window.TreesFunHub && typeof window.TreesFunHub.init === 'function') {
      window.TreesFunHub.init();
    }
    applyEnModeButtons();
        refreshAllSentenceEnglish();
      });
    });

    // Font size slider
    document.getElementById('fontSizeRange')?.addEventListener('input', (e) => {
      applyFontSize(e.target.value);
    });

    // Big Screen & Print
    document.getElementById('uiBigBtn')?.addEventListener('click', () => {
      document.body.classList.add('big-mode');
      scheduleMatrixFit();
    });
    document.getElementById('uiExitBig')?.addEventListener('click', () => {
      document.body.classList.remove('big-mode');
      scheduleMatrixFit();
    });
    document.getElementById('uiPrintBtn')?.addEventListener('click', () => {
      window.print();
    });

    window.addEventListener('resize', scheduleMatrixFit);

    // UI Language toggle
    document.getElementById('uiLangBtn')?.addEventListener('click', () => {
      currentLang = currentLang === 'en' ? 'zh' : 'en';
      try { localStorage.setItem('tp_classics_ui_lang', currentLang); } catch (e) {}
      applyUiLanguage();
    });

    // Native 3-in-1 Character & Polyphone Editor Modal bindings (matching studio-core.js)
    const editModal = document.getElementById('editCharModal');
    if (editModal) {
      editModal.addEventListener('click', (e) => {
        if (e.target === editModal) editModal.style.display = 'none';
      });
      document.getElementById('editZhInput')?.addEventListener('input', () => onEditZhOrNumChange('zh'));
      document.getElementById('editStdInput')?.addEventListener('input', () => onEditZhOrNumChange('std'));
      document.getElementById('btnSaveThreeInOneEdit')?.addEventListener('click', () => window.saveThreeInOneEdit());
      document.getElementById('btnCancelThreeInOneEdit')?.addEventListener('click', () => {
        editModal.style.display = 'none';
      });
    }

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeTocModal();
        const em = document.getElementById('editCharModal');
        if (em && em.style.display !== 'none') em.style.display = 'none';
        if (document.body.classList.contains('big-mode')) {
          document.body.classList.remove('big-mode');
          scheduleMatrixFit();
        }
        return;
      }
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowLeft') stepChapter(-1);
      else if (e.key === 'ArrowRight') stepChapter(1);
    });
  }

  async function init() {
    try {
      const savedFont = localStorage.getItem(STORAGE_FONT_SIZE);
      if (savedFont) applyFontSize(savedFont);
    } catch (e) {}

    if (window.TreesFunHub && typeof window.TreesFunHub.init === 'function') {
      window.TreesFunHub.init();
    }
    applyEnModeButtons();
    applyUiLanguage();
    bindEvents();

    await loadCatalog();

    const params = new URLSearchParams(window.location.search);
    const reqBook = params.get('book') || state.catalog.defaultBook || DEFAULT_BOOK_SLUG;
    const reqCh = params.get('ch');
    await loadBook(reqBook, reqCh);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
