(() => {
  'use strict';

  const CATALOG_URL = '../data/dialogues/catalog.json';
  const LEXICON_URL = '../data/mnemonics.json';
  const TONE_CHAINS_URL = '../data/tone_chains.json';
  const HAS_ZH = /[\u4e00-\u9fff]/;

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
    // Lexicon & tone chains (lazy loaded)
    lexiconMap: null, // hanzi (simp & trad) -> entry
    enLexiconMap: null, // normalized english word -> entry[]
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
  const elWmChars = $('wmChars');
  const elWmChips = $('wmChips');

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

  // Compile Chinese token -> { tp, py, tones }
  function compileZhToken(zhText) {
    const clean = String(zhText || '').trim();
    if (!clean || !HAS_ZH.test(clean)) return { tp: '', py: '', tones: '' };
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
    const w = String(rawWord || '').toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '');
    if (!w) return [];
    const cands = [w];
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

  function renderClickableEnglish(enText, lineIdx) {
    const str = String(enText || '');
    // Split keeping alphabetic words (including apostrophes like I'm, don't) separate from punctuation/spaces
    const parts = str.split(/([A-Za-z]+(?:'[A-Za-z]+)?)/g);
    return parts.map((p) => {
      if (!p) return '';
      if (/^[A-Za-z]+(?:'[A-Za-z]+)?$/.test(p)) {
        return `<button class="en-word-btn" type="button" data-en-word="${escHtml(p)}" data-line-idx="${lineIdx}" title="Click for Mandarin & memory trick">${escHtml(p)}</button>`;
      }
      return escHtml(p);
    }).join('');
  }

  // Lazy-load 6,734-word lexicon for instant tap-to-learn Chinese & English word cards
  async function ensureLexicon() {
    if (state.lexiconMap && state.enLexiconMap) return state.lexiconMap;
    if (state.lexiconPromise) return state.lexiconPromise;
    state.lexiconPromise = fetch(LEXICON_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const map = new Map();
        const enMap = new Map();
        const addEnKey = (k, it) => {
          const clean = k.toLowerCase().replace(/\([^)]*\)/g, '').replace(/^(to|a|an|the)\s+/i, '').replace(/[^a-z\s-]/g, '').replace(/\s+/g, ' ').trim();
          if (!clean || clean.split(' ').length > 2) return;
          if (!enMap.has(clean)) enMap.set(clean, []);
          const arr = enMap.get(clean);
          if (arr.length < 6 && !arr.some((x) => x.hanzi === it.hanzi)) arr.push(it);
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
    elChatBody.querySelectorAll('.msg-row.active-speaking').forEach((row) => {
      row.classList.remove('active-speaking');
    });
    updatePlayAllButton();
  }

  function updatePlayAllButton() {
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

  function speakShortWord(zhText) {
    if (!zhText) return;
    stopPlayback();
    const spoken = toTrad(zhText);
    const rate = state.speed === 0.75 ? 0.68 : 0.88;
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

  async function playFullDialogue() {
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
  function renderWordModalContent(clean, hit, lex, sensesList, activeIdx) {
    const compiled = compileZhToken(clean);
    const displayZh = convertDisplayScript(clean);
    const en = hit ? (hit.english || hit.meaning || displayZh) : displayZh;
    const tp = (hit && (hit.trees_pinyin || hit.trees)) || compiled.tp;
    const py = (hit && hit.pinyin) || compiled.py;
    const tones = (hit && hit.tones) || compiled.tones;
    const trickRaw = hit
      ? (typeof hit.easy === 'string' ? hit.easy : ((hit.easy && hit.easy.html) || (hit.strict && hit.strict.html) || ''))
      : '';

    state.modalEntry = { zh: clean, displayZh, en, tp, py, tones };
    state.modalSenses = Array.isArray(sensesList) ? sensesList : [];

    elWmEn.textContent = en;
    elWmTp.textContent = tp;
    elWmMeta.textContent = `(${displayZh} / ${py})`;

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

    if (trickRaw) {
      elWmTrick.innerHTML = formatMnemonicHtml(trickRaw);
    } else {
      elWmTrick.innerHTML = `<span style="color:#5b6d61;font-size:14.5px;">Pronounce each syllable using <strong>Trees Pinyin™</strong> above, or tap any individual character below to view its memory trick.</span>`;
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
        chips.push(`<button class="char-chip" type="button" data-ch="${escHtml(ch)}"><strong>${escHtml(convertDisplayScript(ch))}</strong> ${escHtml(cTp)}${cEn ? ` · ${escHtml(cEn)}` : ''}</button>`);
      }
      elWmChips.innerHTML = chips.join('');
      elWmChars.style.display = 'block';
    } else {
      elWmChars.style.display = 'none';
    }

    if (elWmEtymology) {
      elWmEtymology.style.display = 'none';
      elWmEtymology.innerHTML = '';
      if (window.TreesEtymology && typeof window.TreesEtymology.renderAdultPanel === 'function') {
        window.TreesEtymology.renderAdultPanel(elWmEtymology, clean, {
          displayCharFn: convertDisplayScript,
          onSelectChar: (ch) => openWordModal(ch)
        });
      }
    }

    elWordModal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  async function openWordModal(rawWord) {
    const clean = String(rawWord || '').replace(/[^\u4e00-\u9fff]/g, '');
    if (!clean) return;
    speakShortWord(clean);
    const lex = await ensureLexicon();
    const hit = lex.get(clean) || lex.get(toSimp(clean)) || lex.get(toTrad(clean)) || null;
    renderWordModalContent(clean, hit, lex, [], 0);
  }

  async function openEnglishWordModal(rawEnWord, lineZhContext) {
    const word = String(rawEnWord || '').trim();
    if (!word) return;
    const lex = await ensureLexicon();
    const enMap = state.enLexiconMap || new Map();
    const cands = getEnglishCandidates(word);

    const found = [];
    const seenHz = new Set();
    for (const c of cands) {
      const hits = enMap.get(c) || [];
      for (const it of hits) {
        if (!seenHz.has(it.hanzi)) {
          seenHz.add(it.hanzi);
          found.push(it);
        }
      }
    }

    // Prioritize matches whose Chinese appears in the current dialogue sentence!
    const ctxSimp = toSimp(lineZhContext || '');
    found.sort((a, b) => {
      const aIn = ctxSimp && ctxSimp.includes(toSimp(a.hanzi)) ? 0 : 1;
      const bIn = ctxSimp && ctxSimp.includes(toSimp(b.hanzi)) ? 0 : 1;
      if (aIn !== bIn) return aIn - bIn;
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
    if (elWmEtymology) { elWmEtymology.style.display = 'none'; elWmEtymology.innerHTML = ''; }
    elWmToneStory.classList.remove('open');
    elWmTrick.innerHTML = `<span style="color:#5b6d61;font-size:14.5px;">No standalone dictionary card for "<strong>${escHtml(word)}</strong>". Tap any Chinese word in the bubble below to hear it &amp; see its memory trick!</span>`;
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
        return `
          <button class="scene-item${isActive ? ' active' : ''}" type="button" data-book-id="${escHtml(book.id)}" data-dlg-id="${escHtml(d.id)}">
            <span class="scene-cat">${escHtml(d.category || d.level || '')}</span>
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

  // Render Dialogue Chat Bubbles
  function renderActiveDialogue() {
    const dlg = state.activeDialogue;
    if (!dlg) return;

    const bookMeta = (state.catalog.books || []).find((b) => b.id === state.activeBookId);
    const badges = [];
    if (bookMeta) badges.push(`<span class="pill-tag">📖 ${escHtml(bookMeta.titleEn)}</span>`);
    if (dlg.category) badges.push(`<span class="pill-tag">${escHtml(dlg.category)}</span>`);
    if (dlg.level) badges.push(`<span class="pill-tag">${escHtml(dlg.level)}</span>`);
    elBadges.innerHTML = badges.join('');

    elTitleEn.textContent = dlg.titleEn || '';
    elTitleZh.textContent = convertDisplayScript(dlg.titleZh || '');
    elScenario.textContent = dlg.scenarioEn || '';
    elMobileMenuLabel.textContent = `☰ ${dlg.titleEn} (${convertDisplayScript(dlg.titleZh || '')})`;

    const lines = Array.isArray(dlg.lines) ? dlg.lines : [];
    const rowsHtml = lines.map((line, idx) => {
      const sp = String(line.speaker || 'A').toUpperCase() === 'B' ? 'B' : 'A';
      const displayName = line.name ? `${sp} · ${line.name}` : `Speaker ${sp}`;
      const tokens = (Array.isArray(line.words) && line.words.length > 0)
        ? line.words
        : segmentChineseLine(line.zh || '');

      const tokensHtml = tokens.map((tok) => {
        const clean = String(tok || '');
        if (!clean) return '';
        if (!HAS_ZH.test(clean)) {
          return `<span class="word-token punct"><span class="tok-hz">${escHtml(clean)}</span></span>`;
        }
        const comp = compileZhToken(clean);
        const dispZh = convertDisplayScript(clean);
        return `
          <button class="word-token" type="button" data-word="${escHtml(clean)}" title="Tap for audio & memory trick">
            <span class="tok-tp">${escHtml(comp.tp)}</span>
            <span class="tok-py">${escHtml(comp.py)}</span>
            <span class="tok-hz">${escHtml(dispZh)}</span>
          </button>`;
      }).join('');

      return `
        <div class="msg-row speaker-${sp}" data-line-idx="${idx}">
          <div class="avatar" aria-hidden="true">${sp}</div>
          <div class="msg-content">
            <div class="speaker-label">${escHtml(displayName)}</div>
            <div class="bubble-wrap">
              <div class="bubble">
                <div class="bubble-en">${renderClickableEnglish(line.en || '', idx)}</div>
                <div class="ruby-line">${tokensHtml}</div>
              </div>
              <button class="line-play-btn" type="button" data-play-idx="${idx}" title="Play this line">🔊</button>
            </div>
          </div>
        </div>`;
    }).join('');

    elChatBody.innerHTML = `<div class="chat-tip">💡 Tap any English or Chinese word for Taiwan Mandarin audio &amp; Trees Pinyin™ memory trick</div>${rowsHtml}`;
    syncVisibilityClasses();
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

  elChatBody.addEventListener('click', (ev) => {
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
      openEnglishWordModal(enBtn.dataset.enWord, line ? line.zh : '');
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
    if (state.modalEntry) speakShortWord(state.modalEntry.zh);
  });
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
