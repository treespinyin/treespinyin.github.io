/**
 * Trees Pinyin 全站統一劃詞翻譯注音引擎 (js/selection-popover.js)
 * - 適用於 sounds/、mnemonics/、classics/、stories/ 等所有子頁面
 * - 逐句拆解、一句一句即時翻譯並標註 Trees Pinyin + 台灣國語女聲朗讀
 */
(function (global) {
  if (global.__tpSiteSelectionInit) return;
  global.__tpSiteSelectionInit = true;

  const HAS_ZH = /[\u4e00-\u9fa5]/;
  const transCache = new Map();
  let selectedText = '';
  let iconBtn = null;
  let popoverEl = null;
  let activeSeq = 0;

  function getBasePath() {
    const p = location.pathname || '';
    if (/\/(sounds|mnemonics|classics|stories)\//.test(p)) return '../';
    return '';
  }

  let funHubLoadPromise = null;
  function loadScriptOnce(src, attr) {
    return new Promise((resolve) => {
      const existing = document.querySelector(`script[${attr}]`);
      if (existing) { resolve(); return; }
      const sc = document.createElement('script');
      sc.src = src;
      sc.async = false;
      sc.setAttribute(attr, '1');
      sc.onload = () => resolve();
      sc.onerror = () => resolve();
      (document.head || document.documentElement).appendChild(sc);
    });
  }

  function ensureFunHubLoaded() {
    if (global.TreesFunHub && typeof global.TreesFunHub.showCharBar === 'function') {
      return Promise.resolve(true);
    }
    if (funHubLoadPromise) return funHubLoadPromise;
    const base = getBasePath();
    funHubLoadPromise = (async () => {
      if (!global.TreesTextUtils) {
        await loadScriptOnce(`${base}js/text-utils.js`, 'data-tp-auto-text-utils');
      }
      if (!global.TreesFunData) {
        await loadScriptOnce(`${base}js/fun-data.js`, 'data-tp-auto-fun-data');
      }
      if (!global.TreesFunHub) {
        await loadScriptOnce(`${base}js/fun-hub.js?v=20261210h`, 'data-tp-auto-fun-hub');
      }
      if (global.TreesFunHub && typeof global.TreesFunHub.init === 'function') {
        global.TreesFunHub.init();
      }
      return !!(global.TreesFunHub && typeof global.TreesFunHub.showCharBar === 'function');
    })();
    return funHubLoadPromise;
  }

  function ensureBilingualAlignLoaded() {
    if (global.TreesBilingualAlign) return;
    if (document.querySelector('script[data-tp-bilingual-align]')) return;
    const sc = document.createElement('script');
    sc.src = `${getBasePath()}js/bilingual-align.js?v=20261209c`;
    sc.async = true;
    sc.dataset.tpBilingualAlign = '1';
    (document.head || document.documentElement).appendChild(sc);
  }
  ensureBilingualAlignLoaded();

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function speakTw(text) {
    if (!text) return;
    if (global.TreesTextUtils && typeof global.TreesTextUtils.speakTaiwanFemale === 'function') {
      global.TreesTextUtils.speakTaiwanFemale(text);
      return;
    }
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const cleanTxt = String(text).trim();
    const isSingleChar = cleanTxt.length === 1 && /[\u4e00-\u9fa5]/.test(cleanTxt);
    const u = new SpeechSynthesisUtterance(isSingleChar ? `${cleanTxt}。` : cleanTxt);
    let v = null;
    if (global.TreesTextUtils && typeof global.TreesTextUtils.pickTaiwanFemaleVoice === 'function') {
      v = global.TreesTextUtils.pickTaiwanFemaleVoice();
    }
    if (!v) {
      const vs = window.speechSynthesis.getVoices() || [];
      const excludeRe = /\b(male|kangkang|yunxi|yunjian|yunyang|yunjhe|yun-jhe|zhiwei|danny|wanlung|eddy|reed|sandy|grandpa|grandma|flo|shelley|rocko)\b|男聲|男声/i;
      const isF = (x) => !excludeRe.test(`${x.name || ''} ${x.voiceURI || ''}`);
      v = vs.find(x => /mei[- ]?jia|hsiaochen|hsiaoyu|國語/i.test(x.name || '') && isF(x)) ||
          vs.find(x => /zh[-_]?tw|cmn[-_]?tw/i.test(x.lang || '') && isF(x)) ||
          vs.find(x => /^zh|cmn/i.test(x.lang || '') && isF(x)) || null;
    }
    u.lang = (v && v.lang) || 'zh-TW';
    if (v) u.voice = v;
    u.rate = isSingleChar ? 0.92 : 0.86;
    u.pitch = 1.04;
    window.speechSynthesis.speak(u);
  }

  function splitIntoSentences(raw) {
    const lines = String(raw || '').replace(/\r\n/g, '\n').split(/\n+/).map(s => s.trim()).filter(Boolean);
    const out = [];
    for (const line of lines) {
      const parts = line.match(/[^。！？.!?]+[。！？.!?]?/g) || [line];
      for (const part of parts) {
        const clean = part.trim();
        if (clean) out.push(clean);
      }
    }
    return out.slice(0, 12);
  }

  function buildAlignedCharRow(zh) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex; flex-wrap:wrap; align-items:flex-end; gap:6px 8px; margin-top:4px;';

    const spBtn = document.createElement('button');
    spBtn.type = 'button';
    spBtn.textContent = '🔊';
    spBtn.title = 'Speak sentence';
    spBtn.style.cssText = 'border:1px solid #c8e6c9; background:#eef7f0; color:#1b5e20; border-radius:8px; padding:3px 7px; font-size:13px; cursor:pointer; align-self:center; flex-shrink:0;';
    spBtn.addEventListener('click', () => speakTw(zh));
    wrap.appendChild(spBtn);

    const hasPP = !!(global.pinyinPro && typeof global.pinyinPro.pinyin === 'function');
    const comp = (typeof TreesCompiler !== 'undefined' ? TreesCompiler : global.TreesCompiler);
    const hasComp = !!(comp && typeof comp.compile === 'function');

    for (const ch of Array.from(String(zh || ''))) {
      const col = document.createElement('span');
      col.className = 'tp-char-col';
      col.style.cssText = 'display:inline-flex; flex-direction:column; align-items:center; line-height:1.25; padding:1px 2px;';
      if (HAS_ZH.test(ch)) {
        let numPy = '';
        let symPy = '';
        if (hasPP) {
          try { numPy = global.pinyinPro.pinyin(ch, { toneType: 'num' }) || ''; } catch (e) {}
          try { symPy = global.pinyinPro.pinyin(ch, { toneType: 'symbol' }) || ''; } catch (e) {}
        }
        if (!numPy && global.TreesDict && global.TreesDict[ch]) {
          numPy = String(global.TreesDict[ch]).split(/[,\s/]+/)[0] || '';
        }
        const tp = numPy && hasComp ? comp.compile(numPy) : (numPy || '');
        col.style.cursor = 'pointer';
        col.title = `Click to speak ${ch}`;
        col.innerHTML = `
          <span class="tp-cell-trees" style="font-size:13.5px; font-style:italic; font-weight:800; color:#1b5e20;">${esc(tp)}</span>
          <span class="tp-cell-py" style="font-size:11px; color:#64748b;">${esc(symPy || numPy)}</span>
          <span class="tp-cell-hz" style="font-size:20px; font-weight:700; color:#111;">${esc(ch)}</span>
        `;
        col.addEventListener('click', async () => {
          speakTw(ch);
          await ensureFunHubLoaded();
          if (global.TreesFunHub && typeof global.TreesFunHub.showCharBar === 'function') {
            global.TreesFunHub.showCharBar(ch, tp, symPy || numPy, zh);
          }
        });
      } else if (ch.trim()) {
        col.innerHTML = `<span style="font-size:19px; font-weight:700; color:#334155;">${esc(ch)}</span>`;
      } else {
        continue;
      }
      wrap.appendChild(col);
    }
    return wrap;
  }

  async function translateOne(text, sl, tl) {
    const key = `${sl}|${tl}|${text}`;
    if (transCache.has(key)) return transCache.get(key);
    const tryFetch = async (url, ms) => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), ms);
      try {
        const r = await fetch(url, { signal: ctrl.signal });
        clearTimeout(t);
        return r.ok ? await r.json() : null;
      } catch (e) {
        clearTimeout(t);
        return null;
      }
    };

    let res = '';
    const d1 = await tryFetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${encodeURIComponent(text)}`, 2800);
    if (Array.isArray(d1) && Array.isArray(d1[0])) {
      res = d1[0].map(x => (x && x[0]) ? x[0] : '').join('').trim();
    }
    if (!res || res === text) {
      const d2 = await tryFetch(`https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sl}&tl=${tl}&q=${encodeURIComponent(text)}`, 2800);
      if (Array.isArray(d2)) res = typeof d2[0] === 'string' ? d2[0] : (Array.isArray(d2[0]) ? d2[0][0] : '');
      else if (d2 && Array.isArray(d2.sentences)) res = d2.sentences.map(s => s.trans || '').join('');
      res = String(res || '').trim();
    }
    if (!res || res === text) {
      const pair = `${sl === 'zh-CN' ? 'zh-CN' : 'en'}|${tl === 'zh-CN' ? 'zh-CN' : 'en'}`;
      const d3 = await tryFetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pair)}`, 3000);
      const s3 = d3 && d3.responseData && d3.responseData.translatedText ? String(d3.responseData.translatedText).trim() : '';
      if (s3 && s3 !== text && !/MYMEMORY WARNING/i.test(s3)) res = s3;
    }
    if (res) transCache.set(key, res);
    return res;
  }

  function ensureUI() {
    if (iconBtn && popoverEl) return;
    const base = getBasePath();

    iconBtn = document.createElement('button');
    iconBtn.id = 'tpSiteSelIcon';
    iconBtn.type = 'button';
    iconBtn.className = 'no-print';
    iconBtn.title = 'Translate & Trees Pinyin';
    iconBtn.style.cssText = 'position:absolute;display:none;z-index:99990;width:34px;height:34px;border-radius:50%;border:2px solid #2e7d32;background:#fff;padding:3px;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,0.18);';
    iconBtn.innerHTML = `<img src="${base}icon.png" alt="Trees Pinyin" style="width:100%;height:100%;border-radius:50%;display:block;">`;
    iconBtn.addEventListener('mousedown', e => e.stopPropagation());
    iconBtn.addEventListener('click', openPopover);
    document.body.appendChild(iconBtn);

    popoverEl = document.createElement('div');
    popoverEl.id = 'tpSiteSelPopover';
    popoverEl.className = 'no-print';
    popoverEl.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);display:none;z-index:99995;width:min(92vw,480px);max-height:76vh;overflow-y:auto;background:#fff;border:2px solid #2e7d32;border-radius:16px;box-shadow:0 18px 48px rgba(0,0,0,0.22);padding:14px 16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1b241e;';
    popoverEl.addEventListener('mousedown', e => e.stopPropagation());
    document.body.appendChild(popoverEl);
  }

  async function openPopover(e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    if (!selectedText) return;
    ensureUI();
    ensureFunHubLoaded();
    iconBtn.style.display = 'none';
    const mySeq = ++activeSeq;
    const base = getBasePath();

    popoverEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid #e2e8f0;margin-bottom:10px;">
        <span style="display:inline-flex;align-items:center;gap:6px;font-weight:800;color:#1b5e20;font-size:15px;">
          <img src="${base}icon.png" alt="" style="width:20px;height:20px;border-radius:4px;"> Trees Pinyin
        </span>
        <div style="display:flex;gap:6px;">
          <button type="button" id="tpSelSpeakAll" style="border:1px solid #c8e6c9;background:#eef7f0;color:#1b5e20;border-radius:8px;padding:4px 10px;font-size:12px;font-weight:700;cursor:pointer;">🔊 Speak All</button>
          <button type="button" id="tpSelClose" style="border:none;background:#f1f5f9;color:#334155;border-radius:8px;padding:4px 10px;font-size:13px;font-weight:800;cursor:pointer;">✕</button>
        </div>
      </div>
      <div id="tpSelBody" style="display:flex;flex-direction:column;gap:10px;"></div>
    `;
    popoverEl.style.display = 'block';
    popoverEl.querySelector('#tpSelClose').addEventListener('click', () => { popoverEl.style.display = 'none'; activeSeq++; });

    const body = popoverEl.querySelector('#tpSelBody');
    const sentences = splitIntoSentences(selectedText);
    const zhCollected = [];

    popoverEl.querySelector('#tpSelSpeakAll').addEventListener('click', () => {
      const allZh = zhCollected.filter(Boolean).join('。');
      if (allZh) speakTw(allZh);
    });

    // 一句一句即時翻譯並渲染，絕不整段卡住
    for (let i = 0; i < sentences.length; i++) {
      if (mySeq !== activeSeq) return;
      const s = sentences[i];
      const row = document.createElement('div');
      row.className = 'sentence-block';
      row.style.cssText = 'background:#f8faf9;border:1px solid #d5e2d8;border-radius:10px;padding:10px 12px;';
      body.appendChild(row);

      if (HAS_ZH.test(s)) {
        zhCollected[i] = s;
        row.innerHTML = `<div class="tp-line-en tp-en-pending" style="font-size:13px;color:#64748b;margin-bottom:4px;" data-en-slot>⏳ Translating...</div>`;
        row.appendChild(buildAlignedCharRow(s));
        const en = await translateOne(s, 'zh-CN', 'en');
        if (mySeq !== activeSeq) return;
        const enSlot = row.querySelector('[data-en-slot]');
        if (enSlot) {
          enSlot.classList.remove('tp-en-pending');
          enSlot.style.color = '#0f172a';
          enSlot.style.fontWeight = '700';
          enSlot.textContent = en || '';
        }
        if (global.TreesBilingualAlign && typeof global.TreesBilingualAlign.enhanceSentenceBlock === 'function') {
          global.TreesBilingualAlign.enhanceSentenceBlock(row);
        }
      } else {
        row.innerHTML = `<div class="tp-line-en tp-en-pending" style="font-size:13.5px;font-weight:700;color:#0f172a;">${esc(s)}</div><div style="font-size:12.5px;color:#64748b;margin-top:4px;">⏳ Translating...</div>`;
        const zh = await translateOne(s, 'en', 'zh-CN');
        if (mySeq !== activeSeq) return;
        const finalZh = zh || s;
        zhCollected[i] = finalZh;
        row.innerHTML = `<div class="tp-line-en" style="font-size:13.5px;font-weight:700;color:#0f172a;margin-bottom:4px;">${esc(s)}</div>`;
        row.appendChild(buildAlignedCharRow(finalZh));
        if (global.TreesBilingualAlign && typeof global.TreesBilingualAlign.enhanceSentenceBlock === 'function') {
          global.TreesBilingualAlign.enhanceSentenceBlock(row);
        }
      }
    }
  }

  document.addEventListener('mouseup', (e) => {
    if (iconBtn && iconBtn.contains(e.target)) return;
    if (popoverEl && popoverEl.contains(e.target)) return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;
    setTimeout(() => {
      const sel = window.getSelection();
      const txt = (sel ? sel.toString() : '').trim();
      if (txt && txt.length >= 1 && txt.length <= 600) {
        ensureUI();
        selectedText = txt;
        let rect = { left: e.clientX || 100, top: e.clientY || 100, width: 20 };
        try { if (sel.rangeCount > 0) rect = sel.getRangeAt(0).getBoundingClientRect(); } catch (err) {}
        iconBtn.style.left = Math.max(10, Math.min(window.innerWidth - 46, rect.left + window.scrollX + rect.width / 2 - 17)) + 'px';
        iconBtn.style.top = Math.max(10, rect.top + window.scrollY - 40) + 'px';
        iconBtn.style.display = 'block';
      } else if (iconBtn) {
        iconBtn.style.display = 'none';
      }
    }, 25);
  });

  document.addEventListener('mousedown', (e) => {
    if (iconBtn && !iconBtn.contains(e.target)) iconBtn.style.display = 'none';
    if (popoverEl && popoverEl.style.display !== 'none' && !popoverEl.contains(e.target)) {
      popoverEl.style.display = 'none';
      activeSeq++;
    }
  });
})(typeof window !== 'undefined' ? window : self);
