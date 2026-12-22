(() => {
  'use strict';

  const CATALOG_URL = './data/catalog.json';
  const LEARNING_PATH_URL = './data/learning-path.json';
  const LEXICON_URL = '../data/mnemonics.json';
  const TONE_CHAINS_URL = '../data/tone_chains.json';
  const PROGRESS_KEY = 'tp_kids_progress_v1';
  const CUSTOM_LISTS_KEY = 'tp_kids_custom_lists_v1';
  const HAS_ZH = /[\u4e00-\u9fff]/;

  const state = {
    catalog: null,
    learningPath: null,
    topicCache: new Map(), // topicId -> topicJson
    activeTopicId: null,
    activeTopic: null,
    activeViewMode: 'topic', // 'topic' | 'today' | 'custom'
    activeCustomListId: null,
    cards: [],
    todayCards: [],
    progress: loadProgress(),
    customLists: loadCustomLists(),
    editingCustomListId: null,
    showTp: true,
    showPy: true,
    showEn: true,
    scriptMode: 'trad', // default Traditional; 'simp' when topbar selects 简体中文
    speed: 1.0, // 1.0 | 0.75
    // Quiz Mode
    quizMode: false,
    quizTarget: null,
    quizLocked: false,
    stars: 0,
    // Audio & Lexicon
    activeAudioEl: null,
    audioCtx: null,
    lexiconMap: null,
    lexiconPromise: null,
    toneChains: null,
    modalEntry: null,
    dockCard: null,
    cachedUsVoice: null,
    // Interactive Tracing Modal
    trace: {
      queue: [],
      queueIdx: 0,
      card: null,
      chars: [],
      charIdx: 0,
      completedIndices: new Set(),
      writer: null,
      memoryOpen: false,
      isDrawing: false,
      lastDrawEndTs: 0,
      strokeCache: new Map(),
      currentStrokeCount: 0,
      currentRadCount: 0,
      loadSeq: 0
    }
  };

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function loadProgress() {
    try {
      const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
      return {
        words: (p && typeof p.words === 'object' && p.words) ? p.words : {},
        streakDays: Number(p && p.streakDays) || 0,
        lastCompletedDate: String((p && p.lastCompletedDate) || ''),
        todayDoneDate: String((p && p.todayDoneDate) || '')
      };
    } catch {
      return { words: {}, streakDays: 0, lastCompletedDate: '', todayDoneDate: '' };
    }
  }

  function saveProgress() {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(state.progress)); } catch {}
  }

  function loadCustomLists() {
    try {
      const arr = JSON.parse(localStorage.getItem(CUSTOM_LISTS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveCustomLists() {
    try { localStorage.setItem(CUSTOM_LISTS_KEY, JSON.stringify(state.customLists)); } catch {}
  }

  function showToast(msg) {
    const el = $('toastMsg');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('open');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('open'), 2600);
  }

  const $ = (id) => document.getElementById(id);
  const elStage = $('kidsStage');
  const elTopicBadge = $('topicBadge');
  const elTopicSubtitle = $('topicSubtitle');
  const elTopicBar = $('topicBar');
  const elGameModeBtn = $('gameModeBtn');
  const elSpeedBtn = $('speedBtn');
  const elToggleTpBtn = $('toggleTpBtn');
  const elTogglePyBtn = $('togglePyBtn');
  const elToggleEnBtn = $('toggleEnBtn');
  const elQuizBanner = $('quizBanner');
  const elQuizReplayBtn = $('quizReplayBtn');
  const elQuizPrompt = $('quizPrompt');
  const elStarCounter = $('starCounter');
  const elQuizSkipBtn = $('quizSkipBtn');
  const elCardsGrid = $('cardsGrid');

  // Today's Plan, Learning Path & Custom Lists refs
  const elTodaySubtitle = $('todaySubtitle');
  const elStreakPill = $('streakPill');
  const elTodayWordsRow = $('todayWordsRow');
  const elTodayStudyBtn = $('todayStudyBtn');
  const elTodayQuizBtn = $('todayQuizBtn');
  const elTodayInteractiveTraceBtn = $('todayInteractiveTraceBtn');
  const elTodayTraceLink = $('todayTraceLink');
  const elTodayDoneNote = $('todayDoneNote');
  const elPathGrid = $('pathGrid');
  const elToggleCustomPanelBtn = $('toggleCustomPanelBtn');
  const elCustomListCount = $('customListCount');
  const elCustomPanel = $('customPanel');
  const elNewCustomListBtn = $('newCustomListBtn');
  const elExportBackupBtn = $('exportBackupBtn');
  const elImportBackupBtn = $('importBackupBtn');
  const elImportBackupInput = $('importBackupInput');
  const elCustomListForm = $('customListForm');
  const elClNameInput = $('clNameInput');
  const elClWordsInput = $('clWordsInput');
  const elClCancelBtn = $('clCancelBtn');
  const elCustomListGrid = $('customListGrid');
  const elActiveTopicWorksheetLink = $('activeTopicWorksheetLink');

  // Word Modal refs
  const elWordModal = $('wordModal');
  const elCloseWordModal = $('closeWordModal');
  const elWmSpeakBtn = $('wmSpeakBtn');
  const elWmEn = $('wmEn');
  const elWmTp = $('wmTp');
  const elWmMeta = $('wmMeta');
  const elWmToneBtn = $('wmToneBtn');
  const elWmTrick = $('wmTrick');
  const elWmToneStory = $('wmToneStory');
  const elWmEtymology = $('wmEtymology');
  const elWmChars = $('wmChars');
  const elWmChips = $('wmChips');

  // Bottom Memory Trick Dock refs
  const elTrickDock = $('trickDock');
  const elDockSpeakBtn = $('dockSpeakBtn');
  const elDockEn = $('dockEn');
  const elDockTp = $('dockTp');
  const elDockMeta = $('dockMeta');
  const elDockToneBtn = $('dockToneBtn');
  const elDockTrick = $('dockTrick');
  const elDockTraceBtn = $('dockTraceBtn');
  const elDockMoreBtn = $('dockMoreBtn');
  const elDockCloseBtn = $('dockCloseBtn');

  // Interactive Tracing Modal refs
  const elTraceModal = $('traceModal');
  const elTraceModalCard = $('traceModalCard');
  const elTmSpeakBtn = $('tmSpeakBtn');
  const elTmEn = $('tmEn');
  const elTmSub = $('tmSub');
  const elTmMemoryBtn = $('tmMemoryBtn');
  const elCloseTraceModal = $('closeTraceModal');
  const elTmMemoryDrawer = $('tmMemoryDrawer');
  const elTmMemSound = $('tmMemSound');
  const elTmMemShapeRow = $('tmMemShapeRow');
  const elTmMemShape = $('tmMemShape');
  const elTmCharTabs = $('tmCharTabs');
  const elTmCanvasBox = $('tmCanvasBox');
  const elTmCanvas = $('tmCanvas');
  const elTmStatus = $('tmStatus');
  const elTmAnimateBtn = $('tmAnimateBtn');
  const elTmHintBtn = $('tmHintBtn');
  const elTmRetryBtn = $('tmRetryBtn');
  const elTmNextWordBtn = $('tmNextWordBtn');

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toSimp(zh) {
    return (window.TreesTextUtils && typeof window.TreesTextUtils.toSimplified === 'function')
      ? window.TreesTextUtils.toSimplified(zh)
      : String(zh || '');
  }

  function toTrad(zh) {
    return (window.TreesTextUtils && typeof window.TreesTextUtils.toTraditional === 'function')
      ? window.TreesTextUtils.toTraditional(zh)
      : String(zh || '');
  }

  function displayZh(zh) {
    return state.scriptMode === 'trad' ? toTrad(zh) : toSimp(zh);
  }

  const CURATED_SPOKEN_PY = {
    '谢谢': { pyNums: ['xie4', 'xie5'], pinyin: 'xiè xie', tones: '4, *' },
    '知道': { pyNums: ['zhi1', 'dao5'], pinyin: 'zhī dao', tones: '*, *' },
    '吃饭': { pyNums: ['chi1', 'fan4'], pinyin: 'chī fàn', tones: '*, 4' },
    '妈妈': { pyNums: ['ma1', 'ma5'], pinyin: 'mā ma', tones: '*, *' },
    '爸爸': { pyNums: ['ba4', 'ba5'], pinyin: 'bà ba', tones: '4, *' },
    '哥哥': { pyNums: ['ge1', 'ge5'], pinyin: 'gē ge', tones: '*, *' },
    '姐姐': { pyNums: ['jie3', 'jie5'], pinyin: 'jiě jie', tones: '5, *' },
    '弟弟': { pyNums: ['di4', 'di5'], pinyin: 'dì di', tones: '4, *' },
    '妹妹': { pyNums: ['mei4', 'mei5'], pinyin: 'mèi mei', tones: '4, *' },
    '朋友': { pyNums: ['peng2', 'you5'], pinyin: 'péng you', tones: '10, *' },
    '东西': { pyNums: ['dong1', 'xi5'], pinyin: 'dōng xi', tones: '*, *' },
    '什么': { pyNums: ['shen2', 'me5'], pinyin: 'shén me', tones: '10, *' },
    '怎么': { pyNums: ['zen3', 'me5'], pinyin: 'zěn me', tones: '5, *' },
    '喜欢': { pyNums: ['xi3', 'huan5'], pinyin: 'xǐ huan', tones: '5, *' },
    '漂亮': { pyNums: ['piao4', 'liang5'], pinyin: 'piào liang', tones: '4, *' },
    '衣服': { pyNums: ['yi1', 'fu5'], pinyin: 'yī fu', tones: '*, *' },
    '便宜': { pyNums: ['pian2', 'yi5'], pinyin: 'pián yi', tones: '10, *' },
    '明白': { pyNums: ['ming2', 'bai5'], pinyin: 'míng bai', tones: '10, *' },
    '晚上': { pyNums: ['wan3', 'shang5'], pinyin: 'wǎn shang', tones: '5, *' },
    '早上': { pyNums: ['zao3', 'shang5'], pinyin: 'zǎo shang', tones: '5, *' },
    '先生': { pyNums: ['xian1', 'sheng5'], pinyin: 'xiān sheng', tones: '*, *' },
    '学生': { pyNums: ['xue2', 'sheng5'], pinyin: 'xué sheng', tones: '10, *' },
    '规矩': { pyNums: ['gui1', 'ju5'], pinyin: 'guī ju', tones: '*, *' },
    '福气': { pyNums: ['fu2', 'qi5'], pinyin: 'fú qi', tones: '10, *' },
    '都头': { pyNums: ['du1', 'tou2'], pinyin: 'dū tóu', tones: '*, 10' }
  };

  function compileZh(zhText) {
    const clean = String(zhText || '').trim();
    if (!clean || !HAS_ZH.test(clean)) return { tp: '', py: '', tones: '' };
    const simpKey = toSimp(clean);

    if (CURATED_SPOKEN_PY[simpKey]) {
      const ov = CURATED_SPOKEN_PY[simpKey];
      const tp = (window.TreesCompiler && typeof window.TreesCompiler.compile === 'function')
        ? ov.pyNums.map((s) => window.TreesCompiler.compile(s) || s).join(' ')
        : ov.pyNums.join(' ');
      return { tp, py: ov.pinyin, tones: ov.tones };
    }

    if (state.lexiconMap && state.lexiconMap.size > 0) {
      const hit = state.lexiconMap.get(clean) || state.lexiconMap.get(simpKey);
      if (hit && (hit.trees_pinyin || hit.trees)) {
        return {
          tp: hit.trees_pinyin || hit.trees,
          py: hit.pinyin || '',
          tones: hit.tones || ''
        };
      }
    }

    let pyNums = [];
    try {
      if (window.pinyinPro && typeof window.pinyinPro.pinyin === 'function') {
        const arr = window.pinyinPro.pinyin(clean, { toneType: 'num', type: 'array', v: true });
        if (Array.isArray(arr)) pyNums = arr;
      }
    } catch {}

    const tpParts = [];
    const pyParts = [];
    const toneParts = [];
    for (const rawNum of pyNums) {
      const syl = String(rawNum || '').trim();
      if (!syl) continue;
      const tp = (window.TreesCompiler && typeof window.TreesCompiler.compile === 'function')
        ? (window.TreesCompiler.compile(syl) || syl)
        : syl;
      tpParts.push(tp);

      const pyMarked = (window.TreesTextUtils && typeof window.TreesTextUtils.toStandardToneMarks === 'function')
        ? (window.TreesTextUtils.toStandardToneMarks(syl) || syl)
        : syl;
      pyParts.push(pyMarked);

      const m = syl.match(/([1-5])$/);
      const t = m ? m[1] : '5';
      if (t === '1' || t === '5') toneParts.push('*');
      else if (t === '2') toneParts.push('10');
      else if (t === '3') toneParts.push('5');
      else if (t === '4') toneParts.push('4');
    }
    return {
      tp: tpParts.join(' '),
      py: pyParts.join(' '),
      tones: toneParts.join(', ')
    };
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

  function resolveCardImageUrl(card) {
    if (card.imageUrl && String(card.imageUrl).trim()) return card.imageUrl.trim();
    const base = (state.catalog && state.catalog.mediaBaseUrl) || 'https://media.treespinyin.com/kids/cards/';
    const ext = (state.catalog && state.catalog.imageExt) || '.webp';
    const cleanBase = base.endsWith('/') ? base : `${base}/`;
    return `${cleanBase}${encodeURIComponent(card.id)}${ext}`;
  }

  // Audio helpers (Hybrid R2 audioUrl + Site-Wide Taiwan Female Mandarin / US English TTS)
  function stopAudio() {
    if (state.activeAudioEl) {
      try {
        state.activeAudioEl.pause();
        state.activeAudioEl.currentTime = 0;
      } catch {}
      state.activeAudioEl = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
  }

  function speakChineseCard(cardOrZh) {
    stopAudio();
    const audioUrl = (typeof cardOrZh === 'object' && cardOrZh && cardOrZh.audioUrl_zh)
      ? String(cardOrZh.audioUrl_zh).trim()
      : '';
    const zhText = (typeof cardOrZh === 'object' && cardOrZh) ? cardOrZh.zh : String(cardOrZh || '');
    const spoken = toTrad(zhText);
    const rate = state.speed === 0.75 ? 0.66 : 0.88;

    if (audioUrl) {
      try {
        const audio = new Audio(audioUrl);
        audio.playbackRate = state.speed;
        state.activeAudioEl = audio;
        audio.onerror = () => {
          if (window.TreesTextUtils && typeof window.TreesTextUtils.speakTaiwanFemale === 'function') {
            window.TreesTextUtils.speakTaiwanFemale(spoken, { rate });
          }
        };
        audio.play().catch(() => {
          if (window.TreesTextUtils && typeof window.TreesTextUtils.speakTaiwanFemale === 'function') {
            window.TreesTextUtils.speakTaiwanFemale(spoken, { rate });
          }
        });
        return;
      } catch {}
    }

    if (window.TreesTextUtils && typeof window.TreesTextUtils.speakTaiwanFemale === 'function') {
      window.TreesTextUtils.speakTaiwanFemale(spoken, { rate });
    }
  }

  function speakEnglishCard(card) {
    if (!card || !card.en) return;
    stopAudio();
    const audioUrl = card.audioUrl_en ? String(card.audioUrl_en).trim() : '';
    if (audioUrl) {
      try {
        const audio = new Audio(audioUrl);
        audio.playbackRate = state.speed;
        state.activeAudioEl = audio;
        audio.onerror = () => speakEnglishTTS(card.en);
        audio.play().catch(() => speakEnglishTTS(card.en));
        return;
      } catch {}
    }
    speakEnglishTTS(card.en);
  }

  function pickNaturalUsEnglishVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return state.cachedUsVoice;

    const excludeRe = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox|aaron|daniel|bruce|male)\b/i;
    const isClean = (v) => !excludeRe.test(`${v.name || ''} ${v.voiceURI || ''}`);

    const usClean = voices.filter((v) => /en[-_]?us/i.test(v.lang || '') && isClean(v));
    const priority = [
      'microsoft ava', 'microsoft aria', 'microsoft jenny', 'google us english',
      'samantha (enhanced)', 'ava (premium)', 'zoe (premium)', 'allison (enhanced)',
      'nicky', 'samantha', 'allison', 'victoria', 'ava', 'zoe', 'siri'
    ];
    if (usClean.length > 0) {
      usClean.sort((a, b) => {
        const an = (a.name || '').toLowerCase();
        const bn = (b.name || '').toLowerCase();
        const aS = priority.findIndex((k) => an.includes(k));
        const bS = priority.findIndex((k) => bn.includes(k));
        return (aS === -1 ? 99 : aS) - (bS === -1 ? 99 : bS);
      });
      state.cachedUsVoice = usClean[0];
      return state.cachedUsVoice;
    }

    const enFallback = voices.filter((v) => /^en/i.test(v.lang || '') && isClean(v));
    if (enFallback.length > 0) {
      state.cachedUsVoice = enFallback[0];
      return state.cachedUsVoice;
    }
    return null;
  }

  if ('speechSynthesis' in window) {
    try {
      pickNaturalUsEnglishVoice();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', () => {
          state.cachedUsVoice = null;
          pickNaturalUsEnglishVoice();
        });
      }
    } catch {}
  }

  function speakEnglishTTS(enText) {
    if (!('speechSynthesis' in window) || !enText) return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      if (synth.paused) synth.resume();
      const u = new SpeechSynthesisUtterance(String(enText).trim());
      const us = pickNaturalUsEnglishVoice();
      if (us) {
        u.voice = us;
        u.lang = us.lang || 'en-US';
      } else {
        u.lang = 'en-US';
      }
      u.rate = state.speed === 0.75 ? 0.72 : 0.90;
      u.pitch = 1.02;
      synth.speak(u);
    } catch {}
  }

  // Lightweight Web Audio API sound effects for Quiz Mode (zero external audio files)
  function playToneSfx(isCorrect) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!state.audioCtx) state.audioCtx = new AC();
      const ctx = state.audioCtx;
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;

      const playNote = (freq, startOffset, dur, type = 'sine', gainVal = 0.14) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(gainVal, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + dur);
      };

      if (isCorrect) {
        playNote(523.25, 0.00, 0.14, 'triangle', 0.16); // C5
        playNote(659.25, 0.10, 0.14, 'triangle', 0.16); // E5
        playNote(783.99, 0.20, 0.24, 'triangle', 0.18); // G5
      } else {
        playNote(240, 0.00, 0.18, 'sine', 0.12);
        playNote(195, 0.12, 0.20, 'sine', 0.11);
      }
    } catch {}
  }

  function burstConfetti(anchorEl) {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const colors = ['#16a34a', '#f59e0b', '#ef4444', '#3b82f6', '#ec4899', '#eab308'];
    for (let i = 0; i < 20; i++) {
      const el = document.createElement('span');
      el.className = 'confetti-piece';
      const angle = (Math.PI * 2 * i) / 20 + (Math.random() - 0.5) * 0.4;
      const dist = 55 + Math.random() * 85;
      el.style.left = `${cx}px`;
      el.style.top = `${cy}px`;
      el.style.background = colors[i % colors.length];
      el.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      el.style.setProperty('--dy', `${Math.sin(angle) * dist - 20}px`);
      el.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 540)}deg`);
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 950);
    }
  }

  // Lazy-load 6,734-word lexicon & tone chains for 💡 Memory Card Modal
  async function ensureLexicon() {
    if (state.lexiconMap) return state.lexiconMap;
    if (state.lexiconPromise) return state.lexiconPromise;
    state.lexiconPromise = fetch(LEXICON_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const map = new Map();
        const items = (data && Array.isArray(data.items)) ? data.items : [];
        for (const it of items) {
          if (!it || !it.hanzi) continue;
          const simp = toSimp(it.hanzi);
          const trad = it.hanzi_trad ? it.hanzi_trad : toTrad(it.hanzi);
          if (!map.has(it.hanzi)) map.set(it.hanzi, it);
          if (simp && !map.has(simp)) map.set(simp, it);
          if (trad && !map.has(trad)) map.set(trad, it);
        }
        state.lexiconMap = map;
        return map;
      })
      .catch(() => {
        state.lexiconMap = new Map();
        return state.lexiconMap;
      });
    return state.lexiconPromise;
  }

  async function ensureToneChains() {
    if (state.toneChains) return state.toneChains;
    try {
      const r = await fetch(TONE_CHAINS_URL);
      if (r.ok) state.toneChains = await r.json();
    } catch {}
    return state.toneChains || {};
  }

  async function openMemoryModal(zhWord, fallbackEn) {
    const clean = String(zhWord || '').replace(/[^\u4e00-\u9fff]/g, '');
    if (!clean) return;
    speakChineseCard(clean);

    const lex = await ensureLexicon();
    const hit = lex.get(clean) || lex.get(toSimp(clean)) || lex.get(toTrad(clean)) || null;
    const comp = compileZh(clean);

    const dispZh = displayZh(clean);
    const en = fallbackEn || (hit && (hit.english || hit.meaning)) || dispZh;
    const tp = (hit && (hit.trees_pinyin || hit.trees)) || comp.tp;
    const py = (hit && hit.pinyin) || comp.py;
    const tones = (hit && hit.tones) || comp.tones;
    const trickRaw = hit
      ? (typeof hit.easy === 'string' ? hit.easy : ((hit.easy && hit.easy.html) || (hit.strict && hit.strict.html) || ''))
      : '';

    state.modalEntry = { zh: clean, dispZh, en, tp, py, tones };
    elWmEn.textContent = en;
    elWmTp.textContent = tp;
    elWmMeta.textContent = `(${dispZh} / ${py})`;

    if (tones) {
      elWmToneBtn.style.display = 'inline-flex';
      elWmToneBtn.textContent = `🎵 ${tones}`;
    } else {
      elWmToneBtn.style.display = 'none';
    }

    elWmTrick.innerHTML = trickRaw
      ? formatMnemonicHtml(trickRaw)
      : `<span style="color:#5a6d60;font-size:14.5px;">Read the <strong>Trees Pinyin™</strong> sound cue above aloud, or tap an individual character below!</span>`;

    elWmToneStory.classList.remove('open');
    elWmToneStory.innerHTML = '';

    if (elWmEtymology) {
      elWmEtymology.style.display = 'none';
      elWmEtymology.innerHTML = '';
      if (window.TreesEtymology && typeof window.TreesEtymology.renderAdultPanel === 'function') {
        window.TreesEtymology.renderAdultPanel(elWmEtymology, clean, {
          displayCharFn: displayZh,
          onSelectChar: (ch) => openMemoryModal(ch, '')
        });
      }
    }

    const chars = Array.from(clean);
    if (chars.length > 1) {
      const seen = new Set();
      const chips = [];
      for (const ch of chars) {
        if (seen.has(ch)) continue;
        seen.add(ch);
        const cHit = lex.get(ch) || lex.get(toSimp(ch));
        const cComp = compileZh(ch);
        const cTp = (cHit && (cHit.trees_pinyin || cHit.trees)) || cComp.tp;
        const cEn = cHit ? (cHit.english || '').split('/')[0].trim() : '';
        chips.push(`<button class="char-chip" type="button" data-ch="${escHtml(ch)}"><strong>${escHtml(displayZh(ch))}</strong> ${escHtml(cTp)}${cEn ? ` · ${escHtml(cEn)}` : ''}</button>`);
      }
      elWmChips.innerHTML = chips.join('');
      elWmChars.style.display = 'block';
    } else {
      elWmChars.style.display = 'none';
    }

    elWordModal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeMemoryModal() {
    elWordModal.classList.remove('open');
    document.body.style.overflow = '';
  }

  async function toggleToneStory() {
    if (!state.modalEntry || !state.modalEntry.tones) return;
    if (elWmToneStory.classList.contains('open')) {
      elWmToneStory.classList.remove('open');
      return;
    }
    elWmToneStory.classList.add('open');
    elWmToneStory.innerHTML = '<p>Loading Tone Anchor Story…</p>';
    const chains = await ensureToneChains();
    const key = state.modalEntry.tones.trim();
    const data = chains[key] || chains[key.split(',')[0].trim()];
    if (!data) {
      elWmToneStory.innerHTML = `<h4>🎵 Tone Pattern: ${escHtml(key)}</h4><p>"Do" 4-Tone Method: <code>*</code> high flat · <code>10</code> rising ("Will it do?") · <code>5</code> low dip ("Do you like reading?") · <code>4</code> sharp fall ("Yes, I do!").</p>`;
      return;
    }
    const scenesHtml = (data.scenes || []).map((s) => `<p>${escHtml(s)}</p>`).join('');
    elWmToneStory.innerHTML = `<h4>🎵 Tone Anchor Story (${escHtml(key)})</h4>${scenesHtml}`;
  }

  // Quiz Mode logic
  function pickNextQuizCard() {
    if (!state.cards.length) return;
    state.quizLocked = false;
    let pool = state.cards;
    if (state.quizTarget && state.cards.length > 1) {
      pool = state.cards.filter((c) => c.id !== state.quizTarget.id);
    }
    const next = pool[Math.floor(Math.random() * pool.length)];
    state.quizTarget = next;
    elQuizPrompt.textContent = 'Listen carefully and tap the matching card!';
    speakChineseCard(next);
  }

  async function showTrickDock(card) {
    if (!card || state.quizMode) return;
    state.dockCard = card;
    const lex = await ensureLexicon();
    const clean = String(card.zh || '').replace(/[^\u4e00-\u9fff]/g, '');
    const hit = lex.get(clean) || lex.get(toSimp(clean)) || lex.get(toTrad(clean)) || null;
    const comp = compileZh(clean);

    const dispZh = displayZh(clean);
    const tp = (hit && (hit.trees_pinyin || hit.trees)) || comp.tp;
    const py = (hit && hit.pinyin) || comp.py;
    const tones = (hit && hit.tones) || comp.tones;
    const trickRaw = hit
      ? (typeof hit.easy === 'string' ? hit.easy : ((hit.easy && hit.easy.html) || (hit.strict && hit.strict.html) || ''))
      : '';

    elDockEn.textContent = card.en;
    elDockTp.textContent = tp;
    elDockMeta.textContent = `(${dispZh} / ${py})`;
    if (tones) {
      elDockToneBtn.style.display = 'inline-flex';
      elDockToneBtn.textContent = `🎵 ${tones}`;
    } else {
      elDockToneBtn.style.display = 'none';
    }
    elDockTrick.innerHTML = trickRaw
      ? formatMnemonicHtml(trickRaw)
      : `Read <strong>${escHtml(tp)}</strong> aloud to say <strong>${escHtml(card.en)}</strong>!`;

    elTrickDock.classList.add('open');
    document.body.classList.add('dock-visible');
  }

  function hideTrickDock() {
    elTrickDock.classList.remove('open');
    document.body.classList.remove('dock-visible');
    state.dockCard = null;
  }

  function setQuizMode(enabled) {
    state.quizMode = Boolean(enabled);
    elStage.classList.toggle('quiz-mode', state.quizMode);
    elQuizBanner.classList.toggle('open', state.quizMode);
    if (state.quizMode) {
      hideTrickDock();
      elGameModeBtn.textContent = '👆 Back to Tap-to-Read';
      elGameModeBtn.classList.remove('game-cta');
      elGameModeBtn.classList.add('game-active');
      pickNextQuizCard();
    } else {
      stopAudio();
      state.quizTarget = null;
      elGameModeBtn.textContent = '🎮 Play Listen & Find';
      elGameModeBtn.classList.remove('game-active');
      elGameModeBtn.classList.add('game-cta');
    }
  }

  function getWordKey(zh) {
    return toSimp(String(zh || '').replace(/[^\u4e00-\u9fff]/g, ''));
  }

  function getWordRecord(zh) {
    const k = getWordKey(zh);
    return (k && state.progress.words[k]) || { status: 'new', stars: 0, correctStreak: 0, mistakeCount: 0, lastReviewedAt: 0 };
  }

  function updateWordProgress(zh, eventType) {
    const k = getWordKey(zh);
    if (!k) return;
    const prev = getWordRecord(zh);
    const next = { ...prev, lastReviewedAt: Date.now() };

    if (eventType === 'tap') {
      if (next.status === 'new') next.status = 'learning';
    } else if (eventType === 'quiz_correct') {
      next.stars = (next.stars || 0) + 1;
      next.correctStreak = (next.correctStreak || 0) + 1;
      if (next.correctStreak >= 2 || prev.status === 'learning' || prev.status === 'mastered') {
        next.status = 'mastered';
      } else {
        next.status = 'learning';
      }
    } else if (eventType === 'quiz_wrong') {
      next.mistakeCount = (next.mistakeCount || 0) + 1;
      next.correctStreak = 0;
      next.status = 'learning';
    } else if (eventType === 'trace_complete') {
      next.stars = (next.stars || 0) + 1;
      next.correctStreak = Math.max(2, (next.correctStreak || 0) + 1);
      next.status = 'mastered';
    }

    state.progress.words[k] = next;
    saveProgress();
    checkTodayCompletion();
    renderLearningPath();
    renderTodaysPlanUI();
    if (eventType === 'trace_complete' && state.cards.length) {
      renderCards();
    }
  }

  function checkTodayCompletion() {
    if (!state.todayCards.length) return;
    const today = todayIso();
    if (state.progress.todayDoneDate === today) return;
    const allTouched = state.todayCards.every((c) => {
      const r = getWordRecord(c.zh);
      return r.status === 'mastered' || (r.lastReviewedAt && new Date(r.lastReviewedAt).toISOString().slice(0, 10) === today);
    });
    if (allTouched) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      if (state.progress.lastCompletedDate === yesterday) {
        state.progress.streakDays = (state.progress.streakDays || 0) + 1;
      } else if (state.progress.lastCompletedDate !== today) {
        state.progress.streakDays = 1;
      }
      state.progress.lastCompletedDate = today;
      state.progress.todayDoneDate = today;
      saveProgress();
      playToneSfx(true);
      burstConfetti($('todayCard'));
      showToast(`🎉 Today's 5-min plan complete! 🔥 ${state.progress.streakDays}-Day Streak!`);
    }
  }

  function makeCardFromChineseWord(rawZh, idx = 0) {
    const clean = String(rawZh || '').replace(/[^\u4e00-\u9fff]/g, '');
    if (!clean) return null;
    const simp = toSimp(clean);
    const hit = state.lexiconMap ? (state.lexiconMap.get(clean) || state.lexiconMap.get(simp) || state.lexiconMap.get(toTrad(clean))) : null;
    const en = hit ? (hit.english || '').split('/')[0].trim() : displayZh(clean);
    return {
      id: `custom_${simp}_${idx}`,
      zh: simp,
      en: en || displayZh(clean),
      emoji: '🌟',
      isCustom: true,
      audioUrl_zh: '',
      audioUrl_en: ''
    };
  }

  function getLevelMastery(topicId) {
    const td = state.topicCache.get(topicId);
    const cards = (td && Array.isArray(td.cards)) ? td.cards : [];
    const total = cards.length;
    if (!total) return { mastered: 0, total: 12, pct: 0 };
    let mastered = 0;
    for (const c of cards) {
      if (getWordRecord(c.zh).status === 'mastered') mastered++;
    }
    return { mastered, total, pct: mastered / total };
  }

  function computeRecommendedTopicId() {
    const levels = (state.learningPath && state.learningPath.levels) || [];
    const threshold = Number((state.learningPath && state.learningPath.unlockThreshold) || 0.8);
    const topicLevels = levels.filter((lv) => lv.type === 'topic');
    for (const lv of topicLevels) {
      const m = getLevelMastery(lv.topicId);
      if (m.pct < threshold) return lv.topicId;
    }
    return topicLevels.length ? topicLevels[topicLevels.length - 1].topicId : 'food-fruits';
  }

  function buildTodaysPlan() {
    const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
    const allKnownCards = [];
    const seen = new Set();

    // Collect cards from all loaded official levels
    for (const td of state.topicCache.values()) {
      for (const c of (td.cards || [])) {
        const k = getWordKey(c.zh);
        if (k && !seen.has(k)) { seen.add(k); allKnownCards.push(c); }
      }
    }

    // 1. Up to 2 review cards (mistakes > 0 OR not reviewed in 3+ days)
    const reviewPool = allKnownCards.filter((c) => {
      const r = getWordRecord(c.zh);
      return r.mistakeCount > 0 || (r.lastReviewedAt > 0 && r.lastReviewedAt < threeDaysAgo);
    });
    reviewPool.sort((a, b) => {
      const ra = getWordRecord(a.zh);
      const rb = getWordRecord(b.zh);
      return (rb.mistakeCount - ra.mistakeCount) || (ra.lastReviewedAt - rb.lastReviewedAt);
    });

    const chosen = [];
    const chosenKeys = new Set();
    for (const c of reviewPool.slice(0, 2)) {
      const k = getWordKey(c.zh);
      chosen.push({ ...c, _todayTag: 'Review' });
      chosenKeys.add(k);
    }

    // 2. Up to 3 new/unmastered words from Pinned Custom List (if any) OR Recommended Level
    const pinnedList = state.customLists.find((l) => l.pinned);
    let sourceCards = [];
    if (pinnedList && Array.isArray(pinnedList.words) && pinnedList.words.length > 0) {
      sourceCards = pinnedList.words.map((w, i) => makeCardFromChineseWord(w, i)).filter(Boolean);
    } else {
      const recId = computeRecommendedTopicId();
      const recTopic = state.topicCache.get(recId);
      sourceCards = (recTopic && Array.isArray(recTopic.cards)) ? recTopic.cards : [];
    }

    for (const c of sourceCards) {
      if (chosen.length >= 5) break;
      const k = getWordKey(c.zh);
      if (!k || chosenKeys.has(k)) continue;
      const r = getWordRecord(c.zh);
      if (r.status !== 'mastered') {
        chosen.push({ ...c, _todayTag: pinnedList ? 'My List' : 'New' });
        chosenKeys.add(k);
      }
    }

    // Fill up to 5 if user already mastered most words
    for (const c of allKnownCards) {
      if (chosen.length >= 5) break;
      const k = getWordKey(c.zh);
      if (!k || chosenKeys.has(k)) continue;
      chosen.push({ ...c, _todayTag: 'Practice' });
      chosenKeys.add(k);
    }

    state.todayCards = chosen;
    renderTodaysPlanUI();
  }

  function renderTodaysPlanUI() {
    if (!elTodayWordsRow) return;
    const pinnedList = state.customLists.find((l) => l.pinned);
    const recId = computeRecommendedTopicId();
    const recLv = ((state.learningPath && state.learningPath.levels) || []).find((l) => l.topicId === recId);

    elTodaySubtitle.textContent = pinnedList
      ? `· Includes pinned list "${pinnedList.name}"`
      : (recLv ? `· Focus: Level ${recLv.level} ${recLv.titleEn}` : '');

    elStreakPill.textContent = `🔥 ${state.progress.streakDays || 0}-Day Streak`;
    const isDoneToday = state.progress.todayDoneDate === todayIso();
    elTodayDoneNote.textContent = isDoneToday ? '✅ Completed today!' : '';

    elTodayWordsRow.innerHTML = state.todayCards.map((c) => {
      const r = getWordRecord(c.zh);
      const cls = r.status === 'mastered' ? 'is-mastered' : (c._todayTag === 'Review' ? 'is-review' : '');
      const icon = r.status === 'mastered' ? '✓' : (c._todayTag === 'Review' ? '↻' : '★');
      return `<button class="today-word-chip ${cls}" type="button" data-today-zh="${escHtml(c.zh)}">${icon} ${escHtml(displayZh(c.zh))} <span class="tw-tag">${escHtml(c.en)}</span></button>`;
    }).join('');

    const charsStr = state.todayCards.map((c) => displayZh(c.zh)).join('');
    elTodayTraceLink.href = `./worksheet/index.html?chars=${encodeURIComponent(charsStr)}&title=${encodeURIComponent("Today's 5-Min Chinese Practice")}`;
  }

  function renderLearningPath() {
    if (!elPathGrid || !state.learningPath) return;
    const levels = state.learningPath.levels || [];
    const recId = computeRecommendedTopicId();

    elPathGrid.innerHTML = levels.map((lv) => {
      if (lv.type === 'link') {
        return `
          <a class="path-card" href="${escHtml(lv.href)}">
            <div class="path-top">
              <span class="path-lv">Level ${lv.level}</span>
              <span style="font-size:18px;">${escHtml(lv.icon || '🚀')}</span>
            </div>
            <div class="path-name">${escHtml(lv.titleEn)}</div>
            <div class="path-zh">${escHtml(displayZh(lv.titleZh || ''))}</div>
            <div class="path-foot" style="margin-top:auto;padding-top:4px;color:#1b5e20;">
              <span>${escHtml(lv.subtitleEn || '')}</span>
              <span>Open →</span>
            </div>
          </a>`;
      }

      const m = getLevelMastery(lv.topicId);
      const pctNum = Math.round(m.pct * 100);
      const starsCnt = pctNum >= 80 ? 3 : (pctNum >= 45 ? 2 : (pctNum > 0 ? 1 : 0));
      const starsStr = '★'.repeat(starsCnt) + '☆'.repeat(3 - starsCnt);
      const isRec = lv.topicId === recId;
      const isActive = state.activeViewMode === 'topic' && state.activeTopicId === lv.topicId;

      return `
        <button class="path-card${isActive ? ' active' : ''}${isRec ? ' recommended' : ''}" type="button" data-path-topic="${escHtml(lv.topicId)}">
          <div class="path-top">
            <span class="path-lv">Level ${lv.level}</span>
            ${isRec ? '<span class="path-rec-badge">✨ Next</span>' : `<span style="font-size:18px;">${escHtml(lv.icon || '🍎')}</span>`}
          </div>
          <div class="path-name">${escHtml(lv.icon || '')} ${escHtml(lv.titleEn)}</div>
          <div class="path-zh">${escHtml(displayZh(lv.titleZh || ''))}</div>
          <div class="path-prog-bar"><div class="path-prog-fill" style="width:${pctNum}%"></div></div>
          <div class="path-foot">
            <span>${m.mastered}/${m.total} mastered</span>
            <span style="color:#d97706;">${starsStr}</span>
          </div>
        </button>`;
    }).join('');
  }

  function renderCustomLists() {
    if (!elCustomListGrid) return;
    elCustomListCount.textContent = String(state.customLists.length);
    if (state.customLists.length === 0) {
      elCustomListGrid.innerHTML = `<p style="grid-column:1/-1;font-size:13.5px;color:#5a6d60;margin:4px 0;">No custom lists yet. Click <strong>+ New Word List</strong> to create your child's weekly Chinese school vocabulary list!</p>`;
      return;
    }

    elCustomListGrid.innerHTML = state.customLists.map((list) => {
      const preview = (list.words || []).slice(0, 8).map((w) => displayZh(w)).join(' · ');
      const wsHref = `./worksheet/index.html?chars=${encodeURIComponent((list.words || []).map((w) => displayZh(w)).join(''))}&title=${encodeURIComponent(list.name)}`;
      return `
        <div class="custom-list-card${list.pinned ? ' pinned' : ''}" data-cl-id="${escHtml(list.id)}">
          <div class="cl-title">
            <span>${list.pinned ? '📌 ' : '⭐ '}${escHtml(list.name)}</span>
            <span style="font-size:12px;color:#5a6d60;">${(list.words || []).length} words</span>
          </div>
          <div class="cl-preview">${escHtml(preview)}${(list.words || []).length > 8 ? ' …' : ''}</div>
          <div class="cl-btns">
            <button class="cl-btn primary" type="button" data-cl-action="study">👆 Study</button>
            <button class="cl-btn" type="button" data-cl-action="pin">${list.pinned ? 'Unpin Today' : '📌 Pin Today'}</button>
            <a class="cl-btn" href="${wsHref}">🖨️ Worksheet</a>
            <button class="cl-btn" type="button" data-cl-action="share">🔗 Share</button>
            <button class="cl-btn" type="button" data-cl-action="edit">✏️</button>
            <button class="cl-btn danger" type="button" data-cl-action="delete">🗑️</button>
          </div>
        </div>`;
    }).join('');
  }

  function openCustomListCards(listId) {
    const list = state.customLists.find((l) => l.id === listId);
    if (!list) return;
    stopAudio();
    state.activeViewMode = 'custom';
    state.activeCustomListId = listId;
    state.cards = (list.words || []).map((w, i) => makeCardFromChineseWord(w, i)).filter(Boolean);
    elTopicBadge.textContent = `· ⭐ ${list.name} (${state.cards.length} words)`;
    elTopicSubtitle.textContent = 'Custom parent word list — tap any card for Taiwan Mandarin audio & memory tricks, or play Listen & Find!';
    if (elActiveTopicWorksheetLink) {
      elActiveTopicWorksheetLink.href = `./worksheet/index.html?chars=${encodeURIComponent(state.cards.map((c) => displayZh(c.zh)).join(''))}&title=${encodeURIComponent(list.name)}`;
    }
    renderTopicBar();
    renderLearningPath();
    renderCards();
    if (state.quizMode) pickNextQuizCard();
  }

  function openTodayPlanCards(startQuiz = false) {
    if (!state.todayCards.length) return;
    stopAudio();
    state.activeViewMode = 'today';
    state.cards = state.todayCards.slice();
    elTopicBadge.textContent = `· 🎯 Today's 5-Min Plan (${state.cards.length} words)`;
    elTopicSubtitle.textContent = 'Adaptive daily focus — review tricky words and learn new ones to build your streak!';
    if (elActiveTopicWorksheetLink) {
      elActiveTopicWorksheetLink.href = elTodayTraceLink.href;
    }
    renderTopicBar();
    renderLearningPath();
    renderCards();
    if (startQuiz) setQuizMode(true);
    else if (state.quizMode) pickNextQuizCard();
    elCardsGrid.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function handleQuizTap(card, cardEl) {
    if (!state.quizTarget || state.quizLocked) return;
    if (card.id === state.quizTarget.id) {
      state.quizLocked = true;
      state.stars += 1;
      elStarCounter.textContent = `⭐ ${state.stars}`;
      elQuizPrompt.textContent = `🎉 Awesome! That's ${card.en} (${displayZh(card.zh)})!`;
      cardEl.classList.remove('correct', 'shaking');
      void cardEl.offsetWidth;
      cardEl.classList.add('correct');
      playToneSfx(true);
      burstConfetti(cardEl);
      updateWordProgress(card.zh, 'quiz_correct');
      setTimeout(() => {
        cardEl.classList.remove('correct');
        if (state.quizMode) pickNextQuizCard();
      }, 1150);
    } else {
      cardEl.classList.remove('shaking');
      void cardEl.offsetWidth;
      cardEl.classList.add('shaking');
      playToneSfx(false);
      updateWordProgress(state.quizTarget.zh, 'quiz_wrong');
      elQuizPrompt.textContent = 'Oops, try again! Tap 🔊 Listen Again for a hint.';
      setTimeout(() => cardEl.classList.remove('shaking'), 450);
    }
  }

  // ============================================================
  // INTERACTIVE TRACING MODAL (Hanzi Writer + 💡 记忆条 + Mastered)
  // ============================================================
  const STROKE_CDN_BASES = [
    'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/',
    'https://cdn.jsdelivr.net/npm/hanzi-writer-data@latest/',
    'https://unpkg.com/hanzi-writer-data@2.0/'
  ];

  const PICTOGRAPH_SHAPES = {
    '日': '象形字：像一轮圆圆的太阳，中间一横象征太阳的光芒。',
    '月': '象形字：像一弯新月，里面两横像月面上的阴影。',
    '山': '象形字：中间高、两边低，像三座连绵的山峰。',
    '水': '象形字：中间是主流，两侧点撇像飞溅的水花。',
    '火': '象形字：中间像人字形木柴，左右两点像跳动的火苗。',
    '木': '象形字：一竖是树干，一横是树枝，撇捺是扎入土里的树根。',
    '人': '象形字：一撇一捺相互支撑，像侧身站立行走的人。',
    '大': '象形字：像一个人张开双臂、迈开双腿，表示“大”。',
    '小': '象形字：中间一竖钩加左右两点，像三粒细小的沙尘。',
    '口': '象形字：方方正正，像一张张开的嘴巴。',
    '手': '象形字：上面撇横像张开的手指，弯钩像手腕。',
    '雨': '象形字：顶部一横像天空，框内四点像落下的雨滴。'
  };

  async function fetchTraceStrokeData(ch) {
    if (state.trace.strokeCache.has(ch)) return state.trace.strokeCache.get(ch);
    const tryChar = async (c) => {
      const encoded = encodeURIComponent(c);
      for (const base of STROKE_CDN_BASES) {
        try {
          const res = await fetch(`${base}${encoded}.json`);
          if (res.ok) {
            const data = await res.json();
            if (data && Array.isArray(data.strokes) && data.strokes.length > 0) return data;
          }
        } catch {}
      }
      return null;
    };
    let data = await tryChar(ch);
    if (!data) {
      const simp = toSimp(ch);
      if (simp && simp !== ch) data = await tryChar(simp);
    }
    if (data) state.trace.strokeCache.set(ch, data);
    return data;
  }

  function lookupTraceMnemonic(ch, card) {
    if (!state.lexiconMap) return null;
    const simpCh = toSimp(ch);
    const tradCh = toTrad(ch);
    const direct = state.lexiconMap.get(ch) || state.lexiconMap.get(simpCh) || state.lexiconMap.get(tradCh);
    if (direct && ((direct.easy && direct.easy.html) || (direct.strict && direct.strict.html))) {
      return {
        html: formatMnemonicHtml((direct.easy && direct.easy.html) || (direct.strict && direct.strict.html)),
        prefix: ''
      };
    }
    if (card && card.zh) {
      const wordSimp = toSimp(card.zh);
      const wordHit = state.lexiconMap.get(card.zh) || state.lexiconMap.get(wordSimp) || state.lexiconMap.get(toTrad(card.zh));
      if (wordHit && ((wordHit.easy && wordHit.easy.html) || (wordHit.strict && wordHit.strict.html))) {
        return {
          html: formatMnemonicHtml((wordHit.easy && wordHit.easy.html) || (wordHit.strict && wordHit.strict.html)),
          prefix: `[${displayZh(wordHit.hanzi)}] `
        };
      }
    }
    for (const it of state.lexiconMap.values()) {
      if (!it || !it.hanzi) continue;
      const hz = it.hanzi.trim();
      if (hz.length <= 2 && (hz.includes(ch) || toSimp(hz).includes(simpCh))) {
        const rawHtml = (it.easy && it.easy.html) || (it.strict && it.strict.html);
        if (rawHtml) {
          return {
            html: formatMnemonicHtml(rawHtml),
            prefix: `[${displayZh(hz)}] `
          };
        }
      }
    }
    return null;
  }

  async function updateTraceMemoryContent(ch) {
    if (!elTmMemSound || !elTmMemShape) return;
    const card = state.trace.card;
    const comp = compileZh(ch);
    const mn = lookupTraceMnemonic(ch, card);
    if (mn && mn.html) {
      elTmMemSound.innerHTML = mn.prefix
        ? `<span style="color:#475569;font-size:12px;">${escHtml(mn.prefix)}</span>${mn.html}`
        : mn.html;
    } else {
      elTmMemSound.textContent = comp.tp
        ? `Trees Pinyin™: ${comp.tp} (${comp.py})`
        : '读音记忆句即将上线';
    }

    if (elTmMemShapeRow) elTmMemShapeRow.style.display = 'none';
    elTmMemShape.innerHTML = '';

    let rendered = false;
    if (window.TreesEtymology && typeof window.TreesEtymology.renderKidsCompact === 'function') {
      rendered = await window.TreesEtymology.renderKidsCompact(elTmMemShape, ch, { displayChar: ch });
    }
    if (rendered) {
      if (elTmMemShapeRow) elTmMemShapeRow.style.display = 'flex';
      return;
    }

    const simpCh = toSimp(ch);
    const shapeStory = PICTOGRAPH_SHAPES[ch] || PICTOGRAPH_SHAPES[simpCh];
    if (shapeStory) {
      elTmMemShape.textContent = shapeStory;
      if (elTmMemShapeRow) elTmMemShapeRow.style.display = 'flex';
    }
  }

  function setTraceMemoryOpen(open) {
    state.trace.memoryOpen = Boolean(open);
    if (elTmMemoryDrawer) elTmMemoryDrawer.classList.toggle('open', state.trace.memoryOpen);
    if (elTmMemoryBtn) elTmMemoryBtn.setAttribute('aria-expanded', state.trace.memoryOpen ? 'true' : 'false');
  }

  function renderTraceCharTabs() {
    if (!elTmCharTabs) return;
    const chars = state.trace.chars;
    if (chars.length <= 1) {
      elTmCharTabs.style.display = 'none';
      elTmCharTabs.innerHTML = '';
      return;
    }
    elTmCharTabs.style.display = 'flex';
    elTmCharTabs.innerHTML = chars.map((ch, idx) => {
      const isActive = idx === state.trace.charIdx;
      const isDone = state.trace.completedIndices.has(idx);
      return `<button class="tm-char-tab${isActive ? ' active' : ''}${isDone ? ' done' : ''}" type="button" data-trace-char-idx="${idx}">${escHtml(ch)}${isDone ? '<span class="tm-chk">✓</span>' : ''}</button>`;
    }).join('');
  }

  async function loadTraceCharacter(idx) {
    const chars = state.trace.chars;
    if (!chars.length) return;
    state.trace.charIdx = Math.max(0, Math.min(idx, chars.length - 1));
    const ch = chars[state.trace.charIdx];
    const seq = ++state.trace.loadSeq;

    renderTraceCharTabs();
    elTmCanvas.innerHTML = '';
    elTmStatus.className = 'tm-status';
    elTmStatus.textContent = `Loading strokes for 「${ch}」…`;

    const strokeData = await fetchTraceStrokeData(ch);
    if (seq !== state.trace.loadSeq) return;

    state.trace.currentStrokeCount = (strokeData && strokeData.strokes) ? strokeData.strokes.length : 0;
    state.trace.currentRadCount = (strokeData && strokeData.radStrokes) ? strokeData.radStrokes.length : 0;
    updateTraceMemoryContent(ch);

    if (!strokeData || !window.HanziWriter) {
      elTmStatus.textContent = `Stroke data unavailable for 「${ch}」. Try another character!`;
      return;
    }

    elTmStatus.textContent = `Trace 「${ch}」 (0 / ${strokeData.strokes.length} strokes)`;
    state.trace.writer = window.HanziWriter.create(elTmCanvas, ch, {
      width: 260,
      height: 260,
      padding: 16,
      showOutline: true,
      showCharacter: false,
      strokeColor: '#1b5e20',
      outlineColor: '#cbd5e1',
      drawingColor: '#15803d',
      drawingWidth: 22,
      highlightColor: '#f59e0b',
      showHintAfterMisses: 2,
      highlightOnComplete: true,
      charDataLoader: (_char, onComplete) => onComplete(strokeData)
    });

    startTraceQuiz(ch, strokeData.strokes.length);
  }

  function startTraceQuiz(ch, totalStrokes) {
    if (!state.trace.writer) return;
    elTmStatus.className = 'tm-status';
    elTmStatus.textContent = `Trace 「${ch}」 (0 / ${totalStrokes} strokes)`;
    state.trace.writer.quiz({
      showHintAfterMisses: 2,
      onCorrectStroke: (data) => {
        const done = (data.strokeNum || 0) + 1;
        elTmStatus.textContent = `Great! 「${ch}」 (${done} / ${totalStrokes} strokes)`;
      },
      onMistake: () => {
        elTmStatus.textContent = `Try following the glowing stroke for 「${ch}」!`;
      },
      onComplete: () => {
        handleTraceCharComplete(ch);
      }
    });
  }

  function handleTraceCharComplete(ch) {
    const t = state.trace;
    t.completedIndices.add(t.charIdx);
    renderTraceCharTabs();
    playToneSfx(true);

    const allDone = t.chars.every((_, i) => t.completedIndices.has(i));
    if (allDone) {
      elTmStatus.className = 'tm-status success';
      elTmStatus.textContent = `🎉 Awesome! 「${displayZh(t.card.zh)}」 Mastered!`;
      state.stars += 1;
      if (elStarCounter) elStarCounter.textContent = `⭐ ${state.stars}`;
      burstConfetti(elTraceModalCard);
      updateWordProgress(t.card.zh, 'trace_complete');
      showToast(`🎉 Mastered "${displayZh(t.card.zh)}"! Synced with Today's Plan!`);
    } else {
      elTmStatus.className = 'tm-status success';
      elTmStatus.textContent = `✨ Nice! 「${ch}」 done — next character…`;
      const nextIdx = t.chars.findIndex((_, i) => !t.completedIndices.has(i));
      if (nextIdx >= 0) {
        setTimeout(() => {
          if (elTraceModal.classList.contains('open')) loadTraceCharacter(nextIdx);
        }, 700);
      }
    }
  }

  async function openTraceModal(card, queue = []) {
    if (!card || !elTraceModal) return;
    await ensureLexicon();
    const list = (Array.isArray(queue) && queue.length) ? queue : [card];
    const idx = Math.max(0, list.findIndex((c) => c.id === card.id || c.zh === card.zh));

    state.trace.queue = list;
    state.trace.queueIdx = idx;
    state.trace.card = card;
    const disp = displayZh(card.zh);
    state.trace.chars = Array.from(disp).filter((c) => HAS_ZH.test(c));
    state.trace.charIdx = 0;
    state.trace.completedIndices = new Set();

    const comp = compileZh(card.zh);
    elTmEn.textContent = `${card.emoji ? `${card.emoji} ` : ''}${card.en || disp}`;
    elTmSub.innerHTML = `${escHtml(comp.tp)}<span class="tm-py">${escHtml(comp.py)}</span>`;

    setTraceMemoryOpen(false);
    if (elTmNextWordBtn) {
      elTmNextWordBtn.style.display = list.length > 1 ? 'inline-flex' : 'none';
    }

    elTraceModal.classList.add('open');
    speakChineseCard(card);
    await loadTraceCharacter(0);
  }

  function closeTraceModal() {
    if (elTraceModal) elTraceModal.classList.remove('open');
    state.trace.writer = null;
    state.trace.isDrawing = false;
  }

  // Rendering
  function renderTopicBar() {
    const topics = (state.catalog && state.catalog.topics) || [];
    elTopicBar.innerHTML = topics.map((t) => {
      const isActive = t.id === state.activeTopicId;
      return `
        <button class="topic-pill${isActive ? ' active' : ''}" type="button" data-topic-id="${escHtml(t.id)}" role="tab" aria-selected="${isActive}">
          <span class="t-icon">${escHtml(t.icon || '🎈')}</span>
          <span>${escHtml(t.titleEn)}</span>
          <span class="t-cnt">${escHtml(displayZh(t.titleZh || ''))}</span>
        </button>`;
    }).join('');
  }

  function renderCards() {
    elCardsGrid.innerHTML = state.cards.map((card) => {
      const comp = compileZh(card.zh);
      const imgUrl = card.isCustom ? '' : resolveCardImageUrl(card);
      const dispZh = displayZh(card.zh);
      const rec = getWordRecord(card.zh);
      const badgeHtml = rec.status === 'mastered'
        ? '<span class="mastery-badge mastered">★ Mastered</span>'
        : (rec.status === 'learning' ? '<span class="mastery-badge learning">◐ Learning</span>' : '');
      return `
        <article class="kid-card" data-card-id="${escHtml(card.id)}">
          ${badgeHtml}
          <button class="trace-btn" type="button" data-trace-id="${escHtml(card.id)}" title="Interactive Trace &amp; Write (互动描红)">✍️</button>
          <button class="trick-btn" type="button" data-trick-id="${escHtml(card.id)}" title="Memory Trick">💡</button>
          <div class="card-visual" data-speak-zh="${escHtml(card.id)}">
            <span class="card-emoji" aria-hidden="true">${escHtml(card.emoji || '🌟')}</span>
            ${imgUrl ? `<img class="card-img" src="${escHtml(imgUrl)}" alt="${escHtml(card.en)}" loading="lazy" onload="this.classList.add('loaded')" onerror="this.remove()" />` : ''}
          </div>
          <button class="layer-en" type="button" data-speak-en="${escHtml(card.id)}" title="Tap to hear English">
            <span>${escHtml(card.en)}</span>
            <span class="en-spk">🔊</span>
          </button>
          <div class="zh-tap-zone" data-speak-zh="${escHtml(card.id)}" title="Tap to hear Taiwan Mandarin">
            <div class="layer-tp">${escHtml(comp.tp)}</div>
            <div class="layer-py">${escHtml(comp.py)}</div>
            <div class="layer-hz">${escHtml(dispZh)}</div>
          </div>
        </article>`;
    }).join('');
    syncVisibilityClasses();
  }

  function syncVisibilityClasses() {
    elStage.classList.toggle('hide-tp', !state.showTp);
    elStage.classList.toggle('hide-py', !state.showPy);
    elStage.classList.toggle('hide-en', !state.showEn);
    elToggleTpBtn.classList.toggle('on', state.showTp);
    elTogglePyBtn.classList.toggle('on', state.showPy);
    elToggleEnBtn.classList.toggle('on', state.showEn);
    elSpeedBtn.textContent = state.speed === 0.75 ? '🐢 0.75x Slow' : '⚡ 1.0x Normal';
    elSpeedBtn.classList.toggle('on', state.speed === 0.75);
  }

  async function selectTopic(topicId) {
    stopAudio();
    const meta = ((state.catalog && state.catalog.topics) || []).find((t) => t.id === topicId);
    if (!meta) return;

    let topicData = state.topicCache.get(topicId);
    if (!topicData) {
      elCardsGrid.innerHTML = '<p style="grid-column:1/-1;text-align:center;color:#5a6d60;padding:30px 0;">Loading picture cards…</p>';
      const r = await fetch(meta.dataUrl, { cache: 'no-store' });
      if (!r.ok) {
        elCardsGrid.innerHTML = '<p style="grid-column:1/-1;text-align:center;color:#b91c1c;padding:30px 0;">Could not load cards.</p>';
        return;
      }
      topicData = await r.json();
      state.topicCache.set(topicId, topicData);
    }

    state.activeViewMode = 'topic';
    state.activeTopicId = topicId;
    state.activeTopic = topicData;
    state.cards = Array.isArray(topicData.cards) ? topicData.cards : [];

    elTopicBadge.textContent = `· ${meta.icon || ''} ${meta.titleEn} (${displayZh(meta.titleZh || '')})`;
    if (meta.subtitleEn) elTopicSubtitle.textContent = meta.subtitleEn;
    if (elActiveTopicWorksheetLink) {
      elActiveTopicWorksheetLink.href = `./worksheet/index.html?chars=${encodeURIComponent(state.cards.map((c) => displayZh(c.zh)).join(''))}&title=${encodeURIComponent(`${meta.titleEn} Practice Sheet`)}`;
    }

    renderTopicBar();
    renderLearningPath();
    renderCards();

    if (state.quizMode) pickNextQuizCard();
  }

  function triggerBounce(cardEl) {
    if (!cardEl) return;
    cardEl.classList.remove('bouncing');
    void cardEl.offsetWidth;
    cardEl.classList.add('bouncing');
    setTimeout(() => cardEl.classList.remove('bouncing'), 450);
  }

  // Event bindings
  elTopicBar.addEventListener('click', (ev) => {
    const pill = ev.target.closest('.topic-pill');
    if (pill && pill.dataset.topicId) selectTopic(pill.dataset.topicId);
  });

  elGameModeBtn.addEventListener('click', () => setQuizMode(!state.quizMode));
  elQuizReplayBtn.addEventListener('click', () => {
    if (state.quizTarget) speakChineseCard(state.quizTarget);
  });
  elQuizSkipBtn.addEventListener('click', () => {
    if (state.quizMode) pickNextQuizCard();
  });

  elSpeedBtn.addEventListener('click', () => {
    state.speed = state.speed === 1.0 ? 0.75 : 1.0;
    syncVisibilityClasses();
  });

  elToggleTpBtn.addEventListener('click', () => {
    state.showTp = !state.showTp;
    syncVisibilityClasses();
  });
  elTogglePyBtn.addEventListener('click', () => {
    state.showPy = !state.showPy;
    syncVisibilityClasses();
  });
  elToggleEnBtn.addEventListener('click', () => {
    state.showEn = !state.showEn;
    syncVisibilityClasses();
  });

  elCardsGrid.addEventListener('click', (ev) => {
    const cardEl = ev.target.closest('.kid-card');
    if (!cardEl) return;
    const card = state.cards.find((c) => c.id === cardEl.dataset.cardId);
    if (!card) return;

    // Quiz Mode: tapping anywhere on the card checks the answer
    if (state.quizMode) {
      handleQuizTap(card, cardEl);
      return;
    }

    // Tap-to-Read Mode:
    const traceBtn = ev.target.closest('.trace-btn');
    if (traceBtn) {
      openTraceModal(card, state.cards);
      return;
    }

    const trickBtn = ev.target.closest('.trick-btn');
    if (trickBtn) {
      openMemoryModal(card.zh, card.en);
      return;
    }

    const enBtn = ev.target.closest('[data-speak-en]');
    if (enBtn) {
      triggerBounce(cardEl);
      speakEnglishCard(card);
      updateWordProgress(card.zh, 'tap');
      showTrickDock(card);
      return;
    }

    // Picture or Mandarin 3 layers -> bounce + Taiwan Female Mandarin + progress + live Memory Trick bar
    triggerBounce(cardEl);
    speakChineseCard(card);
    updateWordProgress(card.zh, 'tap');
    showTrickDock(card);
  });

  // Today's Plan, Learning Path & Custom Lists Events
  if (elTodayStudyBtn) elTodayStudyBtn.addEventListener('click', () => openTodayPlanCards(false));
  if (elTodayQuizBtn) elTodayQuizBtn.addEventListener('click', () => openTodayPlanCards(true));
  if (elTodayInteractiveTraceBtn) {
    elTodayInteractiveTraceBtn.addEventListener('click', () => {
      if (!state.todayCards.length) return;
      const nextUnmastered = state.todayCards.find((c) => getWordRecord(c.zh).status !== 'mastered') || state.todayCards[0];
      openTraceModal(nextUnmastered, state.todayCards);
    });
  }
  if (elTodayWordsRow) {
    elTodayWordsRow.addEventListener('click', (ev) => {
      const chip = ev.target.closest('.today-word-chip');
      if (!chip) return;
      const zh = chip.dataset.todayZh;
      const card = state.todayCards.find((c) => c.zh === zh);
      if (card) {
        speakChineseCard(card);
        updateWordProgress(card.zh, 'tap');
        showTrickDock(card);
      }
    });
  }

  if (elPathGrid) {
    elPathGrid.addEventListener('click', (ev) => {
      const btn = ev.target.closest('.path-card[data-path-topic]');
      if (btn && btn.dataset.pathTopic) selectTopic(btn.dataset.pathTopic);
    });
  }

  if (elToggleCustomPanelBtn) {
    elToggleCustomPanelBtn.addEventListener('click', () => {
      elCustomPanel.classList.toggle('open');
    });
  }

  if (elNewCustomListBtn) {
    elNewCustomListBtn.addEventListener('click', () => {
      state.editingCustomListId = null;
      elClNameInput.value = '';
      elClWordsInput.value = '';
      elCustomListForm.classList.add('open');
      elClNameInput.focus();
    });
  }
  if (elClCancelBtn) {
    elClCancelBtn.addEventListener('click', () => elCustomListForm.classList.remove('open'));
  }

  if (elCustomListForm) {
    elCustomListForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const name = elClNameInput.value.trim();
      const rawWords = elClWordsInput.value.split(/[\s,，、;；\n]+/).map((w) => w.replace(/[^\u4e00-\u9fff]/g, '')).filter(Boolean);
      const uniqueWords = Array.from(new Set(rawWords.map((w) => toSimp(w))));
      if (!name || uniqueWords.length === 0) {
        showToast('Please enter a list name and at least 1 Chinese word.');
        return;
      }
      if (state.editingCustomListId) {
        const target = state.customLists.find((l) => l.id === state.editingCustomListId);
        if (target) { target.name = name; target.words = uniqueWords; }
      } else {
        state.customLists.unshift({
          id: `cl_${Date.now().toString(36)}`,
          name,
          words: uniqueWords,
          pinned: false,
          createdAt: Date.now()
        });
      }
      saveCustomLists();
      elCustomListForm.classList.remove('open');
      renderCustomLists();
      buildTodaysPlan();
      showToast(`✅ Saved "${name}" (${uniqueWords.length} words)`);
    });
  }

  if (elCustomListGrid) {
    elCustomListGrid.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-cl-action]');
      const card = ev.target.closest('.custom-list-card');
      if (!btn || !card) return;
      const id = card.dataset.clId;
      const list = state.customLists.find((l) => l.id === id);
      if (!list) return;
      const action = btn.dataset.clAction;

      if (action === 'study') {
        openCustomListCards(id);
      } else if (action === 'pin') {
        const nextPin = !list.pinned;
        state.customLists.forEach((l) => { l.pinned = (l.id === id) ? nextPin : false; });
        saveCustomLists();
        renderCustomLists();
        buildTodaysPlan();
        showToast(nextPin ? `📌 Pinned "${list.name}" to Today's Plan!` : 'Unpinned from Today\'s Plan');
      } else if (action === 'share') {
        const payload = encodeURIComponent(JSON.stringify({ n: list.name, w: list.words }));
        const url = `${window.location.origin}${window.location.pathname}#custom=${payload}`;
        try {
          await navigator.clipboard.writeText(url);
          showToast('🔗 Shareable link copied! Open on any phone or iPad.');
        } catch {
          window.prompt('Copy this shareable link:', url);
        }
      } else if (action === 'edit') {
        state.editingCustomListId = id;
        elClNameInput.value = list.name;
        elClWordsInput.value = (list.words || []).map((w) => displayZh(w)).join(', ');
        elCustomListForm.classList.add('open');
        elClNameInput.focus();
      } else if (action === 'delete') {
        state.customLists = state.customLists.filter((l) => l.id !== id);
        saveCustomLists();
        renderCustomLists();
        buildTodaysPlan();
        showToast('🗑️ Custom list deleted');
      }
    });
  }

  if (elExportBackupBtn) {
    elExportBackupBtn.addEventListener('click', () => {
      const backup = {
        version: 1,
        exportedAt: new Date().toISOString(),
        progress: state.progress,
        customLists: state.customLists
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `treespinyin-kids-backup-${todayIso()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      showToast('⬇ Backup JSON downloaded!');
    });
  }

  if (elImportBackupBtn && elImportBackupInput) {
    elImportBackupBtn.addEventListener('click', () => elImportBackupInput.click());
    elImportBackupInput.addEventListener('change', async () => {
      const file = elImportBackupInput.files && elImportBackupInput.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (data && data.progress && typeof data.progress.words === 'object') {
          state.progress = { ...state.progress, ...data.progress };
          saveProgress();
        }
        if (data && Array.isArray(data.customLists)) {
          state.customLists = data.customLists;
          saveCustomLists();
        }
        renderCustomLists();
        renderLearningPath();
        buildTodaysPlan();
        renderCards();
        showToast('✅ Backup restored successfully!');
      } catch {
        showToast('⚠️ Invalid backup JSON file.');
      }
      elImportBackupInput.value = '';
    });
  }

  // Bottom Memory Trick Dock events
  elDockSpeakBtn.addEventListener('click', () => {
    if (state.dockCard) speakChineseCard(state.dockCard);
  });
  if (elDockTraceBtn) {
    elDockTraceBtn.addEventListener('click', () => {
      if (state.dockCard) openTraceModal(state.dockCard, state.cards);
    });
  }
  elDockMoreBtn.addEventListener('click', () => {
    if (state.dockCard) openMemoryModal(state.dockCard.zh, state.dockCard.en);
  });
  elDockToneBtn.addEventListener('click', () => {
    if (state.dockCard) {
      openMemoryModal(state.dockCard.zh, state.dockCard.en).then(() => toggleToneStory());
    }
  });
  elDockCloseBtn.addEventListener('click', hideTrickDock);

  // Click outside bottom trick dock to auto-close
  document.addEventListener('mousedown', (ev) => {
    if (!elTrickDock || !elTrickDock.classList.contains('open')) return;
    if (ev.target && ev.target.closest && ev.target.closest('#trickDock, .kid-card, .today-word-chip, #wordModal, #traceModal')) return;
    hideTrickDock();
  }, true);

  // Interactive Tracing Modal events (with anti-accidental-touch guard for 💡 记忆条)
  if (elTmCanvasBox) {
    elTmCanvasBox.addEventListener('pointerdown', () => { state.trace.isDrawing = true; });
  }
  window.addEventListener('pointerup', () => {
    if (state.trace.isDrawing) {
      state.trace.isDrawing = false;
      state.trace.lastDrawEndTs = Date.now();
    }
  });
  window.addEventListener('pointercancel', () => {
    if (state.trace.isDrawing) {
      state.trace.isDrawing = false;
      state.trace.lastDrawEndTs = Date.now();
    }
  });

  if (elTmMemoryBtn) {
    elTmMemoryBtn.addEventListener('click', () => {
      // Anti-accidental-touch: ignore clicks fired immediately after a canvas drawing stroke
      if (state.trace.isDrawing || (Date.now() - state.trace.lastDrawEndTs < 350)) return;
      setTraceMemoryOpen(!state.trace.memoryOpen);
    });
  }
  if (elCloseTraceModal) elCloseTraceModal.addEventListener('click', closeTraceModal);
  if (elTraceModal) {
    elTraceModal.addEventListener('click', (ev) => {
      if (ev.target === elTraceModal) closeTraceModal();
    });
  }
  if (elTmSpeakBtn) {
    elTmSpeakBtn.addEventListener('click', () => {
      if (state.trace.card) speakChineseCard(state.trace.card);
    });
  }
  if (elTmCharTabs) {
    elTmCharTabs.addEventListener('click', (ev) => {
      const tab = ev.target.closest('.tm-char-tab');
      if (tab && tab.dataset.traceCharIdx != null) {
        loadTraceCharacter(Number(tab.dataset.traceCharIdx));
      }
    });
  }
  if (elTmAnimateBtn) {
    elTmAnimateBtn.addEventListener('click', () => {
      if (!state.trace.writer) return;
      const ch = state.trace.chars[state.trace.charIdx];
      state.trace.writer.animateCharacter({
        onComplete: () => startTraceQuiz(ch, state.trace.currentStrokeCount || 1)
      });
    });
  }
  if (elTmHintBtn) {
    elTmHintBtn.addEventListener('click', () => {
      if (!state.trace.writer) return;
      state.trace.writer.showOutline();
      if (typeof state.trace.writer.highlightStroke === 'function') {
        state.trace.writer.highlightStroke(0);
      }
    });
  }
  if (elTmRetryBtn) {
    elTmRetryBtn.addEventListener('click', () => {
      loadTraceCharacter(state.trace.charIdx);
    });
  }
  if (elTmNextWordBtn) {
    elTmNextWordBtn.addEventListener('click', () => {
      const q = state.trace.queue;
      if (!q.length) return;
      const nextIdx = (state.trace.queueIdx + 1) % q.length;
      openTraceModal(q[nextIdx], q);
    });
  }

  // Memory Modal events
  elCloseWordModal.addEventListener('click', closeMemoryModal);
  elWordModal.addEventListener('click', (ev) => {
    if (ev.target === elWordModal) closeMemoryModal();
  });
  elWmSpeakBtn.addEventListener('click', () => {
    if (state.modalEntry) speakChineseCard(state.modalEntry.zh);
  });
  elWmToneBtn.addEventListener('click', toggleToneStory);
  elWmChips.addEventListener('click', (ev) => {
    const chip = ev.target.closest('.char-chip');
    if (chip && chip.dataset.ch) openMemoryModal(chip.dataset.ch, '');
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if (elWordModal.classList.contains('open')) closeMemoryModal();
      if (elTraceModal && elTraceModal.classList.contains('open')) closeTraceModal();
    }
  });

  // Sync with global topbar language/script selector (Default: Traditional; 简体中文 -> Simplified)
  window.addEventListener('tp-lang-change', (ev) => {
    const lang = ev && ev.detail && ev.detail.lang;
    const nextScript = lang === 'zh-CN' ? 'simp' : 'trad';
    if (state.scriptMode !== nextScript) {
      state.scriptMode = nextScript;
      syncVisibilityClasses();
      if (state.catalog) renderTopicBar();
      renderLearningPath();
      renderTodaysPlanUI();
      renderCustomLists();
      if (state.cards.length) renderCards();
      if (state.dockCard) showTrickDock(state.dockCard);
      if (state.activeTopic && state.catalog && state.activeViewMode === 'topic') {
        const meta = (state.catalog.topics || []).find((t) => t.id === state.activeTopicId);
        if (meta) elTopicBadge.textContent = `· ${meta.icon || ''} ${meta.titleEn} (${displayZh(meta.titleZh || '')})`;
      }
    }
  });

  // Boot
  async function init() {
    if (window.TreesSiteNav) {
      state.scriptMode = window.TreesSiteNav.getScriptMode();
    }
    try {
      const [catRes, pathRes] = await Promise.all([
        fetch(CATALOG_URL, { cache: 'no-store' }),
        fetch(LEARNING_PATH_URL, { cache: 'no-store' })
      ]);
      if (!catRes.ok) throw new Error('Catalog load failed');
      state.catalog = await catRes.json();
      if (pathRes.ok) state.learningPath = await pathRes.json();

      // Pre-load all official topic JSONs + 6,734 lexicon in parallel so Learning Path progress & Today's Plan are instant
      const topics = (state.catalog.topics || []);
      await Promise.all([
        ensureLexicon(),
        ...topics.map(async (t) => {
          try {
            const tr = await fetch(t.dataUrl, { cache: 'no-store' });
            if (tr.ok) state.topicCache.set(t.id, await tr.json());
          } catch {}
        })
      ]);

      // Check for shared custom list in URL hash: #custom=...
      let sharedListId = null;
      const hash = window.location.hash || '';
      if (hash.startsWith('#custom=')) {
        try {
          const decoded = JSON.parse(decodeURIComponent(hash.slice('#custom='.length)));
          if (decoded && decoded.n && Array.isArray(decoded.w) && decoded.w.length > 0) {
            const exists = state.customLists.find((l) => l.name === decoded.n);
            if (exists) {
              sharedListId = exists.id;
            } else {
              sharedListId = `cl_${Date.now().toString(36)}`;
              state.customLists.unshift({
                id: sharedListId,
                name: String(decoded.n).slice(0, 40),
                words: decoded.w.map((w) => toSimp(String(w).replace(/[^\u4e00-\u9fff]/g, ''))).filter(Boolean),
                pinned: false,
                createdAt: Date.now()
              });
              saveCustomLists();
              showToast(`🔗 Imported shared list "${decoded.n}"!`);
            }
          }
        } catch {}
      }

      renderCustomLists();
      buildTodaysPlan();
      renderLearningPath();

      if (sharedListId) {
        openCustomListCards(sharedListId);
      } else {
        const recId = computeRecommendedTopicId();
        await selectTopic(recId || (topics[0] && topics[0].id));
      }
    } catch (err) {
      elCardsGrid.innerHTML = '<p style="grid-column:1/-1;text-align:center;color:#b91c1c;padding:30px 0;">Unable to load Kids Picture Cards.</p>';
      console.error(err);
    }
  }

  init();
})();
