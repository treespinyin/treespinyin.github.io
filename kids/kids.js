(() => {
  'use strict';

  const CATALOG_URL = './data/catalog.json';
  const LEXICON_URL = '../data/mnemonics.json';
  const TONE_CHAINS_URL = '../data/tone_chains.json';
  const HAS_ZH = /[\u4e00-\u9fff]/;

  const state = {
    catalog: null,
    topicCache: new Map(), // topicId -> topicJson
    activeTopicId: null,
    activeTopic: null,
    cards: [],
    showTp: true,
    showPy: true,
    showEn: true,
    scriptMode: 'simp', // 'simp' | 'trad'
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
    cachedUsVoice: null
  };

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
  const elToggleScriptBtn = $('toggleScriptBtn');
  const elQuizBanner = $('quizBanner');
  const elQuizReplayBtn = $('quizReplayBtn');
  const elQuizPrompt = $('quizPrompt');
  const elStarCounter = $('starCounter');
  const elQuizSkipBtn = $('quizSkipBtn');
  const elCardsGrid = $('cardsGrid');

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
  const elDockMoreBtn = $('dockMoreBtn');
  const elDockCloseBtn = $('dockCloseBtn');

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

  function compileZh(zhText) {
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
      setTimeout(() => {
        cardEl.classList.remove('correct');
        if (state.quizMode) pickNextQuizCard();
      }, 1150);
    } else {
      cardEl.classList.remove('shaking');
      void cardEl.offsetWidth;
      cardEl.classList.add('shaking');
      playToneSfx(false);
      elQuizPrompt.textContent = 'Oops, try again! Tap 🔊 Listen Again for a hint.';
      setTimeout(() => cardEl.classList.remove('shaking'), 450);
    }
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
      const imgUrl = resolveCardImageUrl(card);
      const dispZh = displayZh(card.zh);
      return `
        <article class="kid-card" data-card-id="${escHtml(card.id)}">
          <button class="trick-btn" type="button" data-trick-id="${escHtml(card.id)}" title="Memory Trick">💡</button>
          <div class="card-visual" data-speak-zh="${escHtml(card.id)}">
            <span class="card-emoji" aria-hidden="true">${escHtml(card.emoji || '🌟')}</span>
            <img class="card-img" src="${escHtml(imgUrl)}" alt="${escHtml(card.en)}" loading="lazy"
                 onload="this.classList.add('loaded')" onerror="this.remove()" />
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
    elToggleScriptBtn.textContent = state.scriptMode === 'trad' ? '繁體 (TW)' : '简体 (CN)';
    elToggleScriptBtn.classList.toggle('on', state.scriptMode === 'trad');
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

    state.activeTopicId = topicId;
    state.activeTopic = topicData;
    state.cards = Array.isArray(topicData.cards) ? topicData.cards : [];

    elTopicBadge.textContent = `· ${meta.icon || ''} ${meta.titleEn} (${displayZh(meta.titleZh || '')})`;
    if (meta.subtitleEn) elTopicSubtitle.textContent = meta.subtitleEn;

    renderTopicBar();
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
  elToggleScriptBtn.addEventListener('click', () => {
    state.scriptMode = state.scriptMode === 'simp' ? 'trad' : 'simp';
    syncVisibilityClasses();
    renderTopicBar();
    renderCards();
    if (state.activeTopic) {
      const meta = (state.catalog.topics || []).find((t) => t.id === state.activeTopicId);
      if (meta) elTopicBadge.textContent = `· ${meta.icon || ''} ${meta.titleEn} (${displayZh(meta.titleZh || '')})`;
    }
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
    const trickBtn = ev.target.closest('.trick-btn');
    if (trickBtn) {
      openMemoryModal(card.zh, card.en);
      return;
    }

    const enBtn = ev.target.closest('[data-speak-en]');
    if (enBtn) {
      triggerBounce(cardEl);
      speakEnglishCard(card);
      showTrickDock(card);
      return;
    }

    // Picture or Mandarin 3 layers -> bounce + Taiwan Female Mandarin + live Memory Trick bar
    triggerBounce(cardEl);
    speakChineseCard(card);
    showTrickDock(card);
  });

  // Bottom Memory Trick Dock events
  elDockSpeakBtn.addEventListener('click', () => {
    if (state.dockCard) speakChineseCard(state.dockCard);
  });
  elDockMoreBtn.addEventListener('click', () => {
    if (state.dockCard) openMemoryModal(state.dockCard.zh, state.dockCard.en);
  });
  elDockToneBtn.addEventListener('click', () => {
    if (state.dockCard) {
      openMemoryModal(state.dockCard.zh, state.dockCard.en).then(() => toggleToneStory());
    }
  });
  elDockCloseBtn.addEventListener('click', hideTrickDock);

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
    if (ev.key === 'Escape' && elWordModal.classList.contains('open')) closeMemoryModal();
  });

  // Sync with global topbar language/script selector (English / 简体中文 / 繁體中文)
  window.addEventListener('tp-lang-change', (ev) => {
    const lang = ev && ev.detail && ev.detail.lang;
    const nextScript = lang === 'zh-TW' ? 'trad' : 'simp';
    if (state.scriptMode !== nextScript) {
      state.scriptMode = nextScript;
      syncVisibilityClasses();
      if (state.catalog) renderTopicBar();
      if (state.cards.length) renderCards();
      if (state.dockCard) showTrickDock(state.dockCard);
      if (state.activeTopic && state.catalog) {
        const meta = (state.catalog.topics || []).find((t) => t.id === state.activeTopicId);
        if (meta) elTopicBadge.textContent = `· ${meta.icon || ''} ${meta.titleEn} (${displayZh(meta.titleZh || '')})`;
      }
    }
  });

  // Boot
  async function init() {
    if (window.TreesSiteNav && window.TreesSiteNav.getLang() === 'zh-TW') {
      state.scriptMode = 'trad';
    }
    try {
      const r = await fetch(CATALOG_URL, { cache: 'no-store' });
      if (!r.ok) throw new Error('Catalog load failed');
      state.catalog = await r.json();

      // Pre-load 6,734-word lexicon in background so 💡 clicks are instant
      setTimeout(() => { ensureLexicon(); }, 250);

      const firstTopic = (state.catalog.topics || [])[0];
      if (firstTopic) await selectTopic(firstTopic.id);
    } catch (err) {
      elCardsGrid.innerHTML = '<p style="grid-column:1/-1;text-align:center;color:#b91c1c;padding:30px 0;">Unable to load Kids Picture Cards.</p>';
      console.error(err);
    }
  }

  init();
})();
