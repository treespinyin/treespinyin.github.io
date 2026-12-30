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

  const EN_MULTIWORD_PHRASES = new Set([
    'excuse me', 'thank you', 'thanks a lot', 'no problem', "you're welcome", 'never mind',
    'of course', 'good morning', 'good afternoon', 'good evening', 'good night', 'see you',
    'see you later', 'see you tomorrow', 'nice to meet you', 'long time no see', 'take care',
    'take your time', 'happy birthday', 'happy new year', 'merry christmas', 'not at all',
    "i'm sorry", 'pardon me', 'bless you', 'good luck', 'good idea', 'good job', 'well done',
    'no worries', "don't worry", 'same here', 'me too', 'no way',
    'how much', 'how many', 'how long', 'how far', 'how old', 'what time',
    'a little', 'a little bit', 'a bit', 'a lot', 'a lot of', 'too much', 'too many',
    'so much', 'so many', 'at least', 'at most', 'in total', 'each other', 'every day',
    'right now', 'just now', 'so far', 'by the way', 'in fact', 'for example', 'for sure',
    'as soon as', 'at first', 'at last', 'in time', 'on time', 'all right', 'kind of',
    'sort of', 'instead of', 'because of', 'according to', 'up to', 'once more', 'once again',
    'fitting room', 'changing room', 'credit card', 'debit card', 'gift card',
    'boarding pass', 'boarding gate', 'check in', 'check out', 'carry on', 'duty free',
    'tax free', 'price tag', 'return policy', 'check please', 'bill please', 'to go',
    'take out', 'ice cream', 'ice water', 'hot water', 'warm water', 'green tea', 'black tea',
    'milk tea', 'bubble tea', 'soy sauce', 'fried rice', 'spring roll', 'hot pot', 'dim sum',
    'fast food', 'street food', 'no ice', 'less ice', 'no sugar', 'less sugar', 'no spicy',
    'bus stop', 'train station', 'subway station', 'metro station', 'gas station',
    'police station', 'post office', 'parking lot', 'traffic light', 'city center',
    'turn left', 'turn right', 'go straight', 'next stop', 'one way', 'round trip',
    'room key', 'front desk', 'air conditioning', 'for free', 'on sale', 'sold out', 'out of stock',
    'wake up', 'get up', 'sit down', 'stand up', 'lie down', 'calm down', 'slow down',
    'hurry up', 'give up', 'grow up', 'pick up', 'put down', 'put on', 'take off',
    'turn on', 'turn off', 'come in', 'come back', 'go out', 'go back', 'go home',
    'get on', 'get off', 'get in', 'get out', 'get lost', 'look for', 'look at',
    'look after', 'look up', 'look forward to', 'wait for', 'wait a second', 'wait a minute',
    'just a moment', 'just a second', 'hold on', 'hang on', 'find out', 'figure out',
    'work out', 'run out', 'make sure', 'make sense', 'pay attention', 'take a look',
    'take a break', 'take a photo', 'take a picture', 'have fun', 'have a seat', 'be careful',
    'cell phone', 'mobile phone', 'power bank', 'phone number', 'email address',
    'living room', 'dining room', 'high school', 'middle school', 'elementary school',
    'next week', 'last week', 'this week', 'next month', 'last month', 'this month',
    'next year', 'last year', 'this year', 'this morning', 'this afternoon', 'this evening',
    'last night', 'tomorrow morning', 'every morning', 'every night', 'all day', 'all night'
  ]);

  // 雲端熱加載 data/en_phrases.json 並自動從 mnemonics.json 提取 2~4 詞英文固定搭配（1,200+ 條，零手工維護）
  function extractEnPhrasesFromVocab(items) {
    if (!Array.isArray(items)) return;
    items.forEach(it => {
      const en = (it && (it.english || it.en || it.meaning)) || '';
      if (!en) return;
      String(en).split(/[\/,;]+/).forEach(part => {
        const clean = part.replace(/\([^)]*\)/g, '').trim().toLowerCase().replace(/^(to|a|an|the)\s+/i, '').replace(/\s+/g, ' ').trim();
        const words = clean.split(' ');
        if (words.length >= 2 && words.length <= 4 && words.every(w => /^[a-z]+(?:'[a-z]+)?$/.test(w))) {
          EN_MULTIWORD_PHRASES.add(clean);
        }
      });
    });
  }

  (function syncCloudEnPhrases() {
    try {
      const base = (typeof location !== 'undefined' && /^https?:/i.test(location.protocol)) ? '/data/' : 'data/';
      const p1 = fetch(base + 'en_phrases.json', { cache: 'no-cache' })
        .then(r => r.ok ? r.json() : null)
        .then(d => {
          if (d && Array.isArray(d.phrases)) {
            d.phrases.forEach(p => {
              const s = String(p || '').trim().toLowerCase().replace(/\s+/g, ' ');
              if (s && s.includes(' ')) EN_MULTIWORD_PHRASES.add(s);
            });
          }
        })
        .catch(() => {});
      const p2 = fetch(base + 'mnemonics.json', { cache: 'no-cache' })
        .then(r => r.ok ? r.json() : null)
        .then(d => {
          const arr = Array.isArray(d) ? d : (d && Array.isArray(d.items) ? d.items : []);
          extractEnPhrasesFromVocab(arr);
        })
        .catch(() => {});
      Promise.all([p1, p2]).then(() => {
        if (typeof document === 'undefined') return;
        document.querySelectorAll('.tp-line-en[data-tp-en-bound="1"]').forEach(el => {
          const toks = tokenizeEnWithPhrases(el.textContent || '');
          if (toks.some(t => t.isPhrase)) {
            // Unwrap old single-word spans cleanly before re-binding with full phrase bank
            el.querySelectorAll('.tp-en-word').forEach(sp => {
              sp.replaceWith(document.createTextNode(sp.textContent || ''));
            });
            el.normalize();
            el.dataset.tpEnBound = '0';
            enhanceEnglishContainer(el, true);
          }
        });
        enhanceStorybookWords(true);
      });
    } catch (e) {}
  })();

  function tokenizeEnWithPhrases(text) {
    const rawParts = String(text || '').match(/[A-Za-z]+(?:'[A-Za-z]+)?|\s+|[^A-Za-z\s]+/g) || [String(text || '')];
    const isWordTok = (s) => /^[A-Za-z]+(?:'[A-Za-z]+)?$/.test(s);
    const isSpaceTok = (s) => /^\s+$/.test(s);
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
            if (valid && EN_MULTIWORD_PHRASES.has(words.join(' ').toLowerCase())) {
              matched = { text: words.join(' '), isWord: true, isPhrase: true, step: endIdx - i + 1 };
              break;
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

  function getAdjacentEnWord(spanEl, dir) {
    if (!spanEl) return null;
    let cur = dir > 0 ? spanEl.nextSibling : spanEl.previousSibling;
    while (cur) {
      if (cur.nodeType === 3) {
        if (/^\s+$/.test(cur.nodeValue || '')) {
          cur = dir > 0 ? cur.nextSibling : cur.previousSibling;
          continue;
        }
        return null;
      }
      if (cur.nodeType === 1 && cur.classList && (cur.classList.contains('tp-en-word') || cur.classList.contains('word-token'))) {
        return cur;
      }
      return null;
    }
    return null;
  }

  function lemmatizeEnglish(rawWord) {
    const trimmed = String(rawWord || '').trim().toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '');
    if (!trimmed) return [];
    if (/\s+/.test(trimmed)) return [trimmed.replace(/\s+/g, ' ')];
    const w = trimmed;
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
      .word-token.tp-word-active,
      .tp-char-col.tp-word-active,
      .irb-col.tp-word-active {
        background: #fef08a !important;
        color: #111827 !important;
        border-radius: 5px !important;
      }
      .tp-char-col.tp-word-active .tp-cell-trees {
        color: #166534 !important;
      }
      .tp-char-col.tp-word-active .tp-cell-py {
        color: #475569 !important;
      }
      .tp-char-col.tp-word-active .tp-cell-hz {
        color: #111827 !important;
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

      // 1. 優先載入站內最新版 data/mnemonics.json（自動依路徑深度選根路徑避免子目錄 404），R2 作為備援
      const isHttp = typeof location !== 'undefined' && /^https?:$/i.test(location.protocol);
      const urls = isHttp
        ? ['/data/mnemonics.json', 'https://media.treespinyin.com/mnemonics/mnemonics.json']
        : ['data/mnemonics.json', '../data/mnemonics.json', 'https://media.treespinyin.com/mnemonics/mnemonics.json'];
      for (const url of urls) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 5000);
          const r = await fetch(url, { signal: ctrl.signal });
          clearTimeout(timer);
          if (r.ok) {
            const d = await r.json();
            const arr = Array.isArray(d) ? d : (Array.isArray(d && d.items) ? d.items : []);
            if (arr.length > 0) {
              arr.forEach(push);
              break;
            }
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
    if (!list || !list.length || !candidates.length) return [];
    // 嚴格精確匹配英文釋義分段（杜絕把 produce 錯配成 "Photogenic / Produce great photos" 出片）
    const hits = [];
    const seenHz = new Set();
    for (const cand of candidates) {
      for (const it of list) {
        if (it.meaningParts.some(p => p === cand)) {
          const k = toSimpStr(it.hanzi);
          if (!seenHz.has(k)) {
            seenHz.add(k);
            hits.push(it);
          }
        }
      }
    }
    return hits;
  }

  const STOP_EN = new Set(['the','a','an','to','of','in','on','at','is','are','was','were','be','and','or','it','for','with','by','as','that','this','from','into','its']);
  const ZH_PARTICLES = new Set(['的','地','得','了','着','著','过','過','们','們','吗','嗎','呢','吧','啊','之','和','与','與','及']);

  async function fetchGoogleDictSingle(clean, tl) {
    try {
      const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(tl)}&dt=t&dt=bd&q=${encodeURIComponent(clean)}`);
      if (!r.ok) return { primary: '', candidates: [] };
      const d = await r.json();
      const raw = (Array.isArray(d) && Array.isArray(d[0]))
        ? d[0].map(x => (x && x[0]) ? x[0] : '').join('').trim()
        : '';
      const primary = raw.replace(/[^\u4e00-\u9fa5]/g, '');
      // 利用谷歌詞典 posBlock[2] 真實語料頻率分 (entry[3]) 跨詞性全局排序，只保留最高頻常用譯詞
      const scoredMap = new Map();
      const addScored = (word, score) => {
        const s = String(word || '').replace(/[^\u4e00-\u9fa5]/g, '');
        if (!s) return;
        const prev = scoredMap.get(s) || 0;
        if (score > prev) scoredMap.set(s, score);
      };
      if (primary) addScored(primary, 10.0);
      if (Array.isArray(d) && Array.isArray(d[1])) {
        for (const posBlock of d[1]) {
          if (Array.isArray(posBlock) && Array.isArray(posBlock[2]) && posBlock[2].length) {
            posBlock[2].forEach((entry, idx) => {
              if (!Array.isArray(entry) || !entry[0]) return;
              const freq = (typeof entry[3] === 'number' && !isNaN(entry[3])) ? entry[3] : (0.05 / (idx + 1));
              addScored(entry[0], freq);
            });
          } else if (Array.isArray(posBlock) && Array.isArray(posBlock[1])) {
            posBlock[1].slice(0, 3).forEach((syn, idx) => addScored(syn, 0.05 / (idx + 1)));
          }
        }
      }
      const candidates = Array.from(scoredMap.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([w]) => w)
        .slice(0, 8);
      return { primary, candidates };
    } catch (e) {
      return { primary: '', candidates: [] };
    }
  }

  async function translateEnToZhCandidates(word) {
    const clean = String(word || '').trim().toLowerCase();
    if (!clean) return { primary: '', twPrimary: '', candidates: [] };
    if (transCache.has(clean)) return transCache.get(clean);

    // 並行查詢簡體 (zh-CN) 與台灣繁體 (zh-TW) 詞典，兼顧兩岸常用譯詞差異（如 软件 / 軟體、出租车 / 計程車）
    const [cnRes, twRes] = await Promise.all([
      fetchGoogleDictSingle(clean, 'zh-CN'),
      fetchGoogleDictSingle(clean, 'zh-TW')
    ]);
    const allCands = Array.from(new Set([...(cnRes.candidates || []), ...(twRes.candidates || [])])).slice(0, 14);
    if (allCands.length) {
      const res = {
        primary: cnRes.primary || twRes.primary || '',
        twPrimary: twRes.primary || '',
        candidates: allCands
      };
      transCache.set(clean, res);
      return res;
    }

    if (typeof global.translateFast === 'function') {
      try {
        const r = await global.translateFast(clean, 'en', 'zh');
        const zh = String(r || '').replace(/[^\u4e00-\u9fa5]/g, '');
        if (zh) {
          const res = { primary: zh, twPrimary: '', candidates: [zh] };
          transCache.set(clean, res);
          return res;
        }
      } catch (e) {}
    }
    return { primary: '', twPrimary: '', candidates: [] };
  }

  function toSimpStr(s) {
    return (global.TreesTextUtils && typeof global.TreesTextUtils.toSimplified === 'function')
      ? global.TreesTextUtils.toSimplified(String(s || ''))
      : String(s || '');
  }

  // 高置信度實詞比對：嚴格只在「單一無標點分句內」找精確連續命中，絕不跨逗號、絕不盲猜
  function findExactZhColsInBlock(block, zhCandidates, officialSet = null) {
    if (!block || !zhCandidates || !zhCandidates.length) return null;
    const cols = Array.from(block.querySelectorAll('.tp-char-col, .irb-col, .aligned-col, .dp-hz-char-btn'));
    if (!cols.length) return null;

    // 按標點切分成完全獨立的分句陣列，杜絕跨逗號拼接（如絕不把「太平，山」拼成「太平山」）
    const clauses = [];
    let cur = [];
    cols.forEach(col => {
      const hzEl = col.querySelector('.tp-cell-hz, .irb-hz, .col-hz');
      const raw = (hzEl ? hzEl.textContent : col.textContent) || '';
      const ch = raw.replace(/[^\u4e00-\u9fa5]/g, '');
      if (ch) {
        cur.push({ col, ch, simp: toSimpStr(ch) });
      } else if (cur.length) {
        clauses.push(cur);
        cur = [];
      }
    });
    if (cur.length) clauses.push(cur);

    // 按最常用譯詞順位比對句中實詞（避免冷門 2 字譯詞如「一樣」壓過排位更前的常用核心詞「像」）
    const sortedCands = Array.from(new Set(zhCandidates.map(c => toSimpStr(c).replace(/[^\u4e00-\u9fa5]/g, '')).filter(Boolean)));

    for (const cand of sortedCands) {
      if (cand.length === 1 && ZH_PARTICLES.has(cand)) continue;
      for (const cl of clauses) {
        const clStr = cl.map(x => x.simp).join('');
        const pos = clStr.indexOf(cand);
        if (pos >= 0) {
          let matched = cl.slice(pos, pos + cand.length);
          // 單字命中（如 number -> 數）自動檢查左右相鄰雙字詞（如 數量）是否在官方詞庫，優先擴成完整雙字詞
          if (cand.length === 1 && officialSet) {
            if (pos + 1 < cl.length && !ZH_PARTICLES.has(cl[pos + 1].simp) && officialSet.has(cl[pos].simp + cl[pos + 1].simp)) {
              matched = cl.slice(pos, pos + 2);
            } else if (pos - 1 >= 0 && !ZH_PARTICLES.has(cl[pos - 1].simp) && officialSet.has(cl[pos - 1].simp + cl[pos].simp)) {
              matched = cl.slice(pos - 1, pos + 1);
            }
          }
          return {
            cols: matched.map(x => x.col),
            word: matched.map(x => x.ch).join('')
          };
        }
      }
    }
    return null;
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
    } else if (global.TreesTextUtils && typeof global.TreesTextUtils.speakTaiwanFemale === 'function') {
      global.TreesTextUtils.speakTaiwanFemale(text);
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const clean = String(text).trim();
      const isSingle = clean.length === 1 && HAS_ZH.test(clean);
      const u = new SpeechSynthesisUtterance(isSingle ? `${clean}。` : clean);
      const vs = window.speechSynthesis.getVoices() || [];
      const excludeRe = /\b(male|kangkang|yunxi|yunjian|yunyang|yunjhe|yun-jhe|zhiwei|danny|wanlung|eddy|reed|sandy|grandpa|grandma|flo|shelley|rocko)\b|男聲|男声/i;
      const isF = (x) => !excludeRe.test(`${x.name || ''} ${x.voiceURI || ''}`);
      const v = vs.find(x => /mei[- ]?jia|hsiaochen|hsiaoyu|國語/i.test(x.name || '') && isF(x)) ||
                vs.find(x => /zh[-_]?tw|cmn[-_]?tw/i.test(x.lang || '') && isF(x)) ||
                vs.find(x => /^zh|cmn/i.test(x.lang || '') && isF(x)) || null;
      u.lang = (v && v.lang) || 'zh-TW';
      if (v) u.voice = v;
      u.rate = isSingle ? 0.92 : 0.86;
      u.pitch = 1.04;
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
    const isPhraseQuery = /\s+/.test(cleanWord);
    const isContentEn = isPhraseQuery || !STOP_EN.has(candidates[0]);
    const sentenceBlock = activeEl && activeEl.closest ? activeEl.closest('.sentence-block, #instantReadBox, .aligned-block, #dpLeftCol') : null;

    // 1. 查詢 Cloudflare 核心詞庫（僅精確匹配）+ 並行查詢簡體/台灣繁體谷歌詞典
    const vocab = await loadCoreVocab();
    const rawExactHits = matchVocabByCandidates(vocab, candidates);
    const queryWord = candidates[0];
    let dictRes = await translateEnToZhCandidates(queryWord);
    if (!dictRes.primary && candidates[1] && candidates[1] !== queryWord) {
      dictRes = await translateEnToZhCandidates(candidates[1]);
    }
    const cnSimpTop = toSimpStr(dictRes.primary || '');
    const twSimpTop = toSimpStr(dictRes.twPrimary || '');
    const top3Dict = new Set((dictRes.candidates || []).slice(0, 3).map(z => toSimpStr(z)));
    const exactHits = rawExactHits.slice().sort((a, b) => {
      const score = (it) => {
        const k = toSimpStr(it.hanzi);
        let sc = 0;
        if (k && (k === cnSimpTop || k === twSimpTop)) sc += 1000;
        if (k && top3Dict.has(k)) sc += 500;
        if (/^(PHRASE|GOLD|CORE)/i.test(String(it.id || ''))) sc += 200;
        const firstPart = String(it.en || '').toLowerCase().replace(/\([^)]*\)/g, '').split(/[\/,;]+/)[0]?.replace(/^(to|a|an|the)\s+/i, '').trim() || '';
        if (firstPart && candidates.includes(firstPart)) sc += 100;
        if (k.length === 2) sc += 50;
        return sc;
      };
      return score(b) - score(a);
    });

    const vocabSimpSet = new Set(vocab.map(v => toSimpStr(v.hanzi)));
    const hasOfficial = (zh) => {
      const sk = toSimpStr(String(zh || '').replace(/[^\u4e00-\u9fa5]/g, ''));
      if (!sk) return false;
      const stripped = sk.replace(/[的地得了着著过過们們吗嗎呢吧啊]+$/g, '');
      return vocabSimpSet.has(sk) || (stripped && vocabSimpSet.has(stripped));
    };

    // 2. 兩者兼具：句中命中必高亮；優先展示有官方記憶句的詞（句中詞有記憶句則置頂，否則詞庫記憶句置頂並把句中詞保留在旁供一鍵切換）
    const senses = [];
    const seenSimp = new Set();
    const pushSense = (zh, tag = '') => {
      const cleanZh = String(zh || '').replace(/[^\u4e00-\u9fa5]/g, '');
      if (!cleanZh || cleanZh.length > 6 || senses.length >= 3) return;
      const sk = toSimpStr(cleanZh);
      if (seenSimp.has(sk)) return;
      seenSimp.add(sk);
      senses.push({ zh: cleanZh, tag });
    };

    let exactInSent = null;
    let matchedPhraseLabel = cleanWord;
    if (sentenceBlock && isContentEn) {
      const searchList = [
        ...(dictRes.candidates || []),
        ...exactHits.map(h => h.hanzi)
      ];
      const exactHitSimpSet = new Set([...exactHits.map(h => toSimpStr(h.hanzi)), ...(dictRes.candidates || []).map(z => toSimpStr(z))]);
      exactInSent = findExactZhColsInBlock(sentenceBlock, searchList, exactHitSimpSet);
      if (exactInSent && exactInSent.cols.length) {
        exactInSent.cols.forEach(c => c.classList.add('tp-word-active'));
      } else if (!isPhraseQuery && activeEl && activeEl.classList && (activeEl.classList.contains('tp-en-word') || activeEl.classList.contains('word-token'))) {
        // 方案二：單字未命中句中中文時，自動嘗試左右相鄰 2 詞滑窗拼接
        const rightSp = getAdjacentEnWord(activeEl, 1);
        const leftSp = getAdjacentEnWord(activeEl, -1);
        const tryPairs = [];
        if (rightSp) tryPairs.push({ spans: [activeEl, rightSp], phrase: `${cleanWord} ${rightSp.textContent.trim()}` });
        if (leftSp) tryPairs.push({ spans: [leftSp, activeEl], phrase: `${leftSp.textContent.trim()} ${cleanWord}` });
        for (const pair of tryPairs) {
          const pDict = await translateEnToZhCandidates(pair.phrase.toLowerCase());
          const pList = pDict.candidates || [];
          if (!pList.length) continue;
          const pMatch = findExactZhColsInBlock(sentenceBlock, pList, new Set(pList.map(z => toSimpStr(z))));
          if (pMatch && pMatch.cols.length) {
            exactInSent = pMatch;
            matchedPhraseLabel = pair.phrase;
            pair.spans.forEach(sp => sp.classList.add('tp-word-active'));
            pMatch.cols.forEach(c => c.classList.add('tp-word-active'));
            break;
          }
        }
      }
    }

    // 句中已經精確對齊的詞永遠置頂；其餘嚴格按「谷歌真實語料最高頻譯詞」排序（如 like: 喜歡 -> 像）
    if (exactInSent) {
      pushSense(exactInSent.word, hasOfficial(exactInSent.word) ? 'in line 💡' : 'in line');
    }
    if (dictRes.primary) pushSense(dictRes.primary, hasOfficial(dictRes.primary) ? '💡' : '');
    if (dictRes.twPrimary && toSimpStr(dictRes.twPrimary) !== toSimpStr(dictRes.primary)) {
      pushSense(dictRes.twPrimary, hasOfficial(dictRes.twPrimary) ? 'TW 💡' : 'TW');
    }
    for (const c of (dictRes.candidates || []).slice(0, 4)) {
      if (c.length === 1 && ZH_PARTICLES.has(c)) continue;
      pushSense(c, hasOfficial(c) ? '💡' : '');
    }
    for (const h of exactHits) pushSense(h.hanzi, '💡');

    if (!senses.length) return;

    const first = senses[0];
    let treesStr = '';
    let pyStr = '';
    if (exactInSent && first.zh === exactInSent.word) {
      treesStr = exactInSent.cols.map(c => (c.dataset && c.dataset.irbTp) || (c.querySelector('.tp-cell-trees, .irb-tp, .col-tp') || {}).textContent || '').filter(Boolean).join(' ');
      pyStr = exactInSent.cols.map(c => (c.dataset && c.dataset.irbPy) || (c.querySelector('.tp-cell-py, .col-hp') || {}).textContent || '').filter(Boolean).join(' ');
    } else {
      const phon = compileZhToPhonetics(first.zh);
      treesStr = phon.trees;
      pyStr = phon.py;
    }
    speakZhClean(first.zh);
    if (global.TreesFunHub && typeof global.TreesFunHub.showCharBar === 'function') {
      global.TreesFunHub.showCharBar(first.zh, treesStr, pyStr, '', matchedPhraseLabel, senses);
    }
  }

  function enhanceEnglishContainer(container, forceRebind = false) {
    if (!container) return;
    if (!forceRebind && container.dataset.tpEnBound === '1' && container.querySelector('.tp-en-word')) return;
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
        const parts = tokenizeEnWithPhrases(tn.nodeValue);
        parts.forEach(tokObj => {
          if (tokObj.isWord) {
            const sp = document.createElement('span');
            sp.className = 'tp-en-word' + (tokObj.isPhrase ? ' tp-en-phrase' : '');
            sp.dataset.word = tokObj.text.toLowerCase();
            sp.textContent = tokObj.text;
            if (tokObj.isPhrase) sp.style.borderBottom = '1px dotted rgba(21,128,61,0.5)';
            sp.title = tokObj.isPhrase
              ? `Phrase "${tokObj.text}" — click for Chinese, Trees Pinyin & Memory Hint`
              : 'Click to look up Chinese, Trees Pinyin & Memory Hint';
            sp.addEventListener('click', (e) => {
              e.stopPropagation();
              lookupEnglishWord(tokObj.text, sp);
            });
            frag.appendChild(sp);
          } else {
            frag.appendChild(document.createTextNode(tokObj.text));
          }
        });
        tn.parentNode.replaceChild(frag, tn);
      });
    });
  }

  function enhanceStorybookWords(forceRegroup = false) {
    document.querySelectorAll('.en-words').forEach(rowEl => {
      if (forceRegroup || rowEl.dataset.tpPhraseGrouped !== '1') {
        const toks = Array.from(rowEl.querySelectorAll(':scope > .word-token[data-en-word]'));
        if (toks.length >= 2) {
          let i = 0;
          while (i < toks.length) {
            let merged = false;
            for (const n of [4, 3, 2]) {
              if (i + n > toks.length) continue;
              const slice = toks.slice(i, i + n);
              // Do not merge across sentence punctuation at the end of a non-final word
              let hasMidPunct = false;
              for (let k = 0; k < n - 1; k++) {
                if (/[.,!?;:]$/.test((slice[k].textContent || '').trim())) { hasMidPunct = true; break; }
              }
              if (hasMidPunct) continue;
              const words = slice.map(el => (el.dataset.enWord || '').trim().toLowerCase());
              if (words.some(w => !w || !/^[a-z]+(?:'[a-z]+)?$/.test(w))) continue;
              const joined = words.join(' ');
              if (EN_MULTIWORD_PHRASES.has(joined)) {
                const first = slice[0];
                first.textContent = slice.map(el => (el.textContent || '').trim()).join(' ');
                first.dataset.enWord = joined;
                first.classList.add('tp-en-phrase');
                first.style.borderBottom = '1px dotted rgba(21,128,61,0.5)';
                first.title = `Phrase "${joined}" — click for Chinese, Trees Pinyin & Memory Hint`;
                for (let k = 1; k < n; k++) slice[k].remove();
                i += n;
                merged = true;
                break;
              }
            }
            if (!merged) i++;
          }
        }
        rowEl.dataset.tpPhraseGrouped = '1';
      }
    });

    document.querySelectorAll('.en-words .word-token[data-en-word]').forEach(tokEl => {
      if (tokEl.dataset.tpEnBound === '1') return;
      tokEl.dataset.tpEnBound = '1';
      tokEl.style.cursor = 'pointer';
      if (!tokEl.title) tokEl.title = 'Click to look up Chinese, Trees Pinyin & Memory Hint';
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

  const api = { lookupEnglishWord, lemmatizeEnglish, tokenizeEnWithPhrases, enhanceEnglishContainer, enhanceSentenceBlock, scanAll };
  global.TreesWordLookup = api;
  global.TreesBilingualAlign = api; // 向後兼容既有調用
})(typeof window !== 'undefined' ? window : self);
