/**
 * Trees Pinyin 全站中英雙向詞組聯動高亮與發聲引擎 (js/bilingual-align.js)
 * - 點擊英文單詞：根據本句真實分詞，高亮並朗讀對應的完整中文詞組（支援相鄰兩詞片語如 every day / milk tea）
 * - 點擊中文單字：朗讀單字，同時高亮所屬整個中文詞組 + 上方對應英文單詞
 * - 自動透過 MutationObserver 掛載到首頁 (#sentencesContainer)、Classics 與 Challenges (#tpChLines)
 */
(function (global) {
  if (global.TreesBilingualAlign) return;

  const HAS_ZH = /[\u4e00-\u9fa5]/;
  const STOP_EN = new Set(['the','a','an','to','of','in','on','at','is','are','was','were','be','and','or','it','for','with','by','as','that','this']);
  const alignCache = new Map();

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
      ['say', 'said', 'speak', 'spoke', 'talk']
    ];
    for (const g of groups) {
      if (g.includes(a) && g.includes(b)) return true;
    }
    return false;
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
    }
  }

  function clearHighlights(block) {
    block.querySelectorAll('.tp-align-hl').forEach(el => {
      el.classList.remove('tp-align-hl');
      el.style.background = '';
      el.style.borderRadius = '';
    });
  }

  function markHighlight(el) {
    if (!el) return;
    el.classList.add('tp-align-hl');
    el.style.background = '#fef08a';
    el.style.borderRadius = '5px';
  }

  function enhanceSentenceBlock(block) {
    if (!block || block.dataset.tpAlignBound === '1') return;
    const enDiv = block.querySelector('.tp-line-en');
    const cols = Array.from(block.querySelectorAll('.tp-char-col'));
    if (!enDiv || !cols.length) return;
    const rawEnText = (enDiv.textContent || '').trim();
    if (!rawEnText || enDiv.classList.contains('tp-en-pending') || rawEnText === '…') return;

    block.dataset.tpAlignBound = '1';

    // 1. 提取本句真實漢字並分詞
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

    // 2. 將英文行拆成可點擊單詞（保留原有結構若是純文字）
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
            sp.title = 'Click to highlight & speak matching Chinese';
            enWordEls.push(sp);
            frag.appendChild(sp);
          } else {
            frag.appendChild(document.createTextNode(tok));
          }
        });
        tn.parentNode.replaceChild(frag, tn);
      });
    });

    enWordEls.forEach((sp, wIdx) => {
      sp.addEventListener('click', async (e) => {
        e.stopPropagation();
        clearHighlights(block);
        markHighlight(sp);
        const clickedW = sp.dataset.word || '';
        const prevW = wIdx > 0 ? (enWordEls[wIdx - 1].dataset.word || '') : '';
        const nextW = wIdx + 1 < enWordEls.length ? (enWordEls[wIdx + 1].dataset.word || '') : '';
        await ensureGlosses();

        let bestGroup = null;
        let bestScore = 0;
        zhWordGroups.forEach(g => {
          const toks = g.glossTokens || [];
          let sc = 0;
          for (const gw of toks) {
            if (gw === clickedW) sc += 4;
            else if (enWordsMatch(clickedW, gw)) sc += 3;
            if (prevW && enWordsMatch(prevW, gw)) sc += 1;
            if (nextW && enWordsMatch(nextW, gw)) sc += 1;
          }
          if (sc > bestScore) { bestScore = sc; bestGroup = g; }
        });

        if (!bestGroup) {
          const queries = [clickedW];
          if (nextW) queries.unshift(`${clickedW} ${nextW}`);
          if (prevW) queries.unshift(`${prevW} ${clickedW}`);
          for (const q of queries) {
            const zhRes = (await translateQuick(q, 'en', 'zh-CN')).replace(/[^\u4e00-\u9fa5]/g, '');
            if (!zhRes) continue;
            const zSet = new Set(Array.from(zhRes));
            if (global.TreesTextUtils && typeof global.TreesTextUtils.toSimplified === 'function') {
              Array.from(global.TreesTextUtils.toSimplified(zhRes)).forEach(c => zSet.add(c));
            }
            let maxOverlap = 0;
            zhWordGroups.forEach(g => {
              const gSimp = (global.TreesTextUtils && typeof global.TreesTextUtils.toSimplified === 'function')
                ? global.TreesTextUtils.toSimplified(g.word) : g.word;
              const overlap = Array.from(g.word).filter(c => zSet.has(c)).length + Array.from(gSimp).filter(c => zSet.has(c)).length;
              if (overlap > maxOverlap) { maxOverlap = overlap; bestGroup = g; }
            });
            if (bestGroup) break;
          }
        }

        if (bestGroup) {
          bestGroup.cols.forEach(markHighlight);
          const gToks = bestGroup.glossTokens || [];
          enWordEls.forEach(ws => {
            if (gToks.some(gw => enWordsMatch(ws.dataset.word || '', gw))) markHighlight(ws);
          });
          speakZhClean(bestGroup.word);
        }
      });
    });

    // 3. 點擊中文單字：原有事件照常朗讀單字，這裡同步高亮整個所屬中文詞組 + 對應英文單詞
    zhColPairs.forEach(({ col }) => {
      col.addEventListener('click', async () => {
        clearHighlights(block);
        const gIdx = parseInt(col.dataset.tpWordGroupIdx || '-1', 10);
        const group = (gIdx >= 0 && zhWordGroups[gIdx]) ? zhWordGroups[gIdx] : null;
        if (group) group.cols.forEach(markHighlight);
        else markHighlight(col);
        await ensureGlosses();
        const gToks = (group && group.glossTokens) ? group.glossTokens : [];
        if (!gToks.length) return;
        enWordEls.forEach(ws => {
          if (gToks.some(gw => enWordsMatch(ws.dataset.word || '', gw))) markHighlight(ws);
        });
      });
    });
  }

  function scanAll() {
    document.querySelectorAll('.sentence-block').forEach(enhanceSentenceBlock);
  }

  function startObserver() {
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
