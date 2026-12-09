/**
 * Trees Pinyin 全站中英雙向詞組聯動高亮、發聲與記憶詞條引擎 (js/bilingual-align.js)
 * - 以英文單詞為核心建立句內雙向對應表 (enToZh / zhToEn)，確保中英點擊一一對應
 * - 點擊英文單詞：高亮對應中文詞組 + 朗讀中文詞組 + 彈出該詞的記憶詞條/聲調錨點
 * - 點擊中文單字：朗讀單字 + 高亮整個所屬中文詞組（含緊鄰助詞/複合詞）+ 高亮對應英文單詞
 * - 自動透過 MutationObserver 掛載到首頁 (#sentencesContainer)、Classics、Challenges (#tpChLines) 與全站劃詞彈窗
 */
(function (global) {
  if (global.TreesBilingualAlign) return;

  const HAS_ZH = /[\u4e00-\u9fa5]/;
  const STOP_EN = new Set(['the','a','an','to','of','in','on','at','is','are','was','were','be','and','or','it','for','with','by','as','that','this']);
  const EN_CLICK_PARTICLES = new Set(['的','地','得','了','着','著','过','過','们','們','吗','嗎','呢','吧','啊','之','和','与','與','及']);
  const ZH_CLICK_PARTICLES = new Set(['的','地','得','了','着','著','过','過','们','們']);
  const alignCache = new Map();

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

  function enWordsMatch(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.length >= 4 && b.length >= 4) {
      if (a.startsWith(b.slice(0, 4)) || b.startsWith(a.slice(0, 4))) return true;
    }
    const groups = [
      ['every', 'day', 'daily', 'everyday'],
      ['go', 'went', 'gone', 'going'],
      ['eat', 'ate', 'eaten', 'eating'],
      ['child', 'children', 'kid', 'kids'],
      ['very', 'so', 'really', 'quite'],
      ['buy', 'bought', 'purchase'],
      ['say', 'said', 'speak', 'spoke', 'talk'],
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

    // 1. 提取本句真實漢字並分詞（跳過標點欄，避免錯位）
    const zhColPairs = [];
    cols.forEach(col => {
      const hzEl = col.querySelector('.tp-cell-hz');
      const ch = (hzEl ? hzEl.textContent : '').replace(/[^\u4e00-\u9fa5]/g, '');
      if (ch) zhColPairs.push({ col, ch });
    });
    if (!zhColPairs.length) return;

    const fullZh = zhColPairs.map(x => x.ch).join('');
    const segs = segmentZhWords(fullZh).filter(s => HAS_ZH.test(s));
    const zhWordGroups = [];
    let cIdx = 0;
    segs.forEach((word, gIdx) => {
      const len = (word.match(/[\u4e00-\u9fa5]/g) || []).length;
      const gCols = [];
      let got = 0;
      while (cIdx < zhColPairs.length && got < len) {
        zhColPairs[cIdx].col.dataset.tpWordGroupIdx = String(gIdx);
        gCols.push(zhColPairs[cIdx].col);
        got += Math.max(1, zhColPairs[cIdx].ch.length);
        cIdx++;
      }
      if (gCols.length) zhWordGroups.push({ word, cols: gCols, glossTokens: null });
    });

    let glossPromise = null;
    const ensureGlosses = () => {
      if (glossPromise) return glossPromise;
      glossPromise = Promise.all(zhWordGroups.map(async (g) => {
        const gloss = await translateQuick(g.word, 'zh-CN', 'en');
        g.glossTokens = extractEnTokens(gloss);
      }));
      return glossPromise;
    };

    // 2. 將英文行拆成可點擊單詞
    const enTargets = Array.from(enDiv.querySelectorAll('.en-variant'));
    const targetNodes = enTargets.length ? enTargets : [enDiv];
    const enWordEls = [];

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
        const parts = tn.nodeValue.match(/[A-Za-z']+|\s+|[^A-Za-z'\s]+/g) || [tn.nodeValue];
        parts.forEach(tok => {
          if (/^[A-Za-z']+$/.test(tok)) {
            const sp = document.createElement('span');
            sp.className = 'tp-en-word';
            sp.dataset.word = tok.toLowerCase();
            sp.textContent = tok;
            sp.style.cssText = 'cursor:pointer; padding:0 2px; transition:background .15s;';
            sp.title = 'Click to highlight, speak & view memory trick';
            enWordEls.push(sp);
            frag.appendChild(sp);
          } else {
            frag.appendChild(document.createTextNode(tok));
          }
        });
        tn.parentNode.replaceChild(frag, tn);
      });
    });

    // 句內雙向對應緩存（確保正反點擊一一對應）
    const enToZhMap = new Map(); // enIdx -> { zhIdxs: number[], enIdxs: number[] }
    const zhToEnMap = new Map(); // gIdx -> Set<number>

    const recordLink = (enIdxs, zhIdxs) => {
      if (!enIdxs.length || !zhIdxs.length) return;
      const uniqZh = Array.from(new Set(zhIdxs)).sort((a, b) => a - b);
      const uniqEn = Array.from(new Set(enIdxs)).sort((a, b) => a - b);
      uniqEn.forEach(ei => enToZhMap.set(ei, { zhIdxs: uniqZh, enIdxs: uniqEn }));
      uniqZh.forEach(gi => {
        if (!zhToEnMap.has(gi)) zhToEnMap.set(gi, new Set());
        uniqEn.forEach(ei => zhToEnMap.get(gi).add(ei));
      });
    };

    const matchZhByTarget = (zhTarget, myEnRatio) => {
      if (!zhTarget) return [];
      const allChars = expandZhVariants(zhTarget);
      const contentChars = allChars.filter(c => !EN_CLICK_PARTICLES.has(c));
      const tSet = new Set(contentChars.length ? contentChars : allChars);

      const candidates = [];
      zhWordGroups.forEach((g, gIdx) => {
        const gChars = expandZhVariants(g.word).filter(c => !EN_CLICK_PARTICLES.has(c));
        const checkList = contentChars.length ? gChars : expandZhVariants(g.word);
        const overlap = checkList.filter(c => tSet.has(c)).length;
        if (overlap > 0) {
          const gRatio = zhWordGroups.length > 1 ? gIdx / (zhWordGroups.length - 1) : 0;
          const dist = Math.abs(gRatio - myEnRatio);
          candidates.push({ gIdx, overlap, dist });
        }
      });

      if (!candidates.length) return [];
      candidates.sort((a, b) => (b.overlap - a.overlap) || (a.dist - b.dist));
      const anchorIdx = candidates[0].gIdx;
      const idxs = [anchorIdx];
      for (const c of candidates) {
        if (Math.abs(c.gIdx - anchorIdx) === 1 && !idxs.includes(c.gIdx)) {
          idxs.push(c.gIdx);
        }
      }
      idxs.sort((a, b) => a - b);

      const lastTargetCh = zhTarget[zhTarget.length - 1];
      const nextIdx = idxs[idxs.length - 1] + 1;
      if (EN_CLICK_PARTICLES.has(lastTargetCh) && zhWordGroups[nextIdx] && zhWordGroups[nextIdx].word === lastTargetCh) {
        idxs.push(nextIdx);
      }
      return idxs;
    };

    const resolveEnWord = async (wIdx) => {
      if (enToZhMap.has(wIdx)) return enToZhMap.get(wIdx);
      const sp = enWordEls[wIdx];
      if (!sp) return { zhIdxs: [], enIdxs: [wIdx] };
      const clickedW = sp.dataset.word || '';
      const myEnRatio = enWordEls.length > 1 ? wIdx / (enWordEls.length - 1) : 0;
      await ensureGlosses();

      // A. 直接用該英文單詞查中文 + 相對位置打分
      const zhTarget = (await translateQuick(clickedW, 'en', 'zh-CN')).replace(/[^\u4e00-\u9fa5]/g, '');
      let matchedIdxs = matchZhByTarget(zhTarget, myEnRatio);
      let matchedEnIdxs = [wIdx];

      // B. 若未命中，用本句各中文詞組的釋義 + 位置距離比對
      if (!matchedIdxs.length) {
        let bestIdx = -1;
        let bestScore = -999;
        zhWordGroups.forEach((g, gIdx) => {
          const toks = g.glossTokens || [];
          let sc = 0;
          for (const gw of toks) {
            if (gw === clickedW) sc += 4;
            else if (enWordsMatch(clickedW, gw)) sc += 3;
          }
          if (sc > 0) {
            const gRatio = zhWordGroups.length > 1 ? gIdx / (zhWordGroups.length - 1) : 0;
            sc -= Math.abs(gRatio - myEnRatio) * 1.5;
            if (sc > bestScore) { bestScore = sc; bestIdx = gIdx; }
          }
        });
        if (bestIdx >= 0) matchedIdxs = [bestIdx];
      }

      // C. 若仍未命中，嘗試相鄰兩詞英文片語（如 every day / of course / each other）
      if (!matchedIdxs.length) {
        const neighborPairs = [];
        if (wIdx + 1 < enWordEls.length) neighborPairs.push([wIdx, wIdx + 1]);
        if (wIdx - 1 >= 0) neighborPairs.push([wIdx - 1, wIdx]);
        for (const [a, b] of neighborPairs) {
          const phrase = `${enWordEls[a].dataset.word || ''} ${enWordEls[b].dataset.word || ''}`.trim();
          const pZh = (await translateQuick(phrase, 'en', 'zh-CN')).replace(/[^\u4e00-\u9fa5]/g, '');
          const hit = matchZhByTarget(pZh, myEnRatio);
          if (hit.length) {
            matchedIdxs = hit;
            matchedEnIdxs = [a, b];
            break;
          }
        }
      }

      if (matchedIdxs.length) recordLink(matchedEnIdxs, matchedIdxs);
      return { zhIdxs: matchedIdxs, enIdxs: matchedEnIdxs };
    };

    // 3. 以英文單詞為核心：點擊英文單詞 -> 高亮對應中文 + 朗讀 + 彈出記憶詞條
    enWordEls.forEach((sp, wIdx) => {
      sp.addEventListener('click', async (e) => {
        e.stopPropagation();
        clearHighlights(block);
        markHighlight(sp);

        const { zhIdxs, enIdxs } = await resolveEnWord(wIdx);
        enIdxs.forEach(ei => markHighlight(enWordEls[ei]));

        if (zhIdxs.length) {
          const matchedGroups = zhIdxs.map(idx => zhWordGroups[idx]).filter(Boolean);
          matchedGroups.forEach(g => g.cols.forEach(markHighlight));
          const matchedWord = matchedGroups.map(g => g.word).join('');
          speakZhClean(matchedWord);

          // 同步顯示全站統一記憶詞條欄
          if (global.TreesFunHub && typeof global.TreesFunHub.showCharBar === 'function') {
            const matchedCols = matchedGroups.flatMap(g => g.cols);
            const matchedTrees = matchedCols
              .map(c => (c.querySelector('.tp-cell-trees') || {}).textContent || '')
              .filter(Boolean).join(' ');
            const matchedPy = matchedCols
              .map(c => (c.querySelector('.tp-cell-py') || {}).textContent || '')
              .filter(Boolean).join(' ');
            const enLabel = enIdxs.map(ei => (enWordEls[ei] ? enWordEls[ei].textContent : '')).filter(Boolean).join(' ');
            global.TreesFunHub.showCharBar(matchedWord, matchedTrees, matchedPy, fullZh, enLabel);
          }
        }
      });
    });

    // 4. 點擊中文單字：原有事件照常朗讀單字並顯示記憶欄，這裡同步高亮整個所屬中文詞組 + 對應英文單詞
    zhColPairs.forEach(({ col }) => {
      col.addEventListener('click', async () => {
        clearHighlights(block);
        let gIdx = parseInt(col.dataset.tpWordGroupIdx || '-1', 10);
        let group = (gIdx >= 0 && zhWordGroups[gIdx]) ? zhWordGroups[gIdx] : null;
        const hlIdxs = [];

        // 若點到「的/地/得」等緊鄰助詞，連同前面修飾的實詞一起高亮（如 電子的）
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

        // 4a. 優先使用已建立的雙向對應表（與點擊英文完全一一對應）
        if (zhToEnMap.has(gIdx) && zhToEnMap.get(gIdx).size > 0) {
          const linkedEn = Array.from(zhToEnMap.get(gIdx));
          linkedEn.forEach(ei => {
            markHighlight(enWordEls[ei]);
            const rev = enToZhMap.get(ei);
            if (rev && rev.zhIdxs) rev.zhIdxs.forEach(zi => zhWordGroups[zi] && zhWordGroups[zi].cols.forEach(markHighlight));
          });
          return;
        }

        await ensureGlosses();
        const myZhRatio = zhWordGroups.length > 1 ? gIdx / (zhWordGroups.length - 1) : 0;

        const highlightMatchingEn = (toks, zhIdxList) => {
          const hits = [];
          enWordEls.forEach((ws, wIdx) => {
            const w = ws.dataset.word || '';
            if (toks.some(gw => enWordsMatch(w, gw))) {
              const wRatio = enWordEls.length > 1 ? wIdx / (enWordEls.length - 1) : 0;
              hits.push({ wIdx, ws, dist: Math.abs(wRatio - myZhRatio) });
            }
          });
          if (hits.length) {
            hits.sort((a, b) => a.dist - b.dist);
            const picked = [hits[0].wIdx];
            markHighlight(hits[0].ws);
            for (let j = 1; j < hits.length; j++) {
              if (hits[j].dist - hits[0].dist < 0.22) {
                picked.push(hits[j].wIdx);
                markHighlight(hits[j].ws);
              }
            }
            recordLink(picked, zhIdxList);
            return true;
          }
          return false;
        };

        // 4b. 用本詞組釋義匹配英文
        if (highlightMatchingEn(group.glossTokens || [], hlIdxs)) return;

        // 4c. 嘗試與相鄰詞組組成複合詞再比對（如 免責+聲明 -> Disclaimer）
        const pairs = [];
        if (gIdx + 1 < zhWordGroups.length) pairs.push([gIdx, gIdx + 1]);
        if (gIdx - 1 >= 0) pairs.push([gIdx - 1, gIdx]);
        for (const [a, b] of pairs) {
          const combo = zhWordGroups[a].word + zhWordGroups[b].word;
          const comboGloss = await translateQuick(combo, 'zh-CN', 'en');
          if (highlightMatchingEn(extractEnTokens(comboGloss), [a, b])) {
            zhWordGroups[a].cols.forEach(markHighlight);
            zhWordGroups[b].cols.forEach(markHighlight);
            return;
          }
        }

        // 4d. 反向兜底：檢查句中位置最接近的 3 個英文實詞，看哪一個翻回中文正好命中本詞組（解決意譯/同義詞如 事先 <-> prior）
        const nearbyEn = enWordEls
          .map((ws, wIdx) => ({
            wIdx,
            w: ws.dataset.word || '',
            dist: Math.abs((enWordEls.length > 1 ? wIdx / (enWordEls.length - 1) : 0) - myZhRatio)
          }))
          .filter(x => x.w.length >= 2 && !STOP_EN.has(x.w))
          .sort((a, b) => a.dist - b.dist)
          .slice(0, 3);

        for (const cand of nearbyEn) {
          const res = await resolveEnWord(cand.wIdx);
          if (res.zhIdxs.includes(gIdx)) {
            res.enIdxs.forEach(ei => markHighlight(enWordEls[ei]));
            res.zhIdxs.forEach(zi => zhWordGroups[zi] && zhWordGroups[zi].cols.forEach(markHighlight));
            return;
          }
        }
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
