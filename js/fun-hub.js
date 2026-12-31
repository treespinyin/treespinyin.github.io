/**
 * Trees Pinyin 趣味社群互動中心與迷因圖卡引擎 (js/fun-hub.js - v5.2)
 * - 1. 點字底部無打擾膠囊橫條（不阻斷點字朗讀，隨時按讚 / 做迷因卡 / 投稿記法）
 * - 2. 每日一字腦洞擂台 + 本週神梗榜 + 造林者排行榜 (Seedling/Sapling/Forest Builder) + 亞馬遜新書 Top 20
 * - 3. 「聲調鬧笑話」Tone Traps 雙語音對比翻牌小劇場
 * - 4. 30 秒「李白 / 點餐」零成本語音通關卡（Web Speech API 拼音音節比對 + 成就證書 + 9:16 錄影連動）
 * - 5. HTML5 Canvas 1080×1080 高清「記憶迷因卡 / 聲調烏龍卡 / 通關證書」一鍵生成
 */
(function(global) {
  if (global.TreesFunHub) return;

  const API_BASES = [
    'https://api.treespinyin.com',
    'https://treespinyin-api.treespinyin.workers.dev'
  ];

  const LOCAL_USER_MEMES_KEY = 'tp_v52_user_mnemonics';
  const LOCAL_VOTED_KEY = 'tp_v52_voted_ids';
  const LOCAL_LIKES_DELTA_KEY = 'tp_v52_likes_delta';

  let communityCache = [];
  let communityFetched = false;
  let jsonCache = [];
  let jsonFetched = false;
  let jsonFetchPromise = null;
  let visibleCardsLimit = 30;
  let activeSubTab = 'memes'; // 'memes' | 'traps' | 'challenge'
  let activeCategory = 'All';
  let activeSort = 'top';
  let searchKeyword = '';
  let activeChallengeId = '';
  let activeChallengeCat = ''; // '' | 'dialogue' | 'funny' | 'pick_classic' | 'custom'
  let activeChallengeStep = 1; // 1 = Listen (1 line), 2 = Repeat (1 line), 3 = Full Recite (blanked)
  let activeLineIdx = 0;
  let dialoguesCache = null;
  let customChallengeText = '';
  let customChallengeLines = [];
  let classicCatalogCache = null;
  let classicMetaCache = {};
  let classicChapterCache = {};
  let classicPickState = {
    bookSlug: 'tang-shi-300',
    chapterNum: 1,
    poemRef: '',
    lineCount: '4', // '2' | '4' | 'all'
    sentences: [],
    groups: [],
    loading: false,
    error: ''
  };
  let challengeRec = null;
  let challengeTimer = null;
  let challengeSecondsLeft = 30;
  let lastPassedScore = 0;

  // 社群分享圖卡雙尺寸狀態（4:5 貼文 1080×1350 / 9:16 限動 1080×1920）
  let activeCardRatio = localStorage.getItem('tp_share_card_ratio') === '9-16' ? '9-16' : '4-5';
  let activeCardSpec = null; // { kind: 'meme'|'trap'|'cert', data, extra, justPublished }
  let activeCardDataUrl = '';
  let activeCardFilename = 'TreesPinyin-Card.png';
  let activeCharBarList = [];
  let activeCharBarIdx = 0;

  function esc(str) {
    if (global.TreesTextUtils && typeof global.TreesTextUtils.escapeHtml === 'function') {
      return global.TreesTextUtils.escapeHtml(str);
    }
    return String(str || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // 安全富文字渲染：全網統一（連續底線=單個漢字；<b> 亮綠+深綠底線；雙詞中間靜音 (...) 淡字+淺綠底線相連；詞頭/詞尾 (...) 移出底線外）
  function renderSafeRich(str) {
    const decoded = String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&#x27;|&#39;|&apos;/gi, "'")
      .replace(/&quot;/gi, '"')
      .replace(/\*{2,}([^*]+)\*{2,}/g, '<b>$1</b>')
      .replace(/\*/g, '');
    const html = esc(decoded)
      .replace(/&lt;(\/?)(u|b|i)&gt;/gi, (_, slash, tag) => `<${slash}${tag.toLowerCase()}>`)
      .replace(/<u>([\s\S]*?)<\/u>/gi, (_, inner) => {
        let core = inner.trim();
        let lead = '';
        let trail = '';
        const lm = core.match(/^(\([^)]+\))(?=\S)/);
        if (lm) { lead = lm[1]; core = core.slice(lm[1].length); }
        const tm = core.match(/(\([^)]+\))$/);
        if (tm && core.length > tm[1].length) { trail = tm[1]; core = core.slice(0, -tm[1].length); }
        if (!/<b>/i.test(core)) {
          core = core.replace(/([^()]+)/g, (seg) => seg.trim() ? `<b>${seg}</b>` : seg);
        }
        const styled = core
          .replace(/<b>([\s\S]*?)<\/b>/gi, '<b style="font-weight:800;color:#16a34a;border-bottom:2.5px solid #16a34a;padding-bottom:1px;">$1</b>')
          .replace(/\(([^)]+)\)(\s*)/g, '<span style="font-weight:400;opacity:0.55;border-bottom:2.5px solid rgba(22,163,74,0.32);padding-bottom:1px;">($1)$2</span>')
          .replace(/(<\/b>)(\s+)(<b\b)/gi, '$1<span style="border-bottom:2.5px solid rgba(22,163,74,0.38);padding-bottom:1px;">$2</span>$3');
        const leadHtml = lead ? `<span style="font-weight:400;opacity:0.65;">${lead}</span>` : '';
        const trailHtml = trail ? `<span style="font-weight:400;opacity:0.65;">${trail}</span>` : '';
        return `${leadHtml}<span style="white-space:nowrap;">${styled}</span>${trailHtml}`;
      });
    return html.replace(/<b>/gi, '<b style="font-weight:800;color:#16a34a;">');
  }

  function stripRichTags(str) {
    return String(str || '').replace(/<\/?(?:u|b|i)>/gi, '');
  }

  function speakZh(text, slow = false) {
    if (!text) return;
    if (!slow && global.__tpStudioBridge && typeof global.__tpStudioBridge.speak === 'function') {
      global.__tpStudioBridge.speak(text);
      return;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const raw = String(text).trim();
      const spoken = (global.TreesTextUtils && typeof global.TreesTextUtils.toTraditional === 'function')
        ? global.TreesTextUtils.toTraditional(raw)
        : raw;
      const u = new SpeechSynthesisUtterance(spoken);
      const twVoice = (global.TreesTextUtils && typeof global.TreesTextUtils.pickTaiwanFemaleVoice === 'function')
        ? global.TreesTextUtils.pickTaiwanFemaleVoice()
        : null;
      if (twVoice) {
        u.voice = twVoice;
        u.lang = twVoice.lang;
      } else {
        u.lang = 'zh-TW';
      }
      u.rate = slow ? 0.60 : 0.86;
      u.pitch = 1.04;
      window.speechSynthesis.speak(u);
    }
  }

  // High-frequency spoken colloquial overrides (neutral tones & polyphones)
  const CURATED_SPOKEN_PY = {
    '谢谢': { pyNums: ['xie4', 'xie5'], pinyin: 'xiè xie', meaning: 'Thank you' },
    '知道': { pyNums: ['zhi1', 'dao5'], pinyin: 'zhī dao', meaning: 'Know' },
    '吃饭': { pyNums: ['chi1', 'fan4'], pinyin: 'chī fàn', meaning: 'Eat a meal' },
    '妈妈': { pyNums: ['ma1', 'ma5'], pinyin: 'mā ma', meaning: 'Mom' },
    '爸爸': { pyNums: ['ba4', 'ba5'], pinyin: 'bà ba', meaning: 'Dad' },
    '哥哥': { pyNums: ['ge1', 'ge5'], pinyin: 'gē ge', meaning: 'Older brother' },
    '姐姐': { pyNums: ['jie3', 'jie5'], pinyin: 'jiě jie', meaning: 'Older sister' },
    '弟弟': { pyNums: ['di4', 'di5'], pinyin: 'dì di', meaning: 'Younger brother' },
    '妹妹': { pyNums: ['mei4', 'mei5'], pinyin: 'mèi mei', meaning: 'Younger sister' },
    '朋友': { pyNums: ['peng2', 'you5'], pinyin: 'péng you', meaning: 'Friend' },
    '东西': { pyNums: ['dong1', 'xi5'], pinyin: 'dōng xi', meaning: 'Thing / Stuff' },
    '什么': { pyNums: ['shen2', 'me5'], pinyin: 'shén me', meaning: 'What' },
    '怎么': { pyNums: ['zen3', 'me5'], pinyin: 'zěn me', meaning: 'How' },
    '喜欢': { pyNums: ['xi3', 'huan5'], pinyin: 'xǐ huan', meaning: 'Like' },
    '漂亮': { pyNums: ['piao4', 'liang5'], pinyin: 'piào liang', meaning: 'Pretty' },
    '衣服': { pyNums: ['yi1', 'fu5'], pinyin: 'yī fu', meaning: 'Clothes' },
    '便宜': { pyNums: ['pian2', 'yi5'], pinyin: 'pián yi', meaning: 'Inexpensive' },
    '明白': { pyNums: ['ming2', 'bai5'], pinyin: 'míng bai', meaning: 'Understand' },
    '晚上': { pyNums: ['wan3', 'shang5'], pinyin: 'wǎn shang', meaning: 'Evening' },
    '早上': { pyNums: ['zao3', 'shang5'], pinyin: 'zǎo shang', meaning: 'Morning' },
    '先生': { pyNums: ['xian1', 'sheng5'], pinyin: 'xiān sheng', meaning: 'Mister / Sir' },
    '学生': { pyNums: ['xue2', 'sheng5'], pinyin: 'xué sheng', meaning: 'Student' },
    '规矩': { pyNums: ['gui1', 'ju5'], pinyin: 'guī ju', meaning: 'Rules / Manners' },
    '福气': { pyNums: ['fu2', 'qi5'], pinyin: 'fú qi', meaning: 'Good fortune' },
    '都头': { pyNums: ['du1', 'tou2'], pinyin: 'dū tóu', meaning: 'Constable / Captain' }
  };

  let jsonLexBySimp = new Map();

  function renderTpWithArrows(tpStr) {
    return String(tpStr || '').trim().split(/\s+/).filter(Boolean).map((syl) => {
      const m = syl.match(/^(.+?)([234])$/);
      if (!m) return esc(syl);
      const dir = m[2] === '2' ? '↗' : (m[2] === '3' ? '↘↗' : '↘');
      return `${esc(m[1])}${m[2]}<i class="tp-tone-dir" data-dir="${dir}"></i>`;
    }).join(' ');
  }

  function getLocalJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function setLocalJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  function getAllMnemonics() {
    const seeds = (global.TreesFunData && global.TreesFunData.SEED_MNEMONICS) ? global.TreesFunData.SEED_MNEMONICS : [];
    const userLocal = getLocalJson(LOCAL_USER_MEMES_KEY, []);
    const likesDelta = getLocalJson(LOCAL_LIKES_DELTA_KEY, {});
    const byId = new Map();

    for (const s of seeds) {
      byId.set(s.id, { ...s, isOfficial: true, likes: (s.likes || 0) + (likesDelta[s.id] || 0) });
    }
    for (const j of jsonCache) {
      if (!j || !j.id) continue;
      if (!byId.has(j.id)) {
        byId.set(j.id, { ...j, isOfficial: true, likes: (j.likes || 0) + (likesDelta[j.id] || 0) });
      }
    }
    for (const c of communityCache) {
      if (!c || !c.id) continue;
      const existing = byId.get(c.id);
      const baseLikes = Math.max(c.likes || 0, existing ? existing.likes : 0);
      byId.set(c.id, { ...c, likes: baseLikes + (likesDelta[c.id] || 0) });
    }
    for (const u of userLocal) {
      if (!u || !u.id) continue;
      if (!byId.has(u.id)) {
        byId.set(u.id, { ...u, likes: (u.likes || 1) + (likesDelta[u.id] || 0) });
      }
    }
    return Array.from(byId.values());
  }

  function mapJsonMnemonicItem(it) {
    if (!it) return null;
    const easyHtml = it.easy && it.easy.html ? it.easy.html : '';
    const strictHtml = it.strict && it.strict.html ? it.strict.html : '';
    const mnemonicHtml = easyHtml || strictHtml || it.mnemonic || '';
    if (!it.hanzi || !mnemonicHtml) return null;
    const cat = it.category || it.chapter_title || 'Dictionary';
    return {
      id: it.id || ('v_' + (it.index || it.hanzi)),
      hanzi: it.hanzi,
      hanzi_trad: it.hanzi_trad || it.hanzi,
      trees: it.trees || it.trees_pinyin || '',
      pinyin: it.pinyin || '',
      meaning: it.meaning || it.english || '',
      hook: it.hook || '',
      mnemonic: mnemonicHtml,
      category: cat,
      author: it.author || 'Author Pick',
      likes: typeof it.likes === 'number' ? it.likes : 80
    };
  }

  async function loadJsonMnemonics() {
    if (jsonFetched) return jsonCache;
    if (jsonFetchPromise) return jsonFetchPromise;
    jsonFetchPromise = (async () => {
      const isSubPage = typeof location !== 'undefined' && /\/(sounds|mnemonics|classics|stories)\//.test(location.pathname || '');
      const localPaths = isSubPage ? ['../data/mnemonics.json', 'data/mnemonics.json'] : ['data/mnemonics.json', '../data/mnemonics.json'];
      const urls = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
        ? ['https://media.treespinyin.com/mnemonics/mnemonics.json', chrome.runtime.getURL('data/mnemonics.json')]
        : ['https://media.treespinyin.com/mnemonics/mnemonics.json', ...localPaths];
      for (const url of urls) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 8000);
          const r = await fetch(url, { signal: ctrl.signal });
          clearTimeout(timer);
          if (r.ok) {
            const d = await r.json().catch(() => null);
            const arr = Array.isArray(d) ? d : (d && Array.isArray(d.items) ? d.items : []);
            if (arr.length > 0) {
              const lexMap = new Map();
              for (const rawIt of arr) {
                if (!rawIt || !rawIt.hanzi) continue;
                const sk = normHanziKey(rawIt.hanzi);
                if (sk && !lexMap.has(sk)) {
                  lexMap.set(sk, {
                    trees: rawIt.trees_pinyin || rawIt.trees || '',
                    pinyin: rawIt.pinyin || '',
                    meaning: rawIt.english || rawIt.meaning || ''
                  });
                }
              }
              jsonLexBySimp = lexMap;
              jsonCache = arr.map(mapJsonMnemonicItem).filter(Boolean);
              jsonFetched = true;
              renderActiveSubTab();
              return jsonCache;
            }
          }
        } catch (e) {}
      }
      return jsonCache;
    })();
    return jsonFetchPromise;
  }

  function hasVoted(id) {
    const voted = getLocalJson(LOCAL_VOTED_KEY, {});
    return !!voted[id];
  }

  async function voteMnemonic(id) {
    if (!id || hasVoted(id)) return false;
    const voted = getLocalJson(LOCAL_VOTED_KEY, {});
    voted[id] = true;
    setLocalJson(LOCAL_VOTED_KEY, voted);

    const deltas = getLocalJson(LOCAL_LIKES_DELTA_KEY, {});
    deltas[id] = (deltas[id] || 0) + 1;
    setLocalJson(LOCAL_LIKES_DELTA_KEY, deltas);

    // 非同步上報雲端（若尚未啟用 D1 也不影響本地即時體驗）
    for (const base of API_BASES) {
      try {
        const r = await fetch(`${base}/mnemonics/vote`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id })
        });
        if (r.ok) break;
      } catch (e) {}
    }
    return true;
  }

  const LOCAL_REPORTED_KEY = 'tp_reported_mnemonics_v1';
  async function reportMnemonic(id) {
    if (!id) return false;
    const reported = getLocalJson(LOCAL_REPORTED_KEY, {});
    if (reported[id]) return false;
    reported[id] = 1;
    setLocalJson(LOCAL_REPORTED_KEY, reported);
    for (const base of API_BASES) {
      try {
        const r = await fetch(`${base}/mnemonics/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id })
        });
        if (r.ok) break;
      } catch (e) {}
    }
    return true;
  }

  async function syncCommunityFromCloud(force = false) {
    if (communityFetched && !force) return;
    communityFetched = true;
    const qs = force ? `?sort=top&limit=150&_=${Date.now()}` : '?sort=top&limit=150';
    for (const base of API_BASES) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const r = await fetch(`${base}/mnemonics${qs}`, { signal: ctrl.signal });
        clearTimeout(t);
        if (r.ok) {
          const d = await r.json().catch(() => null);
          if (d && Array.isArray(d.items) && d.items.length > 0) {
            communityCache = d.items;
            renderActiveSubTab();
            break;
          }
        }
      } catch (e) {}
    }
  }

  function normHanziKey(hz) {
    const clean = String(hz || '').replace(/[^\u4e00-\u9fa5]/g, '');
    return (global.TreesTextUtils && typeof global.TreesTextUtils.toSimplified === 'function')
      ? global.TreesTextUtils.toSimplified(clean)
      : clean;
  }

  function getSameWordRankingMap(allItems) {
    const groups = new Map();
    for (const it of allItems) {
      const k = normHanziKey(it.hanzi);
      if (!k) continue;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    }
    const rankMap = new Map(); // id -> { rank, total, key }
    for (const [k, arr] of groups.entries()) {
      arr.sort((a, b) => (b.likes || 0) - (a.likes || 0) || (b.createdAt || 0) - (a.createdAt || 0));
      arr.forEach((it, i) => {
        rankMap.set(it.id, { rank: i + 1, total: arr.length, key: k });
      });
    }
    return rankMap;
  }

  // =========================================================================
  // 1. HTML5 Canvas 雙尺寸 (貼文 4:5 / 限動 9:16) 高清圖卡生成器 + 一鍵多媒體分享
  // =========================================================================
  // 支援 <b>粗體</b>、<i>斜體</i>、<u>底線</u> 組合的 Canvas 字元級解析器（絕不洩漏任何原始標籤）
  function tokenizeRichIntoStyledWords(richStr) {
    const str = String(richStr || '');
    const runs = [];
    const tagReg = /<(\/?)(u|b|i)>/gi;
    let inU = false, inB = false, inI = false;
    let last = 0;
    let m;
    while ((m = tagReg.exec(str)) !== null) {
      if (m.index > last) {
        runs.push({ text: str.slice(last, m.index), u: inU, b: inB, i: inI });
      }
      const isOpen = (m[1] !== '/');
      const tag = m[2].toLowerCase();
      if (tag === 'u') inU = isOpen;
      else if (tag === 'b') inB = isOpen;
      else if (tag === 'i') inI = isOpen;
      last = tagReg.lastIndex;
    }
    if (last < str.length) {
      runs.push({ text: str.slice(last), u: inU, b: inB, i: inI });
    }

    const words = [];
    let curWord = [];
    for (const run of runs) {
      const cleanTxt = run.text.replace(/<[^>]*>/g, '');
      const pieces = cleanTxt.split(/(\s+)/);
      for (const piece of pieces) {
        if (!piece) continue;
        if (/^\s+$/.test(piece)) {
          if (curWord.length > 0) {
            words.push(curWord);
            curWord = [];
          }
        } else {
          curWord.push({ text: piece, u: run.u, b: run.b, i: run.i });
        }
      }
    }
    if (curWord.length > 0) words.push(curWord);
    return words;
  }

  function buildCanvasFont(seg, baseWeight, fontSizePx) {
    const style = seg.i ? 'italic ' : '';
    const weight = (seg.b || seg.u) ? '800' : String(baseWeight);
    return `${style}${weight} ${fontSizePx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  }

  function drawRichCanvasText(ctx, richStr, centerX, startY, maxWidth, lineHeight, maxLines, baseWeight, fontSizePx, normalColor, underlineColor) {
    const styledWords = tokenizeRichIntoStyledWords(richStr);
    if (styledWords.length === 0) return startY;

    const measureWord = (wordSegs) => {
      let w = 0;
      for (const seg of wordSegs) {
        ctx.font = buildCanvasFont(seg, baseWeight, fontSizePx);
        w += ctx.measureText(seg.text).width;
      }
      return w;
    };

    ctx.font = buildCanvasFont({ u: false, b: false, i: false }, baseWeight, fontSizePx);
    const spaceW = ctx.measureText(' ').width;
    const lines = [];
    let curLine = [];
    let curW = 0;

    for (let i = 0; i < styledWords.length; i++) {
      const wObj = styledWords[i];
      const ww = measureWord(wObj);
      const addW = curLine.length > 0 ? spaceW + ww : ww;
      if (curLine.length > 0 && curW + addW > maxWidth) {
        lines.push({ words: curLine, width: curW });
        curLine = [wObj];
        curW = ww;
        if (lines.length >= maxLines) break;
      } else {
        curLine.push(wObj);
        curW += addW;
      }
    }
    if (curLine.length > 0 && lines.length < maxLines) {
      lines.push({ words: curLine, width: curW });
    }

    ctx.textAlign = 'left';
    lines.forEach((lineObj, lineIdx) => {
      const y = startY + lineIdx * lineHeight;
      let x = centerX - lineObj.width / 2;
      lineObj.words.forEach((wordSegs, wIdx) => {
        if (wIdx > 0) {
          const prevLast = lineObj.words[wIdx - 1][lineObj.words[wIdx - 1].length - 1];
          const curFirst = wordSegs[0];
          if (prevLast && curFirst && prevLast.u && curFirst.u) {
            ctx.save();
            ctx.strokeStyle = underlineColor;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(x, y + 7);
            ctx.lineTo(x + spaceW, y + 7);
            ctx.stroke();
            ctx.restore();
          }
          x += spaceW;
        }
        for (const seg of wordSegs) {
          ctx.font = buildCanvasFont(seg, baseWeight, fontSizePx);
          ctx.fillStyle = seg.u ? underlineColor : normalColor;
          ctx.fillText(seg.text, x, y);
          const sw = ctx.measureText(seg.text).width;
          if (seg.u && sw > 0) {
            ctx.save();
            ctx.strokeStyle = underlineColor;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(x, y + 7);
            ctx.lineTo(x + sw, y + 7);
            ctx.stroke();
            ctx.restore();
          }
          x += sw;
        }
      });
    });
    ctx.textAlign = 'center';
    return startY + lines.length * lineHeight;
  }

  function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
    const words = stripRichTags(text).split(/\s+/);
    let line = '';
    const lines = [];
    for (let i = 0; i < words.length; i++) {
      const test = line ? `${line} ${words[i]}` : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
        if (lines.length >= maxLines - 1) break;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    lines.forEach((ln, idx) => ctx.fillText(ln, x, y + idx * lineHeight));
    return y + lines.length * lineHeight;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // 渲染「記憶迷因卡」(支援 4:5 貼文 1080×1350 與 9:16 限動 1080×1920)
  function renderMemeCardCanvas(item, ratio) {
    const isStory = ratio === '9-16';
    const W = 1080;
    const H = isStory ? 1920 : 1350;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#eef7e6');
    bg.addColorStop(1, '#dcfce7');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const cardPadX = 64;
    const cardTop = isStory ? 160 : 66;
    const cardH = isStory ? 1600 : 1218;

    ctx.save();
    ctx.shadowColor = 'rgba(27, 94, 32, 0.16)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 18;
    drawRoundedRect(ctx, cardPadX, cardTop, W - cardPadX * 2, cardH, 48);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // 頂部品牌膠囊 + 真實讚數
    drawRoundedRect(ctx, cardPadX + 46, cardTop + 48, 340, 58, 29);
    ctx.fillStyle = '#e8f5e9';
    ctx.fill();
    ctx.fillStyle = '#1b5e20';
    ctx.font = '800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('🌳 TREES PINYIN', cardPadX + 76, cardTop + 87);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ea580c';
    ctx.font = '800 32px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`👍 ${item.likes || 1}`, W - cardPadX - 50, cardTop + 88);

    // 核心大漢字（極簡留白、視覺絕對焦點）
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1b5e20';
    const hzSize = item.hanzi.length >= 4 ? 142 : (item.hanzi.length === 3 ? 172 : 216);
    const hzY = cardTop + (isStory ? 390 : 320);
    ctx.font = `800 ${hzSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText(item.hanzi, W / 2, hzY);

    // Trees Pinyin 斜體粗體
    ctx.fillStyle = '#111827';
    ctx.font = 'italic 800 72px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(item.trees || '', W / 2, hzY + 114);

    // 英文意思 + 漢語拼音
    ctx.fillStyle = '#15803d';
    ctx.font = '700 44px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`"${item.meaning}"` + (item.pinyin ? `  ·  ${item.pinyin}` : ''), W / 2, hzY + 194);

    // 原版書底線 + 括弧記憶法高光盒（簡潔寬敞、完整展示重點）
    const boxY = hzY + (isStory ? 280 : 250);
    const boxH = isStory ? 660 : 485;
    drawRoundedRect(ctx, cardPadX + 54, boxY, W - (cardPadX + 54) * 2, boxH, 34);
    ctx.fillStyle = '#fffde7';
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    let textCursorY = boxY + 86;
    if (item.hook) {
      textCursorY = drawRichCanvasText(
        ctx,
        `🔊 Sounds like: ${item.hook}`,
        W / 2,
        textCursorY,
        W - 250,
        56,
        2,
        700,
        40,
        '#c2410c',
        '#1b5e20'
      ) + 28;
    }

    drawRichCanvasText(
      ctx,
      item.mnemonic,
      W / 2,
      textCursorY,
      W - 260,
      58,
      isStory ? 7 : 5,
      600,
      38,
      '#1e293b',
      '#1b5e20'
    );

    // 極簡底部署名與網址（無多餘提示字）
    const footerY = cardTop + cardH - 52;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 27px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`💡 ${item.author || 'Author Pick'}  ·  treespinyin.com`, W / 2, footerY);

    return c.toDataURL('image/png');
  }

  function renderToneTrapCardCanvas(trap, ratio) {
    const isStory = ratio === '9-16';
    const W = 1080;
    const H = isStory ? 1920 : 1350;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 38px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('😂 MANDARIN TONE TRAP ALERT!', W / 2, isStory ? 180 : 115);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 42px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    wrapCanvasText(ctx, trap.title, W / 2, isStory ? 260 : 185, W - 140, 54, 2);

    const boxTop = isStory ? 410 : 300;
    const boxH = isStory ? 560 : 490;

    // 左：正確
    drawRoundedRect(ctx, 64, boxTop, 452, boxH, 36);
    ctx.fillStyle = '#ecfdf5';
    ctx.fill();
    ctx.fillStyle = '#065f46';
    ctx.font = '800 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('😇 WHAT YOU MEANT', 290, boxTop + 68);
    ctx.font = '800 124px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(trap.safe.hz, 290, boxTop + 230);
    ctx.fillStyle = '#111827';
    ctx.font = 'italic 800 46px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(trap.safe.trees, 290, boxTop + 325);
    ctx.fillStyle = '#047857';
    ctx.font = '700 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    wrapCanvasText(ctx, trap.safe.en, 290, boxTop + 405, 400, 44, 2);

    // 右：踩雷
    drawRoundedRect(ctx, 564, boxTop, 452, boxH, 36);
    ctx.fillStyle = '#fef2f2';
    ctx.fill();
    ctx.fillStyle = '#991b1b';
    ctx.font = '800 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('😱 WHAT YOU SAID', 790, boxTop + 68);
    ctx.font = '800 124px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(trap.trap.hz, 790, boxTop + 230);
    ctx.fillStyle = '#111827';
    ctx.font = 'italic 800 46px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(trap.trap.trees, 790, boxTop + 325);
    ctx.fillStyle = '#b91c1c';
    ctx.font = '700 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    wrapCanvasText(ctx, trap.trap.en, 790, boxTop + 405, 400, 44, 2);

    const jokeTop = boxTop + boxH + (isStory ? 70 : 48);
    drawRoundedRect(ctx, 64, jokeTop, W - 128, isStory ? 260 : 210, 28);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    wrapCanvasText(ctx, trap.joke, W / 2, jokeTop + 76, W - 200, 48, 3);

    const ctaY = jokeTop + (isStory ? 350 : 285);
    drawRoundedRect(ctx, 190, ctaY, 700, 78, 39);
    ctx.fillStyle = '#22c55e';
    ctx.fill();
    ctx.fillStyle = '#052e16';
    ctx.font = '800 32px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('🌳 Laugh & Learn Free → treespinyin.com', W / 2, ctaY + 50);

    return c.toDataURL('image/png');
  }

  function renderCertCardCanvas(challenge, scorePct, userName, ratio) {
    const isStory = ratio === '9-16';
    const W = 1080;
    const H = isStory ? 1920 : 1350;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0f291e');
    grad.addColorStop(1, '#1b5e20');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    drawRoundedRect(ctx, 56, 56, W - 112, H - 112, 40);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 8;
    ctx.stroke();

    const offsetY = isStory ? 210 : 40;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.font = '800 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('🏆 TREES PINYIN 30-SECOND INSTANT PASS', W / 2, 160 + offsetY);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 58px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    wrapCanvasText(ctx, challenge.title, W / 2, 265 + offsetY, W - 200, 70, 2);

    ctx.beginPath();
    ctx.arc(W / 2, 495 + offsetY, 125, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.font = '900 80px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${scorePct}%`, W / 2, 515 + offsetY);
    ctx.font = '800 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('NATIVE-UNDERSTOOD', W / 2, 560 + offsetY);

    ctx.fillStyle = '#bbf7d0';
    ctx.font = '700 40px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${challenge.badge}  ·  Unlocked!`, W / 2, 695 + offsetY);

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 36px "PingFang SC", "Microsoft YaHei", sans-serif';
    const previewLines = challenge.lines.slice(0, 2).map(l => l.zh).join(' ');
    ctx.fillText(`"${previewLines}"`, W / 2, 785 + offsetY);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 32px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`Awarded to: ${userName}`, W / 2, 885 + offsetY);

    drawRoundedRect(ctx, 190, 965 + offsetY, 700, 78, 39);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.font = '800 31px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('Beat my score in 30s → treespinyin.com', W / 2, 1015 + offsetY);

    return c.toDataURL('image/png');
  }

  function closeShareCardMenus() {
    document.querySelectorAll('#tpShareCardModal .tp-drop-menu').forEach(m => { m.style.display = 'none'; });
  }

  function ensureShareCardModal() {
    if (document.getElementById('tpShareCardModal')) return;
    const modal = document.createElement('div');
    modal.id = 'tpShareCardModal';
    modal.className = 'modal';
    modal.style.zIndex = '200007';
    modal.innerHTML = `
      <div class="modal-box" style="max-width:580px; width:auto; padding:12px 14px; align-items:center; text-align:center; gap:8px; max-height:96vh; overflow:visible;">
        <img id="tpShareCardPreview" style="display:block; max-width:min(88vw, 540px); max-height:80vh; width:auto; height:auto; object-fit:contain; border-radius:14px; border:1px solid #d0d7de; box-shadow:0 8px 26px rgba(0,0,0,0.14);">

        <div id="tpShareToast" style="font-size:11.5px; font-weight:700; color:#15803d; display:none;"></div>

        <!-- Compact control bar below preview: Size ▾ | Share ▾ | Copy ▾ -->
        <div style="display:flex; align-items:center; justify-content:center; gap:8px; width:100%; position:relative;">
          <div class="tp-drop-wrap">
            <button type="button" id="tpBtnSizeMenu" class="tp-bar-ctrl-btn">Size: 4:5 ▾</button>
            <div id="tpMenuSize" class="tp-drop-menu">
              <button type="button" class="tp-drop-item" data-ratio="4-5">Post 4:5 (1080×1350)</button>
              <button type="button" class="tp-drop-item" data-ratio="9-16">Story / Reels 9:16 (1080×1920)</button>
            </div>
          </div>

          <div class="tp-drop-wrap">
            <button type="button" id="tpBtnShareMenu" class="tp-bar-ctrl-btn primary">Share ▾</button>
            <div id="tpMenuShare" class="tp-drop-menu" style="left:50%; transform:translateX(-50%); min-width:205px;">
              <button type="button" class="tp-drop-item" data-share-net="pinterest">📌 Pinterest</button>
              <button type="button" class="tp-drop-item" data-share-net="threads">🧵 Threads</button>
              <button type="button" class="tp-drop-item" data-share-net="x">🐦 X (Twitter)</button>
              <button type="button" class="tp-drop-item" data-share-net="facebook">📘 Facebook</button>
              <button type="button" class="tp-drop-item" data-share-net="reddit">🤖 Reddit</button>
              <button type="button" class="tp-drop-item" data-share-net="line">💚 LINE</button>
              <button type="button" class="tp-drop-item" data-share-net="whatsapp">💬 WhatsApp</button>
              <button type="button" class="tp-drop-item" data-share-net="telegram">✈️ Telegram</button>
              <button type="button" class="tp-drop-item" id="tpShareNative">📲 System Share (Direct File)</button>
              <div style="height:1px; background:#e2e8f0; margin:4px 6px;"></div>
              <button type="button" class="tp-drop-item" id="tpShareWeChat">🟢 WeChat (微信)</button>
              <button type="button" class="tp-drop-item" id="tpShareZalo">🔵 Zalo (Vietnam)</button>
              <button type="button" class="tp-drop-item" data-share-net="kakao">💛 KakaoTalk (Korea)</button>
              <button type="button" class="tp-drop-item" id="tpShareXhs">📕 RedNote (小紅書)</button>
              <button type="button" class="tp-drop-item" id="tpShareIG">📸 Instagram</button>
              <button type="button" class="tp-drop-item" id="tpShareTikTok">🎵 TikTok</button>
            </div>
          </div>

          <div class="tp-drop-wrap">
            <button type="button" id="tpBtnCopyMenu" class="tp-bar-ctrl-btn blue">Copy ▾</button>
            <div id="tpMenuCopy" class="tp-drop-menu" style="right:0; left:auto; min-width:145px;">
              <button type="button" class="tp-drop-item" id="tpDoCopyImg">📋 Copy Image</button>
              <a id="tpSocialSave" download="TreesPinyin-Card.png" class="tp-drop-item">⬇️ Save PNG</a>
            </div>
          </div>
        </div>
      </div>
    `;

    // 點擊空白處自然關閉，點擊內部空白收合下拉選單
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        closeShareCardMenus();
        modal.style.display = 'none';
      } else if (!e.target.closest('.tp-drop-wrap')) {
        closeShareCardMenus();
      }
    });
    document.body.appendChild(modal);

    const toggleMenu = (menuId) => {
      const m = document.getElementById(menuId);
      if (!m) return;
      const isOpen = m.style.display === 'flex';
      closeShareCardMenus();
      m.style.display = isOpen ? 'none' : 'flex';
    };

    document.getElementById('tpBtnSizeMenu').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu('tpMenuSize'); });
    document.getElementById('tpBtnShareMenu').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu('tpMenuShare'); });
    document.getElementById('tpBtnCopyMenu').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu('tpMenuCopy'); });

    modal.querySelectorAll('#tpMenuSize [data-ratio]').forEach(btn => {
      btn.addEventListener('click', () => {
        switchCardRatio(btn.getAttribute('data-ratio'));
        closeShareCardMenus();
      });
    });

    document.getElementById('tpDoCopyImg').addEventListener('click', async () => {
      closeShareCardMenus();
      await copyActiveCardImageToClipboard();
    });
    modal.querySelectorAll('a.tp-drop-item').forEach(a => {
      a.addEventListener('click', () => closeShareCardMenus());
    });

    // 系統原生多媒體轉發
    document.getElementById('tpShareNative').addEventListener('click', async () => {
      closeShareCardMenus();
      const shareText = buildShareCaptionForActiveCard();
      try {
        const res = await fetch(activeCardDataUrl);
        const blob = await res.blob();
        const file = new File([blob], activeCardFilename, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: 'Trees Pinyin', text: shareText, files: [file] });
          showShareToast('✅ Shared!');
          return;
        }
        if (navigator.share) {
          await navigator.share({ title: 'Trees Pinyin', text: shareText, url: 'https://www.treespinyin.com' });
          showShareToast('✅ Shared!');
          return;
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
      await copyActiveCardImageToClipboard();
    });

    // Direct-image social share via Cloudflare Worker OG Card URL (/card/<id>)
    modal.querySelectorAll('[data-share-net]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeShareCardMenus();
        openPlatformShare(btn.getAttribute('data-share-net'));
      });
    });

    // WeChat, Zalo, RedNote, Instagram & TikTok: silently copy PNG and open web directly
    document.getElementById('tpShareWeChat').addEventListener('click', async () => {
      closeShareCardMenus();
      await copyActiveCardImageToClipboard(true);
      window.open('https://filehelper.weixin.qq.com/', '_blank', 'noopener,noreferrer');
    });
    document.getElementById('tpShareZalo').addEventListener('click', async () => {
      closeShareCardMenus();
      await copyActiveCardImageToClipboard(true);
      window.open('https://chat.zalo.me/', '_blank', 'noopener,noreferrer');
    });
    document.getElementById('tpShareXhs').addEventListener('click', async () => {
      closeShareCardMenus();
      await copyActiveCardImageToClipboard(true);
      window.open('https://creator.xiaohongshu.com/publish/publish', '_blank', 'noopener,noreferrer');
    });
    document.getElementById('tpShareIG').addEventListener('click', async () => {
      closeShareCardMenus();
      await copyActiveCardImageToClipboard(true);
      window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
    });
    document.getElementById('tpShareTikTok').addEventListener('click', async () => {
      closeShareCardMenus();
      await copyActiveCardImageToClipboard(true);
      window.open('https://www.tiktok.com/upload', '_blank', 'noopener,noreferrer');
    });
  }

  const uploadedCardCache = new Map();
  let activeCardRemote = null;
  let activeCardUploadPromise = null;

  function buildShareTitleForActiveCard() {
    if (!activeCardSpec) return 'Trees Pinyin — Read English, Speak Chinese';
    if (activeCardSpec.kind === 'meme') {
      const it = activeCardSpec.data;
      return `${it.hanzi} (${it.trees}) = ${it.meaning} | Trees Pinyin`;
    }
    if (activeCardSpec.kind === 'trap') {
      const tr = activeCardSpec.data;
      return `Mandarin Tone Trap: ${tr.safe.hz} vs ${tr.trap.hz} | Trees Pinyin`;
    }
    return `30s Mandarin Challenge Passed (${activeCardSpec.extra?.score || 80}%) | Trees Pinyin`;
  }

  function showShareToast(msg) {
    const toast = document.getElementById('tpShareToast');
    if (!toast) return;
    toast.textContent = msg || '';
    toast.style.display = msg ? 'block' : 'none';
  }

  function buildShareCaptionForActiveCard(includeFallbackUrl = true) {
    const suffix = includeFallbackUrl ? ' 👉 https://www.treespinyin.com' : '';
    if (!activeCardSpec) return `Read English, Speak Chinese!${suffix}`;
    if (activeCardSpec.kind === 'meme') {
      const it = activeCardSpec.data;
      const hookPlain = stripRichTags(it.hook || '');
      return `Learn Chinese "${it.hanzi}" (${it.trees} = ${it.meaning})!${hookPlain ? ` Sounds like "${hookPlain}" 😂` : ''}${suffix}`;
    }
    if (activeCardSpec.kind === 'trap') {
      const tr = activeCardSpec.data;
      return `😂 Mandarin Tone Trap: ${tr.safe.hz} (${tr.safe.en}) vs ${tr.trap.hz} (${tr.trap.en})!${suffix}`;
    }
    return `🏆 I passed the 30-second Mandarin challenge (${activeCardSpec.extra?.score || 80}% native-understood) with Trees Pinyin!${suffix}`;
  }

  function buildPlatformShareUrl(net, remote) {
    const shareUrl = (remote && remote.shareUrl) || 'https://www.treespinyin.com';
    const imageUrl = (remote && remote.imageUrl) || '';
    const caption = buildShareCaptionForActiveCard(false);
    const encText = encodeURIComponent(caption);
    const encUrl = encodeURIComponent(shareUrl);
    if (net === 'pinterest') {
      const mediaPart = imageUrl ? `&media=${encodeURIComponent(imageUrl)}` : '';
      return `https://pinterest.com/pin/create/button/?url=${encUrl}${mediaPart}&description=${encText}`;
    }
    if (net === 'threads') {
      return `https://www.threads.net/intent/post?text=${encodeURIComponent(`${caption} ${shareUrl}`)}`;
    }
    if (net === 'x') {
      return `https://twitter.com/intent/tweet?text=${encText}&url=${encUrl}`;
    }
    if (net === 'facebook') {
      return `https://www.facebook.com/sharer/sharer.php?u=${encUrl}`;
    }
    if (net === 'reddit') {
      return `https://www.reddit.com/submit?url=${encUrl}&title=${encText}`;
    }
    if (net === 'line') {
      return `https://social-plugins.line.me/lineit/share?url=${encUrl}&text=${encText}`;
    }
    if (net === 'kakao') {
      return `https://story.kakao.com/share?url=${encUrl}`;
    }
    if (net === 'whatsapp') {
      return `https://api.whatsapp.com/send?text=${encodeURIComponent(`${caption} ${shareUrl}`)}`;
    }
    if (net === 'telegram') {
      return `https://t.me/share/url?url=${encUrl}&text=${encText}`;
    }
    return shareUrl;
  }

  function preuploadActiveCard() {
    const dataUrl = activeCardDataUrl;
    if (!dataUrl) return Promise.resolve(null);
    if (uploadedCardCache.has(dataUrl)) {
      activeCardRemote = uploadedCardCache.get(dataUrl);
      activeCardUploadPromise = Promise.resolve(activeCardRemote);
      return activeCardUploadPromise;
    }
    activeCardRemote = null;
    const payload = {
      dataUrl,
      ratio: activeCardRatio,
      title: buildShareTitleForActiveCard(),
      description: buildShareCaptionForActiveCard(false)
    };
    const p = (async () => {
      for (const base of API_BASES) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 5000);
          const r = await fetch(`${base}/cards/upload`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: ctrl.signal
          });
          clearTimeout(timer);
          if (r.ok) {
            const d = await r.json();
            if (d && d.ok && d.shareUrl && d.imageUrl) {
              const info = { shareUrl: d.shareUrl, imageUrl: d.imageUrl };
              uploadedCardCache.set(dataUrl, info);
              if (activeCardDataUrl === dataUrl) activeCardRemote = info;
              return info;
            }
          }
        } catch (e) {}
      }
      return null;
    })();
    activeCardUploadPromise = p;
    return p;
  }

  async function openPlatformShare(net) {
    if (activeCardRemote) {
      window.open(buildPlatformShareUrl(net, activeCardRemote), '_blank', 'noopener,noreferrer');
      return;
    }
    // Open synchronously to avoid popup blocker while waiting ~200ms for OG card upload
    const pop = window.open('about:blank', '_blank');
    const remote = await (activeCardUploadPromise || preuploadActiveCard());
    const targetUrl = buildPlatformShareUrl(net, remote);
    if (pop) {
      pop.opener = null;
      pop.location.href = targetUrl;
    } else {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  }

  async function copyActiveCardImageToClipboard(silent = false) {
    try {
      const res = await fetch(activeCardDataUrl);
      const blob = await res.blob();
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        if (!silent) showShareToast('✅ Copied');
        return;
      }
    } catch (e) {}
    if (!silent) showShareToast('Use Copy ▾ → Save PNG');
  }

  function refreshActiveCardPreview() {
    if (!activeCardSpec) return;
    if (activeCardSpec.kind === 'meme') {
      activeCardDataUrl = renderMemeCardCanvas(activeCardSpec.data, activeCardRatio);
      activeCardFilename = `TreesPinyin-${activeCardSpec.data.hanzi}-${activeCardRatio}.png`;
    } else if (activeCardSpec.kind === 'trap') {
      activeCardDataUrl = renderToneTrapCardCanvas(activeCardSpec.data, activeCardRatio);
      activeCardFilename = `ToneTrap-${activeCardSpec.data.safe.hz}-${activeCardRatio}.png`;
    } else if (activeCardSpec.kind === 'cert') {
      activeCardDataUrl = renderCertCardCanvas(activeCardSpec.data, activeCardSpec.extra.score, activeCardSpec.extra.userName, activeCardRatio);
      activeCardFilename = `TreesPinyin-Pass-${activeCardRatio}.png`;
    }

    const preview = document.getElementById('tpShareCardPreview');
    const saveLink = document.getElementById('tpSocialSave');
    const sizeBtn = document.getElementById('tpBtnSizeMenu');
    if (preview) preview.src = activeCardDataUrl;
    if (saveLink) {
      saveLink.href = activeCardDataUrl;
      saveLink.setAttribute('download', activeCardFilename);
    }
    if (sizeBtn) {
      sizeBtn.textContent = activeCardRatio === '9-16' ? 'Size: 9:16 ▾' : 'Size: 4:5 ▾';
    }
    document.querySelectorAll('#tpMenuSize [data-ratio]').forEach(btn => {
      const isCur = btn.getAttribute('data-ratio') === activeCardRatio;
      btn.style.background = isCur ? '#e8f5e9' : '';
      btn.style.color = isCur ? '#1b5e20' : '';
    });

    // Silently pre-upload PNG to Cloudflare Worker KV so Share links carry real OG image immediately
    preuploadActiveCard();
  }

  function switchCardRatio(ratio) {
    activeCardRatio = ratio === '9-16' ? '9-16' : '4-5';
    localStorage.setItem('tp_share_card_ratio', activeCardRatio);
    refreshActiveCardPreview();
  }

  function openShareCardStudio(spec) {
    ensureShareCardModal();
    closeShareCardMenus();
    activeCardSpec = spec;
    showShareToast('');
    refreshActiveCardPreview();
    document.getElementById('tpShareCardModal').style.display = 'flex';
  }

  function exportMnemonicMemeCard(item, justPublished = false) {
    openShareCardStudio({ kind: 'meme', data: item, justPublished });
  }

  function exportToneTrapCard(trap) {
    openShareCardStudio({ kind: 'trap', data: trap });
  }

  function exportChallengeCertCard(challenge, scorePct, userName = 'Mandarin Challenger') {
    openShareCardStudio({ kind: 'cert', data: challenge, extra: { score: scorePct, userName } });
  }

  // =========================================================================
  // 2. 點字底部無打擾膠囊橫條（不擋閱讀、不阻斷發音）
  // =========================================================================
  function injectFunStyles() {
    if (document.getElementById('tpFunHubStyles')) return;
    const st = document.createElement('style');
    st.id = 'tpFunHubStyles';
    st.textContent = `
      .tp-char-mnemonic-bar {
        position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
        z-index: 200002; width: min(94vw, 760px);
        background: #ffffff; border: 2px solid #2e7d32; border-radius: 16px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.18);
        padding: 11px 16px; display: none; align-items: center; justify-content: space-between; gap: 12px;
        animation: tpSlideUp 0.18s ease-out; cursor: grab;
      }
      .tp-char-mnemonic-bar.tp-dragging { cursor: grabbing; user-select: none; }
      .tp-char-mnemonic-bar .tp-drawer-box { cursor: text; }
      body.tp-studio-open .tp-char-mnemonic-bar {
        bottom: 68px; width: min(92vw, 560px);
        box-shadow: 0 12px 34px rgba(0,0,0,0.45);
      }
      @keyframes tpSlideUp { from { opacity: 0; transform: translate(-50%, 14px); } to { opacity: 1; transform: translate(-50%, 0); } }
      .tp-cmb-main { flex: 1; min-width: 0; }
      .tp-cmb-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 2px; }
      .tp-cmb-hz { font-size: 18px; font-weight: 800; color: #1b5e20; }
      .tp-cmb-tp { font-size: 20px; font-style: italic; font-weight: 900; color: #15803d; letter-spacing: -0.01em; }
      .tp-tone-dir::after {
        content: attr(data-dir);
        font-style: normal;
        font-size: 0.74em;
        opacity: 0.84;
        margin-left: 1px;
        font-weight: 800;
      }
      .tp-cmb-badge { font-size: 11px; background: #fff8e1; color: #b45309; padding: 2px 7px; border-radius: 99px; font-weight: 700; }
      .tp-cmb-text { font-size: 13.5px; color: #1e293b; line-height: 1.45; }
      .tp-cmb-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; flex-wrap: wrap; align-self: flex-start; }
      .tp-capsule-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
      .tp-capsule-btn {
        border: 1px solid #bbf7d0; background: #f0fdf4; color: #166534;
        border-radius: 999px; padding: 3px 10px; font-size: 12px; font-weight: 800; cursor: pointer;
        display: inline-flex; align-items: center; gap: 4px; transition: background 0.14s, border-color 0.14s;
      }
      .tp-capsule-btn:hover, .tp-capsule-btn.open { background: #dcfce7; border-color: #16a34a; color: #14532d; }
      .tp-drawer-box {
        margin-top: 8px; padding: 9px 11px; border-radius: 10px;
        background: #f8faf9; border: 1px solid #d5e6d9;
      }
      .tp-pill-btn {
        border: 1px solid #cbd5e1; background: #f8fafc; color: #1e293b;
        border-radius: 8px; padding: 5px 10px; font-size: 12px; font-weight: 700; cursor: pointer;
      }
      .tp-pill-btn:hover { background: #e8f5e9; border-color: #2e7d32; color: #1b5e20; }
      .tp-pill-btn.primary { background: #1b5e20; color: #fff; border-color: #1b5e20; }
      .tp-pill-btn.primary:hover { background: #2e7d32; }
      .tp-pill-btn.voted { background: #fff3e0; border-color: #f59e0b; color: #b45309; }

      .tp-fun-subnav { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
      .tp-sub-btn {
        padding: 9px 15px; border-radius: 10px; border: 1.5px solid #cbd5e1;
        background: #fff; font-size: 13.5px; font-weight: 800; color: #334155; cursor: pointer;
      }
      .tp-sub-btn.active { background: #1b5e20; color: #fff; border-color: #1b5e20; }

      .tp-duel-banner {
        background: linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%);
        color: #fff; border-radius: 14px; padding: 16px 20px; margin-bottom: 14px;
        display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
      }
      .tp-book-banner {
        background: #fffbeb; border: 1.5px solid #fcd34d; border-radius: 12px;
        padding: 12px 16px; margin-bottom: 14px; display: flex; align-items: center;
        justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: 13px; color: #78350f;
      }
      .tp-leaders-strip {
        background: #fff; border: 1px solid #d0d7de; border-radius: 12px; padding: 12px 16px;
        margin-bottom: 14px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 12.5px;
      }
      .tp-leader-chip {
        background: #f1f8e9; border: 1px solid #c5e1a5; border-radius: 99px;
        padding: 4px 11px; font-weight: 700; color: #1b5e20; display: inline-flex; align-items: center; gap: 5px;
      }
      .tp-filter-bar {
        display: flex; gap: 8px; flex-wrap: wrap; align-items: center; justify-content: space-between;
        margin-bottom: 14px;
      }
      .tp-cat-pills { display: flex; gap: 6px; flex-wrap: wrap; }
      .tp-cat-pill {
        padding: 5px 11px; border-radius: 99px; border: 1px solid #d0d7de;
        background: #fff; font-size: 12px; font-weight: 700; color: #334155; cursor: pointer;
      }
      .tp-cat-pill.active { background: #2e7d32; color: #fff; border-color: #2e7d32; }

      .tp-meme-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 14px; }
      .tp-meme-card {
        background: #fff; border: 1px solid #dce0e4; border-radius: 12px; padding: 15px;
        display: flex; flex-direction: column; gap: 8px; box-shadow: 0 2px 6px rgba(0,0,0,0.03);
      }
      .tp-meme-top { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px; }
      .tp-meme-hz { font-size: 22px; font-weight: 800; color: #1b5e20; cursor: pointer; }
      .tp-meme-tp { font-size: 16px; font-style: italic; font-weight: 800; color: #111; }
      .tp-meme-hook { background: #fffde7; border-left: 3px solid #f59e0b; padding: 5px 9px; border-radius: 6px; font-size: 12.5px; font-weight: 700; color: #92400e; }
      .tp-meme-desc { font-size: 13px; color: #1e293b; line-height: 1.52; flex: 1; }
      .tp-meme-card u, .tp-char-mnemonic-bar u, .tp-meme-hook u, .tp-book-banner u {
        text-decoration: underline; text-decoration-thickness: 2.5px; text-underline-offset: 3px;
        font-weight: 800; color: #1b5e20;
      }
      .tp-meme-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding-top: 6px; border-top: 1px dashed #e2e8f0; font-size: 11.5px; color: #64748b; }

      .tp-trap-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; }
      .tp-trap-card { background: #fff; border: 1px solid #dce0e4; border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
      .tp-trap-vs { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      .tp-trap-side { border-radius: 10px; padding: 11px; text-align: center; cursor: pointer; transition: transform 0.12s; }
      .tp-trap-side:hover { transform: translateY(-2px); }
      .tp-trap-safe { background: #ecfdf5; border: 1.5px solid #6ee7b7; }
      .tp-trap-bad { background: #fef2f2; border: 1.5px solid #fca5a5; }

      .tp-challenge-box { background: #fff; border: 1px solid #dce0e4; border-radius: 16px; padding: 22px; display: flex; flex-direction: column; gap: 14px; }
      .tp-challenge-line { background: #f8faf8; border: 1px solid #dcedc8; border-radius: 10px; padding: 12px 16px; text-align: center; }
      .tp-challenge-result { border-radius: 12px; padding: 16px; text-align: center; display: none; }
      .tp-challenge-result.pass { background: #ecfdf5; border: 2px solid #10b981; color: #065f46; display: block; }
      .tp-challenge-result.retry { background: #fff7ed; border: 2px solid #f59e0b; color: #9a3412; display: block; }

      .tp-drop-wrap { position: relative; }
      .tp-bar-ctrl-btn {
        padding: 5px 12px; border-radius: 7px; border: 1px solid #cbd5e1;
        background: #f8fafc; color: #1e293b; font-size: 11.5px; font-weight: 700; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center; gap: 3px; white-space: nowrap;
      }
      .tp-bar-ctrl-btn:hover { background: #eef2f7; }
      .tp-bar-ctrl-btn.primary { background: #1b5e20; color: #fff; border-color: #1b5e20; }
      .tp-bar-ctrl-btn.primary:hover { background: #2e7d32; }
      .tp-bar-ctrl-btn.blue { background: #1565c0; color: #fff; border-color: #1565c0; }
      .tp-bar-ctrl-btn.blue:hover { background: #0d47a1; }
      .tp-drop-menu {
        display: none; flex-direction: column; position: absolute; bottom: calc(100% + 6px); left: 0;
        min-width: 205px; max-height: min(380px, 65vh); overflow-y: auto; z-index: 200010;
        background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px;
        box-shadow: 0 12px 28px rgba(0,0,0,0.18); padding: 5px;
      }
      .tp-drop-item {
        box-sizing: border-box; width: 100%; text-align: left; background: transparent; border: none; border-radius: 8px;
        padding: 8px 10px; font-size: 12.5px; font-weight: 700; color: #1e293b;
        cursor: pointer; text-decoration: none; display: block;
      }
      .tp-drop-item:hover { background: #e8f5e9; color: #1b5e20; }

      .tp-fmt-bar {
        display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
        background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 8px; padding: 5px 8px;
      }
      .tp-fmt-btn {
        min-width: 34px; height: 28px; padding: 0 9px; border-radius: 6px; border: 1px solid #cbd5e1;
        background: #fff; color: #1e293b; font-size: 13px; cursor: pointer; font-weight: 700;
      }
      .tp-fmt-btn:hover { background: #e8f5e9; border-color: #2e7d32; color: #1b5e20; }
      .tp-live-preview-box {
        background: #fffde7; border: 1px dashed #fbbf24; border-radius: 8px;
        padding: 8px 10px; font-size: 13px; color: #1e293b; line-height: 1.5; text-align: left;
      }
      .tp-live-preview-box u { text-decoration: underline; text-decoration-thickness: 2.5px; text-underline-offset: 3px; font-weight: 800; color: #1b5e20; }
    `;
    document.head.appendChild(st);
  }

  let lastFocusedFormatInput = null;

  function wrapSelectionInInput(el, openTag, closeTag, sampleText = 'sound') {
    if (!el) return;
    el.focus();
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const selected = el.value.slice(start, end) || sampleText;
    const replacement = `${openTag}${selected}${closeTag}`;
    el.value = el.value.slice(0, start) + replacement + el.value.slice(end);
    const newPos = start + replacement.length;
    el.setSelectionRange(newPos, newPos);
    el.dispatchEvent(new Event('input'));
  }

  function updateSubmitLivePreview() {
    const box = document.getElementById('tpSubLivePreview');
    if (!box) return;
    const hookVal = (document.getElementById('tpSubHook')?.value || '').trim();
    const mnVal = (document.getElementById('tpSubMnemonic')?.value || '').trim();
    if (!hookVal && !mnVal) {
      box.innerHTML = '<span style="color:#94a3b8;">Live preview: Highlight text above and click <b>B</b>, <i>I</i>, <u>U</u>, or ( ) to format.</span>';
      return;
    }
    const parts = [];
    if (hookVal) parts.push(`<div><b>Sounds like:</b> ${renderSafeRich(hookVal)}</div>`);
    if (mnVal) parts.push(`<div>${renderSafeRich(mnVal)}</div>`);
    box.innerHTML = parts.join('');
  }

  function enableFixedCardDrag(bar) {
    if (!bar || bar._tpDragBound) return;
    bar._tpDragBound = true;

    bar.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const t = e.target;
      if (t && t.closest && t.closest('button, a, input, textarea, select, summary, label, [role="button"], .tp-drawer-box, .tp-etym-panel')) {
        return;
      }
      const rect = bar.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const initLeft = rect.left;
      const initTop = rect.top;
      let moved = false;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        if (!moved) {
          moved = true;
          bar.style.animation = 'none';
          bar.style.transform = 'none';
          bar.style.bottom = 'auto';
          bar.style.right = 'auto';
          bar.style.left = `${initLeft}px`;
          bar.style.top = `${initTop}px`;
          bar.classList.add('tp-dragging');
        }
        ev.preventDefault();
        const curRect = bar.getBoundingClientRect();
        const maxLeft = Math.max(6, window.innerWidth - curRect.width - 6);
        const maxTop = Math.max(6, window.innerHeight - Math.min(curRect.height, 72));
        const nextLeft = Math.max(6, Math.min(maxLeft, initLeft + dx));
        const nextTop = Math.max(6, Math.min(maxTop, initTop + dy));
        bar.style.left = `${nextLeft}px`;
        bar.style.top = `${nextTop}px`;
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        bar.classList.remove('tp-dragging');
        if (moved) {
          const swallowClick = (ce) => {
            ce.stopPropagation();
            ce.preventDefault();
            window.removeEventListener('click', swallowClick, true);
          };
          window.addEventListener('click', swallowClick, true);
          setTimeout(() => window.removeEventListener('click', swallowClick, true), 80);
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  function ensureBottomBarAndSubmitModal() {
    if (!document.getElementById('tpCharMnemonicBar')) {
      const bar = document.createElement('div');
      bar.id = 'tpCharMnemonicBar';
      bar.className = 'tp-char-mnemonic-bar no-print';
      document.body.appendChild(bar);
      enableFixedCardDrag(bar);

      // Click outside the floating memory bar (or press Esc) to auto-close cleanly
      document.addEventListener('mousedown', (e) => {
        if (!bar || bar.style.display === 'none' || !bar.style.display) return;
        const t = e.target;
        if (t && t.closest && t.closest('#tpCharMnemonicBar, #tpHubToneModal, #tpSubmitMemeModal, #tpContribTermsModal, .demo-char-card, .compare-pill, .irb-col, .tp-en-word, .en-word-btn, .word-token, .char-col, .tp-char-col, .hz-char, .ruby-char, .char-item, .dp-hz-char-btn, .tp-etym-comp-btn, .tp-etym-fam-btn')) {
          return;
        }
        bar.style.display = 'none';
      }, true);

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && bar && bar.style.display && bar.style.display !== 'none') {
          bar.style.display = 'none';
        }
      });
    }

    if (!document.getElementById('tpSubmitMemeModal')) {
      const modal = document.createElement('div');
      modal.id = 'tpSubmitMemeModal';
      modal.className = 'modal';
      modal.style.zIndex = '200006';
      modal.innerHTML = `
        <div class="modal-box" style="max-width:480px; gap:10px;">
          <h3 style="margin:0; font-size:17px; color:#1b5e20;">✍️ Write Your Funny Memory Trick</h3>
          <div style="font-size:12px; color:#475569; background:#f8fafc; padding:7px 10px; border-radius:8px;">
            Top 20 highest-voted tricks will be credited by name in the next <b>Trees Pinyin Amazon Paperback</b>!
          </div>
          <div style="display:grid; grid-template-columns:1fr 1.3fr; gap:8px;">
            <input id="tpSubHanzi" class="text-input" placeholder="Chinese word (e.g. 買單)" maxlength="12">
            <input id="tpSubMeaning" class="text-input" placeholder="English meaning (e.g. Check please!)" maxlength="60">
          </div>

          <!-- Trees Pinyin 專屬排版工具列：粗體、斜體、底線、靜音括弧 -->
          <div class="tp-fmt-bar">
            <span style="font-size:11.5px; font-weight:700; color:#475569; margin-right:2px;">Format:</span>
            <button type="button" class="tp-fmt-btn" id="tpFmtBold" title="Bold selected text"><b>B</b></button>
            <button type="button" class="tp-fmt-btn" id="tpFmtItalic" title="Italic selected text"><i>I</i></button>
            <button type="button" class="tp-fmt-btn" id="tpFmtUnder" title="Underline matching Mandarin sound"><u>U</u></button>
            <button type="button" class="tp-fmt-btn" id="tpFmtParen" title="Silent letters in parentheses, e.g. wor(l)d">( )</button>
            <span style="font-size:11px; color:#64748b; margin-left:auto;">Highlight text & click</span>
          </div>

          <input id="tpSubHook" class="text-input" placeholder="Sounds like... (e.g. <u>My</u> <u>done</u>)" maxlength="90">
          <textarea id="tpSubMnemonic" class="text-input" rows="3" placeholder="Your funny memory sentence (e.g. Sounds like <u>My</u> <u>done</u> — Check please, I'm all <u>done</u>!)" maxlength="260" style="font-family:inherit; resize:vertical;"></textarea>
          <div id="tpSubLivePreview" class="tp-live-preview-box"></div>
          <input id="tpSubAuthor" class="text-input" placeholder="Your nickname (e.g. Alex from Austin)" maxlength="32">
          <div id="tpSubStatus" style="font-size:12.5px; font-weight:700; display:none;"></div>
          <button type="button" id="tpBtnConfirmSubmitMeme" class="btn-main btn-green" style="width:100%; padding:10px;">🚀 Publish & Create Share Card</button>
          <div style="font-size:11px; line-height:1.45; color:#64748b; text-align:left; padding:2px 2px 0 2px;">
            By submitting, you warrant that your entry is your own original work and does not infringe any third-party copyrighted books or textbooks, and you grant <b>Trees Pinyin</b> a worldwide, perpetual, irrevocable, royalty-free, sublicensable, non-exclusive license to use, modify, translate, compile, and publicly display it across web, apps, published books, and derivative educational products (with attribution).
            <a href="#" id="tpOpenContribTerms" style="color:#1565c0; font-weight:700; text-decoration:underline; white-space:nowrap;">Full Terms</a>
          </div>
        </div>
      `;
      modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });
      document.body.appendChild(modal);

      if (!document.getElementById('tpContribTermsModal')) {
        const tModal = document.createElement('div');
        tModal.id = 'tpContribTermsModal';
        tModal.className = 'modal';
        tModal.style.zIndex = '200008';
        tModal.innerHTML = `
          <div class="modal-box" style="max-width:500px; gap:12px; text-align:left;">
            <h3 style="margin:0; font-size:16px; color:#1b5e20;">📜 Community Contributor License & Terms</h3>
            <div style="font-size:12.5px; line-height:1.6; color:#334155; max-height:55vh; overflow-y:auto; background:#f8fafc; padding:12px 14px; border-radius:10px; border:1px solid #e2e8f0;">
              <p style="margin:0 0 10px 0;"><b>1. Originality Warranty</b><br>
              You represent and warrant that every mnemonic, phrase, or memory trick you submit is your own original work and has not been copied from any third-party copyrighted textbook, dictionary, website, or book.</p>
              <p style="margin:0 0 10px 0;"><b>2. Perpetual Non-Exclusive License</b><br>
              By clicking "Publish", you grant <b>Trees Pinyin</b> a worldwide, perpetual, irrevocable, royalty-free, transferable, and sublicensable non-exclusive license to use, reproduce, edit, adapt, translate, compile, publish, distribute, and publicly display your submitted content across websites, browser extensions, mobile applications, print and digital books, and derivative educational products.</p>
              <p style="margin:0 0 10px 0;"><b>3. Attribution</b><br>
              You retain ownership of your original submission, and Trees Pinyin will preserve your chosen contributor nickname/credit wherever featured in our community hub or published collections.</p>
              <p style="margin:0;"><b>4. Moderation & Removal</b><br>
              Submissions containing spam, links, profanity, or third-party copyrighted material may be rejected or removed without notice. Full policy: <a href="https://www.treespinyin.com" target="_blank" rel="noopener noreferrer" style="color:#1565c0; font-weight:700;">treespinyin.com</a></p>
            </div>
            <button type="button" id="tpCloseContribTerms" class="btn-main btn-green" style="width:100%; padding:9px;">Got It</button>
          </div>
        `;
        tModal.addEventListener('click', (e) => { if (e.target === tModal) tModal.style.display = 'none'; });
        document.body.appendChild(tModal);
        document.getElementById('tpCloseContribTerms').addEventListener('click', () => { tModal.style.display = 'none'; });
      }

      const hookIn = document.getElementById('tpSubHook');
      const mnIn = document.getElementById('tpSubMnemonic');
      lastFocusedFormatInput = mnIn;

      hookIn.addEventListener('focus', () => { lastFocusedFormatInput = hookIn; });
      mnIn.addEventListener('focus', () => { lastFocusedFormatInput = mnIn; });
      hookIn.addEventListener('input', updateSubmitLivePreview);
      mnIn.addEventListener('input', updateSubmitLivePreview);

      const getFmtTarget = () => lastFocusedFormatInput || mnIn;
      document.getElementById('tpFmtBold').addEventListener('mousedown', (e) => { e.preventDefault(); wrapSelectionInInput(getFmtTarget(), '<b>', '</b>', 'bold'); });
      document.getElementById('tpFmtItalic').addEventListener('mousedown', (e) => { e.preventDefault(); wrapSelectionInInput(getFmtTarget(), '<i>', '</i>', 'italic'); });
      document.getElementById('tpFmtUnder').addEventListener('mousedown', (e) => { e.preventDefault(); wrapSelectionInInput(getFmtTarget(), '<u>', '</u>', 'sound'); });
      document.getElementById('tpFmtParen').addEventListener('mousedown', (e) => { e.preventDefault(); wrapSelectionInInput(getFmtTarget(), '(', ')', 'silent'); });

      document.getElementById('tpOpenContribTerms').addEventListener('click', (e) => {
        e.preventDefault();
        const tm = document.getElementById('tpContribTermsModal');
        if (tm) tm.style.display = 'flex';
      });
      document.getElementById('tpBtnConfirmSubmitMeme').addEventListener('click', handleSubmitMemeForm);
    }
  }

  function splitHanziClauses(sentenceZh) {
    const raw = String(sentenceZh || '');
    if (!raw) return [];
    const simp = (global.TreesTextUtils && typeof global.TreesTextUtils.toSimplified === 'function')
      ? global.TreesTextUtils.toSimplified(raw)
      : raw;
    return simp.split(/[^\u4e00-\u9fa5]+/).filter(Boolean);
  }

  const HUB_PARTICLES = new Set(['的','地','得','了','着','著','过','過','们','們','吗','嗎','呢','吧','啊']);

  function findCharBreakdownMnemonics(phraseZh, fullSentenceZh = '') {
    const clean = normHanziKey(phraseZh).replace(/[^\u4e00-\u9fa5]/g, '');
    if (clean.length < 2) return [];
    const all = getAllMnemonics().sort((a, b) => (b.likes || 0) - (a.likes || 0) || (b.createdAt || 0) - (a.createdAt || 0));
    const seen = new Set();
    const out = [];
    // 嚴格規則：拆字只展示詞庫裡「精確實詞單字」的記憶法，跳過 的/了/嗎 等虛詞，絕不讓無關虛詞喧賓奪主！
    for (const ch of Array.from(clean)) {
      if (seen.has(ch) || HUB_PARTICLES.has(ch)) continue;
      seen.add(ch);
      const exact = all.find(item => normHanziKey(item.hanzi) === ch);
      if (exact) out.push({ ch, item: exact });
    }
    return out;
  }

  function findAllMnemonicsForChar(charHz, fullSentenceZh = '') {
    const all = getAllMnemonics().sort((a, b) => (b.likes || 0) - (a.likes || 0) || (b.createdAt || 0) - (a.createdAt || 0));
    const simpChar = normHanziKey(charHz);
    const sentClauses = splitHanziClauses(fullSentenceZh);

    // 0. 若該字/雙字詞正好落在同一分句的「3+字高频短句」內（如點「沒」或「問題」於「沒問題」中），優先置頂整句記憶，再保留單字/雙字切換
    let longPhraseHits = [];
    if (sentClauses.length && simpChar.length >= 1 && simpChar.length <= 2) {
      longPhraseHits = all.filter(item => {
        if (!item.isOfficial) return false;
        const sHz = normHanziKey(item.hanzi);
        return sHz.length >= 3 && sHz.includes(simpChar) && sentClauses.some(cl => cl.includes(sHz));
      }).sort((a, b) => normHanziKey(b.hanzi).length - normHanziKey(a.hanzi).length);
    }

    // 1. 精確整詞/單字匹配（優先；若有同分句 3+ 字短句命中則置頂於前）
    const exactHits = all.filter(item => normHanziKey(item.hanzi) === simpChar);
    if (longPhraseHits.length > 0 || exactHits.length > 0) {
      const seenIds = new Set();
      const merged = [];
      for (const it of [...longPhraseHits, ...exactHits]) {
        const key = it.id || (it.hanzi + '|' + (it.text || ''));
        if (seenIds.has(key)) continue;
        seenIds.add(key);
        merged.push(it);
      }
      return merged;
    }

    // 1.5 多字詞去尾綴虛詞（如 预订的 -> 预订）或詞內最長官方詞根匹配（優先於單字拆解，杜絕只出「的」）
    if (simpChar.length >= 2) {
      const stripped = simpChar.replace(/[的地得了着著过過们們吗嗎呢吧啊]+$/g, '');
      if (stripped && stripped !== simpChar) {
        const stemHits = all.filter(item => item.isOfficial && normHanziKey(item.hanzi) === stripped);
        if (stemHits.length > 0) return stemHits;
      }
      const subHits = all.filter(item => {
        if (!item.isOfficial) return false;
        const k = normHanziKey(item.hanzi);
        return k.length >= 2 && k.length < simpChar.length && simpChar.includes(k);
      }).sort((a, b) => normHanziKey(b.hanzi).length - normHanziKey(a.hanzi).length);
      if (subHits.length > 0) return subHits;
    }

    // 2. 包含該字且完整出現在同一分句裡的多字詞（嚴禁跨逗號/句號拼接）
    if (sentClauses.length) {
      const phraseHits = all.filter(item => {
        const sHz = normHanziKey(item.hanzi);
        return sHz.length >= 2 && sHz.includes(simpChar) && sentClauses.some(cl => cl.includes(sHz));
      });
      if (phraseHits.length > 0) return phraseHits;
    }

    // 3. 嚴格原則：詞庫若沒有該字/詞的精確記憶條，絕不硬拉無關詞湊數，返回空陣列讓底部欄乾淨顯示讀音、聲調與拆字記憶
    return [];
  }

  let activeCharBarSnapshot = null;

  let toneChainsHubCache = null;
  async function loadToneChainsForHub() {
    if (toneChainsHubCache) return toneChainsHubCache;
    const paths = ['data/tone_chains.json', '../data/tone_chains.json'];
    for (const p of paths) {
      try {
        const r = await fetch(p);
        if (r.ok) {
          toneChainsHubCache = await r.json();
          return toneChainsHubCache;
        }
      } catch (e) {}
    }
    return {};
  }

  function getToneAnchorForHub(pyStr) {
    const map = { '1': '*', '2': '10', '3': '5', '4': '4', '5': '*' };
    const toneChars = {
      'ā':'1','ē':'1','ī':'1','ō':'1','ū':'1','ǖ':'1',
      'á':'2','é':'2','í':'2','ó':'2','ú':'2','ǘ':'2',
      'ǎ':'3','ě':'3','ǐ':'3','ǒ':'3','ǔ':'3','ǚ':'3',
      'à':'4','è':'4','ì':'4','ò':'4','ù':'4','ǜ':'4'
    };
    const parts = String(pyStr || '').split(/[\s,，]+/).filter(Boolean);
    if (!parts.length) return '';
    return parts.map(p => {
      const mNum = p.match(/([1-5])$/);
      if (mNum) return map[mNum[1]] || '*';
      for (const ch of p) {
        if (toneChars[ch]) return map[toneChars[ch]];
      }
      return '*';
    }).join(', ');
  }

  async function openHubToneModal(anchor, enHint) {
    let modal = document.getElementById('tpHubToneModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'tpHubToneModal';
      modal.className = 'no-print';
      modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.45); display:flex; align-items:center; justify-content:center; padding:16px; z-index:99999;';
      modal.innerHTML = `
        <div style="background:#fff; border:1px solid #bbf7d0; border-radius:16px; max-width:560px; width:100%; max-height:80vh; overflow-y:auto; padding:18px 20px; box-shadow:0 18px 48px rgba(0,0,0,0.2);">
          <div style="display:flex; justify-content:space-between; align-items:center; font-weight:800; color:#166534; font-size:15px; margin-bottom:10px;">
            <span id="tpHubToneTitle">🎵 Tone Chain</span>
            <button type="button" id="tpHubToneClose" style="border:none; background:#f1f5f9; border-radius:8px; padding:4px 10px; cursor:pointer; font-weight:800;">✕</button>
          </div>
          <div id="tpHubToneBody" style="font-size:14.5px; line-height:1.55; color:#1e293b;"></div>
        </div>
      `;
      document.body.appendChild(modal);
      modal.querySelector('#tpHubToneClose').addEventListener('click', () => { modal.style.display = 'none'; });
      modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });
    }
    const key = String(anchor || '').trim();
    const titleEl = modal.querySelector('#tpHubToneTitle');
    const bodyEl = modal.querySelector('#tpHubToneBody');
    titleEl.textContent = `🎵 Tone Chain (${key})`;
    bodyEl.innerHTML = '<p style="color:#64748b;">⏳ Loading tone memory story...</p>';
    modal.style.display = 'flex';

    const chains = await loadToneChainsForHub();
    const entry = chains[key];
    let scenes = (entry && Array.isArray(entry.scenes)) ? entry.scenes.slice() : [];
    const kws = String(enHint || '').toLowerCase().match(/[a-z]{3,}/g) || [];
    if (scenes.length > 1 && kws.length) {
      const matched = scenes.filter(s => kws.some(w => s.toLowerCase().includes(w)));
      if (matched.length) scenes = [...matched, ...scenes.filter(s => !matched.includes(s))];
    }
    const customKey = `tp_custom_tone_chain_${key}`;
    let userNote = '';
    try { userNote = localStorage.getItem(customKey) || ''; } catch (e) {}

    const parts = [];
    if (userNote) parts.push(`<p style="margin:6px 0; padding:8px 10px; background:#fefce8; border-radius:8px; border:1px solid #fde68a;"><b>✍️ My Tone Note:</b> ${esc(userNote)}</p>`);
    if (scenes.length) {
      parts.push(...scenes.slice(0, 3).map((s, idx) => `<p style="margin:8px 0;${idx === 0 ? ' font-weight:600; background:#f0fdf4; padding:8px 10px; border-radius:8px;' : ''}">${esc(s).replace(/\[([^\]]+)\]/g, '<mark style="background:#dcfce7; color:#14532d; font-weight:700; padding:0 3px; border-radius:4px;">$1</mark>')}</p>`));
    } else {
      parts.push('<p style="color:#64748b;">No preset tone story for this pattern yet.</p>');
    }
    parts.push(`<div style="margin-top:10px; padding-top:10px; border-top:1px dashed #d1d5db; display:flex; gap:6px;"><input id="tpHubToneInput" type="text" value="${esc(userNote)}" placeholder="Add your own tone-chain sentence..." style="flex:1; padding:6px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px;"><button type="button" id="tpHubToneSave" style="padding:6px 12px; border:none; border-radius:8px; background:#1b5e20; color:#fff; font-weight:700; cursor:pointer; font-size:12.5px;">Save</button></div>`);
    bodyEl.innerHTML = parts.join('');
    bodyEl.querySelector('#tpHubToneSave')?.addEventListener('click', () => {
      const v = (bodyEl.querySelector('#tpHubToneInput')?.value || '').trim();
      try { if (v) localStorage.setItem(customKey, v); else localStorage.removeItem(customKey); } catch (e) {}
      openHubToneModal(anchor, enHint);
    });
  }

  function buildPhonicsMicroTip(treesStr) {
    const t = String(treesStr || '').trim();
    if (!t) return '';
    const cues = [];
    if (t.includes('(y)j')) cues.push('<b>(y)j</b>: hold silent "y" shape before j');
    if (t.includes('ee(oo)')) cues.push('<b>ee(oo)</b>: say "ee" + round lips (French <i>salut</i>)');
    if (t.includes('(r)th')) cues.push('<b>(r)th</b>: curl tongue back &amp; buzz (<i>pleasure</i>)');
    else if (t.includes('(r)s')) cues.push('<b>(r)s</b>: curl tongue back (<i>shirt</i> without t) + vowel airflow');
    else if (t.includes('(r)')) cues.push('<b>(r)</b>: curl tongue tip back');
    if (/^(ds|ts|s)[234]?$/.test(t)) cues.push('release a brief voiced vowel airflow');
    if (/uh-er|\(uh\)-er/.test(t)) cues.push('standalone <b>er</b>: curl the -r');
    else if (/er-n|er-ng|er-oong/.test(t)) cues.push('<b>er</b>: drop curling -r (British <i>her</i>); hyphen splits <i>rn</i>');
    else if (/er/.test(t)) cues.push('<b>er</b>: drop curling -r (soft British <i>her</i>)');

    const lastTone = (t.match(/([234])\b/) || [])[1] || '';
    const toneCue = lastTone === '2' ? '↗ Tone 2: "Will it do?"'
      : lastTone === '3' ? '↘↗ Tone 3: "Do you like reading?"'
      : lastTone === '4' ? '↘ Tone 4: "Yes, I do."'
      : '→ Tone 1: "Do me a favor."';
    cues.push(toneCue);
    return `<div style="font-size:12px; color:#166534; background:#f0fdf4; border-radius:6px; padding:3px 8px; margin-top:4px; display:inline-block;">🗣️ ${cues.join(' · ')}</div>`;
  }

  let activeCharBarSeq = 0;
  let activeCharBarRegenCount = 0;
  let activeCharBarExcluded = [];
  const WEAK_TRICKS_KEY = 'tp_weak_trick_ids_v1';

  function getWeakTrickSet() {
    try {
      const arr = JSON.parse(localStorage.getItem(WEAK_TRICKS_KEY) || '[]');
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (e) { return new Set(); }
  }
  function markTrickWeakLocally(id) {
    if (!id) return;
    try {
      const s = getWeakTrickSet();
      s.add(String(id));
      localStorage.setItem(WEAK_TRICKS_KEY, JSON.stringify(Array.from(s).slice(-500)));
    } catch (e) {}
  }

  function getWebsiteUserGeminiKey() {
    try {
      const k = (typeof global.getActiveUserApiKey === 'function' ? global.getActiveUserApiKey() : '')
        || localStorage.getItem('tp_v22_backup_key')
        || localStorage.getItem('tp_test_gemini_key')
        || '';
      const clean = String(k).replace(/\s+/g, '');
      return (clean.startsWith('AIza') || /^AQ\./i.test(clean)) ? clean : '';
    } catch (e) {
      return '';
    }
  }

  const deadByokModels = new Set();
  async function getEvergreenByokModels(userKey) {
    try {
      if (typeof global.discoverAuthorizedModels === 'function') {
        const list = await Promise.race([
          global.discoverAuthorizedModels(userKey),
          new Promise(r => setTimeout(() => r(null), 2000))
        ]);
        if (Array.isArray(list) && list.length > 0) {
          const filtered = list.filter(m => !/gemma/i.test(m) && !deadByokModels.has(m));
          if (filtered.length > 0) return filtered.slice(0, 3);
        }
      }
      const cached = JSON.parse(localStorage.getItem('tp_v20_discovered_models') || 'null');
      if (cached && cached.key === userKey && Array.isArray(cached.models) && cached.models.length > 0) {
        const filtered = cached.models.filter(m => !/gemma/i.test(m) && !deadByokModels.has(m));
        if (filtered.length > 0) return filtered.slice(0, 3);
      }
    } catch (e) {}
    return ['gemini-flash-latest', 'gemini-flash-lite-latest'].filter(m => !deadByokModels.has(m));
  }

  let cachedWebSyllables403 = null;
  async function getWebSyllables403() {
    if (cachedWebSyllables403) return cachedWebSyllables403;
    const urls = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
      ? [chrome.runtime.getURL('data/syllables_403.json')]
      : ['data/syllables_403.json', '../data/syllables_403.json'];
    for (const u of urls) {
      try {
        const r = await fetch(u);
        if (r.ok) {
          cachedWebSyllables403 = await r.json();
          return cachedWebSyllables403;
        }
      } catch (e) {}
    }
    return {};
  }

  async function buildWebSyllableGuidance(hanzi, pinyin) {
    const lex = await getWebSyllables403();
    const chars = Array.from(String(hanzi || '').replace(/[^\u4e00-\u9fa5]/g, ''));
    const rawSyls = String(pinyin || '').toLowerCase()
      .replace(/[āáǎà]/g, 'a').replace(/[ēéěè]/g, 'e').replace(/[īíǐì]/g, 'i')
      .replace(/[ōóǒò]/g, 'o').replace(/[ūúǔù]/g, 'u').replace(/[ǖǘǚǜü]/g, 'v')
      .replace(/[0-5]/g, ' ').split(/[^a-z]+/).filter(Boolean);
    const lines = [];
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const syl = rawSyls[i] || '';
      if (!syl) continue;
      const key = syl.replace(/v/g, 'ü');
      const info = lex[key] || lex[syl.replace(/v/g, 'u')];
      if (info) lines.push(`- ${ch} (${key}): ${info}`);
    }
    return lines.length ? `\nMANDATORY 403-SYLLABLE LEXICON CANDIDATES (pick ONLY from these):\n${lines.join('\n')}` : '';
  }

  async function generateTrickWithUserKey(payload, userKey) {
    if (!userKey || !payload || !payload.hanzi) return null;
    const hanzi = String(payload.hanzi).replace(/[^\u4e00-\u9fa5]/g, '').slice(0, 10);
    if (!hanzi) return null;
    const charCount = Array.from(hanzi).length || 1;
    const meaning = String(payload.meaning || '').trim();
    const exclude = Array.isArray(payload.exclude) ? payload.exclude : [];
    const exTxt = exclude.length ? `\nAvoid repeating: ${exclude.slice(0, 4).join(' | ')}` : '';
    const wordCap = charCount === 1 ? '4-6' : (charCount === 2 ? '5-8' : (charCount === 3 ? '7-10' : '8-12'));
    const lexGuide = await buildWebSyllableGuidance(hanzi, payload.pinyin || '');
    const prompt = `You are the official Trees Pinyin Series mnemonic author. Write 1 ultra-short, vivid General American English memory sentence (${wordCap} words) for:
Hanzi: ${hanzi} (${charCount} chars) | Pinyin: ${payload.pinyin || ''} | Trees Pinyin: ${payload.trees || ''} | Meaning: ${meaning}${lexGuide}${exTxt}
STRICT RULES:
1. SEMANTIC RECALL: A reader seeing ONLY this sentence must IMMEDIATELY guess the exact meaning "${meaning}". NEVER write "Sounds like..." fragments or isolated words.
2. 100% NATIVE AMERICAN GRAMMAR: Removing [...], **...**, (O-lips), and (...) must yield 100% grammatical, everyday American English. NEVER invent fake words (like waner-defuser-gr, zeng(r)(h), zooer), NEVER use Trees Pinyin codes (see(oo)er, (r)ds, (y)j, er-oong) or Chinese characters.
3. STRICT 403-LEXICON LOCK: For EACH Chinese character, pick one of its listed General American words/blends above (do NOT drop u/i medials; for q/j/x + ü use (O-lips) chee(se)/gee/see, NEVER choo/chew).
4. EXACT UNDERLINES: Wrap ONLY the Mandarin sound cues in EXACTLY ${charCount} [...] blocks in left-to-right order (1 [...] = 1 Chinese character; a 2-word blend for ONE character MUST be inside ONE single [...] block like [**me**(et) **en**](d) or [**chee**(se) **an**](d)). Put ONLY spoken letters in **bold** and silent letters in (...). NEVER put extra grammar words ("for","a","the","of","to","in","with","and","(O-lips)") or the English meaning word inside [...].
5. "english" JSON field MUST be a concise 1-4 word gloss (e.g. "Complete / Intact"), NEVER a full sentence!
Return ONLY JSON: {"marked":"...","english":"concise gloss"}`;
    const cleanMarkedBrackets = (str) => String(str || '').replace(/\[([^\]]+)\]/g, (_, inner) => {
      let body = inner.trim().replace(/\*{3,}/g, '**');
      const toks = body.split(/\s+/).filter(Boolean);
      const pre = [];
      const post = [];
      while (toks.length > 1 && !toks[0].includes('**')) pre.push(toks.shift());
      while (toks.length > 1 && !toks[toks.length - 1].includes('**')) post.unshift(toks.pop());
      let core = toks.join(' ');
      let leadSilent = '';
      let trailSilent = '';
      const lm = core.match(/^(\([^)]+\))(?=\S)/);
      if (lm) { leadSilent = lm[1]; core = core.slice(lm[1].length); }
      const tm = core.match(/(\([^)]+\))$/);
      if (tm && core.length > tm[1].length) { trailSilent = tm[1]; core = core.slice(0, -tm[1].length); }
      return `${pre.length ? pre.join(' ') + ' ' : ''}${leadSilent}[${core}]${trailSilent}${post.length ? ' ' + post.join(' ') : ''}`;
    });
    const discovered = await getEvergreenByokModels(userKey);
    const models = Array.from(new Set([
      ...discovered.filter(m => !/flash-lite/i.test(m)),
      'gemini-flash-latest',
      ...discovered.filter(m => /flash-lite/i.test(m))
    ])).filter(m => !deadByokModels.has(m)).slice(0, 3);
    const temp = exclude.length ? 0.8 : 0.5;
    for (const model of models) {
      const ep = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(userKey)}`;
      const isLite = /flash-lite/i.test(model);
      const isLegacy25 = /gemini-2\.5-/i.test(model);
      const firstCfg = isLite
        ? { temperature: temp, maxOutputTokens: 200 }
        : { temperature: temp, maxOutputTokens: 200, thinkingConfig: isLegacy25 ? { thinkingBudget: 0 } : { thinkingLevel: 'minimal' } };
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8500);
        let r = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: firstCfg
          }),
          signal: ctrl.signal
        });
        if (r.status === 400 && !isLite) {
          r = await fetch(ep, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: temp, maxOutputTokens: 200 }
            }),
            signal: ctrl.signal
          });
        }
        clearTimeout(t);
        if (r.status === 404) { deadByokModels.add(model); continue; }
        if (!r.ok) continue;
        const d = await r.json().catch(() => null);
        const raw = (d?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('');
        const jm = raw.match(/\{[\s\S]*\}/);
        if (!jm) continue;
        const parsed = JSON.parse(jm[0]);
        const marked = cleanMarkedBrackets(String(parsed.marked || '').trim());
        const bMatches = marked.match(/\[[^\]]+\]/g) || [];
        const plainCheck = marked.replace(/\(O-lips\)/gi, '').replace(/[\[\]*()]/g, '').trim();
        const isBad = !marked || bMatches.length !== charCount
          || /\(oo\)|\(r\)|\(y\)|er-oong|uh-er|[\u4e00-\u9fa5]|\)\(|[a-z]+-[a-z]+-[a-z]+/i.test(marked)
          || /^sounds?\s+like\b/i.test(plainCheck)
          || plainCheck.split(/\s+/).filter(Boolean).length < 3;
        if (isBad) continue;
        const rawEng = String(parsed.english || '').trim();
        const safeEng = (rawEng && rawEng.split(/\s+/).length <= 5 && rawEng.length <= 42)
          ? rawEng
          : (String(meaning || '').trim().slice(0, 42) || hanzi);
        const html = esc(marked)
          .replace(/\[([^\]]+)\]/g, (_, inner) => `<u>${inner.replace(/\*{2,}([^*]+)\*{2,}/g, '<b>$1</b>').replace(/\*/g, '')}</u>`)
          .replace(/\*{2,}([^*]+)\*{2,}/g, '<b>$1</b>')
          .replace(/\*/g, '');
        return {
          ok: true,
          cached: false,
          byok: true,
          item: {
            id: `byok_${Date.now().toString(36)}`,
            hanzi,
            trees: payload.trees || '',
            pinyin: payload.pinyin || '',
            meaning: safeEng,
            hook: marked,
            mnemonic: html,
            author: 'My Gemini Key',
            likes: 1
          }
        };
      } catch (e) {}
    }
    return null;
  }

  async function fetchTrickCacheFromCloud(hanzi, timeoutMs = 1500) {
    if (!hanzi) return [];
    for (const base of API_BASES) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), timeoutMs);
        const r = await fetch(`${base}/api/trick-cache?hanzi=${encodeURIComponent(hanzi)}`, { signal: ctrl.signal });
        clearTimeout(t);
        if (r.ok) {
          const d = await r.json().catch(() => null);
          if (d && Array.isArray(d.items)) return d.items;
        }
      } catch (e) {}
    }
    return [];
  }

  async function generateTrickFromCloud(payload) {
    const userKey = getWebsiteUserGeminiKey();
    const isRegen = Array.isArray(payload && payload.exclude) && payload.exclude.length > 0;
    // 用戶有自有 Gemini Key 且點擊「Another」或直連生成時，優先直連 Google 2.5 Flash（1 跳極速，不排公共池）
    if (userKey && (isRegen || payload._directByok)) {
      const byokRes = await generateTrickWithUserKey(payload, userKey);
      if (byokRes && byokRes.item) return byokRes;
    }
    let lastError = '';
    let quotaExceeded = false;
    for (const base of API_BASES) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 16000);
        const r = await fetch(`${base}/api/generate-trick`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: ctrl.signal
        });
        clearTimeout(t);
        const d = await r.json().catch(() => null);
        if (r.ok && d && d.ok && d.item) return d;
        if (d && d.error) {
          lastError = String(d.error);
          if (/quota|rate[- ]?limit|429|RESOURCE_EXHAUSTED/i.test(lastError) || r.status === 429) {
            quotaExceeded = true;
            break;
          }
        }
      } catch (e) {}
    }
    if (userKey && !isRegen) {
      const byokFallback = await generateTrickWithUserKey(payload, userKey);
      if (byokFallback && byokFallback.item) return byokFallback;
    }
    return lastError ? { ok: false, error: lastError, quotaExceeded } : null;
  }

  async function rateTrickInCloud(id, vote) {
    if (!id) return null;
    for (const base of API_BASES) {
      try {
        const r = await fetch(`${base}/api/rate-trick`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, vote })
        });
        if (r.ok) return await r.json().catch(() => ({ ok: true }));
      } catch (e) {}
    }
    return null;
  }

  function stripHtmlPlain(html) {
    return String(html || '').replace(/<[^>]+>/g, '').trim();
  }

  let activeCharBarSenses = [];
  function buildSensePillsHtml(currentHz) {
    if (!Array.isArray(activeCharBarSenses) || activeCharBarSenses.length <= 1) return '';
    const curKey = normHanziKey(currentHz);
    const pills = activeCharBarSenses.slice(0, 3).map((s, idx) => {
      const isCur = normHanziKey(s.zh) === curKey;
      const tag = s.tag ? ` <span style="opacity:0.72;font-size:10.5px;">· ${esc(s.tag)}</span>` : '';
      const st = isCur
        ? 'border:1.5px solid #16a34a;background:#dcfce7;color:#14532d;font-weight:800;'
        : 'border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-weight:600;';
      return `<button type="button" class="tp-sense-pill" data-sidx="${idx}" style="${st}border-radius:999px;padding:1px 9px;font-size:12px;cursor:pointer;">${esc(s.zh)}${tag}</button>`;
    }).join('');
    return `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:4px;"><span style="font-size:11.5px;color:#64748b;font-weight:600;">Senses:</span>${pills}</div>`;
  }

  let activeCharBarDrawerState = { trick: false, etym: false };
  let activeCharBarHistory = [];

  function getCuratedPronForWord(zh) {
    const sk = normHanziKey(zh);
    if (!sk) return null;
    if (CURATED_SPOKEN_PY[sk]) {
      const entry = CURATED_SPOKEN_PY[sk];
      const tp = (typeof TreesCompiler !== 'undefined' && TreesCompiler && typeof TreesCompiler.compile === 'function')
        ? entry.pyNums.map((s) => TreesCompiler.compile(s) || s).join(' ')
        : '';
      return { trees: tp, pinyin: entry.pinyin, meaning: entry.meaning };
    }
    if (jsonLexBySimp && jsonLexBySimp.has(sk)) {
      return jsonLexBySimp.get(sk);
    }
    return null;
  }

  function getMemoryHintLabel() {
    const lang = (global.TreesSiteNav && typeof global.TreesSiteNav.getLang === 'function')
      ? global.TreesSiteNav.getLang()
      : 'en';
    if (lang === 'zh-CN') return '参考记忆';
    if (lang === 'zh-TW') return '參考記憶';
    return 'Memory Hint';
  }

  function renderCharBarAtIndex(charHz, treesStr, stdPyStr, fullSentenceZh, prefillMeaning = '') {
    const bar = document.getElementById('tpCharMnemonicBar');
    if (!bar) return;

    const total = activeCharBarList.length;
    const match = total > 0 ? activeCharBarList[Math.max(0, Math.min(total - 1, activeCharBarIdx))] : null;
    const sensePillsHtml = buildSensePillsHtml(charHz);
    const curated = getCuratedPronForWord(charHz);

    const targetHz = (match && normHanziKey(match.hanzi) === normHanziKey(charHz)) ? (match.hanzi || charHz) : charHz;
    const heroTrees = (curated && curated.trees)
      || (match && normHanziKey(match.hanzi) === normHanziKey(charHz) && match.trees)
      || treesStr
      || compileHanziToTrees(charHz)
      || '';
    const heroPy = (curated && curated.pinyin)
      || (match && normHanziKey(match.hanzi) === normHanziKey(charHz) && match.pinyin)
      || stdPyStr
      || compileHanziToPinyin(charHz)
      || '';
    const heroMeaning = (match && normHanziKey(match.hanzi) === normHanziKey(charHz) && match.meaning)
      || prefillMeaning
      || (curated && curated.meaning)
      || '';

    const phraseAnchor = getToneAnchorForHub(heroPy || heroTrees);
    const toneBtnHtml = phraseAnchor
      ? `<button type="button" class="tp-pill-btn" id="tpBarToneBtn" style="padding:1px 7px; font-size:11.5px; background:#fffbeb; color:#92400e; border-color:#fde68a;" title="Click for tone memory story">🎵 ${esc(phraseAnchor)}</button>`
      : '';

    let trickDrawerBodyHtml = '';
    if (match) {
      activeCharBarSnapshot = {
        hanzi: match.hanzi || charHz,
        trees: match.trees || heroTrees,
        author: match.author || 'Author Pick',
        meaning: match.meaning || heroMeaning,
        mnemonic: match.mnemonic || '',
        likes: match.likes || 1,
        isNew: false,
        rankText: total > 1 ? `#${activeCharBarIdx + 1}/${total}` : ''
      };
      const voted = hasVoted(match.id);
      const navBtns = total > 1
        ? `<button type="button" class="tp-pill-btn" id="tpBarPrevBtn" title="Previous trick" style="padding:2px 7px;">◀</button><span style="font-size:11.5px;font-weight:700;color:#166534;">${activeCharBarIdx + 1}/${total}</span><button type="button" class="tp-pill-btn" id="tpBarNextBtn" title="Next trick" style="padding:2px 7px;">▶</button>`
        : '';
      const phraseNote = normHanziKey(match.hanzi) !== normHanziKey(charHz)
        ? `<div style="font-size:11.5px;color:#64748b;margin-bottom:3px;">In phrase <b>${esc(match.hanzi)}</b> (${esc(match.meaning || '')}):</div>`
        : '';
      trickDrawerBodyHtml = `
        ${phraseNote}
        <div class="tp-cmb-text">${renderSafeRich(match.mnemonic)}</div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:7px;">
          ${navBtns}
          <button type="button" class="tp-pill-btn ${voted ? 'voted' : ''}" id="tpBarLikeBtn" style="padding:2px 8px;font-size:11.5px;">👍 Great ${match.likes || 1}</button>
          <button type="button" class="tp-pill-btn" id="tpBarCardBtn" style="padding:2px 8px;font-size:11.5px;" title="Share Card">🎨 Share</button>
          <button type="button" class="tp-pill-btn" id="tpBarAddBtn" style="padding:2px 8px;font-size:11.5px;" title="Write your own memory trick">✍️ Write</button>
        </div>
      `;
    } else {
      const breakdown = findCharBreakdownMnemonics(charHz, fullSentenceZh).filter((b) => b.item && b.item.isOfficial);
      if (breakdown.length > 0) {
        const bdHeader = Array.from(String(charHz || '').replace(/[^\u4e00-\u9fa5]/g, '')).length > 1
          ? `<div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:2px;">Character breakdown:</div>`
          : '';
        trickDrawerBodyHtml = `${bdHeader}<div style="display:flex;flex-direction:column;gap:5px;">${breakdown.map((b) => `
          <div style="font-size:12.5px;line-height:1.45;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
            <button type="button" class="tp-pill-btn tp-bd-spk" data-hz="${esc(b.item.hanzi)}" style="padding:1px 5px;font-size:11.5px;">🔊</button>
            <b>${esc(b.item.hanzi)}</b> <span style="font-style:italic;font-weight:800;color:#15803d;">${renderTpWithArrows(b.item.trees || '')}</span>
            ${b.item.meaning ? `<span style="color:#475569;">(${esc(b.item.meaning)})</span>` : ''}
            <span>— ${renderSafeRich(b.item.mnemonic || '')}</span>
          </div>`).join('')}</div>`;
      }
      activeCharBarSnapshot = {
        hanzi: charHz || '',
        trees: heroTrees,
        author: 'Trees Pinyin',
        meaning: heroMeaning,
        mnemonic: '',
        likes: 0,
        isNew: true,
        rankText: ''
      };
    }

    const hasVerifiedTrick = Boolean(trickDrawerBodyHtml);
    const isTrickOpen = hasVerifiedTrick && activeCharBarDrawerState.trick;
    const isEtymOpen = activeCharBarDrawerState.etym;

    bar.innerHTML = `
      <div class="tp-cmb-main">
        ${sensePillsHtml}
        <div class="tp-cmb-en-row" style="display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin-bottom:3px;">
          ${activeCharBarHistory.length > 0 ? `<button type="button" class="tp-pill-btn" id="tpBarBackBtn" style="padding:2px 9px; font-size:12px; font-weight:800; background:#dcfce7; color:#14532d; border-color:#86efac;" title="Return to previous character">← Back to ${esc(activeCharBarHistory[activeCharBarHistory.length - 1].charHz)}</button>` : ''}
          ${heroMeaning ? `<b class="tp-cmb-en" style="font-size:16px; font-weight:900; color:#0f172a;">${esc(heroMeaning)}</b>` : ''}
          <span style="font-size:11px;font-weight:800;color:#166534;background:#dcfce7;border:1px solid #bbf7d0;padding:1px 7px;border-radius:999px;">🌳 Trees Pinyin™</span>
          ${toneBtnHtml}
        </div>
        <div class="tp-cmb-head">
          <span class="tp-cmb-tp">${renderTpWithArrows(heroTrees)}</span>
          <button type="button" class="tp-pill-btn" id="tpBarSpeakPhraseBtn" title="Listen (Taiwan Mandarin)" style="padding:2px 8px; font-weight:800;">🔊</button>
          <button type="button" class="tp-pill-btn" id="tpBarSlowPhraseBtn" title="Slow 0.75x read-along" style="padding:2px 8px; font-weight:700; font-size:11.5px;">🐢 0.75x</button>
          <span class="tp-cmb-hz" style="font-size:18px;">${esc(charHz)}</span>
          ${heroPy ? `<span style="font-size:12.5px; color:#64748b;">(Standard: ${esc(heroPy)})</span>` : ''}
        </div>
        ${buildPhonicsMicroTip(heroTrees)}
        <div class="tp-capsule-row">
          ${hasVerifiedTrick ? `<button type="button" class="tp-capsule-btn${isTrickOpen ? ' open' : ''}" id="tpBarToggleTrickBtn" aria-expanded="${isTrickOpen ? 'true' : 'false'}">💡 ${getMemoryHintLabel()} ${isTrickOpen ? '▴' : '▾'}</button>` : ''}
          <button type="button" class="tp-capsule-btn${isEtymOpen ? ' open' : ''}" id="tpBarToggleEtymBtn" aria-expanded="${isEtymOpen ? 'true' : 'false'}" style="display:none;">🏛️ Origin ${isEtymOpen ? '▴' : '▾'}</button>
        </div>
        ${hasVerifiedTrick ? `<div id="tpBarTrickDrawer" class="tp-drawer-box" style="display:${isTrickOpen ? 'block' : 'none'};">${trickDrawerBodyHtml}</div>` : ''}
        <div id="tpBarEtymologyDrawer" style="display:${isEtymOpen ? 'block' : 'none'};"><div id="tpBarEtymology"></div></div>
      </div>
      <div class="tp-cmb-actions">
        <button type="button" class="tp-pill-btn" id="tpBarCloseBtn" title="Close">✕</button>
      </div>
    `;

    bar.querySelector('#tpBarBackBtn')?.addEventListener('click', () => {
      const prev = activeCharBarHistory.pop();
      if (!prev) return;
      activeCharBarDrawerState.etym = true;
      speakZh(prev.charHz, false);
      showCharBar(prev.charHz, prev.treesStr, prev.stdPyStr, prev.fullSentenceZh, prev.prefillMeaning, prev.senses, { keepDrawers: true });
    });
    const spBtn = bar.querySelector('#tpBarSpeakPhraseBtn');
    if (spBtn) spBtn.addEventListener('click', () => speakZh(targetHz, false));
    const slowBtn = bar.querySelector('#tpBarSlowPhraseBtn');
    if (slowBtn) slowBtn.addEventListener('click', () => speakZh(targetHz, true));
    const tBtn = bar.querySelector('#tpBarToneBtn');
    if (tBtn) tBtn.addEventListener('click', () => openHubToneModal(phraseAnchor, heroMeaning));

    const trickToggleBtn = bar.querySelector('#tpBarToggleTrickBtn');
    const trickDrawer = bar.querySelector('#tpBarTrickDrawer');
    if (trickToggleBtn && trickDrawer) {
      trickToggleBtn.addEventListener('click', () => {
        const nextOpen = trickDrawer.style.display === 'none';
        activeCharBarDrawerState.trick = nextOpen;
        trickDrawer.style.display = nextOpen ? 'block' : 'none';
        trickToggleBtn.classList.toggle('open', nextOpen);
        trickToggleBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        trickToggleBtn.innerHTML = `💡 ${getMemoryHintLabel()} ${nextOpen ? '▴' : '▾'}`;
      });
    }

    if (match) {
      if (total > 1) {
        bar.querySelector('#tpBarPrevBtn')?.addEventListener('click', () => {
          activeCharBarIdx = (activeCharBarIdx - 1 + total) % total;
          renderCharBarAtIndex(charHz, treesStr, stdPyStr, fullSentenceZh, prefillMeaning);
        });
        bar.querySelector('#tpBarNextBtn')?.addEventListener('click', () => {
          activeCharBarIdx = (activeCharBarIdx + 1) % total;
          renderCharBarAtIndex(charHz, treesStr, stdPyStr, fullSentenceZh, prefillMeaning);
        });
      }
      bar.querySelector('#tpBarLikeBtn')?.addEventListener('click', async () => {
        const res = await rateTrickInCloud(match.id, 'up');
        if (res && res.ok && !res.alreadyVoted) {
          match.likes = typeof res.likes === 'number' ? res.likes : ((match.likes || 1) + 1);
          activeCharBarList.sort((a, b) => (b.likes || 0) - (a.likes || 0));
          renderCharBarAtIndex(charHz, treesStr, stdPyStr, fullSentenceZh, prefillMeaning);
        }
      });
      bar.querySelector('#tpBarAddBtn')?.addEventListener('click', () => openSubmitMemeModal(match.hanzi || charHz, heroMeaning));
      bar.querySelector('#tpBarCardBtn')?.addEventListener('click', () => exportMnemonicMemeCard(match));
    } else {
      bar.querySelectorAll('.tp-bd-spk').forEach((btn) => {
        btn.addEventListener('click', () => speakZh(btn.dataset.hz || '', false));
      });
    }

    bar.querySelectorAll('.tp-sense-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-sidx'), 10);
        const target = activeCharBarSenses[idx];
        if (!target || !target.zh) return;
        speakZh(target.zh, false);
        showCharBar(target.zh, compileHanziToTrees(target.zh), compileHanziToPinyin(target.zh), '', prefillMeaning, activeCharBarSenses);
      });
    });

    bar.querySelector('#tpBarCloseBtn').addEventListener('click', () => {
      bar.style.display = 'none';
    });
    bar.style.display = 'flex';

    const etymToggleBtn = bar.querySelector('#tpBarToggleEtymBtn');
    const etymDrawer = bar.querySelector('#tpBarEtymologyDrawer');
    const etymBox = bar.querySelector('#tpBarEtymology');
    if (etymToggleBtn && etymDrawer) {
      etymToggleBtn.addEventListener('click', () => {
        const nextOpen = etymDrawer.style.display === 'none';
        activeCharBarDrawerState.etym = nextOpen;
        etymDrawer.style.display = nextOpen ? 'block' : 'none';
        etymToggleBtn.classList.toggle('open', nextOpen);
        etymToggleBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        etymToggleBtn.innerHTML = `🏛️ Origin ${nextOpen ? '▴' : '▾'}`;
      });
    }

    const etymTarget = charHz;
    if (etymBox && etymTarget) {
      const renderEtym = () => {
        if (window.TreesEtymology && typeof window.TreesEtymology.renderAdultPanel === 'function') {
          window.TreesEtymology.renderAdultPanel(etymBox, etymTarget, {
            onSelectChar: (ch) => {
              if (charHz && charHz !== ch) {
                activeCharBarHistory.push({
                  charHz,
                  treesStr,
                  stdPyStr,
                  fullSentenceZh,
                  prefillMeaning,
                  senses: activeCharBarSenses.slice()
                });
              }
              activeCharBarDrawerState.etym = true;
              speakZh(ch, false);
              showCharBar(ch, compileHanziToTrees(ch), compileHanziToPinyin(ch), '', '', null, { keepDrawers: true });
            }
          }).then((hasEtym) => {
            if (!etymToggleBtn || !etymDrawer) return;
            if (hasEtym) {
              etymToggleBtn.style.display = 'inline-flex';
              etymDrawer.style.display = activeCharBarDrawerState.etym ? 'block' : 'none';
            } else {
              etymToggleBtn.style.display = 'none';
              etymDrawer.style.display = 'none';
            }
          });
        }
      };
      if (window.TreesEtymology) {
        renderEtym();
      } else {
        const p = location.pathname || '';
        const base = /\/(sounds|mnemonics|classics|stories|dialogues|kids)\//.test(p) ? '../' : '';
        if (!document.querySelector('script[data-tp-auto-etym]')) {
          const sc = document.createElement('script');
          sc.src = `${base}js/etymology-loader.js?v=20261219b`;
          sc.dataset.tpAutoEtym = '1';
          sc.onload = renderEtym;
          (document.head || document.documentElement).appendChild(sc);
        }
      }
    }
  }

  function mergeIntoCommunityCache(items) {
    if (!Array.isArray(items) || !items.length) return;
    const seen = new Set(communityCache.map(it => it && it.id).filter(Boolean));
    for (const it of items) {
      if (it && it.id && !seen.has(it.id)) {
        communityCache.push(it);
        seen.add(it.id);
      }
    }
  }

  async function showCharBar(charHz, treesStr, stdPyStr, fullSentenceZh = '', prefillMeaning = '', senseOptions = null, opts = null) {
    if (!charHz || !/[\u4e00-\u9fa5]/.test(charHz)) return;
    ensureBottomBarAndSubmitModal();
    await loadJsonMnemonics();

    ++activeCharBarSeq;
    activeCharBarRegenCount = 0;
    activeCharBarExcluded = [];
    if (!opts || !opts.keepDrawers) {
      activeCharBarDrawerState = { trick: false, etym: false };
      activeCharBarHistory = [];
    }
    activeCharBarSenses = Array.isArray(senseOptions) ? senseOptions.slice(0, 3) : [];
    const curated = getCuratedPronForWord(charHz);
    const finalTrees = (curated && curated.trees) || treesStr || compileHanziToTrees(charHz);
    const finalPy = (curated && curated.pinyin) || stdPyStr || compileHanziToPinyin(charHz);

    // Phase 1 See-It-Say-It: Show ONLY verified official 6,734 curated tricks (or user's own local note), never auto-call AI on click
    const weakSet = getWeakTrickSet();
    activeCharBarList = findAllMnemonicsForChar(charHz, fullSentenceZh).filter((it) => {
      const idStr = String(it.id || '');
      if (weakSet.has(idStr)) return false;
      return Boolean(it.isOfficial || idStr.startsWith('u_'));
    });
    activeCharBarIdx = 0;
    renderCharBarAtIndex(charHz, finalTrees, finalPy, fullSentenceZh, prefillMeaning);
  }

  function openSubmitMemeModal(prefillHanzi = '', prefillMeaning = '') {
    ensureBottomBarAndSubmitModal();
    const modal = document.getElementById('tpSubmitMemeModal');
    document.getElementById('tpSubHanzi').value = prefillHanzi || '';
    document.getElementById('tpSubMeaning').value = prefillMeaning || '';
    document.getElementById('tpSubHook').value = '';
    document.getElementById('tpSubMnemonic').value = '';
    document.getElementById('tpSubAuthor').value = localStorage.getItem('tp_user_nickname') || '';
    lastFocusedFormatInput = document.getElementById('tpSubMnemonic');
    updateSubmitLivePreview();
    const st = document.getElementById('tpSubStatus');
    st.style.display = 'none';
    modal.style.display = 'flex';
  }

  function compileHanziToPinyin(zh) {
    if (!zh) return '';
    const curated = getCuratedPronForWord(zh);
    if (curated && curated.pinyin) return curated.pinyin;
    if (typeof TreesSegmenter === 'undefined') return '';
    const parts = [];
    const dummy = document.createDocumentFragment();
    const clean = zh.replace(/[^\u4e00-\u9fa5]/g, '');
    if (!clean) return '';
    TreesSegmenter.processChinese(clean, dummy, clean, 0, (ch, py) => {
      parts.push(String(py || '').replace(/[05]$/, ''));
    });
    return parts.join(' ');
  }

  function compileHanziToTrees(zh) {
    if (!zh) return '';
    const curated = getCuratedPronForWord(zh);
    if (curated && curated.trees) return curated.trees;
    if (typeof TreesSegmenter === 'undefined' || typeof TreesCompiler === 'undefined') return '';
    const parts = [];
    const dummy = document.createDocumentFragment();
    const clean = zh.replace(/[^\u4e00-\u9fa5]/g, '');
    if (!clean) return '';
    TreesSegmenter.processChinese(clean, dummy, clean, 0, (ch, py) => {
      parts.push(TreesCompiler.compile(py));
    });
    return parts.join(' ');
  }

  async function handleSubmitMemeForm() {
    const hanzi = (document.getElementById('tpSubHanzi').value || '').trim();
    const meaning = (document.getElementById('tpSubMeaning').value || '').trim();
    const hook = (document.getElementById('tpSubHook').value || '').trim();
    const mnemonic = (document.getElementById('tpSubMnemonic').value || '').trim();
    const author = (document.getElementById('tpSubAuthor').value || '').trim() || 'Anonymous Learner';
    const st = document.getElementById('tpSubStatus');

    if (!hanzi || !/[\u4e00-\u9fa5]/.test(hanzi) || !mnemonic || mnemonic.length < 4) {
      st.style.display = 'block';
      st.style.color = '#b91c1c';
      st.textContent = '⚠️ Please enter a Chinese word and a short funny memory sentence.';
      return;
    }

    localStorage.setItem('tp_user_nickname', author);
    st.style.display = 'block';
    st.style.color = '#1e40af';
    st.textContent = '✨ Publishing your memory trick...';

    const trees = compileHanziToTrees(hanzi);
    const pyStr = (typeof pinyinPro !== 'undefined' && pinyinPro.pinyin)
      ? pinyinPro.pinyin(hanzi)
      : '';

    const newItem = {
      id: `u_${Date.now().toString(36)}`,
      hanzi,
      trees: trees || hanzi,
      pinyin: pyStr,
      meaning: meaning || 'Mandarin Phrase',
      hook,
      mnemonic,
      category: 'Community',
      author,
      likes: 1,
      createdAt: Date.now()
    };

    // 嘗試提交至雲端 D1（內建 AI 自動審核），若雲端未啟用 D1 則無縫保存於本地即時顯示
    let cloudBlockedMsg = '';
    for (const base of API_BASES) {
      try {
        const r = await fetch(`${base}/mnemonics/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newItem)
        });
        const d = await r.json().catch(() => ({}));
        if (r.status === 400 && d.error === 'MODERATION_REJECTED') {
          cloudBlockedMsg = d.message || 'Please keep memory tricks friendly and clean!';
          break;
        }
        if (r.ok && d.item) {
          newItem.id = d.item.id || newItem.id;
          break;
        }
      } catch (e) {}
    }

    if (cloudBlockedMsg) {
      st.style.color = '#b91c1c';
      st.textContent = `🌱 ${cloudBlockedMsg}`;
      return;
    }

    const localList = getLocalJson(LOCAL_USER_MEMES_KEY, []);
    localList.unshift(newItem);
    setLocalJson(LOCAL_USER_MEMES_KEY, localList.slice(0, 60));

    st.style.color = '#15803d';
    st.textContent = '✅ Published! Generating your shareable card...';
    syncCommunityFromCloud(true);
    setTimeout(() => {
      document.getElementById('tpSubmitMemeModal').style.display = 'none';
      renderActiveSubTab();
      // 投稿成功後立即彈出用戶專屬記憶圖卡，支援 4:5 / 9:16 切換與一鍵轉發多媒體！
      exportMnemonicMemeCard(newItem, true);
    }, 450);
  }

  // =========================================================================
  // 3. 主分頁「🔥 Fun & Memes」渲染（三大子頁：神梗榜 / 聲調鬧笑話 / 30 秒通關）
  // =========================================================================
  function renderFunHubRoot() {
    const host = document.getElementById('panel-funhub');
    if (!host) return;
    ensureBottomBarAndSubmitModal();

    host.innerHTML = `<div id="tpFunSubContent"></div>`;
    render30sChallenge(document.getElementById('tpFunSubContent'));
  }

  function renderActiveSubTab() {
    const content = document.getElementById('tpFunSubContent');
    if (!content) return;
    render30sChallenge(content);
  }

  function renderMemeWall(container) {
    const Data = global.TreesFunData;
    const duel = Data.getTodayDuelWord();
    const all = getAllMnemonics();

    // 計算造林者排行榜 (Seedling → Sapling → Forest Builder)
    const authorStats = new Map();
    for (const item of all) {
      const name = item.author || 'Author Pick';
      authorStats.set(name, (authorStats.get(name) || 0) + (item.likes || 0));
    }
    const topBuilders = Array.from(authorStats.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const catSet = new Set(['All']);
    for (const item of all) {
      if (item.category) catSet.add(item.category);
    }
    catSet.add('Community');
    const categories = Array.from(catSet);
    let filtered = all.filter(item => {
      if (activeCategory !== 'All' && item.category !== activeCategory) return false;
      if (searchKeyword) {
        const kw = searchKeyword.toLowerCase();
        return (
          (item.hanzi || '').includes(searchKeyword) ||
          (item.meaning || '').toLowerCase().includes(kw) ||
          (item.hook || '').toLowerCase().includes(kw) ||
          (item.mnemonic || '').toLowerCase().includes(kw) ||
          (item.trees || '').toLowerCase().includes(kw)
        );
      }
      return true;
    });

    if (activeSort === 'new') {
      filtered.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } else {
      filtered.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    }

    container.innerHTML = `
      <div class="tp-duel-banner">
        <div>
          <div style="font-size:12px; font-weight:800; color:#fde68a; letter-spacing:0.5px;">🔥 DAILY WORD DUEL — CAN YOU BEAT THE AUTHOR?</div>
          <div style="font-size:22px; font-weight:800; margin-top:4px;">
            ${esc(duel.hanzi)} &nbsp;<span style="font-style:italic; color:#bbf7d0;">${esc(duel.trees)}</span>
            <span style="font-size:15px; font-weight:600; opacity:0.9;">(${esc(duel.meaning)})</span>
          </div>
        </div>
        <div style="display:flex; gap:8px;">
          <button type="button" class="tp-pill-btn" id="tpDuelSpeakBtn" style="background:rgba(255,255,255,0.16); color:#fff; border-color:rgba(255,255,255,0.4);">🔊 Listen</button>
          <button type="button" class="tp-pill-btn" id="tpDuelSubmitBtn" style="background:#fbbf24; color:#111; border-color:#fbbf24;">✍️ Enter Today's Duel</button>
        </div>
      </div>

      <div class="tp-book-banner">
        <span>
          📚 <b>Amazon Book Top 20:</b> Top 20 community tricks get credited by name in our next paperback!
          &nbsp;|&nbsp; 📖 <b>Reading Rule:</b> Blend <u>underlined</u> sounds; skip letters inside (parentheses) like <u>wor</u>(l)<u>d</u>.
        </span>
        <a href="${Data.AMAZON_BOOK_URL}" target="_blank" class="btn-gold" style="text-decoration:none; white-space:nowrap;">📚 Full Book (300+) on Amazon ↗</a>
      </div>

      <div class="tp-leaders-strip">
        <strong style="color:#1b5e20;">🌲 Forest Builders:</strong>
        ${topBuilders.map(([name, pts]) => {
          const b = Data.getForestBadge(pts);
          return `<span class="tp-leader-chip">${b.icon} ${esc(name)} · ${b.label} (${pts} 👍)</span>`;
        }).join('')}
      </div>

      <div class="tp-filter-bar">
        <div class="tp-cat-pills">
          ${categories.map(cat => `<button type="button" class="tp-cat-pill ${activeCategory === cat ? 'active' : ''}" data-cat="${cat}">${cat}</button>`).join('')}
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <input type="text" id="tpMemeSearch" class="text-input" placeholder="Search word or English..." value="${esc(searchKeyword)}" style="width:185px;">
          <select id="tpMemeSort" class="select-box">
            <option value="top" ${activeSort === 'top' ? 'selected' : ''}>🔥 Top Liked</option>
            <option value="new" ${activeSort === 'new' ? 'selected' : ''}>🆕 Newest</option>
          </select>
          <button type="button" class="tp-pill-btn primary" id="tpBtnNewMeme">+ Write Trick</button>
        </div>
      </div>

      <div class="tp-meme-grid" id="tpMemeCardsGrid"></div>
    `;

    container.querySelector('#tpDuelSpeakBtn').addEventListener('click', () => speakZh(duel.hanzi));
    container.querySelector('#tpDuelSubmitBtn').addEventListener('click', () => openSubmitMemeModal(duel.hanzi, duel.meaning));
    container.querySelector('#tpBtnNewMeme').addEventListener('click', () => openSubmitMemeModal());
    container.querySelector('#tpMemeSort').addEventListener('change', (e) => { activeSort = e.target.value; visibleCardsLimit = 30; renderMemeWall(container); });
    const searchEl = container.querySelector('#tpMemeSearch');
    searchEl.addEventListener('input', (e) => {
      searchKeyword = e.target.value;
      visibleCardsLimit = 30;
      renderMemeCardsList(container.querySelector('#tpMemeCardsGrid'), getFilteredMemes());
    });
    container.querySelectorAll('.tp-cat-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        activeCategory = btn.getAttribute('data-cat');
        visibleCardsLimit = 30;
        renderMemeWall(container);
      });
    });

    function getFilteredMemes() {
      const list = getAllMnemonics().filter(item => {
        if (activeCategory !== 'All' && item.category !== activeCategory) return false;
        if (searchKeyword) {
          const kw = searchKeyword.toLowerCase();
          return (
            (item.hanzi || '').includes(searchKeyword) ||
            (item.meaning || '').toLowerCase().includes(kw) ||
            (item.hook || '').toLowerCase().includes(kw) ||
            (item.mnemonic || '').toLowerCase().includes(kw) ||
            (item.trees || '').toLowerCase().includes(kw)
          );
        }
        return true;
      });
      if (activeSort === 'new') list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      else list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
      return list;
    }

    renderMemeCardsList(container.querySelector('#tpMemeCardsGrid'), filtered);
  }

  function renderMemeCardsList(grid, items) {
    if (!grid) return;
    if (items.length === 0) {
      grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:32px; color:#64748b;">No matching tricks yet — click <b>+ Write Trick</b> to be the first!</div>`;
      return;
    }
    const wordRankMap = getSameWordRankingMap(getAllMnemonics());
    grid.innerHTML = '';
    const slice = items.slice(0, visibleCardsLimit);
    slice.forEach((item, idx) => {
      const voted = hasVoted(item.id);
      const isTop20 = activeSort === 'top' && activeCategory === 'All' && !searchKeyword && idx < 20;
      const wRank = wordRankMap.get(item.id);
      const medal = wRank && wRank.total > 1
        ? (wRank.rank === 1 ? '🥇' : (wRank.rank === 2 ? '🥈' : (wRank.rank === 3 ? '🥉' : '⚔️')))
        : '';
      const wordRankHtml = (wRank && wRank.total > 1)
        ? `<button type="button" data-compare-hz="${esc(item.hanzi)}" style="font-size:10.5px; background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:2px 6px; border-radius:6px; font-weight:800; margin-left:4px; cursor:pointer;" title="Click to compare all competing tricks for this word">${medal} #${wRank.rank}/${wRank.total}</button>`
        : '';

      const card = document.createElement('div');
      card.className = 'tp-meme-card';
      const isCommunityEntry = item.category === 'Community' || String(item.id || '').startsWith('c_');
      const reportedMap = getLocalJson(LOCAL_REPORTED_KEY, {});
      if (isCommunityEntry && reportedMap[item.id]) return;
      card.innerHTML = `
        <div class="tp-meme-top">
          <div>
            <span class="tp-meme-hz" title="Click to speak">🔊 ${esc(item.hanzi)}</span>
            ${isTop20 ? '<span style="font-size:10.5px; background:#fef3c7; color:#b45309; padding:2px 6px; border-radius:6px; font-weight:800; margin-left:4px;">📚 Book Top 20</span>' : ''}
            ${wordRankHtml}
          </div>
          <span class="tp-meme-tp">${esc(item.trees)}</span>
        </div>
        <div style="font-size:13.5px; font-weight:700; color:#111;">${esc(item.meaning)} <span style="font-weight:500; color:#64748b; font-size:12px;">${item.pinyin ? `(${esc(item.pinyin)})` : ''}</span></div>
        ${item.hook ? `<div class="tp-meme-hook">🔊 Sounds like: ${renderSafeRich(item.hook)}</div>` : ''}
        <div class="tp-meme-desc">${renderSafeRich(item.mnemonic)}</div>
        <div class="tp-meme-foot">
          <span>✍️ ${esc(item.author || 'Author Pick')}</span>
          <div style="display:flex; gap:5px;">
            <button type="button" class="tp-pill-btn ${voted ? 'voted' : ''}" data-act="vote">👍 ${item.likes || 1}</button>
            <button type="button" class="tp-pill-btn" data-act="challenge" title="Write a funnier trick for this word">⚔️</button>
            <button type="button" class="tp-pill-btn" data-act="card" title="Share 4:5 Post / 9:16 Story Card">🎨 Share</button>
            ${isCommunityEntry ? '<button type="button" class="tp-pill-btn" data-act="report" title="Report spam or inappropriate content">🚩</button>' : ''}
          </div>
        </div>
      `;
      card.querySelector('.tp-meme-hz').addEventListener('click', () => speakZh(item.hanzi));
      const cmpBtn = card.querySelector('[data-compare-hz]');
      if (cmpBtn) {
        cmpBtn.addEventListener('click', () => {
          searchKeyword = cmpBtn.getAttribute('data-compare-hz') || '';
          activeCategory = 'All';
          activeSort = 'top';
          renderActiveSubTab();
        });
      }
      card.querySelector('[data-act="vote"]').addEventListener('click', async (e) => {
        if (await voteMnemonic(item.id)) {
          item.likes = (item.likes || 1) + 1;
          e.currentTarget.textContent = `👍 ${item.likes}`;
          e.currentTarget.classList.add('voted');
        }
      });
      card.querySelector('[data-act="challenge"]').addEventListener('click', () => openSubmitMemeModal(item.hanzi, item.meaning));
      card.querySelector('[data-act="card"]').addEventListener('click', () => exportMnemonicMemeCard(item));
      const repBtn = card.querySelector('[data-act="report"]');
      if (repBtn) {
        repBtn.addEventListener('click', async () => {
          if (!window.confirm('Report this community entry as spam or inappropriate?')) return;
          await reportMnemonic(item.id);
          card.remove();
        });
      }
      grid.appendChild(card);
    });
    if (items.length > slice.length) {
      const remaining = items.length - slice.length;
      const moreWrap = document.createElement('div');
      moreWrap.style.cssText = 'grid-column:1/-1; text-align:center; padding:16px 0;';
      moreWrap.innerHTML = `<button type="button" class="tp-pill-btn primary" style="padding:10px 22px; font-size:14px;">Show 30 more (${remaining} remaining)</button>`;
      moreWrap.querySelector('button').addEventListener('click', () => {
        visibleCardsLimit += 30;
        renderMemeCardsList(grid, items);
      });
      grid.appendChild(moreWrap);
    }
  }

  // =========================================================================
  // 4. 😂 Tone Traps（聲調鬧笑話防踩雷小劇場）
  // =========================================================================
  function renderToneTraps(container) {
    const traps = (global.TreesFunData && global.TreesFunData.TONE_TRAPS) || [];
    container.innerHTML = `
      <div style="background:#fff; border:1px solid #c8e6c9; border-left:5px solid #2e7d32; border-radius:12px; padding:14px 18px; margin-bottom:14px; font-size:13.5px; color:#222;">
        😂 <b>Mandarin Tone Traps:</b> Tap either side of any card to hear how ONE tiny tone slip turns a polite phrase into a comedy disaster — laugh once, never mix them up again!
      </div>
      <div class="tp-trap-grid" id="tpTrapsGrid"></div>
    `;

    const grid = container.querySelector('#tpTrapsGrid');
    traps.forEach(trap => {
      const card = document.createElement('div');
      card.className = 'tp-trap-card';
      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <strong style="font-size:14.5px; color:#111;">${esc(trap.title)}</strong>
          <button type="button" class="tp-pill-btn" data-act="trapcard">🎨 Meme Card</button>
        </div>
        <div class="tp-trap-vs">
          <div class="tp-trap-side tp-trap-safe" data-speak="${esc(trap.safe.hz)}">
            <div style="font-size:11px; font-weight:800; color:#047857;">😇 WHAT YOU MEANT</div>
            <div style="font-size:26px; font-weight:800; color:#065f46; margin:4px 0;">🔊 ${esc(trap.safe.hz)}</div>
            <div style="font-size:14.5px; font-style:italic; font-weight:800; color:#111;">${esc(trap.safe.trees)}</div>
            <div style="font-size:12px; color:#047857; margin-top:3px; font-weight:600;">${esc(trap.safe.en)}</div>
          </div>
          <div class="tp-trap-side tp-trap-bad" data-speak="${esc(trap.trap.hz)}">
            <div style="font-size:11px; font-weight:800; color:#b91c1c;">😱 WHAT YOU SAID</div>
            <div style="font-size:26px; font-weight:800; color:#991b1b; margin:4px 0;">🔊 ${esc(trap.trap.hz)}</div>
            <div style="font-size:14.5px; font-style:italic; font-weight:800; color:#111;">${esc(trap.trap.trees)}</div>
            <div style="font-size:12px; color:#b91c1c; margin-top:3px; font-weight:600;">${esc(trap.trap.en)}</div>
          </div>
        </div>
        <div style="font-size:12.5px; color:#475569; line-height:1.45; background:#f8fafc; padding:8px 10px; border-radius:8px;">${esc(trap.joke)}</div>
      `;
      card.querySelectorAll('[data-speak]').forEach(el => {
        el.addEventListener('click', () => speakZh(el.getAttribute('data-speak')));
      });
      card.querySelector('[data-act="trapcard"]').addEventListener('click', () => exportToneTrapCard(trap));
      grid.appendChild(card);
    });
    if (items.length > slice.length) {
      const remaining = items.length - slice.length;
      const moreWrap = document.createElement('div');
      moreWrap.style.cssText = 'grid-column:1/-1; text-align:center; padding:16px 0;';
      moreWrap.innerHTML = `<button type="button" class="tp-pill-btn primary" style="padding:10px 22px; font-size:14px;">Show 30 more (${remaining} remaining)</button>`;
      moreWrap.querySelector('button').addEventListener('click', () => {
        visibleCardsLimit += 30;
        renderMemeCardsList(grid, items);
      });
      grid.appendChild(moreWrap);
    }
  }

  // =========================================================================
  // 5. 🎤 30 秒「李白 / 點餐」即時語音通關卡（零成本 Web Speech API 音節評分）
  // =========================================================================
  function getPinyinSyllablesNoTone(zhStr) {
    const clean = String(zhStr || '').replace(/[^\u4e00-\u9fa5]/g, '');
    if (!clean) return [];
    const simp = global.TreesTextUtils ? global.TreesTextUtils.toSimplified(clean) : clean;
    if (typeof pinyinPro !== 'undefined' && pinyinPro.pinyin) {
      return pinyinPro.pinyin(simp, { toneType: 'none', type: 'array' }).map(s => String(s).toLowerCase());
    }
    return simp.split('');
  }

  function computeSyllableMatchScore(targetZh, spokenZh) {
    const targetSyl = getPinyinSyllablesNoTone(targetZh);
    const spokenSyl = getPinyinSyllablesNoTone(spokenZh);
    if (targetSyl.length === 0 || spokenSyl.length === 0) return 0;

    // 計算同音音節覆蓋率（允許聲母/韻母極近音容錯，聚焦「母語者聽得懂」）
    const pool = spokenSyl.slice();
    let matched = 0;
    for (const t of targetSyl) {
      const idx = pool.findIndex(s => s === t || (t.length >= 2 && s.length >= 2 && s.slice(0, 2) === t.slice(0, 2)));
      if (idx !== -1) {
        matched++;
        pool.splice(idx, 1);
      }
    }
    return Math.min(100, Math.round((matched / targetSyl.length) * 100));
  }

  function stopChallengeRecording() {
    if (challengeTimer) { clearInterval(challengeTimer); challengeTimer = null; }
    if (challengeRec) {
      try { challengeRec.stop(); } catch (e) {}
      challengeRec = null;
    }
  }

  async function translateEnToZhForChallenge(enText) {
    const clean = String(enText || '').trim();
    if (!clean) return '';
    try {
      const r = await fetch(`https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=zh-CN&q=${encodeURIComponent(clean)}`);
      if (r.ok) {
        const d = await r.json().catch(() => null);
        if (Array.isArray(d) && typeof d[0] === 'string') return d[0].trim();
        if (Array.isArray(d) && Array.isArray(d[0]) && typeof d[0][0] === 'string') return d[0][0].trim();
      }
    } catch (e) {}
    for (const base of API_BASES) {
      try {
        const r = await fetch(`${base}/translate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: clean, sl: 'en', tl: 'zh-CN' })
        });
        if (r.ok) {
          const d = await r.json().catch(() => null);
          if (d && (d.text || d.translation)) return String(d.text || d.translation).trim();
        }
      } catch (e) {}
    }
    return '';
  }

  function groupClassicSentences(sents) {
    const groups = [];
    const byRef = new Map();
    for (const s of (sents || [])) {
      const ref = String(s.ref || 'all').trim() || 'all';
      if (!byRef.has(ref)) {
        const enTitle = (s.en_modern || s.en_classic || '').trim().slice(0, 34);
        const zhTitle = (s.zh_simp || s.zh_trad || '').trim().slice(0, 12);
        const label = enTitle
          ? `${ref !== 'all' ? ref + ' ' : ''}${enTitle}${zhTitle ? ' (' + zhTitle + ')' : ''}`
          : (ref !== 'all' ? `${ref} ${zhTitle}` : zhTitle);
        const g = { ref, label, items: [] };
        byRef.set(ref, g);
        groups.push(g);
      }
      byRef.get(ref).items.push(s);
    }
    return groups;
  }

  function getPickedClassicLines() {
    const groups = classicPickState.groups || [];
    const targetGroup = groups.find(g => g.ref === classicPickState.poemRef) || groups[0];
    if (!targetGroup) return [];
    const items = targetGroup.items.slice();
    const isTang = classicPickState.bookSlug === 'tang-shi-300';
    const firstIsHeading = items[0] && String(items[0].ref || '').startsWith('#') && /·/.test(items[0].zh_simp || items[0].zh_trad || '');

    const lim = classicPickState.lineCount;
    let sliced = items;
    if (lim === '2' || lim === '4') {
      const n = parseInt(lim, 10);
      sliced = firstIsHeading ? items.slice(0, n + 1) : items.slice(0, n);
    }

    const out = sliced
      .map((s, idx) => {
        let zh = (s.zh_simp || s.zh_trad || '').trim();
        let en = (s.en_modern || s.en_classic || '').trim();
        if (isTang && idx === 0 && firstIsHeading) {
          if (!/唐/.test(zh)) zh = `${zh}（唐）`;
          if (en && !/Tang/i.test(en)) en = `${en} · Tang Dynasty`;
        }
        return { zh, en, audio_url: s.audio_url || '', isHeading: idx === 0 && firstIsHeading };
      })
      .filter(l => l.zh);

    // 道德經／論語補上書名與作者行，與 Classics 頁面完全一致
    if (!isTang && classicCatalogCache) {
      const b = (classicCatalogCache.books || []).find(x => x.slug === classicPickState.bookSlug);
      if (b) {
        out.unshift({
          zh: `${b.title_simp || b.title_trad}${b.author_simp ? ' · ' + b.author_simp : ''}`,
          en: `${b.title_en}${b.author_en ? ' · ' + b.author_en : ''} · Ch. ${classicPickState.chapterNum}`,
          isHeading: true
        });
      }
    }
    return out;
  }

  async function initClassicChallengePicker(container, onLinesUpdated) {
    const bookSel = container.querySelector('#tpClassicBookSel');
    const chapSel = container.querySelector('#tpClassicChapSel');
    const poemSel = container.querySelector('#tpClassicPoemSel');
    const lenSel = container.querySelector('#tpClassicLenSel');
    const statusEl = container.querySelector('#tpClassicPickStatus');
    if (!bookSel || !chapSel || !poemSel || !lenSel) return;

    const FALLBACK_CATALOG = {
      cdnBaseUrl: 'https://media.treespinyin.com/classics',
      books: [
        { slug: 'tang-shi-300', title_simp: '唐诗三百首', title_en: '300 Tang Poems', chapters_count: 8 },
        { slug: 'dao-de-jing', title_simp: '道德经', title_en: 'Tao Te Ching', chapters_count: 81 },
        { slug: 'analects', title_simp: '论语', title_en: 'The Analects', chapters_count: 20 }
      ]
    };

    if (!classicCatalogCache) {
      try {
        const r = await fetch('classics/catalog.json');
        classicCatalogCache = r.ok ? await r.json() : FALLBACK_CATALOG;
      } catch (e) {
        classicCatalogCache = FALLBACK_CATALOG;
      }
    }
    const cdnBase = classicCatalogCache.cdnBaseUrl || 'https://media.treespinyin.com/classics';
    const books = classicCatalogCache.books || FALLBACK_CATALOG.books;

    bookSel.innerHTML = books.map(b => `<option value="${esc(b.slug)}">${esc(b.title_en)} (${esc(b.title_simp || b.title_trad)})</option>`).join('');
    bookSel.value = classicPickState.bookSlug;
    lenSel.value = classicPickState.lineCount;

    const renderPoemDropdown = () => {
      const groups = classicPickState.groups || [];
      if (groups.length > 1) {
        poemSel.style.display = '';
        poemSel.innerHTML = groups.map(g => `<option value="${esc(g.ref)}">${esc(g.label)}</option>`).join('');
        if (!groups.some(g => g.ref === classicPickState.poemRef)) {
          classicPickState.poemRef = groups[0].ref;
        }
        poemSel.value = classicPickState.poemRef;
      } else {
        poemSel.style.display = 'none';
        classicPickState.poemRef = groups[0] ? groups[0].ref : '';
      }
    };

    const loadChapter = async (slug, chapNum) => {
      if (statusEl) statusEl.textContent = '⏳ Loading...';
      const cacheKey = `${slug}:${chapNum}`;
      try {
        if (!classicChapterCache[cacheKey]) {
          const url = `${cdnBase}/${slug}/chapters/${String(chapNum).padStart(2, '0')}.json`;
          const r = await fetch(url, { mode: 'cors' });
          classicChapterCache[cacheKey] = await r.json();
        }
        const data = classicChapterCache[cacheKey];
        const sents = (data && Array.isArray(data.sentences)) ? data.sentences : [];
        classicPickState.bookSlug = slug;
        classicPickState.chapterNum = chapNum;
        classicPickState.sentences = sents;
        classicPickState.groups = groupClassicSentences(sents);
        classicPickState.poemRef = classicPickState.groups[0] ? classicPickState.groups[0].ref : '';
        renderPoemDropdown();
        if (statusEl) statusEl.textContent = '';
        onLinesUpdated();
      } catch (e) {
        if (statusEl) statusEl.textContent = '⚠️ Could not load chapter.';
      }
    };

    const loadBookMeta = async (slug) => {
      chapSel.innerHTML = '<option>Loading...</option>';
      try {
        if (!classicMetaCache[slug]) {
          const r = await fetch(`${cdnBase}/${slug}/meta.json`, { mode: 'cors' });
          classicMetaCache[slug] = await r.json();
        }
        const meta = classicMetaCache[slug];
        const chaps = (meta && Array.isArray(meta.chapters)) ? meta.chapters : [];
        chapSel.innerHTML = chaps.map(c => {
          const enT = (c.title_en || '').replace(/^(?:Chapter|Book)\s+\d+\s*[·\-:]\s*/i, '');
          const zhT = c.title_simp || c.title_trad || '';
          return `<option value="${c.chapter}">#${c.chapter} ${esc(enT || zhT)}${enT && zhT ? ' (' + esc(zhT) + ')' : ''}</option>`;
        }).join('');
        const targetChap = chaps.some(c => Number(c.chapter) === Number(classicPickState.chapterNum))
          ? classicPickState.chapterNum
          : (chaps[0] ? chaps[0].chapter : 1);
        chapSel.value = String(targetChap);
        await loadChapter(slug, targetChap);
      } catch (e) {
        chapSel.innerHTML = '<option value="1">Chapter 1</option>';
        await loadChapter(slug, 1);
      }
    };

    bookSel.addEventListener('change', () => {
      classicPickState.chapterNum = 1;
      loadBookMeta(bookSel.value);
    });
    chapSel.addEventListener('change', () => {
      loadChapter(bookSel.value, parseInt(chapSel.value, 10) || 1);
    });
    poemSel.addEventListener('change', () => {
      classicPickState.poemRef = poemSel.value;
      onLinesUpdated();
    });
    lenSel.addEventListener('change', () => {
      classicPickState.lineCount = lenSel.value;
      onLinesUpdated();
    });

    await loadBookMeta(classicPickState.bookSlug);
  }

  const LOCAL_CHALLENGE_STARS_KEY = 'tp_challenge_stars_v1';
  function getChallengeStarsMap() {
    return getLocalJson(LOCAL_CHALLENGE_STARS_KEY, {});
  }
  function awardChallengeStars(levelKey, stars) {
    if (!levelKey || !stars) return;
    const map = getChallengeStarsMap();
    if ((map[levelKey] || 0) < stars) {
      map[levelKey] = stars;
      setLocalJson(LOCAL_CHALLENGE_STARS_KEY, map);
    }
  }
  function getTotalChallengeStars() {
    const map = getChallengeStarsMap();
    return Object.values(map).reduce((sum, n) => sum + (Number(n) || 0), 0);
  }
  function starsBadge(levelKey) {
    const n = getChallengeStarsMap()[levelKey] || 0;
    return n > 0 ? ' ' + '⭐'.repeat(Math.min(3, n)) : '';
  }

  async function loadDialoguesJson() {
    if (dialoguesCache) return dialoguesCache;
    const paths = ['data/dialogues.json', '../data/dialogues.json'];
    for (const p of paths) {
      try {
        const r = await fetch(p);
        if (r.ok) {
          const d = await r.json().catch(() => null);
          dialoguesCache = (d && Array.isArray(d.items)) ? d.items : [];
          return dialoguesCache;
        }
      } catch (e) {}
    }
    dialoguesCache = [];
    return dialoguesCache;
  }

  function render30sChallenge(container) {
    stopChallengeRecording();
    const allList = (global.TreesFunData && global.TreesFunData.CHALLENGES_30S) || [];
    const funnyList = allList.filter(c => c.category === 'funny');
    const dialogueList = dialoguesCache || [];

    const isEmpty = !activeChallengeCat;
    const isDialogue = activeChallengeCat === 'dialogue';
    const isFunny = activeChallengeCat === 'funny';
    const isCustom = activeChallengeCat === 'custom';
    const isPickClassic = activeChallengeCat === 'pick_classic';

    if (isDialogue && !dialoguesCache) {
      loadDialoguesJson().then(() => render30sChallenge(container));
    }

    const current = isCustom
      ? {
          id: 'ch_custom',
          badge: '✍️ Custom',
          title: 'Custom Challenge (English or Chinese)',
          subtitle: 'Type any English or Chinese below — English auto-translates into Mandarin + Trees Pinyin!',
          lines: customChallengeLines
        }
      : isPickClassic
      ? {
          id: `classic_${classicPickState.bookSlug}_${classicPickState.chapterNum}_${classicPickState.poemRef || 'all'}_${classicPickState.lineCount}`,
          badge: '📜 Classics',
          title: 'Classics Read-Along & Recite',
          subtitle: 'Pick Book → Chapter → Poem & length, then level up from ⭐ Listen to ⭐⭐⭐ Recite!',
          lines: getPickedClassicLines()
        }
      : isDialogue
      ? (dialogueList.find(c => c.id === activeChallengeId) || null)
      : isFunny
      ? (funnyList.find(c => c.id === activeChallengeId) || null)
      : null;

    const fullZh = current ? current.lines.map(l => l.zh).join('') : '';
    const totalStars = getTotalChallengeStars();
    const curStars = current ? (getChallengeStarsMap()[current.id] || 0) : 0;

    container.innerHTML = `
      <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; justify-content:space-between; margin-bottom:12px;">
        <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
          <select id="tpChCatSelect" class="select-box" aria-label="Challenge Category" style="min-width:230px;">
            <option value="" ${isEmpty ? 'selected' : ''}>🎯 Choose Challenge Category…</option>
            <option value="dialogue" ${isDialogue ? 'selected' : ''}>💬 Dialogues (Roleplay &amp; Speaking)</option>
            <option value="funny" ${isFunny ? 'selected' : ''}>😂 Funny &amp; Easy to Mix Up (${funnyList.length})</option>
            <option value="pick_classic" ${isPickClassic ? 'selected' : ''}>📜 All Classics (Tang Poems · Tao Te Ching · Analects)</option>
            <option value="custom" ${isCustom ? 'selected' : ''}>✍️ Custom (Any English / Chinese)</option>
          </select>

          ${isDialogue ? `
            <select id="tpChItemSelect" class="select-box" aria-label="Choose Dialogue" style="min-width:220px;">
              <option value="" ${!current ? 'selected' : ''}>👇 Pick a dialogue…</option>
              ${dialogueList.map(ch => `<option value="${esc(ch.id)}" ${current && ch.id === current.id ? 'selected' : ''}>${esc(ch.badge)}${starsBadge(ch.id)}</option>`).join('')}
            </select>
          ` : isFunny ? `
            <select id="tpChItemSelect" class="select-box" aria-label="Choose Funny Challenge" style="min-width:220px;">
              <option value="" ${!current ? 'selected' : ''}>👇 Pick a topic…</option>
              ${funnyList.map(ch => `<option value="${esc(ch.id)}" ${current && ch.id === current.id ? 'selected' : ''}>${esc(ch.badge)}${starsBadge(ch.id)}</option>`).join('')}
            </select>
          ` : ''}
        </div>
        <span style="font-size:13px; font-weight:800; color:#92400e; background:#fffbeb; border:1px solid #fde68a; padding:5px 11px; border-radius:999px;">🌟 Stars: ${totalStars}</span>
      </div>

      ${isCustom ? `
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:flex-start; margin-bottom:12px;">
          <textarea id="tpChCustomInput" class="text-input" rows="2" style="flex:1; min-width:240px; font-family:inherit;" placeholder="Type any English (e.g. I love dumplings!) or Chinese to challenge...">${esc(customChallengeText)}</textarea>
          <button type="button" id="tpChCustomGoBtn" class="btn-main btn-green" style="white-space:nowrap;">🌳 Translate &amp; Load</button>
        </div>
      ` : isPickClassic ? `
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:12px;">
          <select id="tpClassicBookSel" class="select-box" style="min-width:190px;"></select>
          <select id="tpClassicChapSel" class="select-box" style="min-width:190px; max-width:260px;"></select>
          <select id="tpClassicPoemSel" class="select-box" style="min-width:180px; max-width:250px; display:none;"></select>
          <select id="tpClassicLenSel" class="select-box" style="min-width:120px;">
            <option value="2">2 Lines</option>
            <option value="4" selected>4 Lines</option>
            <option value="all">Full Poem / Passage</option>
          </select>
          <span id="tpClassicPickStatus" style="font-size:12.5px; color:#64748b;"></span>
        </div>
      ` : ''}

      ${!current ? `
        <div style="background:#fff; border:1px solid #d5e2d8; border-radius:14px; padding:32px 20px; text-align:center; color:#526358; font-size:15px;">
          🎯 Choose a category and topic above to start your 3-step challenge (⭐ Listen → ⭐⭐ Repeat → ⭐⭐⭐ Recite).
        </div>
      ` : `
      <div class="tp-challenge-box">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; padding-bottom:10px; border-bottom:1px solid #e2e8f0;">
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <button type="button" class="tp-pill-btn ${activeChallengeStep !== 3 ? 'primary' : ''}" data-chstep="1">🎯 Practice (1 Sentence)</button>
            <button type="button" class="tp-pill-btn ${activeChallengeStep === 3 ? 'primary' : ''}" data-chstep="3">🙈 Recite (Blanked)</button>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:13px; font-weight:700; color:#b45309;">${curStars > 0 ? '⭐'.repeat(curStars) : '☆ ☆ ☆'}</span>
            <span id="tpChTimer" style="font-family:monospace; font-size:14px; font-weight:800; background:#f1f8e9; color:#1b5e20; padding:4px 10px; border-radius:10px; border:1px solid #c5e1a5;">⏱️ 10s</span>
          </div>
        </div>

        <div id="tpChLineNav" style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:4px 0;">
          <button type="button" id="tpChPrevLine" class="tp-pill-btn">◀ Prev</button>
          <span id="tpChLineCounter" style="font-size:13.5px; font-weight:800; color:#1b5e20;">Sentence 1 / 1</span>
          <button type="button" id="tpChNextLine" class="tp-pill-btn">Next ▶</button>
        </div>

        <div id="tpChLines" style="display:flex; flex-direction:column; gap:6px;"></div>

        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button type="button" id="tpChDemoBtn" class="btn-main btn-soft" style="flex:0.6;">🔊 Listen</button>
          <button type="button" id="tpChStartBtn" class="btn-main btn-green">🎙️ Speak This Sentence</button>
          <button type="button" id="tpChVideoBtn" class="btn-main btn-blue" style="flex:0.8;">🎬 Record 9:16 Video</button>
        </div>

        <div id="tpChLiveTranscript" style="font-size:13.5px; color:#475569; text-align:center; min-height:22px;"></div>
        <div id="tpChResultBox" class="tp-challenge-result"></div>
      </div>
      `}
    `;

    const catSel = container.querySelector('#tpChCatSelect');
    if (catSel) {
      catSel.addEventListener('change', () => {
        activeChallengeCat = catSel.value;
        activeChallengeId = '';
        activeChallengeStep = 1;
        activeLineIdx = 0;
        render30sChallenge(container);
      });
    }
    const itemSel = container.querySelector('#tpChItemSelect');
    if (itemSel) {
      itemSel.addEventListener('change', () => {
        activeChallengeId = itemSel.value;
        activeChallengeStep = 1;
        activeLineIdx = 0;
        render30sChallenge(container);
      });
    }
    container.querySelectorAll('[data-chstep]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeChallengeStep = parseInt(btn.getAttribute('data-chstep'), 10) || 1;
        activeLineIdx = 0;
        render30sChallenge(container);
      });
    });

    if (!current) return;
    const renderClickableZh = (zhStr) => {
      return Array.from(String(zhStr || '')).map(ch => {
        if (/[\u4e00-\u9fa5]/.test(ch)) {
          return `<span class="tp-ch-click" data-ch="${esc(ch)}" data-line="${esc(zhStr)}" style="cursor:pointer; padding:0 1px; border-radius:4px;" title="Click to speak &amp; see memory trick">${esc(ch)}</span>`;
        }
        return esc(ch);
      }).join('');
    };

    const bindClickableChars = (rootEl) => {
      if (!rootEl) return;
      rootEl.querySelectorAll('.tp-ch-click').forEach(sp => {
        sp.addEventListener('click', () => {
          const ch = sp.getAttribute('data-ch') || '';
          const line = sp.getAttribute('data-line') || ch;
          if (!ch) return;
          speakZh(ch);
          showCharBar(ch, compileHanziToTrees(ch), '', line);
        });
      });
    };

    let chAudioEl = null;
    const stopChAudio = () => {
      if (chAudioEl) { try { chAudioEl.pause(); chAudioEl.currentTime = 0; } catch (e) {} }
    };
    const playLineAudioOrTts = (line) => {
      stopChAudio();
      if (line && line.audio_url) {
        if (!chAudioEl) chAudioEl = new Audio();
        chAudioEl.src = line.audio_url;
        chAudioEl.play().catch(() => speakZh(line.zh));
      } else if (line && line.zh) {
        speakZh(line.zh);
      }
    };
    const playLinesQueue = (lines) => {
      stopChAudio();
      const playable = (lines || []).filter(l => l && (l.audio_url || l.zh));
      if (!playable.length) return;
      const hasAnyUrl = playable.some(l => l.audio_url);
      if (!hasAnyUrl) {
        speakZh(playable.map(l => l.zh).join('。'));
        return;
      }
      let idx = 0;
      const next = () => {
        if (idx >= playable.length) return;
        const item = playable[idx++];
        if (item.audio_url) {
          if (!chAudioEl) chAudioEl = new Audio();
          chAudioEl.onended = next;
          chAudioEl.onerror = () => { speakZh(item.zh); };
          chAudioEl.src = item.audio_url;
          chAudioEl.play().catch(() => speakZh(item.zh));
        } else {
          next();
        }
      };
      next();
    };

    let cachedRenderedLines = current.lines || [];
    const getStepTargetLines = (allLines) => {
      const list = allLines || [];
      if (list.length <= 1) return list;
      const idx = Math.max(0, Math.min(list.length - 1, activeLineIdx));
      return [list[idx]];
    };

    const renderChallengeLinesEl = (lines) => {
      cachedRenderedLines = lines || [];
      const linesEl = container.querySelector('#tpChLines');
      if (!linesEl) return;
      const counterEl = container.querySelector('#tpChLineCounter');
      const prevLineBtn = container.querySelector('#tpChPrevLine');
      const nextLineBtn = container.querySelector('#tpChNextLine');
      if (cachedRenderedLines.length > 0) {
        activeLineIdx = Math.max(0, Math.min(cachedRenderedLines.length - 1, activeLineIdx));
      } else {
        activeLineIdx = 0;
      }
      if (counterEl) counterEl.textContent = cachedRenderedLines.length ? `Sentence ${activeLineIdx + 1} / ${cachedRenderedLines.length}` : 'Sentence 0 / 0';
      if (prevLineBtn) prevLineBtn.disabled = activeLineIdx <= 0;
      if (nextLineBtn) nextLineBtn.disabled = activeLineIdx >= cachedRenderedLines.length - 1;

      const toDisplay = getStepTargetLines(cachedRenderedLines);
      linesEl.innerHTML = '';
      if (!toDisplay.length) {
        linesEl.innerHTML = '<div style="color:#64748b; text-align:center; padding:12px;">Type any English or Chinese above and click <b>Translate &amp; Load</b>.</div>';
        return;
      }
      toDisplay.forEach(l => {
        const block = document.createElement('div');
        block.className = 'sentence-block';
        block.style.cssText = l.isHeading
          ? 'border-bottom:2px solid #d9e4dc; padding-bottom:10px; margin-bottom:10px;'
          : 'border-bottom:1px solid #eef2f0; padding:10px 0;';

        if (l.en) {
          const enDiv = document.createElement('div');
          enDiv.className = 'tp-line-en';
          enDiv.style.cssText = l.isHeading ? 'font-weight:800; color:#1b5e20; margin-bottom:4px;' : 'margin-bottom:4px;';
          enDiv.textContent = l.speaker ? `${l.speaker}: ${l.en}` : l.en;
          block.appendChild(enDiv);
        }

        const mainRow = document.createElement('div');
        mainRow.style.cssText = 'display:flex; align-items:flex-start; gap:8px;';

        const spBtn = document.createElement('button');
        spBtn.type = 'button';
        spBtn.className = 'tp-pill-btn';
        spBtn.style.cssText = 'padding:3px 7px; font-size:13px; flex-shrink:0; margin-top:4px;';
        spBtn.textContent = '🔊';
        spBtn.title = 'Listen sentence';
        spBtn.addEventListener('click', () => playLineAudioOrTts(l));
        mainRow.appendChild(spBtn);

        const matrixRow = document.createElement('div');
        matrixRow.className = 'tp-matrix-row';
        if (typeof global.buildCharColumnsIntoRow === 'function') {
          global.buildCharColumnsIntoRow(l.zh, matrixRow);
          // Step 3 遮字背誦模式：保留標題，正文隔字遮住（點擊該格可偷看）
          if (activeChallengeStep === 3 && !l.isHeading) {
            const cols = Array.from(matrixRow.querySelectorAll('.tp-char-col'));
            cols.forEach((col, cIdx) => {
              if (cIdx % 2 === 1) {
                col.style.filter = 'blur(6px)';
                col.style.opacity = '0.35';
                col.title = 'Click to peek';
                col.addEventListener('click', () => {
                  col.style.filter = '';
                  col.style.opacity = '1';
                }, { once: true });
              }
            });
          }
        } else {
          matrixRow.innerHTML = `<div style="font-size:18px; font-style:italic; font-weight:800; color:#111;">${esc(compileHanziToTrees(l.zh))}</div><div style="font-size:21px; font-weight:700; color:#1b5e20;">${renderClickableZh(l.zh)}</div>`;
        }
        mainRow.appendChild(matrixRow);
        block.appendChild(mainRow);
        linesEl.appendChild(block);
      });
      bindClickableChars(linesEl);
    };
    renderChallengeLinesEl(current.lines);

    const customIn = container.querySelector('#tpChCustomInput');
    const customGoBtn = container.querySelector('#tpChCustomGoBtn');
    const processCustomInput = async () => {
      if (!customIn) return;
      const raw = customIn.value.trim();
      customChallengeText = raw;
      if (!raw) {
        customChallengeLines = [];
        renderChallengeLinesEl([]);
        return;
      }
      const rawLines = raw.split(/[\n]+/).map(s => s.trim()).filter(Boolean);
      const hasAnyEnglishOnly = rawLines.some(l => !/[\u4e00-\u9fa5]/.test(l));
      if (hasAnyEnglishOnly && customGoBtn) {
        customGoBtn.disabled = true;
        customGoBtn.textContent = '⏳ Translating...';
      }
      const out = [];
      for (const line of rawLines) {
        if (/[\u4e00-\u9fa5]/.test(line)) {
          out.push({ zh: line, en: '' });
        } else {
          const zh = await translateEnToZhForChallenge(line);
          if (zh) out.push({ zh, en: line });
        }
      }
      customChallengeLines = out;
      if (customGoBtn) {
        customGoBtn.disabled = false;
        customGoBtn.textContent = '🌳 Translate & Load';
      }
      renderChallengeLinesEl(customChallengeLines);
    };
    if (customGoBtn) customGoBtn.addEventListener('click', processCustomInput);
    if (customIn) {
      customIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); processCustomInput(); }
      });
    }

    const prevLineBtn = container.querySelector('#tpChPrevLine');
    const nextLineBtn = container.querySelector('#tpChNextLine');
    if (prevLineBtn) prevLineBtn.addEventListener('click', () => { activeLineIdx = Math.max(0, activeLineIdx - 1); renderChallengeLinesEl(cachedRenderedLines); });
    if (nextLineBtn) nextLineBtn.addEventListener('click', () => { activeLineIdx = Math.min(Math.max(0, cachedRenderedLines.length - 1), activeLineIdx + 1); renderChallengeLinesEl(cachedRenderedLines); });

    const getActiveLines = () => isCustom
      ? customChallengeLines
      : (isPickClassic ? getPickedClassicLines() : current.lines);
    const getActiveFullZh = () => getStepTargetLines(getActiveLines()).map(l => l.zh).join('');

    if (isPickClassic) {
      initClassicChallengePicker(container, () => { activeLineIdx = 0; renderChallengeLinesEl(getPickedClassicLines()); });
    }

    container.querySelector('#tpChDemoBtn').addEventListener('click', () => {
      awardChallengeStars(current.id, 1);
      playLinesQueue(getStepTargetLines(getActiveLines()));
    });

    // 一鍵導入主工作台並啟動內建 9:16 分屏錄影工坊
    container.querySelector('#tpChVideoBtn').addEventListener('click', () => {
      if (global.__tpStudioBridge && typeof global.__tpStudioBridge.loadChallengeIntoVideoStudio === 'function') {
        global.__tpStudioBridge.loadChallengeIntoVideoStudio(getActiveLines());
      }
    });

    const startBtn = container.querySelector('#tpChStartBtn');
    const timerEl = container.querySelector('#tpChTimer');
    const liveEl = container.querySelector('#tpChLiveTranscript');
    const resultEl = container.querySelector('#tpChResultBox');

    startBtn.addEventListener('click', () => {
      if (challengeRec) {
        stopChallengeRecording();
        startBtn.textContent = '🎙️ Start 30s Voice Challenge';
        return;
      }

      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        resultEl.className = 'tp-challenge-result retry';
        resultEl.innerHTML = '⚠️ Voice recognition requires Chrome or Edge desktop browser.';
        return;
      }

      resultEl.className = 'tp-challenge-result';
      resultEl.innerHTML = '';
      liveEl.textContent = '🎙️ Listening... Read the Trees Pinyin lines aloud now!';
      startBtn.textContent = '⏹️ Finish & Grade Now';

      challengeSecondsLeft = 10;
      timerEl.textContent = '⏱️ 10s';

      let transcriptAll = '';
      const rec = new SR();
      rec.lang = 'zh-CN';
      rec.continuous = true;
      rec.interimResults = true;
      challengeRec = rec;

      const finishAndScore = () => {
        stopChallengeRecording();
        startBtn.textContent = '🎙️ Try Again';
        const score = computeSyllableMatchScore(getActiveFullZh(), transcriptAll);
        lastPassedScore = score;
        if (score >= 65) {
          const earned = activeChallengeStep === 3 ? 3 : 2;
          awardChallengeStars(current.id, earned);
          resultEl.className = 'tp-challenge-result pass';
          resultEl.innerHTML = `
            <div style="font-size:20px; font-weight:800;">🎉 PASSED! ${score}% Match — Native Speakers Understood You!</div>
            <div style="font-size:13.5px; margin:6px 0 12px 0;">You unlocked <b>${esc(current.badge)}</b>! Save your certificate or record a 9:16 TikTok flex video!</div>
            <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
              <button type="button" id="tpBtnDownloadCert" class="tp-pill-btn primary" style="padding:8px 16px; font-size:13px;">🏆 Download Pass Card (PNG)</button>
              <button type="button" id="tpBtnFlexVideo" class="tp-pill-btn" style="padding:8px 16px; font-size:13px; background:#1565c0; color:#fff; border-color:#1565c0;">🎬 Record 9:16 TikTok Video</button>
            </div>
          `;
          resultEl.querySelector('#tpBtnDownloadCert').addEventListener('click', () => {
            const nick = localStorage.getItem('tp_user_nickname') || 'Mandarin Challenger';
            exportChallengeCertCard(current, score, nick);
          });
          resultEl.querySelector('#tpBtnFlexVideo').addEventListener('click', () => {
            if (global.__tpStudioBridge && typeof global.__tpStudioBridge.loadChallengeIntoVideoStudio === 'function') {
              global.__tpStudioBridge.loadChallengeIntoVideoStudio(current.lines);
            }
          });
        } else {
          resultEl.className = 'tp-challenge-result retry';
          resultEl.innerHTML = `
            <div style="font-size:16px; font-weight:800;">Almost there! (${score}% match — hit 65%+ to pass!)</div>
            <div style="font-size:13px; margin-top:4px;">Heard: "${esc(transcriptAll || 'No speech detected')}" — Tap <b>🔊 Listen Demo</b> once and try reading slowly with Trees Pinyin!</div>
          `;
        }
      };

      rec.onresult = (ev) => {
        let combined = '';
        for (let i = 0; i < ev.results.length; i++) {
          combined += ev.results[i][0].transcript;
        }
        transcriptAll = combined.trim();
        const liveScore = computeSyllableMatchScore(getActiveFullZh(), transcriptAll);
        liveEl.textContent = `🗣️ Heard: "${transcriptAll}" (${liveScore}% match)`;
        if (liveScore >= 85) {
          finishAndScore();
        }
      };

      rec.onerror = () => finishAndScore();
      rec.onend = () => {
        if (challengeRec === rec) finishAndScore();
      };

      challengeTimer = setInterval(() => {
        challengeSecondsLeft--;
        timerEl.textContent = `⏱️ ${Math.max(0, challengeSecondsLeft)}s`;
        if (challengeSecondsLeft <= 0) finishAndScore();
      }, 1000);

      try { rec.start(); } catch (e) { finishAndScore(); }
    });
  }

  let escKeyBound = false;

  function initFunHub() {
    injectFunStyles();
    ensureBottomBarAndSubmitModal();
    loadJsonMnemonics();
    syncCommunityFromCloud();
    if (!escKeyBound) {
      escKeyBound = true;
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        closeShareCardMenus();
        const shareModal = document.getElementById('tpShareCardModal');
        const submitModal = document.getElementById('tpSubmitMemeModal');
        const termsModal = document.getElementById('tpContribTermsModal');
        if (termsModal && termsModal.style.display === 'flex') { termsModal.style.display = 'none'; return; }
        if (shareModal && shareModal.style.display === 'flex') shareModal.style.display = 'none';
        if (submitModal && submitModal.style.display === 'flex') submitModal.style.display = 'none';
      });
    }
  }

  async function openShareCardById(id = '', hanzi = '') {
    let all = getAllMnemonics();
    let match = (id && all.find(it => it.id === id)) || (hanzi && all.find(it => normHanziKey(it.hanzi) === normHanziKey(hanzi)));
    if (!match) {
      await syncCommunityFromCloud(true);
      all = getAllMnemonics();
      match = (id && all.find(it => it.id === id)) || (hanzi && all.find(it => normHanziKey(it.hanzi) === normHanziKey(hanzi)));
    }
    if (match) exportMnemonicMemeCard(match);
  }

  global.TreesFunHub = {
    init: initFunHub,
    render: renderFunHubRoot,
    showCharBar,
    getActiveCharBarState: () => activeCharBarSnapshot,
    exportMnemonicMemeCard,
    exportToneTrapCard,
    openSubmitMemeModal,
    openShareCardById
  };
})(typeof window !== 'undefined' ? window : self);
