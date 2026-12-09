/**
 * Trees Pinyin 全站中英雙向詞組聯動高亮、發聲與記憶詞條引擎 (js/bilingual-align.js)
 * - 以英文單詞為核心建立句內雙向對應表 (enToZh / zhToEn)，確保中英點擊一一對應
 * - 內建古詩詞/道德經/論語高頻單字多義詞庫 + 英文不規則動詞與短詞詞形比對
 * - 遇到古詩詞文學意譯時，自動按標點分句 + 意群模組（2–3字詞塊）對應，並在記憶欄附帶英文詞典釋義
 * - 點擊英文單詞：高亮對應中文詞組/模組 + 朗讀 + 彈出記憶詞條（無整詞時自動拆字列舉）
 * - 點擊中文單字：朗讀單字 + 高亮整個中文詞組 + 高亮對應英文單詞/短語模組
 */
(function (global) {
  if (global.TreesBilingualAlign) return;

  const HAS_ZH = /[\u4e00-\u9fa5]/;
  const STOP_EN = new Set(['the','a','an','to','of','in','on','at','is','are','was','were','be','and','or','it','for','with','by','as','that','this','from','into','its']);
  const EN_CLICK_PARTICLES = new Set(['的','地','得','了','着','著','过','過','们','們','吗','嗎','呢','吧','啊','之','和','与','與','及']);
  const ZH_CLICK_PARTICLES = new Set(['的','地','得','了','着','著','过','過','们','們']);
  const CLAUSE_PUNCT_ZH = /[，；：、。！？—…;,:!?]/;
  const CLAUSE_PUNCT_EN = /[,;:.!?—–]/;
  const alignCache = new Map();

  // 古詩詞 / 道德經 / 論語高頻單字雙語多義詞庫（簡繁皆收錄，零延遲）
  const CLASSICAL_GLOSS = {
    '道': ['way','dao','path','tao','speak','say'],
    '德': ['virtue','moral','power','te','de'],
    '冲': ['hollow','empty','pour','void'], '沖': ['hollow','empty','pour','void'],
    '盈': ['fill','full','brim','overflow'],
    '昔': ['past','former','gone','old','years','ago'],
    '岁': ['year','years','age'], '歲': ['year','years','age'],
    '逢': ['meet','met','encounter','knew','know'],
    '太': ['great','grand','peace','too'],
    '平': ['peace','peaceful','calm','flat','level'],
    '山': ['mountain','mountains','hill','hills','peak'],
    '林': ['wood','woods','forest','grove','trees'],
    '年': ['year','years'],
    '风': ['wind','breeze'], '風': ['wind','breeze'],
    '月': ['moon','month','moonlight'],
    '花': ['flower','flowers','blossom','bloom'],
    '水': ['water','waters','river','stream'],
    '天': ['heaven','sky','day','nature'],
    '地': ['earth','ground','land','world'],
    '心': ['heart','mind','soul'],
    '无': ['no','not','nothing','without','never','empty'], '無': ['no','not','nothing','without','never','empty'],
    '不': ['not','never','no','none'],
    '归': ['return','back','home'], '歸': ['return','back','home'],
    '去': ['go','went','gone','leave','left','depart'],
    '来': ['come','came','coming','arrive'], '來': ['come','came','coming','arrive'],
    '知': ['know','knew','known','understand','wisdom'],
    '见': ['see','saw','seen','meet','look'], '見': ['see','saw','seen','meet','look'],
    '闻': ['hear','heard','listen','smell'], '聞': ['hear','heard','listen','smell'],
    '思': ['think','thought','miss','long','ponder'],
    '愁': ['sorrow','sad','grief','worry'],
    '笑': ['smile','laugh','laughter'],
    '泪': ['tear','tears','weep'], '淚': ['tear','tears','weep'],
    '酒': ['wine','drink','cup'],
    '梦': ['dream','dreams'], '夢': ['dream','dreams'],
    '春': ['spring','springtime'],
    '秋': ['autumn','fall'],
    '冬': ['winter'],
    '夏': ['summer'],
    '日': ['sun','day','days','sunlight'],
    '夜': ['night','evening','dark'],
    '云': ['cloud','clouds','say'], '雲': ['cloud','clouds'],
    '雨': ['rain','rainy'],
    '雪': ['snow','snowy'],
    '鸟': ['bird','birds'], '鳥': ['bird','birds'],
    '树': ['tree','trees'], '樹': ['tree','trees'],
    '门': ['gate','door','portal'], '門': ['gate','door','portal'],
    '户': ['door','gate','house'], '戶': ['door','gate','house'],
    '庭': ['courtyard','yard','hall'],
    '路': ['road','path','way'],
    '舟': ['boat','skiff','ship'],
    '江': ['river','stream'],
    '河': ['river','stream'],
    '海': ['sea','ocean'],
    '城': ['city','town','wall'],
    '国': ['country','nation','realm','state','kingdom'], '國': ['country','nation','realm','state','kingdom'],
    '家': ['home','family','house'],
    '身': ['body','self','life'],
    '名': ['name','named','fame'],
    '生': ['born','birth','life','live','grow'],
    '死': ['die','dead','death'],
    '长': ['long','grow','forever'], '長': ['long','grow','forever'],
    '高': ['high','tall','lofty'],
    '远': ['far','distant','remote'], '遠': ['far','distant','remote'],
    '近': ['near','close'],
    '明': ['bright','clear','light','tomorrow'],
    '清': ['clear','pure','cool','clean'],
    '空': ['empty','void','sky','hollow'],
    '静': ['quiet','still','calm','silent','peace'], '靜': ['quiet','still','calm','silent','peace'],
    '用': ['use','using','used','useful'],
    '似': ['like','seem','as','resemble'],
    '万': ['ten','thousand','all','myriad'], '萬': ['ten','thousand','all','myriad'],
    '物': ['thing','things','creature','beings'],
    '宗': ['ancestor','source','origin','root'],
    '渊': ['deep','fathomless','abyss'], '淵': ['deep','fathomless','abyss'],
    '泉': ['spring','springs','fountain','well','welled'],
    '壑': ['gully','gullies','valley','ravine','cave','caves'],
    '客': ['guest','traveler','stranger'],
    '君': ['lord','gentleman','you','king'],
    '子': ['master','child','son','gentleman'],
    '仁': ['benevolence','kindness','humanity','good'],
    '学': ['learn','study','learning'], '學': ['learn','study','learning'],
    '习': ['practice','review','habit'], '習': ['practice','review','habit'],
    '乐': ['joy','happy','delight','music'], '樂': ['joy','happy','delight','music'],
    '朋': ['friend','friends'],
    '友': ['friend','friends'],
    '圣': ['sage','holy','wise'], '聖': ['sage','holy','wise'],
    '古': ['ancient','old','past'],
    '今': ['now','today','present'],
    '老': ['old','aged','elder'],
    '独': ['alone','lonely','only'], '獨': ['alone','lonely','only'],
    '望': ['gaze','look','watch','hope'],
    '问': ['ask','asked','question'], '問': ['ask','asked','question'],
    '言': ['word','words','speak','say','speech'],
    '诗': ['poem','poetry','verse'], '詩': ['poem','poetry','verse'],
    '书': ['book','write','written','letter'], '書': ['book','write','written','letter'],
    '二': ['two','twenty','second'],
    '十': ['ten','twenty'],
    '百': ['hundred'],
    '千': ['thousand']
  };

  function injectStyles() {
    if (document.getElementById('tp-bilingual-align-style')) return;
    const style = document.createElement('style');
    style.id = 'tp-bilingual-align-style';
    style.textContent = `
      .tp-align-hl {
        background: #fef08a !important;
        color: #111827 !important;
        border-radius: 5px !important;
      }
      .tp-char-col.tp-align-hl .tp-cell-trees {
        color: #166534 !important;
      }
      .tp-char-col.tp-align-hl .tp-cell-py {
        color: #475569 !important;
      }
      .tp-char-col.tp-align-hl .tp-cell-hz {
        color: #111827 !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function segmentZhWords(zhStr) {
    const clean = String(zhStr || '');
    if (!clean) return [];
    try {
      if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
        const seg = new Intl.Segmenter('zh', { granularity: 'word' });
        return Array.from(seg.segment(clean)).map(x => x.segment);
      }
    } catch (e) {}
    return Array.from(clean);
  }

  function extractEnTokens(str) {
    const all = String(str || '').toLowerCase().match(/[a-z']{2,}/g) || [];
    const nonStop = all.filter(w => !STOP_EN.has(w));
    return nonStop.length ? nonStop : all;
  }

  function stemSimple(w) {
    if (!w || w.length < 4) return w;
    if (w.endsWith('ing') && w.length >= 5) return w.slice(0, -3);
    if (w.endsWith('ies') && w.length >= 5) return w.slice(0, -3) + 'y';
    if (w.endsWith('ed') && w.length >= 4) return w.slice(0, -2);
    if (w.endsWith('es') && w.length >= 4) return w.slice(0, -2);
    if (w.endsWith('s') && w.length >= 4) return w.slice(0, -1);
    return w;
  }

  function enWordsMatch(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    const sa = stemSimple(a);
    const sb = stemSimple(b);
    if (sa && sb && (sa === sb || sa === b || sb === a)) return true;
    if (sa.length >= 3 && sb.length >= 3 && (sa.startsWith(sb) || sb.startsWith(sa))) {
      if (Math.abs(sa.length - sb.length) <= 2) return true;
    }
    if (a.length >= 4 && b.length >= 4) {
      if (a.startsWith(b.slice(0, 4)) || b.startsWith(a.slice(0, 4))) return true;
    }
    const groups = [
      ['every', 'day', 'daily', 'everyday'],
      ['use', 'using', 'used', 'useful'],
      ['go', 'went', 'gone', 'going'],
      ['come', 'came', 'coming'],
      ['eat', 'ate', 'eaten', 'eating'],
      ['know', 'knew', 'known', 'knowing'],
      ['see', 'saw', 'seen', 'look', 'watch', 'gaze'],
      ['hear', 'heard', 'listen'],
      ['dwell', 'dwelt', 'live', 'lived', 'stay'],
      ['meet', 'met', 'encounter'],
      ['fill', 'fills', 'filled', 'full', 'brim'],
      ['hollow', 'empty', 'void'],
      ['hill', 'hills', 'mountain', 'mountains', 'peak'],
      ['wood', 'woods', 'forest', 'grove'],
      ['realm', 'world', 'land', 'country', 'nation', 'state'],
      ['peace', 'peaceful', 'calm', 'still', 'quiet'],
      ['past', 'former', 'gone', 'old', 'ancient'],
      ['never', 'not', 'no', 'none', 'without', 'nothing'],
      ['child', 'children', 'kid', 'kids'],
      ['very', 'so', 'really', 'quite'],
      ['buy', 'bought', 'purchase'],
      ['say', 'said', 'speak', 'spoke', 'talk'],
      ['write', 'wrote', 'written'],
      ['copyright', 'rights'],
      ['disclaimer', 'disclaim']
    ];
    for (const g of groups) {
      if (g.includes(a) && g.includes(b)) return true;
    }
    return false;
  }

  function expandZhVariants(str) {
    const out = new Set(Array.from(str || ''));
    const u = global.TreesTextUtils;
    if (u) {
      if (typeof u.toSimplified === 'function') Array.from(u.toSimplified(str)).forEach(c => out.add(c));
      if (typeof u.toTraditional === 'function') Array.from(u.toTraditional(str)).forEach(c => out.add(c));
    }
    return Array.from(out);
  }

  function getClassicalGlossForWord(word) {
    const out = [];
    for (const ch of Array.from(String(word || ''))) {
      if (CLASSICAL_GLOSS[ch]) out.push(...CLASSICAL_GLOSS[ch]);
    }
    return out;
  }

  async function translateQuick(text, sl, tl) {
    const k = `${sl}|${tl}|${text}`;
    if (alignCache.has(k)) return alignCache.get(k);
    if (typeof global.translateFast === 'function') {
      try {
        const r = await global.translateFast(text, sl.startsWith('zh') ? 'zh' : 'en', tl.startsWith('zh') ? 'zh' : 'en');
        if (r && r.trim()) { alignCache.set(k, r.trim()); return r.trim(); }
      } catch (e) {}
    }
    try {
      const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${encodeURIComponent(text)}`);
      if (r.ok) {
        const d = await r.json();
        const j = Array.isArray(d) && Array.isArray(d[0]) ? d[0].map(x => (x && x[0]) ? x[0] : '').join('').trim() : '';
        if (j) { alignCache.set(k, j); return j; }
      }
    } catch (e) {}
    return '';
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

  function clearHighlights(block) {
    block.querySelectorAll('.tp-align-hl').forEach(el => {
      el.classList.remove('tp-align-hl');
    });
  }

  function markHighlight(el) {
    if (!el) return;
    el.classList.add('tp-align-hl');
  }

  function enhanceSentenceBlock(block) {
    if (!block || block.dataset.tpAlignBound === '1') return;
    const enDiv = block.querySelector('.tp-line-en');
    const cols = Array.from(block.querySelectorAll('.tp-char-col'));
    if (!enDiv || !cols.length) return;
    const rawEnText = (enDiv.textContent || '').trim();
    if (!rawEnText || enDiv.classList.contains('tp-en-pending') || rawEnText === '…' || rawEnText.startsWith('⏳')) return;

    block.dataset.tpAlignBound = '1';

    // 1. 提取本句真實漢字並記錄分句編號（標點切分意群）
    const zhColPairs = [];
    let zhClauseCounter = 0;
    let seenZhInClause = false;
    cols.forEach(col => {
      const hzEl = col.querySelector('.tp-cell-hz');
      const rawTxt = (hzEl ? hzEl.textContent : '') || '';
      const ch = rawTxt.replace(/[^\u4e00-\u9fa5]/g, '');
      if (ch) {
        zhColPairs.push({ col, ch, clauseIdx: zhClauseCounter });
        seenZhInClause = true;
      } else if (seenZhInClause && CLAUSE_PUNCT_ZH.test(rawTxt)) {
        zhClauseCounter++;
        seenZhInClause = false;
      }
    });
    if (!zhColPairs.length) return;

    const fullZh = zhColPairs.map(x => x.ch).join('');
    const segs = segmentZhWords(fullZh).filter(s => HAS_ZH.test(s));
    const zhWordGroups = [];
    let cIdx = 0;
    segs.forEach((word, gIdx) => {
      const len = (word.match(/[\u4e00-\u9fa5]/g) || []).length;
      const gCols = [];
      let clauseIdx = zhColPairs[Math.min(cIdx, zhColPairs.length - 1)].clauseIdx;
      let got = 0;
      while (cIdx < zhColPairs.length && got < len) {
        zhColPairs[cIdx].col.dataset.tpWordGroupIdx = String(gIdx);
        gCols.push(zhColPairs[cIdx].col);
        got += Math.max(1, zhColPairs[cIdx].ch.length);
        cIdx++;
      }
      if (gCols.length) {
        zhWordGroups.push({
          word,
          cols: gCols,
          clauseIdx,
          classicalTokens: getClassicalGlossForWord(word),
          glossTokens: null
        });
      }
    });
    const totalZhClauses = zhWordGroups.length ? (zhWordGroups[zhWordGroups.length - 1].clauseIdx + 1) : 1;

    let glossPromise = null;
    const ensureGlosses = () => {
      if (glossPromise) return glossPromise;
      glossPromise = Promise.all(zhWordGroups.map(async (g) => {
        const gloss = await translateQuick(g.word, 'zh-CN', 'en');
        const merged = [...extractEnTokens(gloss), ...(g.classicalTokens || [])];
        g.glossTokens = Array.from(new Set(merged));
      }));
      return glossPromise;
    };

    // 2. 將英文行拆成可點擊單詞並記錄英文分句編號
    const enTargets = Array.from(enDiv.querySelectorAll('.en-variant'));
    const targetNodes = enTargets.length ? enTargets : [enDiv];
    const enWordEls = [];
    let enClauseCounter = 0;
    let seenEnInClause = false;

    targetNodes.forEach(node => {
      if (node.querySelector('.tp-en-word')) return;
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const textNodes = [];
      let n;
      while ((n = walker.nextNode())) {
        if (n.nodeValue && n.nodeValue.trim()) textNodes.push(n);
      }
      textNodes.forEach(tn => {
        const frag = document.createDocumentFragment();
        const parts = tn.nodeValue.match(/[A-Za-z']+|\s+|[^A-Za-z'\s]+/g) || [tn.nodeValue];
        parts.forEach(tok => {
          if (/^[A-Za-z']+$/.test(tok)) {
            const sp = document.createElement('span');
            sp.className = 'tp-en-word';
            sp.dataset.word = tok.toLowerCase();
            sp.dataset.clauseIdx = String(enClauseCounter);
            sp.textContent = tok;
            sp.style.cssText = 'cursor:pointer; padding:0 2px; transition:background .15s;';
            sp.title = 'Click to highlight, speak & view memory trick';
            enWordEls.push(sp);
            seenEnInClause = true;
            frag.appendChild(sp);
          } else {
            if (seenEnInClause && CLAUSE_PUNCT_EN.test(tok)) {
              enClauseCounter++;
              seenEnInClause = false;
            }
            frag.appendChild(document.createTextNode(tok));
          }
        });
        tn.parentNode.replaceChild(frag, tn);
      });
    });
    const totalEnClauses = enWordEls.length ? (parseInt(enWordEls[enWordEls.length - 1].dataset.clauseIdx || '0', 10) + 1) : 1;

    // 2.5 若句子自帶預設 align 意群對齊表（來自 R2 經典 JSON），100% 精準綁定，零猜測、零延遲
    if (block.dataset.align) {
      try {
        const rawAlign = JSON.parse(block.dataset.align);
        if (Array.isArray(rawAlign) && rawAlign.length) {
          const toSimp = (s) => (global.TreesTextUtils && typeof global.TreesTextUtils.toSimplified === 'function')
            ? global.TreesTextUtils.toSimplified(String(s || ''))
            : String(s || '');
          const zhNormArr = zhColPairs.map(p => toSimp(p.ch));
          const enNormArr = enWordEls.map(el => (el.dataset.word || '').toLowerCase());

          let zhCursor = 0;
          let enCursor = 0;
          const presetPairs = [];

          for (const item of rawAlign) {
            const enStr = Array.isArray(item) ? String(item[0] || '') : String((item && item.en) || '');
            const zhStr = Array.isArray(item) ? String(item[1] || '') : String((item && item.zh) || '');
            const enToks = enStr.toLowerCase().match(/[a-z']+/g) || [];
            const zhChars = Array.from(toSimp(zhStr).replace(/[^\u4e00-\u9fa5]/g, ''));

            // 定位英文短語對應的連續單詞（先從游標往後找，找不到再全句找）
            let enIdxs = [];
            if (enToks.length) {
              const findEnSeq = (start) => {
                for (let i = start; i <= enNormArr.length - enToks.length; i++) {
                  let ok = true;
                  for (let k = 0; k < enToks.length; k++) {
                    if (enNormArr[i + k] !== enToks[k]) { ok = false; break; }
                  }
                  if (ok) return Array.from({ length: enToks.length }, (_, k) => i + k);
                }
                return [];
              };
              enIdxs = findEnSeq(enCursor);
              if (!enIdxs.length) enIdxs = findEnSeq(0);
              if (enIdxs.length) enCursor = Math.max(enCursor, enIdxs[enIdxs.length - 1] + 1);
            }

            // 定位中文詞塊對應的連續字欄（支援繁簡互換）
            let zhIdxs = [];
            if (zhChars.length) {
              const findZhSeq = (start) => {
                for (let i = start; i <= zhNormArr.length - zhChars.length; i++) {
                  let ok = true;
                  for (let k = 0; k < zhChars.length; k++) {
                    if (zhNormArr[i + k] !== zhChars[k]) { ok = false; break; }
                  }
                  if (ok) return Array.from({ length: zhChars.length }, (_, k) => i + k);
                }
                return [];
              };
              zhIdxs = findZhSeq(zhCursor);
              if (!zhIdxs.length) zhIdxs = findZhSeq(0);
              if (zhIdxs.length) zhCursor = Math.max(zhCursor, zhIdxs[zhIdxs.length - 1] + 1);
            }

            if (enIdxs.length || zhIdxs.length) {
              presetPairs.push({ enStr, zhStr, enIdxs, zhIdxs });
            }
          }

          if (presetPairs.length) {
            const enToPair = new Map();
            const zhToPair = new Map();
            presetPairs.forEach((p, pIdx) => {
              p.enIdxs.forEach(ei => enToPair.set(ei, pIdx));
              p.zhIdxs.forEach(zi => zhToPair.set(zi, pIdx));
            });

            enWordEls.forEach((sp, wIdx) => {
              sp.addEventListener('click', (e) => {
                e.stopPropagation();
                clearHighlights(block);
                const pIdx = enToPair.get(wIdx);
                if (pIdx === undefined) { markHighlight(sp); return; }
                const p = presetPairs[pIdx];
                p.enIdxs.forEach(ei => markHighlight(enWordEls[ei]));
                p.zhIdxs.forEach(zi => markHighlight(zhColPairs[zi].col));
                if (p.zhIdxs.length) {
                  const matchedCols = p.zhIdxs.map(zi => zhColPairs[zi].col);
                  const matchedWord = p.zhIdxs.map(zi => zhColPairs[zi].ch).join('');
                  speakZhClean(matchedWord);
                  if (global.TreesFunHub && typeof global.TreesFunHub.showCharBar === 'function') {
                    const matchedTrees = matchedCols.map(c => (c.querySelector('.tp-cell-trees') || {}).textContent || '').filter(Boolean).join(' ');
                    const matchedPy = matchedCols.map(c => (c.querySelector('.tp-cell-py') || {}).textContent || '').filter(Boolean).join(' ');
                    global.TreesFunHub.showCharBar(matchedWord, matchedTrees, matchedPy, fullZh, p.enStr);
                  }
                }
              });
            });

            zhColPairs.forEach(({ col }, zIdx) => {
              col.addEventListener('click', () => {
                clearHighlights(block);
                const pIdx = zhToPair.get(zIdx);
                if (pIdx === undefined) { markHighlight(col); return; }
                const p = presetPairs[pIdx];
                p.zhIdxs.forEach(zi => markHighlight(zhColPairs[zi].col));
                p.enIdxs.forEach(ei => markHighlight(enWordEls[ei]));
              });
            });
            return;
          }
        }
      } catch (e) {}
    }

    // 句內雙向對應緩存（嚴格隔離分句，絕不跨逗號亂亮前後句）
    const enToZhMap = new Map(); // enIdx -> { zhIdxs, enIdxs, isModuleFallback, dictZh }
    const zhToEnMap = new Map(); // gIdx -> number[] (只記最近一次對應，避免滾雪球越亮越多)

    const useStrictClause = totalEnClauses === totalZhClauses && totalEnClauses > 1;

    const recordLink = (enIdxs, zhIdxs, isModuleFallback = false, dictZh = '') => {
      if (!enIdxs.length || !zhIdxs.length) return;
      const uniqZh = Array.from(new Set(zhIdxs)).sort((a, b) => a - b);
      const uniqEn = Array.from(new Set(enIdxs)).sort((a, b) => a - b);
      uniqEn.forEach(ei => enToZhMap.set(ei, { zhIdxs: uniqZh, enIdxs: uniqEn, isModuleFallback, dictZh }));
      uniqZh.forEach(gi => zhToEnMap.set(gi, uniqEn));
    };

    const getEnClauseRatio = (wIdx, clauseIdx) => {
      const list = useStrictClause
        ? enWordEls.map((el, i) => ({ el, i })).filter(x => parseInt(x.el.dataset.clauseIdx || '0', 10) === clauseIdx)
        : enWordEls.map((el, i) => ({ el, i }));
      const pos = list.findIndex(x => x.i === wIdx);
      return list.length > 1 && pos >= 0 ? pos / (list.length - 1) : 0;
    };

    const getZhClauseRatio = (gIdx, clauseIdx) => {
      const list = useStrictClause
        ? zhWordGroups.map((g, i) => ({ g, i })).filter(x => x.g.clauseIdx === clauseIdx)
        : zhWordGroups.map((g, i) => ({ g, i }));
      const pos = list.findIndex(x => x.i === gIdx);
      return list.length > 1 && pos >= 0 ? pos / (list.length - 1) : 0;
    };

    const matchZhByTarget = (zhTarget, myEnRatio, targetClauseIdx) => {
      if (!zhTarget) return [];
      const allChars = expandZhVariants(zhTarget);
      const contentChars = allChars.filter(c => !EN_CLICK_PARTICLES.has(c));
      const tSet = new Set(contentChars.length ? contentChars : allChars);

      const candidates = [];
      zhWordGroups.forEach((g, gIdx) => {
        if (useStrictClause && g.clauseIdx !== targetClauseIdx) return;
        const gChars = expandZhVariants(g.word).filter(c => !EN_CLICK_PARTICLES.has(c));
        const checkList = contentChars.length ? gChars : expandZhVariants(g.word);
        const overlap = checkList.filter(c => tSet.has(c)).length;
        if (overlap > 0) {
          const gRatio = getZhClauseRatio(gIdx, g.clauseIdx);
          const dist = Math.abs(gRatio - myEnRatio);
          candidates.push({ gIdx, overlap, dist });
        }
      });

      if (!candidates.length) return [];
      candidates.sort((a, b) => (b.overlap - a.overlap) || (a.dist - b.dist));
      const anchorIdx = candidates[0].gIdx;
      const anchorClause = zhWordGroups[anchorIdx].clauseIdx;
      const idxs = [anchorIdx];
      for (const c of candidates) {
        if (Math.abs(c.gIdx - anchorIdx) === 1 && zhWordGroups[c.gIdx].clauseIdx === anchorClause && !idxs.includes(c.gIdx)) {
          idxs.push(c.gIdx);
        }
      }
      idxs.sort((a, b) => a - b);

      const lastTargetCh = zhTarget[zhTarget.length - 1];
      const nextIdx = idxs[idxs.length - 1] + 1;
      if (
        EN_CLICK_PARTICLES.has(lastTargetCh) &&
        zhWordGroups[nextIdx] &&
        zhWordGroups[nextIdx].clauseIdx === anchorClause &&
        zhWordGroups[nextIdx].word === lastTargetCh
      ) {
        idxs.push(nextIdx);
      }
      return idxs;
    };

    // 意群模組兜底（專解古詩詞 / 道德經等文學意譯：按分句 + 相對位置對應 2–3 字詞塊）
    const pickModuleFallbackForEn = (wIdx) => {
      const sp = enWordEls[wIdx];
      if (!sp || !zhWordGroups.length) return { zhIdxs: [], enIdxs: [wIdx] };
      const enCl = parseInt(sp.dataset.clauseIdx || '0', 10);
      const useClause = totalEnClauses === totalZhClauses && totalEnClauses > 1;
      const enScope = useClause
        ? enWordEls.map((el, i) => ({ el, i })).filter(x => parseInt(x.el.dataset.clauseIdx || '0', 10) === enCl)
        : enWordEls.map((el, i) => ({ el, i }));
      const zhScope = useClause
        ? zhWordGroups.map((g, i) => ({ g, i })).filter(x => x.g.clauseIdx === enCl)
        : zhWordGroups.map((g, i) => ({ g, i }));
      if (!zhScope.length) return { zhIdxs: [], enIdxs: [wIdx] };

      const posInEn = enScope.findIndex(x => x.i === wIdx);
      const rel = enScope.length > 1 ? posInEn / (enScope.length - 1) : 0;
      const centerPos = Math.round(rel * (zhScope.length - 1));
      const zhIdxs = [zhScope[centerPos].i];
      // 湊成 2–3 字的意群模組（例如古詩 2 字詞塊）
      let totalChars = zhScope[centerPos].g.word.length;
      if (totalChars < 2 && centerPos + 1 < zhScope.length) {
        zhIdxs.push(zhScope[centerPos + 1].i);
        totalChars += zhScope[centerPos + 1].g.word.length;
      } else if (totalChars < 2 && centerPos - 1 >= 0) {
        zhIdxs.unshift(zhScope[centerPos - 1].i);
      }
      // 同時把同分句裡相鄰 1 個英文詞納入意群短語
      const enIdxs = [wIdx];
      if (posInEn + 1 < enScope.length && enScope.length >= 3) enIdxs.push(enScope[posInEn + 1].i);
      else if (posInEn - 1 >= 0 && enScope.length >= 3) enIdxs.unshift(enScope[posInEn - 1].i);
      return { zhIdxs, enIdxs };
    };

    const pickModuleFallbackForZh = (gIdx) => {
      if (!enWordEls.length || !zhWordGroups[gIdx]) return { zhIdxs: [gIdx], enIdxs: [] };
      const zhCl = zhWordGroups[gIdx].clauseIdx;
      const useClause = totalEnClauses === totalZhClauses && totalEnClauses > 1;
      const zhScope = useClause
        ? zhWordGroups.map((g, i) => ({ g, i })).filter(x => x.g.clauseIdx === zhCl)
        : zhWordGroups.map((g, i) => ({ g, i }));
      const enScope = useClause
        ? enWordEls.map((el, i) => ({ el, i })).filter(x => parseInt(x.el.dataset.clauseIdx || '0', 10) === zhCl)
        : enWordEls.map((el, i) => ({ el, i }));
      if (!enScope.length) return { zhIdxs: [gIdx], enIdxs: [] };

      const posInZh = zhScope.findIndex(x => x.i === gIdx);
      const rel = zhScope.length > 1 ? posInZh / (zhScope.length - 1) : 0;
      const centerEn = Math.round(rel * (enScope.length - 1));
      const enIdxs = [enScope[centerEn].i];
      if (centerEn + 1 < enScope.length && enScope.length >= 3) enIdxs.push(enScope[centerEn + 1].i);
      else if (centerEn - 1 >= 0 && enScope.length >= 3) enIdxs.unshift(enScope[centerEn - 1].i);
      return { zhIdxs: [gIdx], enIdxs };
    };

    const resolveEnWord = async (wIdx) => {
      if (enToZhMap.has(wIdx)) return enToZhMap.get(wIdx);
      const sp = enWordEls[wIdx];
      if (!sp) return { zhIdxs: [], enIdxs: [wIdx], isModuleFallback: false, dictZh: '' };
      const clickedW = sp.dataset.word || '';
      const enCl = parseInt(sp.dataset.clauseIdx || '0', 10);
      const myEnRatio = getEnClauseRatio(wIdx, enCl);
      await ensureGlosses();

      // A. 直接用英文單詞查中文 + 同分句相對位置打分
      const zhTarget = (await translateQuick(clickedW, 'en', 'zh-CN')).replace(/[^\u4e00-\u9fa5]/g, '');
      let matchedIdxs = matchZhByTarget(zhTarget, myEnRatio, enCl);
      let matchedEnIdxs = [wIdx];
      let isModuleFallback = false;

      // B. 同分句中文詞組釋義（含古文單字詞庫）+ 位置距離比對
      if (!matchedIdxs.length) {
        let bestIdx = -1;
        let bestScore = -999;
        zhWordGroups.forEach((g, gIdx) => {
          if (useStrictClause && g.clauseIdx !== enCl) return;
          const toks = g.glossTokens || [];
          let sc = 0;
          for (const gw of toks) {
            if (gw === clickedW) sc += 4;
            else if (enWordsMatch(clickedW, gw)) sc += 3;
          }
          if (sc > 0) {
            const gRatio = getZhClauseRatio(gIdx, g.clauseIdx);
            sc -= Math.abs(gRatio - myEnRatio) * 1.5;
            if (sc > bestScore) { bestScore = sc; bestIdx = gIdx; }
          }
        });
        if (bestIdx >= 0) matchedIdxs = [bestIdx];
      }

      // C. 同分句相鄰兩詞英文片語（如 every day / years gone / at peace）
      if (!matchedIdxs.length) {
        const neighborPairs = [];
        if (wIdx + 1 < enWordEls.length && (!useStrictClause || parseInt(enWordEls[wIdx + 1].dataset.clauseIdx || '0', 10) === enCl)) {
          neighborPairs.push([wIdx, wIdx + 1]);
        }
        if (wIdx - 1 >= 0 && (!useStrictClause || parseInt(enWordEls[wIdx - 1].dataset.clauseIdx || '0', 10) === enCl)) {
          neighborPairs.push([wIdx - 1, wIdx]);
        }
        for (const [a, b] of neighborPairs) {
          const phrase = `${enWordEls[a].dataset.word || ''} ${enWordEls[b].dataset.word || ''}`.trim();
          const pZh = (await translateQuick(phrase, 'en', 'zh-CN')).replace(/[^\u4e00-\u9fa5]/g, '');
          const hit = matchZhByTarget(pZh, myEnRatio, enCl);
          if (hit.length) {
            matchedIdxs = hit;
            matchedEnIdxs = [a, b];
            break;
          }
        }
      }

      // D. 意群模組兜底（嚴格限定在同一分句內）
      if (!matchedIdxs.length) {
        const mod = pickModuleFallbackForEn(wIdx);
        matchedIdxs = mod.zhIdxs;
        matchedEnIdxs = mod.enIdxs;
        isModuleFallback = true;
      }

      if (matchedIdxs.length) recordLink(matchedEnIdxs, matchedIdxs, isModuleFallback, zhTarget);
      return { zhIdxs: matchedIdxs, enIdxs: matchedEnIdxs, isModuleFallback, dictZh: zhTarget };
    };

    // 3. 以英文單詞為核心：點擊英文單詞 -> 高亮對應中文模組 + 朗讀 + 彈出記憶詞條（含拆字與詞典義）
    enWordEls.forEach((sp, wIdx) => {
      sp.addEventListener('click', async (e) => {
        e.stopPropagation();
        clearHighlights(block);
        markHighlight(sp);

        const { zhIdxs, enIdxs, isModuleFallback, dictZh } = await resolveEnWord(wIdx);
        enIdxs.forEach(ei => markHighlight(enWordEls[ei]));

        if (zhIdxs.length) {
          const matchedGroups = zhIdxs.map(idx => zhWordGroups[idx]).filter(Boolean);
          matchedGroups.forEach(g => g.cols.forEach(markHighlight));
          const matchedWord = matchedGroups.map(g => g.word).join('');
          speakZhClean(matchedWord);

          if (global.TreesFunHub && typeof global.TreesFunHub.showCharBar === 'function') {
            const matchedCols = matchedGroups.flatMap(g => g.cols);
            const matchedTrees = matchedCols
              .map(c => (c.querySelector('.tp-cell-trees') || {}).textContent || '')
              .filter(Boolean).join(' ');
            const matchedPy = matchedCols
              .map(c => (c.querySelector('.tp-cell-py') || {}).textContent || '')
              .filter(Boolean).join(' ');
            const enLabel = enIdxs.map(ei => (enWordEls[ei] ? enWordEls[ei].textContent : '')).filter(Boolean).join(' ');
            const fullMeaning = (isModuleFallback && dictZh && dictZh !== matchedWord)
              ? `${sp.textContent} (dict: ${dictZh}) · line: ${enLabel}`
              : enLabel;
            global.TreesFunHub.showCharBar(matchedWord, matchedTrees, matchedPy, fullZh, fullMeaning);
          }
        }
      });
    });

    // 4. 點擊中文單字：原有事件照常朗讀單字並顯示記憶欄，這裡同步高亮完整中文詞組 + 對應英文單詞/模組
    zhColPairs.forEach(({ col }) => {
      col.addEventListener('click', async () => {
        clearHighlights(block);
        let gIdx = parseInt(col.dataset.tpWordGroupIdx || '-1', 10);
        let group = (gIdx >= 0 && zhWordGroups[gIdx]) ? zhWordGroups[gIdx] : null;
        const hlIdxs = [];

        if (group && ZH_CLICK_PARTICLES.has(group.word) && gIdx > 0 && zhWordGroups[gIdx - 1]) {
          hlIdxs.push(gIdx - 1, gIdx);
          group = zhWordGroups[gIdx - 1];
          gIdx = gIdx - 1;
        } else if (group) {
          hlIdxs.push(gIdx);
          if (zhWordGroups[gIdx + 1] && ZH_CLICK_PARTICLES.has(zhWordGroups[gIdx + 1].word)) {
            hlIdxs.push(gIdx + 1);
          }
        }
        if (hlIdxs.length) hlIdxs.forEach(idx => zhWordGroups[idx].cols.forEach(markHighlight));
        else markHighlight(col);

        if (!group || !enWordEls.length) return;

        // 4a. 優先使用已建立的雙向對應表（不滾雪球）
        if (zhToEnMap.has(gIdx) && zhToEnMap.get(gIdx).length > 0) {
          const linkedEn = zhToEnMap.get(gIdx);
          linkedEn.forEach(ei => markHighlight(enWordEls[ei]));
          const firstRev = enToZhMap.get(linkedEn[0]);
          if (firstRev && firstRev.zhIdxs) {
            firstRev.zhIdxs.forEach(zi => zhWordGroups[zi] && zhWordGroups[zi].cols.forEach(markHighlight));
          }
          return;
        }

        await ensureGlosses();
        const zhCl = group.clauseIdx;
        const myZhRatio = getZhClauseRatio(gIdx, zhCl);

        const highlightMatchingEn = (toks, zhIdxList) => {
          const hits = [];
          enWordEls.forEach((ws, wIdx) => {
            const wCl = parseInt(ws.dataset.clauseIdx || '0', 10);
            if (useStrictClause && wCl !== zhCl) return;
            const w = ws.dataset.word || '';
            if (toks.some(gw => enWordsMatch(w, gw))) {
              const wRatio = getEnClauseRatio(wIdx, wCl);
              hits.push({ wIdx, ws, dist: Math.abs(wRatio - myZhRatio) });
            }
          });
          if (hits.length) {
            hits.sort((a, b) => a.dist - b.dist);
            const bestWIdx = hits[0].wIdx;
            const picked = [bestWIdx];
            markHighlight(hits[0].ws);
            // 只納入與最佳命中詞「緊鄰」的單詞，絕不跨句亂亮
            for (let j = 1; j < hits.length; j++) {
              if (Math.abs(hits[j].wIdx - bestWIdx) === 1) {
                picked.push(hits[j].wIdx);
                markHighlight(hits[j].ws);
              }
            }
            recordLink(picked, zhIdxList);
            return true;
          }
          return false;
        };

        // 4b. 同分句本詞組釋義（含古文詞庫）匹配英文
        if (highlightMatchingEn(group.glossTokens || [], hlIdxs)) return;

        // 4c. 同分句相鄰兩詞複合詞比對（如 免責+聲明 -> Disclaimer）
        const pairs = [];
        if (gIdx + 1 < zhWordGroups.length && zhWordGroups[gIdx + 1].clauseIdx === zhCl) pairs.push([gIdx, gIdx + 1]);
        if (gIdx - 1 >= 0 && zhWordGroups[gIdx - 1].clauseIdx === zhCl) pairs.push([gIdx - 1, gIdx]);
        for (const [a, b] of pairs) {
          const combo = zhWordGroups[a].word + zhWordGroups[b].word;
          const comboGloss = await translateQuick(combo, 'zh-CN', 'en');
          if (highlightMatchingEn(extractEnTokens(comboGloss), [a, b])) {
            zhWordGroups[a].cols.forEach(markHighlight);
            zhWordGroups[b].cols.forEach(markHighlight);
            return;
          }
        }

        // 4d. 同分句反向近鄰驗證（3 個最近的英文實詞）
        const nearbyEn = enWordEls
          .map((ws, wIdx) => ({
            wIdx,
            wCl: parseInt(ws.dataset.clauseIdx || '0', 10),
            w: ws.dataset.word || ''
          }))
          .filter(x => (!useStrictClause || x.wCl === zhCl) && x.w.length >= 2 && !STOP_EN.has(x.w))
          .map(x => ({ ...x, dist: Math.abs(getEnClauseRatio(x.wIdx, x.wCl) - myZhRatio) }))
          .sort((a, b) => a.dist - b.dist)
          .slice(0, 3);

        for (const cand of nearbyEn) {
          const res = await resolveEnWord(cand.wIdx);
          if (!res.isModuleFallback && res.zhIdxs.includes(gIdx)) {
            res.enIdxs.forEach(ei => markHighlight(enWordEls[ei]));
            res.zhIdxs.forEach(zi => zhWordGroups[zi] && zhWordGroups[zi].cols.forEach(markHighlight));
            return;
          }
        }

        // 4e. 意群模組兜底（古詩詞/文學意譯確保至少對應到該分句的英文短語模組）
        const mod = pickModuleFallbackForZh(gIdx);
        mod.enIdxs.forEach(ei => markHighlight(enWordEls[ei]));
        if (mod.enIdxs.length) recordLink(mod.enIdxs, hlIdxs, true);
      });
    });
  }

  function scanAll() {
    document.querySelectorAll('.sentence-block').forEach(enhanceSentenceBlock);
  }

  function startObserver() {
    injectStyles();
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

  global.TreesBilingualAlign = { enhanceSentenceBlock, scanAll };
})(typeof window !== 'undefined' ? window : self);
