/**
 * Trees Pinyin 首頁核心體驗 (js/trees-home.js)
 * - 100% 本地即時渲染 Trees Pinyin（pinyin-pro + TreesCompiler），不依賴任何 API
 * - 邊打字邊出結果；英文釋義為「可選附加」，背景補上，失敗則靜默隱藏
 * - 「借力」使用者自己的 ChatGPT / Gemini：複製提示詞 → 貼回答案 → 秒出拼讀（中文 ||| English 格式零網路）
 * - 「More tools」收納 AI / 翻譯 / API Key / 上傳，避免弱項搶走首屏
 */
(function () {
  'use strict';

  const HAS_ZH = /[\u4e00-\u9fff]/;
  const TONE_MARKS = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i;
  const LIVE_MAX_CHARS = 1500;
  const RENDER_CHUNK = 15;
  const EN_CHUNK = 10;

  let liveTimer = null;
  let enTimer = null;
  let renderSeq = 0;

  const T = {
    en: {
      heroTitle: 'Read Chinese like English.',
      heroSub: 'Type or paste any Chinese or English — English auto-translates to Chinese, giving you 4 lines (English · Trees Pinyin · Pinyin · 漢字). Click any character to speak & remember.',
      treesBtn: '🌳 Show Trees Pinyin',
      moreBtn: '🧰 More tools',
      moreBtnOpen: '🧰 Hide tools',
      askAiBtn: '📋 Ask ChatGPT / Gemini',
      keyBtn: '🔑 Unlock AI & Photo',
      keyBtnUnlocked: '🔑 AI & Photo Unlocked ✅',
      docTitleLocked: '📄 Choose a File (PDF / Word / TXT / SRT)',
      docSubLocked: 'Instant local text extraction · Or drag & drop anywhere · For photos, use phone Live Text / Google Lens + paste (or unlock Photo Scan with your free AI Key)',
      docTitleUnlocked: '📄 Choose a File or Photo (PDF / Word / TXT / Photo ⚡)',
      docSubUnlocked: 'Instant local text extraction + direct fast Photo Scan unlocked with your AI Key',
      voiceLabel: '🎤 Voice input (beta, works best for native speakers):',
      photoTip: '📷 <b>Photo or sign?</b> Use your phone’s built-in <b>Live Text</b> (iPhone) or <b>Google Lens</b> (Android) to copy the text, then paste it above — faster and more accurate than uploading.',
      demoNote: '✨ Example — type or paste any Chinese or English above, then click any character to hear and remember it.',
      askTitle: '📋 Ask your own AI, then paste the answer here',
      askStep1: '<b>Step 1.</b> Copy this prompt into ChatGPT or Gemini (free):',
      askStep2: '<b>Step 2.</b> Paste the AI’s answer into the box above — Trees Pinyin + English appear instantly, no waiting.',
      askChatGPT: 'Copy & open ChatGPT',
      askGemini: 'Copy & open Gemini',
      askCopy: 'Copy prompt only',
      askCopied: '✅ Prompt copied! Paste it in your AI, then paste the answer back here.',
      askClose: 'Close',
      defaultQ: 'Teach me 6 useful everyday Mandarin phrases for a beginner.',
      enOnlyHint: 'English text detected — translating to Chinese…'
    },
    zh: {
      heroTitle: '像讀英文一樣讀中文。',
      heroSub: '輸入或貼上任意中文或英文——英文會自動翻譯成中文並注音，即時呈現四行對照（英文 · Trees Pinyin · 漢語拼音 · 漢字），點擊單字即可發音與記憶。',
      treesBtn: '🌳 顯示 Trees Pinyin',
      moreBtn: '🧰 更多工具',
      moreBtnOpen: '🧰 收起工具',
      askAiBtn: '📋 問 ChatGPT / Gemini',
      keyBtn: '🔑 解鎖 AI 與識圖',
      keyBtnUnlocked: '🔑 已解鎖 AI 與識圖 ✅',
      docTitleLocked: '📄 選擇文件（PDF / Word / TXT / SRT）',
      docSubLocked: '本地秒級解析文字 · 支援拖曳檔案 · 圖片建議用手機原況文字 / Google Lens 複製貼上（或填入免費 AI 金鑰解鎖極速拍照識圖）',
      docTitleUnlocked: '📄 選擇文件或圖片（PDF / Word / TXT / 拍照識圖 ⚡）',
      docSubUnlocked: '本地秒級解析 + 已透過您的 AI 金鑰解鎖直連極速拍照識圖',
      voiceLabel: '🎤 語音輸入（beta，母語者效果最佳）：',
      photoTip: '📷 <b>圖片或招牌？</b>用手機內建的「<b>原況文字</b>」(iPhone) 或 <b>Google Lens</b> (Android) 複製文字，再貼到上方——比上傳圖片更快更準。',
      demoNote: '✨ 範例——在上方輸入或貼上任意中文或英文，點擊單字即可發音與記憶。',
      askTitle: '📋 用您自己的 AI 提問，再把回答貼回來',
      askStep1: '<b>第 1 步：</b>把這段提示詞複製到 ChatGPT 或 Gemini（免費）：',
      askStep2: '<b>第 2 步：</b>把 AI 的回答貼到上方輸入框——Trees Pinyin 與英文即時出現，無需等待。',
      askChatGPT: '複製並打開 ChatGPT',
      askGemini: '複製並打開 Gemini',
      askCopy: '僅複製提示詞',
      askCopied: '✅ 已複製！貼到您的 AI，再把回答貼回這裡。',
      askClose: '關閉',
      defaultQ: 'Teach me 6 useful everyday Mandarin phrases for a beginner.',
      enOnlyHint: '偵測到英文——正在翻譯成中文…'
    }
  };

  const DEMO_PAIRS = [
    { zh: '你好！', en: 'Hello!' },
    { zh: '谢谢你。', en: 'Thank you.' },
    { zh: '我想学中文。', en: 'I want to learn Chinese.' }
  ];

  function lang() {
    try { return (typeof currentLang !== 'undefined' && currentLang === 'zh') ? 'zh' : 'en'; } catch (e) { return 'en'; }
  }
  function t(key) { return (T[lang()] && T[lang()][key]) || T.en[key] || ''; }
  function $(id) { return document.getElementById(id); }
  function nextFrame() { return new Promise(r => requestAnimationFrame(() => r())); }

  function cancelOtherRenders() {
    // 讓進行中的 AI / 翻譯渲染自動作廢，避免與本地結果互相覆蓋
    try { if (typeof activeRequestSeq !== 'undefined') activeRequestSeq++; } catch (e) {}
    return ++renderSeq;
  }

  function splitLines(raw) {
    if (window.TreesTextUtils && typeof window.TreesTextUtils.splitSentences === 'function') {
      return window.TreesTextUtils.splitSentences(raw, 120);
    }
    return raw.replace(/\r\n/g, '\n').split(/\n+|(?<=[。！？!?])/).map(l => l.trim()).filter(Boolean);
  }

  function cleanAiLine(line) {
    return line
      .replace(/```[a-z]*/gi, '')
      .replace(/^\s*(?:[-*•>#]+|\d+[.)、])\s*/, '')
      .replace(/\*\*/g, '')
      .trim();
  }

  /** 將輸入解析為 [{zh, en}]：支援 AI 的「中文 ||| English」格式（英文鎖定、零網路） */
  function parseInput(raw) {
    const out = [];
    const rawLines = raw.replace(/\r\n/g, '\n').split('\n');
    for (let line of rawLines) {
      line = cleanAiLine(line);
      if (!line) continue;
      if (line.includes('|||')) {
        let pair = null;
        if (typeof parseBilingualPairLine === 'function') {
          try { pair = parseBilingualPairLine(line); } catch (e) { pair = null; }
        }
        if (!pair) {
          const [a, b] = line.split('|||');
          const zhPart = HAS_ZH.test(a) ? a : b;
          const enPart = HAS_ZH.test(a) ? b : a;
          pair = { zh: (zhPart || '').trim(), en: (enPart || '').trim() };
        }
        if (pair && HAS_ZH.test(pair.zh || '')) out.push({ zh: pair.zh.trim(), en: (pair.en || '').trim(), locked: true });
        continue;
      }
      if (!HAS_ZH.test(line)) continue; // 中文輸入中混雜的純英文說明行略過
      // AI 回答常見「你好 (nǐ hǎo) - Hello」：去掉帶聲調的拼音括號
      if (TONE_MARKS.test(line) && typeof cleanChineseLineKeepAllHanzi === 'function') {
        const cleaned = cleanChineseLineKeepAllHanzi(line);
        if (cleaned) line = cleaned;
      }
      for (const s of splitLines(line)) {
        if (HAS_ZH.test(s)) out.push({ zh: s, en: '', locked: false });
      }
    }
    return out;
  }

  function resetSheet() {
    const prevImg = $('previewImg');
    if (prevImg) prevImg.style.display = 'none';
    const replyBox = $('aiReplyBox');
    if (replyBox) { replyBox.onclick = null; replyBox.style.cursor = ''; replyBox.style.display = 'none'; }
    const limitBox = $('apiLimitBox');
    if (limitBox) limitBox.style.display = 'none';
    const container = $('sentencesContainer');
    if (container) container.innerHTML = '';
    return container;
  }

  /** 純本地建立一行：英文先鎖定為佔位，避免 appendSentenceProgressive 逐行發請求 */
  function appendLocalBlock(item) {
    if (typeof appendSentenceProgressive !== 'function') return null;
    const block = appendSentenceProgressive(item.zh, item.locked && item.en ? item.en : '\u2026');
    if (block && !(item.locked && item.en)) {
      block.dataset.en = '';
      block.dataset.enPending = '1';
      const enDiv = block.querySelector('.tp-line-en');
      if (enDiv) enDiv.classList.add('tp-en-pending');
    }
    return block;
  }

  async function fillEnglish(blocks, seq) {
    const pending = blocks.filter(b => b && b.dataset.enPending === '1');
    if (pending.length === 0 || typeof translateBatchFast !== 'function') {
      pending.forEach(hideEn);
      return;
    }
    for (let i = 0; i < pending.length; i += EN_CHUNK) {
      if (seq !== renderSeq) return;
      const slice = pending.slice(i, i + EN_CHUNK);
      const zhList = slice.map(b => b.dataset.zh || '');
      let res = [];
      try {
        // 英文釋義只是附加項：6 秒內拿不到就靜默隱藏，絕不卡住「…」
        res = await Promise.race([
          translateBatchFast(zhList, 'zh', 'en', true),
          new Promise(r => setTimeout(() => r([]), 6000))
        ]);
      } catch (e) { res = []; }
      if (seq !== renderSeq) return;
      slice.forEach((b, k) => {
        const en = (res[k] || '').trim();
        const enDiv = b.querySelector('.tp-line-en');
        if (en && en !== zhList[k] && !HAS_ZH.test(en) && enDiv) {
          enDiv.textContent = en;
          enDiv.classList.remove('tp-en-pending');
          enDiv.style.display = '';
          b.dataset.en = en;
          delete b.dataset.enPending;
        } else {
          hideEn(b);
        }
      });
    }
  }

  function hideEn(b) {
    const enDiv = b.querySelector('.tp-line-en');
    if (enDiv) { enDiv.textContent = ''; enDiv.style.display = 'none'; enDiv.classList.remove('tp-en-pending'); }
    delete b.dataset.enPending;
  }

  /**
   * 核心：本地即時渲染 Trees Pinyin
   * @param {string} raw
   * @param {{englishDelay?: number, fromButton?: boolean}} opts
   */
  async function renderTrees(raw, opts = {}) {
    raw = (raw || '').trim();
    if (!raw) return false;

    // 純英文輸入 → 交給翻譯流程（英翻中後再注音）
    if (!HAS_ZH.test(raw)) {
      if (opts.fromButton && typeof runDirectTranslate === 'function') {
        const replyBox = $('aiReplyBox');
        if (replyBox) { replyBox.style.display = 'block'; replyBox.textContent = t('enOnlyHint'); }
        runDirectTranslate(raw);
        return true;
      }
      return false;
    }

    const items = parseInput(raw);
    if (items.length === 0) return false;

    const seq = cancelOtherRenders();
    clearTimeout(enTimer);
    const container = resetSheet();
    if (!container) return false;

    let zhForLayout = items.map(i => i.zh);
    try {
      const isPoem = typeof isClassicalPoemLines === 'function' && isClassicalPoemLines(zhForLayout);
      if (typeof applyAutoPoemLayout === 'function') applyAutoPoemLayout(!!isPoem);
    } catch (e) {}

    const blocks = [];
    for (let i = 0; i < items.length; i += RENDER_CHUNK) {
      if (seq !== renderSeq) return false;
      items.slice(i, i + RENDER_CHUNK).forEach(it => blocks.push(appendLocalBlock(it)));
      if (i + RENDER_CHUNK < items.length) await nextFrame();
    }

    const delay = typeof opts.englishDelay === 'number' ? opts.englishDelay : 0;
    enTimer = setTimeout(() => { fillEnglish(blocks, seq); }, delay);
    return true;
  }

  function renderDemo() {
    const container = $('sentencesContainer');
    const input = $('userInput');
    if (!container || container.children.length > 0 || (input && input.value.trim())) return;
    if (typeof appendSentenceProgressive !== 'function') return;
    DEMO_PAIRS.forEach(p => appendSentenceProgressive(p.zh, p.en));
    const replyBox = $('aiReplyBox');
    if (replyBox) {
      replyBox.style.display = 'block';
      replyBox.classList.add('tp-demo-note');
      replyBox.textContent = t('demoNote');
    }
  }

  // ---------------- Ask your own AI ----------------
  function buildPrompt() {
    const q = ($('userInput')?.value || '').trim() || t('defaultQ');
    return [
      'You are a friendly Mandarin tutor for English speakers.',
      `Request: ${q}`,
      '',
      'Answer in simple Simplified Chinese. Put ONE short sentence per line, in exactly this format:',
      '中文句子 ||| English translation',
      'No pinyin, no numbering, no markdown, no extra explanation.'
    ].join('\n');
  }

  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch (e) {}
    try {
      const ta = $('askAiPromptText');
      if (ta) { ta.removeAttribute('readonly'); ta.select(); document.execCommand('copy'); ta.setAttribute('readonly', ''); return true; }
    } catch (e) {}
    return false;
  }

  function openAskModal() {
    const modal = $('askAiModal');
    const ta = $('askAiPromptText');
    if (ta) ta.value = buildPrompt();
    const st = $('askAiStatus');
    if (st) st.textContent = '';
    if (modal) modal.style.display = 'flex';
  }

  async function askCopyAndOpen(target) {
    const prompt = $('askAiPromptText')?.value || buildPrompt();
    const ok = await copyText(prompt);
    const st = $('askAiStatus');
    if (st) st.textContent = ok ? t('askCopied') : '';
    if (target === 'chatgpt') window.open('https://chatgpt.com/?q=' + encodeURIComponent(prompt), '_blank', 'noopener');
    if (target === 'gemini') window.open('https://gemini.google.com/app', '_blank', 'noopener');
    const input = $('userInput');
    if (input && target) { input.value = ''; input.focus(); }
  }

  function hasSavedUserKey() {
    if (typeof backupKey === 'string' && backupKey.trim()) return true;
    try {
      return !!(localStorage.getItem('tp_v22_backup_key') || localStorage.getItem('tp_test_gemini_key'));
    } catch (e) {
      return false;
    }
  }

  function syncByokUi() {
    const unlocked = hasSavedUserKey();
    const aiBtn = $('uiAIBtn');
    if (aiBtn) aiBtn.style.display = unlocked ? 'inline-flex' : 'none';

    const keyBtn = $('uiMoreKeyBtn');
    if (keyBtn) {
      keyBtn.textContent = unlocked ? t('keyBtnUnlocked') : t('keyBtn');
      keyBtn.style.borderColor = unlocked ? '#2e7d32' : '';
      keyBtn.style.color = unlocked ? '#1b5e20' : '';
      keyBtn.style.background = unlocked ? '#e8f5e9' : '';
    }

    const fileInput = $('unifiedFileInput');
    if (fileInput) {
      fileInput.accept = unlocked
        ? '.txt,.md,.csv,.json,.html,.rtf,.srt,.vtt,.pdf,.docx,.doc,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain'
        : '.txt,.md,.csv,.json,.html,.rtf,.srt,.vtt,.pdf,.docx,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain';
    }

    const docTitle = $('uiOptDocTitle');
    const docSub = $('uiOptDocSub');
    if (docTitle) docTitle.textContent = unlocked ? t('docTitleUnlocked') : t('docTitleLocked');
    if (docSub) docSub.textContent = unlocked ? t('docSubUnlocked') : t('docSubLocked');
  }
  window.TreesHomeSyncByok = syncByokUi;

  // ---------------- i18n ----------------
  function applyTexts() {
    const set = (id, key, html) => { const el = $(id); if (el) el[html ? 'innerHTML' : 'textContent'] = t(key); };
    set('uiHeroTitle', 'heroTitle');
    set('uiHeroSub', 'heroSub');
    set('uiTreesBtn', 'treesBtn');
    set('uiAskAiBtn', 'askAiBtn');
    syncByokUi();
    set('uiVoiceLabel', 'voiceLabel');
    set('uiPhotoTip', 'photoTip', true);
    set('uiAskTitle', 'askTitle');
    set('uiAskStep1', 'askStep1', true);
    set('uiAskStep2', 'askStep2', true);
    set('btnAskChatGPT', 'askChatGPT');
    set('btnAskGemini', 'askGemini');
    set('btnAskCopy', 'askCopy');
    set('btnAskClose', 'askClose');
    const panel = $('smartDropPanel');
    const open = panel && panel.classList.contains('show-more');
    const moreBtn = $('uiMoreBtn');
    if (moreBtn) moreBtn.textContent = open ? t('moreBtnOpen') : t('moreBtn');
    const replyBox = $('aiReplyBox');
    if (replyBox && replyBox.classList.contains('tp-demo-note') && replyBox.style.display !== 'none') {
      replyBox.textContent = t('demoNote');
    }
  }

  function toggleMore(force) {
    const panel = $('smartDropPanel');
    const more = $('moreToolsPanel');
    if (!panel || !more) return;
    const open = typeof force === 'boolean' ? force : !panel.classList.contains('show-more');
    panel.classList.toggle('show-more', open);
    more.classList.toggle('hidden', !open);
    applyTexts();
  }

  function onInput(e) {
    const val = (e.target.value || '').trim();
    clearTimeout(liveTimer);
    if (!val || val.length > LIVE_MAX_CHARS) return;
    if (HAS_ZH.test(val)) {
      liveTimer = setTimeout(() => renderTrees(val, { englishDelay: 120 }), 180);
    } else if (/[a-zA-Z]{2,}/.test(val)) {
      liveTimer = setTimeout(() => renderTrees(val, { fromButton: true }), 650);
    }
  }

  function runFromInput() {
    clearTimeout(liveTimer);
    const raw = ($('userInput')?.value || '').trim();
    if (!raw) { $('userInput')?.focus(); return; }
    if (typeof checkAndRemindProfanity === 'function' && checkAndRemindProfanity(raw)) return;
    renderTrees(raw, { fromButton: true });
  }

  /** 首屏範例膠囊：用與主渲染器相同的引擎即時算出 Trees Pinyin（保證一致） */
  function initExampleChips() {
    document.querySelectorAll('.hero-chip[data-example]').forEach(chip => {
      const word = chip.dataset.example;
      const b = chip.querySelector('b');
      if (b && typeof buildCharColumnsIntoRow === 'function') {
        try {
          const tmp = document.createElement('div');
          buildCharColumnsIntoRow(word, tmp);
          const trees = Array.from(tmp.querySelectorAll('.tp-cell-trees')).map(s => s.textContent.trim()).filter(Boolean).join(' ');
          if (trees) b.textContent = trees;
        } catch (e) {}
      }
      chip.addEventListener('click', () => {
        const input = $('userInput');
        if (input) input.value = word;
        if (typeof updateInputCharCounter === 'function') updateInputCharCounter();
        renderTrees(word, { fromButton: true });
        if (typeof speakSingleOrSentence === 'function') {
          try { speakSingleOrSentence(word); } catch (e) {}
        }
      });
    });
  }

  /** 語音輸入對初學者辨識不準：從首屏輸入框移到「More tools」（保留原事件綁定） */
  function moveVoiceToMoreTools() {
    const row = $('moreVoiceRow');
    if (!row) return;
    ['micBtn', 'voiceLangBtn'].forEach(id => { const el = $(id); if (el) row.appendChild(el); });
  }

  function init() {
    const on = (id, evt, fn) => { const el = $(id); if (el) el.addEventListener(evt, fn); };
    moveVoiceToMoreTools();
    initExampleChips();
    document.querySelectorAll('.contrast-pill[data-contrast-zh]').forEach(btn => {
      btn.addEventListener('click', () => {
        const zh = btn.getAttribute('data-contrast-zh') || '';
        if (zh && typeof speakSingleOrSentence === 'function') {
          try { speakSingleOrSentence(zh); } catch (e) {}
        }
      });
    });
    on('uiTreesBtn', 'click', runFromInput);
    on('uiMoreBtn', 'click', () => toggleMore());

    const dispSel = $('displayMenuSelect');
    if (dispSel) {
      dispSel.addEventListener('change', () => {
        const val = dispSel.value || '';
        const setChk = (id, checked) => {
          const el = $(id);
          if (el && el.checked !== checked) {
            el.checked = checked;
            el.dispatchEvent(new Event('change'));
          }
        };
        if (val === 'row:trees_en') {
          setChk('chkRowEn', true); setChk('chkRowTrees', true); setChk('chkRowPy', false);
        } else if (val === 'row:all4') {
          setChk('chkRowEn', true); setChk('chkRowTrees', true); setChk('chkRowPy', true);
        } else if (val === 'row:trees_only') {
          setChk('chkRowEn', false); setChk('chkRowTrees', true); setChk('chkRowPy', false);
        } else if (val === 'row:py_only') {
          setChk('chkRowEn', false); setChk('chkRowTrees', false); setChk('chkRowPy', true);
        } else if (val.startsWith('script:')) {
          const mode = val.split(':')[1];
          if (typeof switchScriptMode === 'function') switchScriptMode(mode);
        } else if (val.startsWith('layout:')) {
          const lSel = $('layoutModeSelect');
          if (lSel) { lSel.value = val.split(':')[1]; lSel.dispatchEvent(new Event('change')); }
        } else if (val.startsWith('font:')) {
          const fRange = $('fontSizeRange');
          if (fRange) { fRange.value = val.split(':')[1]; fRange.dispatchEvent(new Event('input')); }
        }
      });
    }

    const actSel = $('actionMenuSelect');
    if (actSel) {
      actSel.addEventListener('change', () => {
        const val = actSel.value || '';
        actSel.value = '';
        if (val === 'big') $('uiBigBtn')?.click();
        else if (val === 'save') $('uiSaveBtn')?.click();
        else if (val === 'print') $('uiPrintBtn')?.click();
        else if (val === 'video') {
          if (typeof openCreatorStudio === 'function') openCreatorStudio('9-16');
          else $('uiRecordBtn')?.click();
        }
      });
    }
    on('uiAskAiBtn', 'click', openAskModal);
    on('uiMoreKeyBtn', 'click', () => {
      if (typeof openStudioKeyModal === 'function') openStudioKeyModal();
      else $('uiKeyBtn')?.click();
    });
    on('userInput', 'input', onInput);
    on('userInput', 'keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        clearTimeout(liveTimer);
        const raw = ($('userInput')?.value || '').trim();
        if (!raw) return;
        if (typeof runSmartAI === 'function') {
          runSmartAI(raw);
        } else {
          runFromInput();
        }
      }
    });
    on('uiLangBtn', 'click', () => setTimeout(applyTexts, 0));

    on('btnAskChatGPT', 'click', () => askCopyAndOpen('chatgpt'));
    on('btnAskGemini', 'click', () => askCopyAndOpen('gemini'));
    on('btnAskCopy', 'click', () => askCopyAndOpen(''));
    const modal = $('askAiModal');
    on('btnAskClose', 'click', () => { if (modal) modal.style.display = 'none'; });
    if (modal) modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });

    // 進階網址參數 ?tab=aichat 時自動展開工具區
    const params = new URLSearchParams(location.search);
    if (params.get('tab') === 'aichat' || params.get('tools') === '1') toggleMore(true);

    applyTexts();
    const deepText = (params.get('text') || params.get('q') || '').trim();
    if (deepText) {
      // 來自 Sound Chart / 分享連結的 ?text= 深層連結：直接顯示拼讀
      const input = $('userInput');
      if (input) input.value = deepText.slice(0, 5000);
      if (typeof updateInputCharCounter === 'function') updateInputCharCounter();
      renderTrees(deepText.slice(0, 5000), { fromButton: true });
    }
  }

  window.TreesHome = { render: renderTrees, run: runFromInput, toggleMore, applyTexts };

  // 使用 defer 載入時 readyState 為 'interactive' 但 DOMContentLoaded 尚未觸發，需等 studio.js 完成注入後再初始化
  if (document.readyState === 'complete') init();
  else document.addEventListener('DOMContentLoaded', init);
})();
