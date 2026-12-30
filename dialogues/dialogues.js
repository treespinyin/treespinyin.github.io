(() => {
  'use strict';

  const CATALOG_URL = '../data/dialogues/catalog.json';
  const LEXICON_URL = '../data/mnemonics.json';
  const EN_PHRASES_URL = '../data/en_phrases.json';
  const TONE_CHAINS_URL = '../data/tone_chains.json';
  const MASTERED_KEY = 'tp_dialogues_mastered_v1';
  const HAS_ZH = /[\u4e00-\u9fff]/;

  const CORE_EN_PHRASES = [
    'excuse me', 'how much', 'how much money', 'how many', 'how are you', 'how long', 'how far',
    'thank you', 'thanks a lot', 'you are welcome', "you're welcome", 'no problem', 'never mind',
    'a bit', 'a little', 'a bit cheaper', 'too expensive', 'try on', 'fitting room', 'shopping bag',
    'pay by card', 'credit card', 'in total', 'give as a gift', 'check out', 'check in',
    'good morning', 'good afternoon', 'good evening', 'good night', 'see you', 'see you tomorrow',
    'nice to meet you', 'happy new year', 'merry christmas', 'happy birthday', 'take care',
    'of course', 'right now', 'just a moment', 'wait a moment', 'hold on', 'come in', 'sit down',
    'get up', 'wake up', 'go home', 'go out', 'look for', 'turn left', 'turn right', 'go straight'
  ];

  function loadMasteredScenes() {
    try {
      const raw = JSON.parse(localStorage.getItem(MASTERED_KEY) || '{}');
      return (raw && typeof raw === 'object') ? raw : {};
    } catch { return {}; }
  }

  function saveMasteredScenes(obj) {
    try { localStorage.setItem(MASTERED_KEY, JSON.stringify(obj)); } catch {}
  }

  const state = {
    catalog: null,
    bookCache: new Map(), // bookId -> bookJson
    activeBookId: null,
    activeDialogueId: null,
    activeDialogue: null,
    showTp: true,
    showPy: true,
    showEn: true,
    scriptMode: 'trad', // default Traditional; 'simp' when topbar selects 简体中文
    speed: 1.0, // 1.0 | 0.75
    isPlayingAll: false,
    playSessionId: 0,
    activeAudioEl: null,
    // Sight-Read & Roleplay Challenge Mode
    mode: 'study', // 'study' | 'sight-read' | 'roleplay'
    revealedLines: new Set(),
    nailedLines: new Set(),
    roleplayRunning: false,
    roleplayPausedIdx: -1,
    celebratedSceneKey: '',
    mastered: loadMasteredScenes(),
    // Lexicon & tone chains (lazy loaded)
    lexiconMap: null, // hanzi (simp & trad) -> entry
    enLexiconMap: null, // normalized english word/phrase -> entry[]
    enPhraseSet: new Set(CORE_EN_PHRASES), // 2-4 word English multi-word phrases
    lexiconPromise: null,
    toneChains: null,
    modalEntry: null,
    modalSenses: []
  };

  const $ = (id) => document.getElementById(id);
  const elSidebar = $('sidebar');
  const elMobileMenuBtn = $('mobileMenuBtn');
  const elMobileMenuLabel = $('mobileMenuLabel');
  const elMobileMenuChevron = $('mobileMenuChevron');
  const elSceneSearch = $('sceneSearchInput');
  const elCatalogTree = $('catalogTree');
  const elStagePanel = $('stagePanel');
  const elBadges = $('dialogueBadges');
  const elTitleEn = $('dialogueTitleEn');
  const elTitleZh = $('dialogueTitleZh');
  const elScenario = $('dialogueScenario');
  const elPlayAllBtn = $('playAllBtn');
  const elSpeedBtn = $('speedBtn');
  const elToggleTpBtn = $('toggleTpBtn');
  const elTogglePyBtn = $('togglePyBtn');
  const elToggleEnBtn = $('toggleEnBtn');
  const elChatBody = $('chatBody');
  const elModeBar = $('dialogueModeBar');
  const elModeProgressPill = $('modeProgressPill');
  const elSceneMasteredBadge = $('sceneMasteredBadge');
  const elSrCompleteModal = $('srCompleteModal');
  const elCloseSrCompleteModal = $('closeSrCompleteModal');
  const elSrCompleteTitle = $('srCompleteTitle');
  const elSrCompleteSub = $('srCompleteSub');
  const elSrShareBtn = $('srShareBtn');
  const elSrNextSceneBtn = $('srNextSceneBtn');
  const elSrDoneBtn = $('srDoneBtn');

  // Word Modal refs
  const elWordModal = $('wordModal');
  const elCloseWordModal = $('closeWordModal');
  const elWmSpeakBtn = $('wmSpeakBtn');
  const elWmEn = $('wmEn');
  const elWmTp = $('wmTp');
  const elWmMeta = $('wmMeta');
  const elWmToneBtn = $('wmToneBtn');
  const elWmSenses = $('wmSenses');
  const elWmTrick = $('wmTrick');
  const elWmToneStory = $('wmToneStory');
  const elWmEtymology = $('wmEtymology');
  const elWmEtymologyDrawer = $('wmEtymologyDrawer');
  const elWmSlowBtn = $('wmSlowBtn');
  const elWmMouthTip = $('wmMouthTip');
  const elWmToggleTrickBtn = $('wmToggleTrickBtn');
  const elWmToggleEtymBtn = $('wmToggleEtymBtn');
  const elWmChars = $('wmChars');
  const elWmChips = $('wmChips');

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

  function renderTpWithArrows(tpStr) {
    return String(tpStr || '').trim().split(/\s+/).filter(Boolean).map((syl) => {
      const m = syl.match(/^(.+?)([234])$/);
      if (!m) return escHtml(syl);
      const dir = m[2] === '2' ? '↗' : (m[2] === '3' ? '↘↗' : '↘');
      return `${escHtml(m[1])}${m[2]}<i class="tp-tone-dir" data-dir="${dir}"></i>`;
    }).join(' ');
  }

  function buildMouthTipHtml(tpStr) {
    const t = String(tpStr || '').trim();
    if (!t) return '';
    const cues = [];
    if (t.includes('(y)j')) cues.push('<b>(y)j</b>: hold silent "y" mouth shape before j');
    if (t.includes('ee(oo)')) cues.push('<b>ee(oo)</b>: say "ee" with rounded lips');
    if (t.includes('(r)th')) cues.push('<b>(r)th</b>: curl tongue back &amp; buzz (<i>pleasure</i>)');
    else if (t.includes('(r)s')) cues.push('<b>(r)s</b>: curl tongue back (<i>shirt</i> without t)');
    else if (t.includes('(r)')) cues.push('<b>(r)</b>: curl tongue tip back');
    if (/^(ds|ts|s)[234]?$/.test(t)) cues.push('release brief voiced vowel airflow');
    else if (/er/.test(t)) cues.push('<b>er</b>: soft vowel (drop American curling -r)');
    const lastTone = (t.match(/([234])\b/) || [])[1] || '';
    cues.push(lastTone === '2' ? '↗ Tone 2: rising ("Will it do?")'
      : lastTone === '3' ? '↘↗ Tone 3: low dip ("Do you like…?")'
      : lastTone === '4' ? '↘ Tone 4: crisp drop ("Yes, I do.")'
      : '→ Tone 1: high &amp; steady');
    return `🗣️ ${cues.join(' · ')}`;
  }

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function convertDisplayScript(zh) {
    if (!zh) return '';
    if (window.TreesTextUtils) {
      return state.scriptMode === 'trad'
        ? window.TreesTextUtils.toTraditional(zh)
        : window.TreesTextUtils.toSimplified(zh);
    }
    return zh;
  }

  function toSimp(zh) {
    if (window.TreesTextUtils && typeof window.TreesTextUtils.toSimplified === 'function') {
      return window.TreesTextUtils.toSimplified(zh);
    }
    return String(zh || '');
  }

  function toTrad(zh) {
    if (window.TreesTextUtils && typeof window.TreesTextUtils.toTraditional === 'function') {
      return window.TreesTextUtils.toTraditional(zh);
    }
    return String(zh || '');
  }

  // Compile Chinese token -> { tp, py, tones } (Curated lexicon & spoken table first!)
  function compileZhToken(zhText) {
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
      let tp = syl;
      if (window.TreesCompiler && typeof window.TreesCompiler.compile === 'function') {
        tp = window.TreesCompiler.compile(syl) || syl;
      }
      tpParts.push(tp);

      let pyMarked = syl;
      if (window.TreesTextUtils && typeof window.TreesTextUtils.toStandardToneMarks === 'function') {
        pyMarked = window.TreesTextUtils.toStandardToneMarks(syl) || syl;
      }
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

  const IRREGULAR_LEMMAS = {
    went: 'go', gone: 'go', saw: 'see', seen: 'see', ate: 'eat', eaten: 'eat',
    bought: 'buy', took: 'take', taken: 'take', made: 'make', said: 'say',
    came: 'come', gave: 'give', given: 'give', knew: 'know', known: 'know',
    thought: 'think', found: 'find', told: 'tell', felt: 'feel', left: 'leave',
    kept: 'keep', brought: 'bring', paid: 'pay', met: 'meet', heard: 'hear',
    built: 'build', sent: 'send', spent: 'spend', lost: 'lose', caught: 'catch',
    taught: 'teach', wrote: 'write', written: 'write', spoke: 'speak', spoken: 'speak',
    broke: 'break', broken: 'break', chose: 'choose', chosen: 'choose',
    drank: 'drink', drunk: 'drink', drove: 'drive', driven: 'drive',
    children: 'child', people: 'person', men: 'man', women: 'woman',
    teeth: 'tooth', feet: 'foot', better: 'good', best: 'good',
    worse: 'bad', worst: 'bad', bigger: 'big', biggest: 'big',
    smaller: 'small', smallest: 'small', cheaper: 'cheap', cheapest: 'cheap',
    hotter: 'hot', hottest: 'hot', colder: 'cold', faster: 'fast', slower: 'slow',
    more: 'much', most: 'much', less: 'little', am: 'be', is: 'be', are: 'be', was: 'be', were: 'be',
    has: 'have', had: 'have', does: 'do', did: 'do', done: 'do',
    my: 'i', me: 'i', mine: 'i', your: 'you', yours: 'you', our: 'we', us: 'we',
    his: 'he', him: 'he', her: 'she', hers: 'she', their: 'they', them: 'they'
  };

  function getEnglishCandidates(rawWord) {
    const trimmed = String(rawWord || '').toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!trimmed) return [];
    const cands = [trimmed];
    if (trimmed.includes(' ')) {
      const strippedArticle = trimmed.replace(/^(to|a|an|the)\s+/i, '').trim();
      if (strippedArticle && strippedArticle !== trimmed) cands.push(strippedArticle);
      const words = trimmed.split(' ');
      // Also lemmatize the first or last word of a phrase (e.g. "trying on" -> "try on", "fitting rooms" -> "fitting room")
      const firstCands = getEnglishCandidates(words[0]);
      for (const fc of firstCands) {
        if (fc !== words[0]) cands.push([fc, ...words.slice(1)].join(' '));
      }
      const lastIdx = words.length - 1;
      const lastCands = getEnglishCandidates(words[lastIdx]);
      for (const lc of lastCands) {
        if (lc !== words[lastIdx]) cands.push([...words.slice(0, lastIdx), lc].join(' '));
      }
      return Array.from(new Set(cands));
    }
    const w = trimmed;
    if (IRREGULAR_LEMMAS[w]) cands.push(IRREGULAR_LEMMAS[w]);
    if (w.endsWith('ies') && w.length > 4) cands.push(w.slice(0, -3) + 'y');
    if (w.endsWith('es') && w.length > 3) { cands.push(w.slice(0, -2)); cands.push(w.slice(0, -1)); }
    if (w.endsWith('s') && !w.endsWith('ss') && w.length > 2) cands.push(w.slice(0, -1));
    if (w.endsWith('ing') && w.length > 5) {
      const stem = w.slice(0, -3);
      cands.push(stem, stem + 'e');
      if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) cands.push(stem.slice(0, -1));
    }
    if (w.endsWith('ed') && w.length > 4) {
      const stem = w.slice(0, -2);
      cands.push(stem, stem + 'e');
      if (stem.endsWith('i')) cands.push(stem.slice(0, -1) + 'y');
      if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) cands.push(stem.slice(0, -1));
    }
    if (w.endsWith('er') && w.length > 4) {
      const stem = w.slice(0, -2);
      cands.push(stem, stem + 'e');
      if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) cands.push(stem.slice(0, -1));
    }
    if (w.endsWith('ly') && w.length > 4) cands.push(w.slice(0, -2));
    return Array.from(new Set(cands));
  }

  function tokenizeEnglishWithPhrases(enText) {
    const rawParts = String(enText || '').match(/[A-Za-z]+(?:'[A-Za-z]+)?|\s+|[^A-Za-z\s]+/g) || [String(enText || '')];
    const isWordTok = (s) => /^[A-Za-z]+(?:'[A-Za-z]+)?$/.test(s);
    const isSpaceTok = (s) => /^\s+$/.test(s);
    const phraseSet = state.enPhraseSet;
    const out = [];
    let i = 0;
    while (i < rawParts.length) {
      if (isWordTok(rawParts[i])) {
        let matched = null;
        for (const nWords of [4, 3, 2]) {
          const endIdx = i + (nWords - 1) * 2;
          if (endIdx < rawParts.length) {
            let valid = true;
            const words = [];
            for (let k = 0; k < nWords; k++) {
              const w = rawParts[i + k * 2];
              if (!isWordTok(w)) { valid = false; break; }
              words.push(w);
              if (k < nWords - 1 && !isSpaceTok(rawParts[i + k * 2 + 1])) { valid = false; break; }
            }
            if (valid) {
              const joined = words.join(' ').toLowerCase();
              let isHit = phraseSet.has(joined);
              if (!isHit) {
                // Check lemmatized phrase (e.g. "trying on" -> "try on")
                const firstCands = getEnglishCandidates(words[0]);
                for (const fc of firstCands) {
                  if (phraseSet.has([fc, ...words.slice(1).map((x) => x.toLowerCase())].join(' '))) {
                    isHit = true;
                    break;
                  }
                }
              }
              if (isHit) {
                matched = { text: words.join(' '), isWord: true, isPhrase: true, step: endIdx - i + 1 };
                break;
              }
            }
          }
        }
        if (matched) {
          out.push(matched);
          i += matched.step;
          continue;
        }
        out.push({ text: rawParts[i], isWord: true, isPhrase: false });
      } else {
        out.push({ text: rawParts[i], isWord: false, isPhrase: false });
      }
      i++;
    }
    return out;
  }

  function renderClickableEnglish(enText, lineIdx) {
    const tokens = tokenizeEnglishWithPhrases(enText);
    return tokens.map((tok) => {
      if (!tok.text) return '';
      if (tok.isWord) {
        const cls = tok.isPhrase ? 'en-word-btn en-phrase-btn' : 'en-word-btn';
        const tip = tok.isPhrase
          ? `Phrase "${tok.text}" — click for Mandarin & memory hint`
          : 'Click for Mandarin & memory hint';
        return `<button class="${cls}" type="button" data-en-word="${escHtml(tok.text)}" data-line-idx="${lineIdx}" title="${escHtml(tip)}">${escHtml(tok.text)}</button>`;
      }
      return escHtml(tok.text);
    }).join('');
  }

  // Lazy-load 6,734-word lexicon + multi-word English phrase bank for instant tap-to-learn cards
  async function ensureLexicon() {
    if (state.lexiconMap && state.enLexiconMap) return state.lexiconMap;
    if (state.lexiconPromise) return state.lexiconPromise;
    state.lexiconPromise = Promise.all([
      fetch(LEXICON_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(EN_PHRASES_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    ])
      .then(([data, phraseData]) => {
        const map = new Map();
        const enMap = new Map();
        if (phraseData && Array.isArray(phraseData.phrases)) {
          for (const p of phraseData.phrases) {
            const s = String(p || '').trim().toLowerCase().replace(/\s+/g, ' ');
            if (s && s.includes(' ')) state.enPhraseSet.add(s);
          }
        }
        const addEnKey = (k, it) => {
          const base = k.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z'\s-]/g, '').replace(/\s+/g, ' ').trim();
          const stripped = base.replace(/^(to|a|an|the)\s+/i, '').trim();
          const keys = base === stripped ? [base] : [base, stripped];
          for (const clean of keys) {
            const words = clean ? clean.split(' ') : [];
            if (!clean || words.length > 4) continue;
            if (!enMap.has(clean)) enMap.set(clean, []);
            const arr = enMap.get(clean);
            if (arr.length < 8 && !arr.some((x) => x.hanzi === it.hanzi)) arr.push(it);
            if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[a-z]+(?:'[a-z]+)?$/.test(w))) {
              state.enPhraseSet.add(clean);
            }
          }
        };
        const items = (data && Array.isArray(data.items)) ? data.items : [];
        for (const it of items) {
          if (!it || !it.hanzi) continue;
          const simp = toSimp(it.hanzi);
          const trad = it.hanzi_trad ? it.hanzi_trad : toTrad(it.hanzi);
          if (!map.has(it.hanzi)) map.set(it.hanzi, it);
          if (simp && !map.has(simp)) map.set(simp, it);
          if (trad && !map.has(trad)) map.set(trad, it);
          const enRaw = String(it.english || it.meaning || '');
          for (const seg of enRaw.split(/[\/;,]/)) {
            if (seg.trim()) addEnKey(seg, it);
          }
        }
        state.lexiconMap = map;
        state.enLexiconMap = enMap;
        return map;
      })
      .catch(() => {
        state.lexiconMap = new Map();
        state.enLexiconMap = new Map();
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

  // Automatic segmentation fallback if JSON line omits `words`
  function segmentChineseLine(zhText) {
    const out = [];
    const str = String(zhText || '');
    let i = 0;
    while (i < str.length) {
      const ch = str[i];
      if (!HAS_ZH.test(ch)) {
        out.push(ch);
        i++;
        continue;
      }
      let matched = '';
      if (state.lexiconMap && state.lexiconMap.size > 0) {
        for (let len = Math.min(4, str.length - i); len >= 2; len--) {
          const sub = str.slice(i, i + len);
          if (!/^[\u4e00-\u9fff]+$/.test(sub)) continue;
          if (state.lexiconMap.has(sub) || state.lexiconMap.has(toSimp(sub))) {
            matched = sub;
            break;
          }
        }
      }
      if (matched) {
        out.push(matched);
        i += matched.length;
      } else {
        out.push(ch);
        i++;
      }
    }
    return out;
  }

  // Unified Taiwan Female Mandarin Audio / TTS Player
  function stopPlayback() {
    state.playSessionId++;
    state.isPlayingAll = false;
    state.roleplayRunning = false;
    state.roleplayPausedIdx = -1;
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
    elChatBody.querySelectorAll('.msg-row.active-speaking, .msg-row.roleplay-turn').forEach((row) => {
      row.classList.remove('active-speaking', 'roleplay-turn');
    });
    updatePlayAllButton();
  }

  function updatePlayAllButton() {
    if (state.mode === 'roleplay') {
      if (state.roleplayRunning || state.roleplayPausedIdx >= 0) {
        elPlayAllBtn.textContent = '⏹ Stop Roleplay';
        elPlayAllBtn.classList.remove('primary');
        elPlayAllBtn.classList.add('playing');
      } else {
        elPlayAllBtn.textContent = '🎭 Start Roleplay (Act as B)';
        elPlayAllBtn.classList.remove('playing');
        elPlayAllBtn.classList.add('primary');
      }
      return;
    }
    if (state.isPlayingAll) {
      elPlayAllBtn.textContent = '⏹ Stop Playback';
      elPlayAllBtn.classList.remove('primary');
      elPlayAllBtn.classList.add('playing');
    } else {
      elPlayAllBtn.textContent = '▶ Play Full Dialogue';
      elPlayAllBtn.classList.remove('playing');
      elPlayAllBtn.classList.add('primary');
    }
  }

  function speakShortWord(zhText, forceSlow = false) {
    if (!zhText) return;
    stopPlayback();
    const spoken = toTrad(zhText);
    const rate = forceSlow ? 0.58 : (state.speed === 0.75 ? 0.68 : 0.88);
    if (window.TreesTextUtils && typeof window.TreesTextUtils.speakTaiwanFemale === 'function') {
      window.TreesTextUtils.speakTaiwanFemale(spoken, { rate });
    }
  }

  function playLineAsync(line, lineIndex, sessionId) {
    return new Promise((resolve) => {
      if (sessionId !== state.playSessionId) { resolve(); return; }

      const rowEl = elChatBody.querySelector(`.msg-row[data-line-idx="${lineIndex}"]`);
      elChatBody.querySelectorAll('.msg-row.active-speaking').forEach((r) => r.classList.remove('active-speaking'));
      if (rowEl) {
        rowEl.classList.add('active-speaking');
        rowEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }

      const finish = () => {
        if (rowEl) rowEl.classList.remove('active-speaking');
        resolve();
      };

      // 1. Prefer custom recorded audioUrl if provided in JSON
      if (line.audioUrl && String(line.audioUrl).trim()) {
        try {
          const audio = new Audio(line.audioUrl.trim());
          audio.playbackRate = state.speed;
          state.activeAudioEl = audio;
          audio.onended = finish;
          audio.onerror = () => {
            // Fallback to Taiwan Female TTS if audio file fails to load
            speakLineViaTTS(line.zh, sessionId, finish);
          };
          audio.play().catch(() => speakLineViaTTS(line.zh, sessionId, finish));
          return;
        } catch {}
      }

      // 2. Built-in Web Speech API (Site-wide Taiwan Female Mandarin)
      speakLineViaTTS(line.zh, sessionId, finish);
    });
  }

  function speakLineViaTTS(zhText, sessionId, onDone) {
    if (sessionId !== state.playSessionId || !('speechSynthesis' in window)) {
      onDone();
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      if (synth.paused) synth.resume();
      const spoken = toTrad(String(zhText || '').trim());
      const u = new SpeechSynthesisUtterance(spoken);
      const v = (window.TreesTextUtils && typeof window.TreesTextUtils.pickTaiwanFemaleVoice === 'function')
        ? window.TreesTextUtils.pickTaiwanFemaleVoice()
        : null;
      if (v) {
        u.voice = v;
        u.lang = v.lang || 'zh-TW';
      } else {
        u.lang = 'zh-TW';
      }
      u.rate = state.speed === 0.75 ? 0.66 : 0.90;
      u.pitch = 1.04;
      u.onend = onDone;
      u.onerror = onDone;
      synth.speak(u);
    } catch {
      onDone();
    }
  }

  async function runRoleplayFrom(startIdx) {
    const dlg = state.activeDialogue;
    if (!dlg || !Array.isArray(dlg.lines) || !dlg.lines.length) return;
    const mySession = ++state.playSessionId;
    state.roleplayRunning = true;
    state.roleplayPausedIdx = -1;
    updatePlayAllButton();

    for (let i = startIdx; i < dlg.lines.length; i++) {
      if (mySession !== state.playSessionId || state.mode !== 'roleplay') return;
      const sp = String(dlg.lines[i].speaker || 'A').toUpperCase() === 'B' ? 'B' : 'A';
      if (sp === 'A') {
        await playLineAsync(dlg.lines[i], i, mySession);
        if (mySession !== state.playSessionId) return;
        await new Promise((r) => setTimeout(r, 340));
      } else {
        // Pause on B's turn and spotlight their Trees Pinyin card
        state.roleplayPausedIdx = i;
        updatePlayAllButton();
        renderActiveDialogue();
        const rowEl = elChatBody.querySelector(`.msg-row[data-line-idx="${i}"]`);
        if (rowEl && typeof rowEl.scrollIntoView === 'function') {
          rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }
    }

    if (mySession === state.playSessionId) {
      state.roleplayRunning = false;
      state.roleplayPausedIdx = -1;
      updatePlayAllButton();
      checkSceneCompletion();
    }
  }

  async function playFullDialogue() {
    if (state.mode === 'roleplay') {
      if (state.roleplayRunning || state.roleplayPausedIdx >= 0) {
        stopPlayback();
        renderActiveDialogue();
        return;
      }
      runRoleplayFrom(0);
      return;
    }
    if (state.isPlayingAll) {
      stopPlayback();
      return;
    }
    const dlg = state.activeDialogue;
    if (!dlg || !Array.isArray(dlg.lines) || dlg.lines.length === 0) return;

    stopPlayback();
    state.isPlayingAll = true;
    const mySession = ++state.playSessionId;
    updatePlayAllButton();

    for (let i = 0; i < dlg.lines.length; i++) {
      if (mySession !== state.playSessionId) break;
      await playLineAsync(dlg.lines[i], i, mySession);
      if (mySession !== state.playSessionId) break;
      await new Promise((r) => setTimeout(r, 320));
    }

    if (mySession === state.playSessionId) {
      state.isPlayingAll = false;
      updatePlayAllButton();
    }
  }

  // Word Lookup Modal (supports both Chinese click and English word click with multi-sense pills)
  function renderWordModalContent(clean, hit, lex, sensesList, activeIdx, opts = null) {
    const compiled = compileZhToken(clean);
    const displayZh = convertDisplayScript(clean);
    const simpKey = toSimp(clean);
    const ov = CURATED_SPOKEN_PY[simpKey];
    const en = hit ? (hit.english || hit.meaning || displayZh) : displayZh;
    const tp = (ov ? compiled.tp : '') || (hit && (hit.trees_pinyin || hit.trees)) || compiled.tp;
    const py = (ov ? ov.pinyin : '') || (hit && hit.pinyin) || compiled.py;
    const tones = (ov ? ov.tones : '') || (hit && hit.tones) || compiled.tones;
    const trickRaw = hit
      ? (typeof hit.easy === 'string' ? hit.easy : ((hit.easy && hit.easy.html) || (hit.strict && hit.strict.html) || ''))
      : '';

    state.modalEntry = { zh: clean, displayZh, en, tp, py, tones };
    state.modalSenses = Array.isArray(sensesList) ? sensesList : [];
    const keepEtymOpen = Boolean(opts && opts.keepEtymOpen);

    elWmEn.textContent = en;
    elWmTp.innerHTML = renderTpWithArrows(tp);
    elWmMeta.textContent = `(${displayZh}${py ? ` · Standard: ${py}` : ''})`;

    if (elWmMouthTip) {
      const tipHtml = buildMouthTipHtml(tp);
      elWmMouthTip.innerHTML = tipHtml;
      elWmMouthTip.style.display = tipHtml ? 'block' : 'none';
    }

    if (tones) {
      elWmToneBtn.style.display = 'inline-flex';
      elWmToneBtn.textContent = `🎵 ${tones}`;
    } else {
      elWmToneBtn.style.display = 'none';
    }

    if (state.modalSenses.length > 1) {
      elWmSenses.style.display = 'flex';
      elWmSenses.innerHTML = state.modalSenses.map((s, i) => `
        <button class="wm-sense-pill${i === activeIdx ? ' active' : ''}" type="button" data-sense-idx="${i}">
          ${escHtml(convertDisplayScript(s.hanzi))} · ${escHtml((s.english || '').split('/')[0].trim())}
        </button>`).join('');
    } else {
      elWmSenses.style.display = 'none';
      elWmSenses.innerHTML = '';
    }

    // Build list of primary + alternate memory hints (if any)
    const hintList = [];
    const seenHintKeys = new Set();
    const pushHint = (label, raw) => {
      const s = String(raw || '').trim();
      if (!s) return;
      const k = s.replace(/<[^>]+>/g, '').trim().toLowerCase();
      if (!k || seenHintKeys.has(k)) return;
      seenHintKeys.add(k);
      hintList.push({ label, raw: s });
    };
    if (trickRaw) pushHint('Main', trickRaw);
    if (hit && hit.strict && hit.strict.html) pushHint('Strict', hit.strict.html);
    if (hit && hit.easy && hit.easy.html) pushHint('Easy', hit.easy.html);
    if (hit && Array.isArray(hit.alts)) {
      hit.alts.forEach((a) => pushHint(a.label || 'Alt', a.html || a.plain || ''));
    }

    if (hintList.length > 0) {
      let curHintIdx = 0;
      const renderTrickBox = () => {
        const cur = hintList[curHintIdx];
        const switchHtml = hintList.length > 1
          ? `<div style="margin-top:8px;display:flex;align-items:center;justify-content:flex-end;"><button type="button" class="wm-alt-hint-btn" style="border:1px solid #cbd5e1;background:#ffffff;color:#166534;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;cursor:pointer;">💡 Hint ${curHintIdx + 1}/${hintList.length} ⇄</button></div>`
          : '';
        elWmTrick.innerHTML = `${formatMnemonicHtml(cur.raw)}${switchHtml}`;
        const swBtn = elWmTrick.querySelector('.wm-alt-hint-btn');
        if (swBtn) {
          swBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            curHintIdx = (curHintIdx + 1) % hintList.length;
            renderTrickBox();
          });
        }
      };
      renderTrickBox();
      elWmTrick.style.display = 'none';
      if (elWmToggleTrickBtn) {
        elWmToggleTrickBtn.style.display = 'inline-flex';
        elWmToggleTrickBtn.classList.remove('open');
        const mhLbl = (window.TreesSiteNav && typeof window.TreesSiteNav.getLang === 'function')
          ? (window.TreesSiteNav.getLang() === 'zh-CN' ? '参考记忆' : (window.TreesSiteNav.getLang() === 'zh-TW' ? '參考記憶' : 'Memory Hint'))
          : 'Memory Hint';
        elWmToggleTrickBtn.textContent = hintList.length > 1 ? `💡 ${mhLbl} (${hintList.length}) ▾` : `💡 ${mhLbl} ▾`;
      }
    } else {
      elWmTrick.innerHTML = '';
      elWmTrick.style.display = 'none';
      if (elWmToggleTrickBtn) elWmToggleTrickBtn.style.display = 'none';
    }

    elWmToneStory.classList.remove('open');
    elWmToneStory.innerHTML = '';

    const chars = Array.from(clean);
    if (chars.length > 1) {
      const seen = new Set();
      const chips = [];
      for (const ch of chars) {
        if (seen.has(ch)) continue;
        seen.add(ch);
        const cHit = lex.get(ch) || lex.get(toSimp(ch));
        const cComp = compileZhToken(ch);
        const cTp = (cHit && (cHit.trees_pinyin || cHit.trees)) || cComp.tp;
        const cEn = cHit ? (cHit.english || '').split('/')[0].trim() : '';
        chips.push(`<button class="char-chip" type="button" data-ch="${escHtml(ch)}"><strong>${escHtml(convertDisplayScript(ch))}</strong> ${renderTpWithArrows(cTp)}${cEn ? ` · ${escHtml(cEn)}` : ''}</button>`);
      }
      elWmChips.innerHTML = chips.join('');
      elWmChars.style.display = 'block';
    } else {
      elWmChars.style.display = 'none';
    }

    if (elWmEtymology) {
      if (elWmEtymologyDrawer) elWmEtymologyDrawer.style.display = keepEtymOpen ? 'block' : 'none';
      if (elWmToggleEtymBtn) {
        elWmToggleEtymBtn.style.display = 'none';
        elWmToggleEtymBtn.classList.toggle('open', keepEtymOpen);
        elWmToggleEtymBtn.textContent = keepEtymOpen ? '🏛️ Origin ▴' : '🏛️ Origin ▾';
      }
      elWmEtymology.innerHTML = '';
      if (window.TreesEtymology && typeof window.TreesEtymology.renderAdultPanel === 'function') {
        window.TreesEtymology.renderAdultPanel(elWmEtymology, clean, {
          displayCharFn: convertDisplayScript,
          onSelectChar: (ch) => openWordModal(ch, { keepEtymOpen: true })
        }).then((hasEtym) => {
          if (elWmToggleEtymBtn) {
            elWmToggleEtymBtn.style.display = hasEtym ? 'inline-flex' : 'none';
          }
          if (!hasEtym && elWmEtymologyDrawer) {
            elWmEtymologyDrawer.style.display = 'none';
          }
        });
      }
    }

    elWordModal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  async function openWordModal(rawWord, opts = null) {
    const clean = String(rawWord || '').replace(/[^\u4e00-\u9fff]/g, '');
    if (!clean) return;
    speakShortWord(clean, false);
    const lex = await ensureLexicon();
    const hit = lex.get(clean) || lex.get(toSimp(clean)) || lex.get(toTrad(clean)) || null;
    renderWordModalContent(clean, hit, lex, [], 0, opts);
  }

  function getAdjacentEnBtn(btn, dir) {
    if (!btn) return null;
    let cur = dir > 0 ? btn.nextSibling : btn.previousSibling;
    while (cur) {
      if (cur.nodeType === 3) {
        if (/^\s+$/.test(cur.nodeValue || '')) {
          cur = dir > 0 ? cur.nextSibling : cur.previousSibling;
          continue;
        }
        return null;
      }
      if (cur.nodeType === 1 && cur.classList && cur.classList.contains('en-word-btn')) {
        return cur;
      }
      return null;
    }
    return null;
  }

  async function openEnglishWordModal(rawEnWord, lineZhContext, clickedBtn = null) {
    const word = String(rawEnWord || '').trim();
    if (!word) return;
    const lex = await ensureLexicon();
    const enMap = state.enLexiconMap || new Map();
    const ctxSimp = toSimp(lineZhContext || '');

    const collectHits = (query) => {
      const cands = getEnglishCandidates(query);
      const hitsOut = [];
      const seen = new Set();
      for (const c of cands) {
        for (const it of (enMap.get(c) || [])) {
          if (!seen.has(it.hanzi)) {
            seen.add(it.hanzi);
            hitsOut.push(it);
          }
        }
      }
      // Also match multi-word entries starting with this phrase when the Chinese appears in the current line
      // (e.g., clicking "how much" in "打扰一下，这个多少钱？" finds "多少钱 / How much money")
      if (query.includes(' ') && ctxSimp) {
        const qNorm = cands[0] || '';
        if (qNorm) {
          for (const [k, arr] of enMap.entries()) {
            if (k !== qNorm && k.startsWith(qNorm + ' ')) {
              for (const it of arr) {
                if (!seen.has(it.hanzi) && ctxSimp.includes(toSimp(it.hanzi))) {
                  seen.add(it.hanzi);
                  hitsOut.push(it);
                }
              }
            }
          }
        }
      }
      return hitsOut;
    };

    let found = collectHits(word);

    // 2-word sliding-window fallback when a single word didn't align with the current Chinese line
    const hasInLine = (arr) => ctxSimp && arr.some((it) => ctxSimp.includes(toSimp(it.hanzi)));
    if (!word.includes(' ') && clickedBtn && !hasInLine(found)) {
      const rightBtn = getAdjacentEnBtn(clickedBtn, 1);
      const leftBtn = getAdjacentEnBtn(clickedBtn, -1);
      const tryPairs = [];
      if (rightBtn) tryPairs.push(`${word} ${rightBtn.dataset.enWord || rightBtn.textContent || ''}`.trim());
      if (leftBtn) tryPairs.push(`${leftBtn.dataset.enWord || leftBtn.textContent || ''} ${word}`.trim());
      for (const pair of tryPairs) {
        const pairHits = collectHits(pair);
        if (hasInLine(pairHits)) {
          found = pairHits;
          break;
        }
      }
    }

    // Prioritize matches whose Chinese appears in the current dialogue sentence!
    found.sort((a, b) => {
      const aIn = ctxSimp && ctxSimp.includes(toSimp(a.hanzi)) ? 0 : 1;
      const bIn = ctxSimp && ctxSimp.includes(toSimp(b.hanzi)) ? 0 : 1;
      if (aIn !== bIn) return aIn - bIn;
      // When both appear in the sentence (e.g., "多少" vs "多少钱" for "how much"), prefer the longer phrase match
      if (aIn === 0 && bIn === 0 && word.includes(' ')) {
        return (b.hanzi.length || 0) - (a.hanzi.length || 0);
      }
      return (a.hanzi.length || 9) - (b.hanzi.length || 9);
    });

    const topSenses = found.slice(0, 3);
    if (topSenses.length > 0) {
      const first = topSenses[0];
      speakShortWord(first.hanzi);
      renderWordModalContent(first.hanzi, first, lex, topSenses, 0);
      return;
    }

    // Friendly fallback if a small English particle isn't a standalone entry
    state.modalEntry = null;
    state.modalSenses = [];
    elWmEn.textContent = word;
    elWmTp.textContent = '';
    elWmMeta.textContent = '';
    elWmToneBtn.style.display = 'none';
    elWmSenses.style.display = 'none';
    elWmChars.style.display = 'none';
    if (elWmMouthTip) elWmMouthTip.style.display = 'none';
    if (elWmToggleTrickBtn) elWmToggleTrickBtn.style.display = 'none';
    if (elWmToggleEtymBtn) elWmToggleEtymBtn.style.display = 'none';
    if (elWmEtymologyDrawer) elWmEtymologyDrawer.style.display = 'none';
    if (elWmEtymology) { elWmEtymology.style.display = 'none'; elWmEtymology.innerHTML = ''; }
    elWmToneStory.classList.remove('open');
    elWmTrick.style.display = 'block';
    elWmTrick.innerHTML = `<span style="color:#5b6d61;font-size:14.5px;">No standalone dictionary card for "<strong>${escHtml(word)}</strong>". Tap any Chinese word in the bubble below to hear it &amp; read its Trees Pinyin™!</span>`;
    elWordModal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeWordModal() {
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
      elWmToneStory.innerHTML = `<h4>🎵 Tone Pattern: ${escHtml(key)}</h4><p>Use the "Do" 4-Tone Method: <code>*</code> high flat · <code>10</code> rising ("Will it do?") · <code>5</code> low dip ("Do you like reading?") · <code>4</code> sharp fall ("Yes, I do!").</p>`;
      return;
    }
    const scenesHtml = (data.scenes || []).map((s) => `<p>${escHtml(s)}</p>`).join('');
    elWmToneStory.innerHTML = `<h4>🎵 Tone Anchor Story (${escHtml(key)})</h4>${scenesHtml}`;
  }

  // Render Left Directory
  function renderCatalog(filterText = '') {
    const q = String(filterText || '').trim().toLowerCase();
    const books = (state.catalog && state.catalog.books) || [];
    const htmlParts = [];

    for (const book of books) {
      const scenes = (book.dialogues || []).filter((d) => {
        if (!q) return true;
        const hay = `${book.titleEn} ${book.titleZh} ${book.level} ${d.category} ${d.titleEn} ${d.titleZh}`.toLowerCase();
        return hay.includes(q);
      });
      if (scenes.length === 0) continue;

      const itemsHtml = scenes.map((d) => {
        const isActive = book.id === state.activeBookId && d.id === state.activeDialogueId;
        const isDone = Boolean(state.mastered[`${book.id}/${d.id}`]);
        return `
          <button class="scene-item${isActive ? ' active' : ''}" type="button" data-book-id="${escHtml(book.id)}" data-dlg-id="${escHtml(d.id)}">
            <span class="scene-cat">${escHtml(d.category || d.level || '')}${isDone ? '<span class="scene-mastered-dot" title="Sight-Read Cleared">🏆</span>' : ''}</span>
            <span class="scene-en">${escHtml(d.titleEn)}</span>
            <span class="scene-zh">${escHtml(convertDisplayScript(d.titleZh || ''))}</span>
          </button>`;
      }).join('');

      htmlParts.push(`
        <div class="book-group">
          <div class="book-group-hdr">
            <span class="book-group-title">📖 ${escHtml(book.titleEn)}</span>
            <span class="book-group-level">${escHtml(book.level || '')}${book.titleZh ? ` · ${escHtml(convertDisplayScript(book.titleZh))}` : ''}</span>
          </div>
          <div class="scene-list">${itemsHtml}</div>
        </div>`);
    }

    elCatalogTree.innerHTML = htmlParts.length
      ? htmlParts.join('')
      : '<p style="font-size:13px;color:#64748b;text-align:center;padding:16px 0;">No matching dialogues found.</p>';
  }

  function getCurrentSceneKey() {
    return (state.activeBookId && state.activeDialogueId) ? `${state.activeBookId}/${state.activeDialogueId}` : '';
  }

  function getTargetLineIndices() {
    const lines = (state.activeDialogue && Array.isArray(state.activeDialogue.lines)) ? state.activeDialogue.lines : [];
    if (state.mode === 'roleplay') {
      const bIdx = lines.map((l, i) => (String(l.speaker || 'A').toUpperCase() === 'B' ? i : -1)).filter(i => i >= 0);
      return bIdx.length ? bIdx : lines.map((_, i) => i);
    }
    return lines.map((_, i) => i);
  }

  function updateModeProgressUI() {
    const key = getCurrentSceneKey();
    const isMastered = Boolean(key && state.mastered[key]);
    if (elSceneMasteredBadge) {
      elSceneMasteredBadge.style.display = isMastered ? 'inline-flex' : 'none';
    }
    if (elModeBar) {
      elModeBar.querySelectorAll('.mode-pill').forEach((btn) => {
        const on = btn.dataset.dmode === state.mode;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    elStagePanel.classList.toggle('mode-sight-read', state.mode === 'sight-read');
    elStagePanel.classList.toggle('mode-roleplay', state.mode === 'roleplay');

    if (elModeProgressPill) {
      if (state.mode === 'study') {
        elModeProgressPill.classList.remove('visible');
      } else {
        const targets = getTargetLineIndices();
        const done = targets.filter(i => state.nailedLines.has(i)).length;
        const lbl = state.mode === 'roleplay' ? `🎭 B-Lines: ${done} / ${targets.length}` : `✅ ${done} / ${targets.length}`;
        elModeProgressPill.textContent = lbl;
        elModeProgressPill.classList.add('visible');
      }
    }
    updatePlayAllButton();
  }

  function checkSceneCompletion() {
    if (state.mode === 'study') return;
    const targets = getTargetLineIndices();
    if (!targets.length) return;
    const done = targets.filter(i => state.nailedLines.has(i)).length;
    if (done < targets.length) return;

    const key = getCurrentSceneKey();
    if (!key) return;
    state.mastered[key] = { mode: state.mode, ts: Date.now() };
    saveMasteredScenes(state.mastered);
    updateModeProgressUI();
    renderCatalog(elSceneSearch.value);

    if (state.celebratedSceneKey !== `${key}|${state.mode}`) {
      state.celebratedSceneKey = `${key}|${state.mode}`;
      if (elSrCompleteTitle) {
        elSrCompleteTitle.textContent = state.mode === 'roleplay'
          ? 'You just roleplayed this whole Mandarin dialogue as Speaker B!'
          : 'You just spoke this whole Mandarin dialogue by sight!';
      }
      if (elSrCompleteSub) {
        const title = state.activeDialogue ? state.activeDialogue.titleEn : '';
        elSrCompleteSub.textContent = `${title} · ${done}/${targets.length} nailed · 🏆 Scene badge saved on this device!`;
      }
      if (elSrCompleteModal) elSrCompleteModal.classList.add('open');
    }
  }

  function goToNextScene() {
    if (!state.catalog || !Array.isArray(state.catalog.books)) return;
    const flat = [];
    for (const b of state.catalog.books) {
      for (const d of (b.dialogues || [])) flat.push({ bookId: b.id, dlgId: d.id });
    }
    const curIdx = flat.findIndex(x => x.bookId === state.activeBookId && x.dlgId === state.activeDialogueId);
    const next = flat[(curIdx + 1) % flat.length];
    if (next) {
      if (elSrCompleteModal) elSrCompleteModal.classList.remove('open');
      selectDialogue(next.bookId, next.dlgId);
    }
  }

  // Render Dialogue Chat Bubbles
  function renderActiveDialogue() {
    const dlg = state.activeDialogue;
    if (!dlg) return;

    elBadges.innerHTML = '';
    elTitleEn.textContent = dlg.titleEn || '';
    elTitleZh.textContent = convertDisplayScript(dlg.titleZh || '');
    elScenario.textContent = '';
    elMobileMenuLabel.textContent = `☰ ${dlg.titleEn} (${convertDisplayScript(dlg.titleZh || '')})`;

    const lines = Array.isArray(dlg.lines) ? dlg.lines : [];
    const rowsHtml = lines.map((line, idx) => {
      const sp = String(line.speaker || 'A').toUpperCase() === 'B' ? 'B' : 'A';
      const isInteractiveLine = state.mode === 'sight-read' || (state.mode === 'roleplay' && sp === 'B');
      const isRevealed = !isInteractiveLine || state.revealedLines.has(idx);
      const isNailed = state.nailedLines.has(idx);
      const isRpTurn = state.mode === 'roleplay' && state.roleplayPausedIdx === idx;

      const tokens = (Array.isArray(line.words) && line.words.length > 0)
        ? line.words
        : segmentChineseLine(line.zh || '');

      const tokensHtml = tokens.map((tok) => {
        const clean = String(tok || '');
        if (!clean) return '';
        if (!HAS_ZH.test(clean)) {
          const tpPunct = clean
            .replace(/[，、]/g, ',').replace(/。/g, '.').replace(/！/g, '!').replace(/？/g, '?')
            .replace(/：/g, ':').replace(/；/g, ';').replace(/[（【]/g, '(').replace(/[）】]/g, ')')
            .replace(/[「」『』“”]/g, '"').replace(/[‘’]/g, "'").replace(/——/g, '—').replace(/……/g, '…');
          return `<span class="word-token punct"><span class="tok-tp">${escHtml(tpPunct)}</span><span class="tok-py">${escHtml(tpPunct)}</span><span class="tok-hz">${escHtml(clean)}</span></span>`;
        }
        const comp = compileZhToken(clean);
        const dispZh = convertDisplayScript(clean);
        return `
          <button class="word-token" type="button" data-word="${escHtml(clean)}" title="Tap for audio & memory hint">
            <span class="tok-tp">${escHtml(comp.tp)}</span>
            <span class="tok-py">${escHtml(comp.py)}</span>
            <span class="tok-hz">${escHtml(dispZh)}</span>
          </button>`;
      }).join('');

      const rowClasses = [
        'msg-row',
        `speaker-${sp}`,
        isInteractiveLine ? (isRevealed ? 'revealed' : 'masked') : '',
        isNailed ? 'nailed' : '',
        isRpTurn ? 'roleplay-turn' : ''
      ].filter(Boolean).join(' ');

      const rpBannerHtml = isRpTurn
        ? `<div class="roleplay-turn-banner">🎤 Your turn (Speaker B)! Read Trees Pinyin aloud, then tap Check Audio</div>`
        : '';

      let srActionsHtml = '';
      if (isInteractiveLine) {
        const nailedLabel = isNailed
          ? '✅ Nailed!'
          : (isRpTurn ? '✅ Nailed it! → Continue' : '✅ Nailed it!');
        srActionsHtml = `
          <div class="sr-actions-row">
            <button type="button" class="sr-btn check-audio" data-sr-check="${idx}">🔊 Check Audio</button>
            ${isRevealed ? `<button type="button" class="sr-btn nailed-btn${isNailed ? ' done' : ''}" data-sr-nail="${idx}">${nailedLabel}</button>` : ''}
          </div>`;
      }

      return `
        <div class="${rowClasses}" data-line-idx="${idx}">
          <div class="avatar" aria-hidden="true">${sp}</div>
          <div class="msg-content">
            ${rpBannerHtml}
            <div class="bubble-wrap">
              <div class="bubble">
                <div class="bubble-en">${renderClickableEnglish(line.en || '', idx)}</div>
                <div class="ruby-line" data-reveal-idx="${idx}">${tokensHtml}</div>
                ${srActionsHtml}
              </div>
              <button class="line-play-btn" type="button" data-play-idx="${idx}" title="Play this line">🔊</button>
            </div>
          </div>
        </div>`;
    }).join('');

    elChatBody.innerHTML = rowsHtml;
    syncVisibilityClasses();
    updateModeProgressUI();
  }

  function syncVisibilityClasses() {
    elStagePanel.classList.toggle('hide-tp', !state.showTp);
    elStagePanel.classList.toggle('hide-py', !state.showPy);
    elStagePanel.classList.toggle('hide-en', !state.showEn);
    elToggleTpBtn.classList.toggle('on', state.showTp);
    elTogglePyBtn.classList.toggle('on', state.showPy);
    elToggleEnBtn.classList.toggle('on', state.showEn);
    elSpeedBtn.textContent = state.speed === 0.75 ? '🐢 0.75x Slow' : '⚡ 1.0x Normal';
    elSpeedBtn.classList.toggle('on', state.speed === 0.75);
  }

  async function selectDialogue(bookId, dialogueId) {
    stopPlayback();
    const bookMeta = (state.catalog.books || []).find((b) => b.id === bookId);
    if (!bookMeta) return;

    let bookData = state.bookCache.get(bookId);
    if (!bookData) {
      elChatBody.innerHTML = '<div class="chat-tip">Loading dialogue…</div>';
      const r = await fetch(bookMeta.dataUrl);
      if (!r.ok) {
        elChatBody.innerHTML = '<div class="chat-tip">Failed to load dialogue data.</div>';
        return;
      }
      bookData = await r.json();
      state.bookCache.set(bookId, bookData);
    }

    const dlg = (bookData.dialogues || []).find((d) => d.id === dialogueId) || (bookData.dialogues || [])[0];
    if (!dlg) return;

    state.activeBookId = bookId;
    state.activeDialogueId = dlg.id;
    state.activeDialogue = dlg;
    state.revealedLines = new Set();
    state.nailedLines = new Set();
    state.roleplayPausedIdx = -1;
    state.celebratedSceneKey = '';

    renderCatalog(elSceneSearch.value);
    renderActiveDialogue();

    // Collapse mobile sidebar after selection
    elSidebar.classList.remove('mobile-open');
    elMobileMenuBtn.setAttribute('aria-expanded', 'false');
    elMobileMenuChevron.textContent = '▾';

    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', `#${encodeURIComponent(bookId)}/${encodeURIComponent(dlg.id)}`);
    }
  }

  // Event bindings
  elMobileMenuBtn.addEventListener('click', () => {
    const isOpen = elSidebar.classList.toggle('mobile-open');
    elMobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
    elMobileMenuChevron.textContent = isOpen ? '▴' : '▾';
  });

  elSceneSearch.addEventListener('input', () => {
    renderCatalog(elSceneSearch.value);
  });

  elCatalogTree.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.scene-item');
    if (!btn) return;
    selectDialogue(btn.dataset.bookId, btn.dataset.dlgId);
  });

  elPlayAllBtn.addEventListener('click', playFullDialogue);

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

  if (elModeBar) {
    elModeBar.addEventListener('click', (ev) => {
      const btn = ev.target.closest('.mode-pill[data-dmode]');
      if (!btn) return;
      const nextMode = btn.dataset.dmode;
      if (nextMode === state.mode) return;
      stopPlayback();
      state.mode = nextMode;
      state.revealedLines = new Set();
      state.nailedLines = new Set();
      state.roleplayPausedIdx = -1;
      state.celebratedSceneKey = '';
      if (nextMode !== 'study') {
        state.showTp = true;
        state.showEn = true;
      }
      renderActiveDialogue();
    });
  }

  if (elCloseSrCompleteModal) elCloseSrCompleteModal.addEventListener('click', () => elSrCompleteModal.classList.remove('open'));
  if (elSrDoneBtn) elSrDoneBtn.addEventListener('click', () => elSrCompleteModal.classList.remove('open'));
  if (elSrCompleteModal) {
    elSrCompleteModal.addEventListener('click', (ev) => {
      if (ev.target === elSrCompleteModal) elSrCompleteModal.classList.remove('open');
    });
  }
  if (elSrNextSceneBtn) elSrNextSceneBtn.addEventListener('click', goToNextScene);
  if (elSrShareBtn) {
    elSrShareBtn.addEventListener('click', () => {
      const title = state.activeDialogue ? state.activeDialogue.titleEn : 'Mandarin Dialogue';
      const txt = `🌳 I just spoke "${title}" in Mandarin by sight using Trees Pinyin™! Try it free: ${window.location.href}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => {
          elSrShareBtn.textContent = '✅ Copied!';
          setTimeout(() => { elSrShareBtn.textContent = '📤 Share'; }, 2000);
        }).catch(() => {});
      }
    });
  }

  elChatBody.addEventListener('click', (ev) => {
    // Sight-Read / Roleplay: Check Audio button -> play audio + auto-reveal Hanzi
    const srCheckBtn = ev.target.closest('[data-sr-check]');
    if (srCheckBtn) {
      const idx = Number(srCheckBtn.dataset.srCheck);
      const line = state.activeDialogue && state.activeDialogue.lines && state.activeDialogue.lines[idx];
      if (line) {
        const keepRpIdx = state.roleplayPausedIdx;
        const keepRpRun = state.roleplayRunning;
        stopPlayback();
        if (state.mode === 'roleplay' && keepRpIdx === idx) {
          state.roleplayPausedIdx = keepRpIdx;
          state.roleplayRunning = keepRpRun;
        }
        state.revealedLines.add(idx);
        renderActiveDialogue();
        const mySession = ++state.playSessionId;
        playLineAsync(line, idx, mySession);
      }
      return;
    }

    // Sight-Read / Roleplay: Nailed it! check-in button
    const srNailBtn = ev.target.closest('[data-sr-nail]');
    if (srNailBtn) {
      const idx = Number(srNailBtn.dataset.srNail);
      const wasRpTurn = (state.mode === 'roleplay' && state.roleplayPausedIdx === idx);
      if (wasRpTurn) {
        state.nailedLines.add(idx);
        state.roleplayPausedIdx = -1;
        renderActiveDialogue();
        checkSceneCompletion();
        if (state.activeDialogue && idx + 1 < state.activeDialogue.lines.length) {
          runRoleplayFrom(idx + 1);
        }
      } else {
        if (state.nailedLines.has(idx)) {
          state.nailedLines.delete(idx);
        } else {
          state.nailedLines.add(idx);
        }
        renderActiveDialogue();
        checkSceneCompletion();
      }
      return;
    }

    // Clicking blurred Hanzi/Pinyin line reveals it first before opening word lookup
    const maskedRow = ev.target.closest('.msg-row.masked');
    if (maskedRow && ev.target.closest('.ruby-line')) {
      const idx = Number(maskedRow.dataset.lineIdx);
      state.revealedLines.add(idx);
      renderActiveDialogue();
      return;
    }

    const playBtn = ev.target.closest('.line-play-btn');
    if (playBtn) {
      const idx = Number(playBtn.dataset.playIdx);
      const line = state.activeDialogue && state.activeDialogue.lines && state.activeDialogue.lines[idx];
      if (line) {
        stopPlayback();
        const mySession = ++state.playSessionId;
        playLineAsync(line, idx, mySession);
      }
      return;
    }

    const enBtn = ev.target.closest('.en-word-btn[data-en-word]');
    if (enBtn) {
      const idx = Number(enBtn.dataset.lineIdx);
      const line = state.activeDialogue && state.activeDialogue.lines && state.activeDialogue.lines[idx];
      openEnglishWordModal(enBtn.dataset.enWord, line ? line.zh : '', enBtn);
      return;
    }

    const wordBtn = ev.target.closest('.word-token[data-word]');
    if (wordBtn) {
      openWordModal(wordBtn.dataset.word);
    }
  });

  // Word Modal events
  elWmSenses.addEventListener('click', async (ev) => {
    const pill = ev.target.closest('.wm-sense-pill');
    if (!pill) return;
    const idx = Number(pill.dataset.senseIdx);
    const chosen = state.modalSenses[idx];
    if (chosen) {
      const lex = await ensureLexicon();
      speakShortWord(chosen.hanzi);
      renderWordModalContent(chosen.hanzi, chosen, lex, state.modalSenses, idx);
    }
  });
  elCloseWordModal.addEventListener('click', closeWordModal);
  elWordModal.addEventListener('click', (ev) => {
    if (ev.target === elWordModal) closeWordModal();
  });
  elWmSpeakBtn.addEventListener('click', () => {
    if (state.modalEntry) speakShortWord(state.modalEntry.zh, false);
  });
  if (elWmSlowBtn) {
    elWmSlowBtn.addEventListener('click', () => {
      if (state.modalEntry) speakShortWord(state.modalEntry.zh, true);
    });
  }
  if (elWmToggleTrickBtn) {
    elWmToggleTrickBtn.addEventListener('click', () => {
      const nextOpen = elWmTrick.style.display === 'none';
      elWmTrick.style.display = nextOpen ? 'block' : 'none';
      elWmToggleTrickBtn.classList.toggle('open', nextOpen);
      const mhLbl = (window.TreesSiteNav && typeof window.TreesSiteNav.getLang === 'function')
        ? (window.TreesSiteNav.getLang() === 'zh-CN' ? '参考记忆' : (window.TreesSiteNav.getLang() === 'zh-TW' ? '參考記憶' : 'Memory Hint'))
        : 'Memory Hint';
      elWmToggleTrickBtn.textContent = nextOpen ? `💡 ${mhLbl} ▴` : `💡 ${mhLbl} ▾`;
    });
  }
  if (elWmToggleEtymBtn && elWmEtymologyDrawer) {
    elWmToggleEtymBtn.addEventListener('click', () => {
      const nextOpen = elWmEtymologyDrawer.style.display === 'none';
      elWmEtymologyDrawer.style.display = nextOpen ? 'block' : 'none';
      elWmToggleEtymBtn.classList.toggle('open', nextOpen);
      elWmToggleEtymBtn.textContent = nextOpen ? '🏛️ Origin ▴' : '🏛️ Origin ▾';
    });
  }
  elWmToneBtn.addEventListener('click', toggleToneStory);
  elWmChips.addEventListener('click', (ev) => {
    const chip = ev.target.closest('.char-chip');
    if (chip && chip.dataset.ch) openWordModal(chip.dataset.ch);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && elWordModal.classList.contains('open')) closeWordModal();
  });

  // Sync with global topbar language/script selector (Default: Traditional; 简体中文 -> Simplified)
  window.addEventListener('tp-lang-change', (ev) => {
    const lang = ev && ev.detail && ev.detail.lang;
    const nextScript = lang === 'zh-CN' ? 'simp' : 'trad';
    if (state.scriptMode !== nextScript) {
      state.scriptMode = nextScript;
      syncVisibilityClasses();
      if (state.catalog) renderCatalog(elSceneSearch.value);
      if (state.activeDialogue) renderActiveDialogue();
    }
  });

  // Boot
  async function init() {
    if (window.TreesSiteNav) {
      state.scriptMode = window.TreesSiteNav.getScriptMode();
    }
    try {
      const r = await fetch(CATALOG_URL, { cache: 'no-store' });
      if (!r.ok) throw new Error('Catalog load failed');
      state.catalog = await r.json();

      // Load lexicon in parallel with first dialogue; re-render once ready so multi-char words group cleanly
      ensureLexicon().then(() => {
        if (state.activeDialogue) renderActiveDialogue();
      });

      const firstBook = (state.catalog.books || [])[0];
      const firstDlg = firstBook && (firstBook.dialogues || [])[0];

      // Deep-link hash support: #bookId/dialogueId
      const hash = decodeURIComponent((window.location.hash || '').replace(/^#/, ''));
      if (hash && hash.includes('/')) {
        const [bId, dId] = hash.split('/');
        await selectDialogue(bId, dId);
      } else if (firstBook && firstDlg) {
        await selectDialogue(firstBook.id, firstDlg.id);
      }
    } catch (err) {
      elCatalogTree.textContent = 'Unable to load dialogues catalog.';
      console.error(err);
    }
  }

  init();
})();
