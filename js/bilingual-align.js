/**
 * Trees Pinyin 全站統一「詞庫查詞 + 詞形還原 + 輕量翻譯注音」引擎 (js/bilingual-align.js)
 * - 徹底移除不穩定的 align 意群對齊與高亮聯動邏輯
 * - 點擊任意英文單詞（Classics / Storybooks / Converter / Challenges / 劃詞彈窗）：
 *     1. 自動做基礎英文詞形還原（alleys -> alley, thinks -> think, studied -> study 等）
 *     2. 優先查詢 Cloudflare 託管的核心詞庫 JSON（及本地/社群詞庫），秒出中文、Trees Pinyin、聲調與記憶條
 *     3. 詞庫未命中時，走輕量翻譯接口取得中文，自動轉 Trees Pinyin 注音並朗讀 + 彈出底部記憶條
 * - 點擊中文單字：保持現有體驗（台灣女聲朗讀 + Trees Pinyin + 記憶條）
 */
(function (global) {
  if (global.TreesWordLookup) return;

  const HAS_ZH = /[\u4e00-\u9fa5]/;
  const transCache = new Map();
  let coreVocabList = null;
  let coreVocabPromise = null;

  const IRREGULAR_LEMMAS = {
    went: 'go', gone: 'go', knew: 'know', known: 'know', spoke: 'speak', spoken: 'speak',
    wrote: 'write', written: 'write', saw: 'see', seen: 'see', took: 'take', taken: 'take',
    gave: 'give', given: 'give', came: 'come', ate: 'eat', eaten: 'eat', bought: 'buy',
    thought: 'think', brought: 'bring', caught: 'catch', taught: 'teach', fought: 'fight',
    children: 'child', men: 'man', women: 'woman', people: 'person', feet: 'foot',
    teeth: 'tooth', mice: 'mouse', better: 'good', best: 'good', worse: 'bad', worst: 'bad',
    dwelt: 'dwell', met: 'meet', felt: 'feel', kept: 'keep', left: 'leave', lost: 'lose',
    made: 'make', paid: 'pay', said: 'say', sent: 'send', spent: 'spend', told: 'tell',
    understood: 'understand', heard: 'hear', found: 'find', held: 'hold', built: 'build',
    ran: 'run', sat: 'sit', stood: 'stand', began: 'begin', begun: 'begin', drank: 'drink',
    drunk: 'drink', sang: 'sing', sung: 'sing', swam: 'swim', swum: 'swim', flew: 'fly',
    flown: 'fly', grew: 'grow', grown: 'grow', threw: 'throw', thrown: 'throw',
    drew: 'draw', drawn: 'draw', fell: 'fall', fallen: 'fall', broke: 'break', broken: 'break',
    chose: 'choose', chosen: 'choose', drove: 'drive', driven: 'drive', forgot: 'forget',
    forgotten: 'forget', hid: 'hide', hidden: 'hide', rode: 'ride', ridden: 'ride',
    rose: 'rise', risen: 'rise', woke: 'wake', woken: 'wake', wore: 'wear', worn: 'wear',
    are: 'be', is: 'be', was: 'be', were: 'be', been: 'be', has: 'have', had: 'have',
    does: 'do', did: 'do', done: 'do'
  };

  function lemmatizeEnglish(rawWord) {
    const w = String(rawWord || '').toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '');
    if (!w) return [];
    const cands = [w];
    const add = (x) => { if (x && x.length >= 2 && !cands.includes(x)) cands.push(x); };

    if (IRREGULAR_LEMMAS[w]) add(IRREGULAR_LEMMAS[w]);

    // 複數 / 第三人稱單數
    if (w.endsWith('ies') && w.length > 4) add(w.slice(0, -3) + 'y');
    if (w.endsWith('ves') && w.length > 4) { add(w.slice(0, -3) + 'f'); add(w.slice(0, -3) + 'fe'); }
    if (/(ches|shes|xes|zes|sses|oes)$/.test(w) && w.length > 4) add(w.slice(0, -2));
    if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is') && w.length > 3) {
      add(w.slice(0, -1));
    }

    // 過去式 / 分詞
    if (w.endsWith('ied') && w.length > 4) add(w.slice(0, -3) + 'y');
    if (w.endsWith('ed') && w.length > 4) {
      const stem = w.slice(0, -2);
      add(stem);
      add(stem + 'e');
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) add(stem.slice(0, -1));
    }

    // 進行式
    if (w.endsWith('ing') && w.length > 5) {
      const stem = w.slice(0, -3);
      add(stem);
      add(stem + 'e');
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) add(stem.slice(0, -1));
      if (w.endsWith('ying')) add(w.slice(0, -4) + 'ie');
    }

    // 比較級 / 最高級
    if (w.endsWith('ier') && w.length > 4) add(w.slice(0, -3) + 'y');
    if (w.endsWith('iest') && w.length > 5) add(w.slice(0, -4) + 'y');
    if (w.endsWith('er') && w.length > 4) {
      const s = w.slice(0, -2);
      add(s); add(s + 'e');
      if (s.length >= 3 && s[s.length - 1] === s[s.length - 2]) add(s.slice(0, -1));
    }
    if (w.endsWith('est') && w.length > 5) {
      const s = w.slice(0, -3);
      add(s); add(s + 'e');
      if (s.length >= 3 && s[s.length - 1] === s[s.length - 2]) add(s.slice(0, -1));
    }

    return cands;
  }

  function injectStyles() {
    if (document.getElementById('tp-word-lookup-style')) return;
    const style = document.createElement('style');
    style.id = 'tp-word-lookup-style';
    style.textContent = `
      .tp-en-word {
        cursor: pointer;
        border-radius: 4px;
        padding: 0 2px;
        transition: background 0.15s, color 0.15s;
      }
      .tp-en-word:hover {
        background: rgba(34, 197, 94, 0.22);
      }
      .tp-en-word.tp-word-active,
      .word-token.tp-word-active {
        background: #fef08a !important;
        color: #111827 !important;
        border-radius: 4px !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function loadCoreVocab() {
    if (coreVocabList) return Promise.resolve(coreVocabList);
    if (coreVocabPromise) return coreVocabPromise;

    coreVocabPromise = (async () => {
      const items = [];
      const seen = new Set();
      const push = (it) => {
        if (!it || !it.hanzi) return;
        const meaning = String(it.english || it.meaning || '').trim();
        if (!meaning) return;
        const k = `${it.hanzi}|${meaning.toLowerCase()}`;
        if (seen.has(k)) return;
        seen.add(k);
        items.push({
          hanzi: it.hanzi,
          pinyin: it.pinyin || '',
          trees: it.trees || it.trees_pinyin || '',
          meaning,
          meaningNorm: meaning.toLowerCase(),
          meaningParts: meaning.toLowerCase()
            .replace(/\([^)]*\)/g, '')
            .split(/[\/,;]+/)
            .map(s => s.replace(/^(to|a|an|the)\s+/i, '').trim())
            .filter(Boolean)
        });
      };

      // 1. Cloudflare R2 託管核心詞庫（若已上傳優先載入）+ 站內靜態 data/mnemonics.json
      const urls = [
        'https://media.treespinyin.com/mnemonics/mnemonics.json',
        'data/mnemonics.json',
        '../data/mnemonics.json'
      ];
      for (const url of urls) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 2500);
          const r = await fetch(url, { signal: ctrl.signal });
          clearTimeout(timer);
          if (r.ok) {
            const d = await r.json();
            const arr = Array.isArray(d) ? d : (Array.isArray(d && d.items) ? d.items : []);
            arr.forEach(push);
          }
        } catch (e) {}
      }

      // 2. 合併全局預置詞條（TreesFunData.PRESET_MNEMONICS）
      if (global.TreesFunData && Array.isArray(global.TreesFunData.PRESET_MNEMONICS)) {
        global.TreesFunData.PRESET_MNEMONICS.forEach(push);
      }

      coreVocabList = items;
      return coreVocabList;
    })();
    return coreVocabPromise;
  }

  function matchVocabByCandidates(list, candidates) {
    if (!list || !list.length || !candidates.length) return null;
    // 1. 精確匹配任一英文釋義分段（如 "alley", "think", "china"）
    for (const cand of candidates) {
      const exact = list.find(it => it.meaningParts.some(p => p === cand));
      if (exact) return exact;
    }
    // 2. 完整單詞命中簡短釋義（<= 3 個詞）
    for (const cand of candidates) {
      if (cand.length < 3) continue;
      const re = new RegExp(`\\b${cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const hit = list.find(it => it.meaningParts.some(p => p.split(/\s+/).length <= 3 && re.test(p)));
      if (hit) return hit;
    }
    return null;
  }

  async function translateEnToZh(word) {
    const clean = String(word || '').trim().toLowerCase();
    if (!clean) return '';
    if (transCache.has(clean)) return transCache.get(clean);

    if (typeof global.translateFast === 'function') {
      try {
        const r = await global.translateFast(clean, 'en', 'zh');
        const zh = String(r || '').replace(/[^\u4e00-\u9fa5]/g, '');
        if (zh) { transCache.set(clean, zh); return zh; }
      } catch (e) {}
    }
    try {
      const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(clean)}`);
      if (r.ok) {
        const d = await r.json();
        const raw = (Array.isArray(d) && Array.isArray(d[0]))
          ? d[0].map(x => (x && x[0]) ? x[0] : '').join('').trim()
          : '';
        const zh = raw.replace(/[^\u4e00-\u9fa5]/g, '');
        if (zh) { transCache.set(clean, zh); return zh; }
      }
    } catch (e) {}
    return '';
  }

  function compileZhToPhonetics(zh) {
    const clean = String(zh || '').replace(/[^\u4e00-\u9fa5]/g, '');
    if (!clean) return { trees: '', py: '' };
    const comp = (typeof TreesCompiler !== 'undefined' ? TreesCompiler : global.TreesCompiler);
    const seg = (typeof TreesSegmenter !== 'undefined' ? TreesSegmenter : global.TreesSegmenter);
    const treesArr = [];
    const pyArr = [];

    if (seg && typeof seg.processChinese === 'function' && comp && typeof comp.compile === 'function') {
      const dummy = document.createDocumentFragment();
      seg.processChinese(clean, dummy, clean, 0, (ch, pyNum) => {
        treesArr.push(comp.compile(pyNum));
        pyArr.push(pyNum);
      });
      return { trees: treesArr.join(' '), py: pyArr.join(' ') };
    }

    if (global.pinyinPro && typeof global.pinyinPro.pinyin === 'function') {
      for (const ch of Array.from(clean)) {
        let numPy = '';
        let symPy = '';
        try { numPy = global.pinyinPro.pinyin(ch, { toneType: 'num' }) || ''; } catch (e) {}
        try { symPy = global.pinyinPro.pinyin(ch, { toneType: 'symbol' }) || ''; } catch (e) {}
        treesArr.push(numPy && comp ? comp.compile(numPy) : numPy);
        pyArr.push(symPy || numPy);
      }
      return { trees: treesArr.join(' '), py: pyArr.join(' ') };
    }
    return { trees: '', py: '' };
  }

  function speakZhClean(text) {
    if (!text) return;
    if (typeof global.speakSingleOrSentence === 'function') {
      global.speakSingleOrSentence(text);
    } else if (typeof global.speakNativeBrowserTTS === 'function') {
      global.speakNativeBrowserTTS(text);
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const clean = String(text).trim();
      const isSingle = clean.length === 1 && HAS_ZH.test(clean);
      const u = new SpeechSynthesisUtterance(isSingle ? `${clean}。` : clean);
      const vs = window.speechSynthesis.getVoices() || [];
      const v = vs.find(x => /meijia|hsiaochen|國語/i.test(x.name || '')) ||
                vs.find(x => /zh[-_]?tw|cmn[-_]?tw/i.test(x.lang || '')) ||
                vs.find(x => /^zh|cmn/i.test(x.lang || '')) || null;
      u.lang = (v && v.lang) || 'zh-TW';
      if (v) u.voice = v;
      u.rate = isSingle ? 1.0 : 0.86;
      u.pitch = isSingle ? 1.0 : 1.05;
      window.speechSynthesis.speak(u);
    }
  }

  async function lookupEnglishWord(rawWord, activeEl) {
    const cleanWord = String(rawWord || '').trim();
    if (!cleanWord) return;
    document.querySelectorAll('.tp-word-active').forEach(el => el.classList.remove('tp-word-active'));
    if (activeEl) activeEl.classList.add('tp-word-active');

    const candidates = lemmatizeEnglish(cleanWord);
    if (!candidates.length) return;
    const baseLemma = candidates[candidates.length > 1 ? 1 : 0];

    // 1. 優先查詢 Cloudflare 託管的 Trees Pinyin 核心詞庫 JSON
    const vocab = await loadCoreVocab();
    const hit = matchVocabByCandidates(vocab, candidates);
    if (hit) {
      const phon = hit.trees ? { trees: hit.trees, py: hit.pinyin } : compileZhToPhonetics(hit.hanzi);
      speakZhClean(hit.hanzi);
      if (global.TreesFunHub && typeof global.TreesFunHub.showCharBar === 'function') {
        const label = baseLemma !== cleanWord.toLowerCase()
          ? `${cleanWord} → ${baseLemma} · ${hit.meaning}`
          : `${cleanWord} · ${hit.meaning}`;
        global.TreesFunHub.showCharBar(hit.hanzi, phon.trees, phon.py, '', label);
      }
      return;
    }

    // 2. 詞庫未命中：走輕量翻譯接口返回中文並自動轉 Trees Pinyin 注音
    const queryWord = candidates[1] || candidates[0];
    let zh = await translateEnToZh(queryWord);
    if (!zh && queryWord !== candidates[0]) zh = await translateEnToZh(candidates[0]);
    if (!zh) return;

    const phon = compileZhToPhonetics(zh);
    speakZhClean(zh);
    if (global.TreesFunHub && typeof global.TreesFunHub.showCharBar === 'function') {
      const label = queryWord !== cleanWord.toLowerCase() ? `${cleanWord} (${queryWord})` : cleanWord;
      global.TreesFunHub.showCharBar(zh, phon.trees, phon.py, '', label);
    }
  }

  function enhanceEnglishContainer(container) {
    if (!container || container.dataset.tpEnBound === '1') return;
    const rawEnText = (container.textContent || '').trim();
    if (!rawEnText || container.classList.contains('tp-en-pending') || rawEnText === '…' || rawEnText.startsWith('⏳')) return;

    container.dataset.tpEnBound = '1';

    const enTargets = Array.from(container.querySelectorAll('.en-variant'));
    const targetNodes = enTargets.length ? enTargets : [container];

    targetNodes.forEach(node => {
      if (node.querySelector('.tp-en-word')) return;
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const textNodes = [];
      let n;
      while ((n = walker.nextNode())) {
        if (n.nodeValue && /[A-Za-z]/.test(n.nodeValue)) textNodes.push(n);
      }
      textNodes.forEach(tn => {
        const frag = document.createDocumentFragment();
        const parts = tn.nodeValue.match(/[A-Za-z]+(?:'[A-Za-z]+)?|\s+|[^A-Za-z\s]+/g) || [tn.nodeValue];
        parts.forEach(tok => {
          if (/^[A-Za-z]+(?:'[A-Za-z]+)?$/.test(tok)) {
            const sp = document.createElement('span');
            sp.className = 'tp-en-word';
            sp.dataset.word = tok.toLowerCase();
            sp.textContent = tok;
            sp.title = 'Click to look up Chinese, Trees Pinyin & Memory Trick';
            sp.addEventListener('click', (e) => {
              e.stopPropagation();
              lookupEnglishWord(tok, sp);
            });
            frag.appendChild(sp);
          } else {
            frag.appendChild(document.createTextNode(tok));
          }
        });
        tn.parentNode.replaceChild(frag, tn);
      });
    });
  }

  function enhanceStorybookWords() {
    document.querySelectorAll('.en-words .word-token[data-en-word]').forEach(tokEl => {
      if (tokEl.dataset.tpEnBound === '1') return;
      tokEl.dataset.tpEnBound = '1';
      tokEl.style.cursor = 'pointer';
      tokEl.title = 'Click to look up Chinese, Trees Pinyin & Memory Trick';
      tokEl.addEventListener('click', (e) => {
        e.stopPropagation();
        lookupEnglishWord(tokEl.dataset.enWord || tokEl.textContent || '', tokEl);
      });
    });
  }

  function enhanceSentenceBlock(block) {
    if (!block) return;
    const enDiv = block.querySelector('.tp-line-en');
    if (enDiv) enhanceEnglishContainer(enDiv);
  }

  function scanAll() {
    document.querySelectorAll('.tp-line-en').forEach(enhanceEnglishContainer);
    enhanceStorybookWords();
  }

  function startObserver() {
    injectStyles();
    loadCoreVocab();
    scanAll();
    const obs = new MutationObserver(() => {
      scanAll();
    });
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startObserver);
  else startObserver();

  const api = { lookupEnglishWord, lemmatizeEnglish, enhanceSentenceBlock, scanAll };
  global.TreesWordLookup = api;
  global.TreesBilingualAlign = api; // 向後兼容既有調用
})(typeof window !== 'undefined' ? window : self);
