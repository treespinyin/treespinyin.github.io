(() => {
  'use strict';

  const API_BASE = 'https://api.treespinyin.com';
  const DATA_BASE = '../data/mnemonics_az';
  const TONE_CHAINS_URL = '../data/tone_chains.json';
  const PAGE_SIZE = 48;
  const VOTES_KEY = 'tp_dict_votes_v1';

  const state = {
    manifest: null,
    activeLetter: 'A',
    filter: 'all', // 'all' | '1' | '2' | '3+' | 'tw'
    query: '',
    page: 1,
    chunkCache: new Map(), // letter -> entry[]
    allLoaded: false,
    allLoadPromise: null,
    allEntries: [],
    byId: new Map(),
    singleCharMap: new Map(), // 1-char hanzi -> entry
    toneChains: null,
    currentEntry: null,
    currentEdition: 'easy',
    scriptMode: 'trad', // default Traditional; 'simp' when topbar selects 简体中文
    votes: loadVotes()
  };

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const elTotalBadge = $('totalBadge');
  const elFooterMeta = $('footerMeta');
  const elSearch = $('searchInput');
  const elClearSearch = $('clearSearchBtn');
  const elFilterPills = $('filterPills');
  const elAzBar = $('azBar');
  const elStatus = $('statusText');
  const elGrid = $('wordGrid');
  const elPrevTop = $('prevBtnTop');
  const elNextTop = $('nextBtnTop');
  const elPageInfoTop = $('pageInfoTop');
  const elPrevBottom = $('prevBtnBottom');
  const elNextBottom = $('nextBtnBottom');
  const elPageInfoBottom = $('pageInfoBottom');

  // Detail modal refs
  const elDetailModal = $('detailModal');
  const elCloseDetail = $('closeDetailBtn');
  const elDetailSpeak = $('detailSpeakBtn');
  const elDetailEn = $('detailEn');
  const elDetailTp = $('detailTp');
  const elDetailMeta = $('detailMeta');
  const elDetailToneBtn = $('detailToneBtn');
  const elEditionTabs = $('editionTabs');
  const elDetailTrick = $('detailTrick');
  const elDetailHints = $('detailHints');
  const elToneStoryBox = $('toneStoryBox');
  const elCharBreakdown = $('charBreakdown');
  const elCharChips = $('charChips');
  const elRateUp = $('rateUpBtn');
  const elRateDown = $('rateDownBtn');
  const elToggleSubmit = $('toggleSubmitBtn');
  const elDetailPermalink = $('detailPermalink');
  const elSubmitForm = $('submitTrickForm');
  const elUserTrickInput = $('userTrickInput');
  const elUserAuthorInput = $('userAuthorInput');
  const elSubmitTrickBtn = $('submitTrickBtn');
  const elCancelSubmitBtn = $('cancelSubmitBtn');
  const elSubmitStatus = $('submitStatus');

  // Guide modal refs
  const elGuideModal = $('guideModal');
  const elOpenGuide = $('openGuideBtn');
  const elCloseGuide = $('closeGuideBtn');

  function loadVotes() {
    try {
      return JSON.parse(localStorage.getItem(VOTES_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  function saveVotes() {
    try {
      localStorage.setItem(VOTES_KEY, JSON.stringify(state.votes));
    } catch {}
  }

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function stripDiacritics(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ü/gi, 'u')
      .toLowerCase();
  }

  function countHanzi(str) {
    const m = String(str || '').match(/[\u4e00-\u9fff]/g);
    return m ? m.length : 0;
  }

  // Format mnemonic HTML so (O-lips) and silent (...) parentheses render identically to book & extension
  function formatMnemonicHtml(rawHtml) {
    if (!rawHtml) return '';
    let html = String(rawHtml);
    // Avoid double-wrapping if already processed
    if (html.includes('tp-silent') || html.includes('tp-olips')) return html;

    // Split by HTML tags so we only transform text nodes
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

  function buildPhonicsHints(tp, tones) {
    const hints = [];
    const s = String(tp || '');
    if (/\(r\)/.test(s)) hints.push('<b>(r)</b>: curl tongue tip back slightly');
    if (/\(y\)/.test(s)) hints.push('<b>(y)</b>: smile slightly, tongue front-high');
    if (/ee\(oo\)/i.test(s)) hints.push('<b>ee(oo)</b>: say "ee" + round lips (French <em>salut</em>)');
    if (/\ber\b|er-|er\d/i.test(s)) hints.push('<b>er</b>: soft non-rhotic vowel (British <em>her</em>)');

    const firstTone = String(tones || '').split(',')[0].trim();
    if (firstTone === '*') hints.push('→ Tone 1 (*): high & flat ("Ohhh…")');
    else if (firstTone === '10') hints.push('↗ Tone 2 (10): rising ("Will it do?")');
    else if (firstTone === '5') hints.push('↘↗ Tone 3 (5): low dip ("Do you like reading?")');
    else if (firstTone === '4') hints.push('↘ Tone 4 (4): sharp drop ("Yes, I do!")');

    return hints.length ? `🗣️ ${hints.join(' · ')}` : '';
  }

  function speakMandarin(text) {
    if (!text) return;
    if (window.TreesTextUtils && typeof window.TreesTextUtils.speakTaiwanFemale === 'function') {
      window.TreesTextUtils.speakTaiwanFemale(text);
      return;
    }
    if (!('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      if (synth.paused) synth.resume();
      const clean = String(text).trim();
      const isSingle = clean.length === 1 && /[\u4e00-\u9fff]/.test(clean);
      const u = new SpeechSynthesisUtterance(isSingle ? `${clean}。` : clean);
      const voices = synth.getVoices() || [];
      const excludeRe = /\b(male|kangkang|yunxi|yunjian|yunyang|yunjhe|yun-jhe|zhiwei|danny|wanlung|eddy|reed|sandy|grandpa|grandma|flo|shelley|rocko|albert|fred|ralph|junior)\b|男聲|男声/i;
      const isFemale = (v) => !excludeRe.test(`${v.name || ''} ${v.voiceURI || ''}`);
      const tw = voices.find((v) => /mei[- ]?jia|hsiaochen|hsiaoyu|google 國語/i.test(v.name || '') && isFemale(v))
        || voices.find((v) => /zh[-_]?tw|cmn[-_]?tw/i.test(v.lang || '') && isFemale(v))
        || voices.find((v) => /zh[-_]?(cn|hans)|cmn/i.test(v.lang || '') && isFemale(v));
      if (tw) {
        u.voice = tw;
        u.lang = tw.lang || 'zh-TW';
      } else {
        u.lang = 'zh-TW';
      }
      u.rate = isSingle ? 0.92 : 0.86;
      u.pitch = 1.04;
      synth.speak(u);
    } catch {}
  }

  // Pre-warm voices on page load so first click always speaks in Taiwan female voice
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', () => {
          window.speechSynthesis.getVoices();
        });
      }
    } catch {}
  }

  function indexEntries(entries) {
    for (const e of entries) {
      if (e.id && !state.byId.has(e.id)) state.byId.set(e.id, e);
      if (countHanzi(e.zh) === 1 && !state.singleCharMap.has(e.zh)) {
        state.singleCharMap.set(e.zh, e);
      }
      if (!e._search) {
        e._search = [
          e.en || '',
          e.zh || '',
          e.zh_trad || '',
          stripDiacritics(e.py || ''),
          (e.py || '').toLowerCase(),
          (e.tp || '').toLowerCase()
        ].join(' | ').toLowerCase();
      }
    }
  }

  async function loadLetterChunk(letter) {
    const L = letter.toUpperCase();
    if (state.chunkCache.has(L)) return state.chunkCache.get(L);
    const res = await fetch(`${DATA_BASE}/${L.toLowerCase()}.json`);
    if (!res.ok) throw new Error(`Failed to load ${L}.json`);
    const data = await res.json();
    indexEntries(data);
    state.chunkCache.set(L, data);
    return data;
  }

  async function ensureAllChunksLoaded() {
    if (state.allLoaded) return state.allEntries;
    if (state.allLoadPromise) return state.allLoadPromise;

    const letters = Object.keys((state.manifest && state.manifest.letters) || {});
    state.allLoadPromise = Promise.all(
      letters.map((L) => loadLetterChunk(L).catch(() => []))
    ).then((arrays) => {
      const flat = [];
      for (const arr of arrays) {
        for (const item of arr) flat.push(item);
      }
      state.allEntries = flat;
      state.allLoaded = true;
      return flat;
    });
    return state.allLoadPromise;
  }

  async function ensureToneChains() {
    if (state.toneChains) return state.toneChains;
    try {
      const res = await fetch(TONE_CHAINS_URL);
      if (res.ok) state.toneChains = await res.json();
    } catch {}
    return state.toneChains || {};
  }

  function renderAzBar() {
    const letters = Object.keys((state.manifest && state.manifest.letters) || {});
    elAzBar.innerHTML = letters.map((L) => {
      const count = state.manifest.letters[L] || 0;
      const isActive = !state.query && state.filter !== 'tw' && state.activeLetter === L;
      const cls = `az-btn${isActive ? ' active' : ''}${count === 0 ? ' empty' : ''}`;
      return `<button class="${cls}" data-letter="${L}" type="button" title="${L}: ${count} words"${count === 0 ? ' disabled' : ''}>${L}</button>`;
    }).join('');
  }

  function applyLengthFilter(list) {
    if (state.filter === 'all') return list;
    if (state.filter === '1') return list.filter((e) => countHanzi(e.zh) === 1);
    if (state.filter === '2') return list.filter((e) => countHanzi(e.zh) === 2);
    if (state.filter === '3+') return list.filter((e) => countHanzi(e.zh) >= 3);
    if (state.filter === 'tw') return list.filter((e) => Boolean(e.zh_trad));
    return list;
  }

  function getFilteredEntries() {
    const q = stripDiacritics(state.query.trim());
    let source;
    if (q || state.filter === 'tw') {
      source = state.allLoaded
        ? state.allEntries
        : Array.from(state.chunkCache.values()).flat();
    } else {
      source = state.chunkCache.get(state.activeLetter) || [];
    }

    let list = applyLengthFilter(source);
    if (q) {
      const terms = q.split(/\s+/).filter(Boolean);
      list = list.filter((e) => terms.every((t) => e._search.includes(t)));
      // Rank exact English / Hanzi prefix matches first
      list.sort((a, b) => {
        const aEn = (a.en || '').toLowerCase();
        const bEn = (b.en || '').toLowerCase();
        const aExact = aEn === q || a.zh === state.query.trim() ? 0 : aEn.startsWith(q) ? 1 : 2;
        const bExact = bEn === q || b.zh === state.query.trim() ? 0 : bEn.startsWith(q) ? 1 : 2;
        if (aExact !== bExact) return aExact - bExact;
        return aEn.localeCompare(bEn);
      });
    }
    return list;
  }

  function renderGrid() {
    const list = getFilteredEntries();
    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;

    const startIdx = (state.page - 1) * PAGE_SIZE;
    const pageItems = list.slice(startIdx, startIdx + PAGE_SIZE);

    // Update status bar
    if (state.query.trim()) {
      const scope = state.allLoaded ? 'all 6,734 entries' : 'loading full index…';
      elStatus.innerHTML = `Found <strong>${total.toLocaleString()}</strong> matches for "<strong>${escHtml(state.query.trim())}</strong>" (${scope})`;
    } else if (state.filter === 'tw') {
      elStatus.innerHTML = `Showing <strong>${total.toLocaleString()}</strong> Taiwan Traditional (繁體) variant entries`;
    } else {
      const filterLabel = state.filter === 'all' ? '' : ` · Filter: ${state.filter}-Char`;
      elStatus.innerHTML = `Letter <strong>${state.activeLetter}</strong> — <strong>${total.toLocaleString()}</strong> words${filterLabel}`;
    }

    // Update pagers
    const pageText = `Page ${state.page} / ${totalPages}`;
    elPageInfoTop.textContent = pageText;
    elPageInfoBottom.textContent = pageText;
    elPrevTop.disabled = elPrevBottom.disabled = state.page <= 1;
    elNextTop.disabled = elNextBottom.disabled = state.page >= totalPages;

    if (pageItems.length === 0) {
      elGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h3>No matching words found</h3>
          <p>Try another English word, Hanzi character, Pinyin spelling, or switch to a different A–Z letter.</p>
        </div>`;
      return;
    }

    elGrid.innerHTML = pageItems.map((e) => {
      const dispZh = state.scriptMode === 'trad'
        ? (e.zh_trad || (window.TreesTextUtils ? window.TreesTextUtils.toTraditional(e.zh) : e.zh))
        : e.zh;
      const zhLabel = (state.scriptMode === 'simp' && e.zh_trad)
        ? `${escHtml(dispZh)} · ${escHtml(e.zh_trad)}`
        : escHtml(dispZh);
      const toneBadge = e.tones ? `<span class="tone-badge">${escHtml(e.tones)}</span>` : '';
      const trickHtml = formatMnemonicHtml(e.html || '');
      return `
        <button class="word-card" type="button" data-id="${escHtml(e.id)}">
          <div class="wc-head">
            <span class="wc-en">${escHtml(e.en)}</span>
            ${toneBadge}
          </div>
          <div class="wc-sub">
            <span class="wc-tp">${escHtml(e.tp)}</span>
            <span class="wc-meta">${zhLabel} / ${escHtml(e.py)}</span>
          </div>
          <div class="wc-trick tp-trick">${trickHtml}</div>
        </button>`;
    }).join('');
  }

  function renderDetailTrick() {
    const e = state.currentEntry;
    if (!e) return;
    const html = state.currentEdition === 'strict' && e.strict_html ? e.strict_html : e.html;
    elDetailTrick.innerHTML = formatMnemonicHtml(html || '');
    elEditionTabs.querySelectorAll('.edition-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ed === state.currentEdition);
    });
  }

  async function renderCharBreakdown(entry) {
    const chars = Array.from(entry.zh || '').filter((ch) => /[\u4e00-\u9fff]/.test(ch));
    if (chars.length <= 1) {
      elCharBreakdown.style.display = 'none';
      return;
    }

    // Ensure all chunks are loaded in background so single-char lookups succeed across A-Z
    if (!state.allLoaded) {
      elCharBreakdown.style.display = 'block';
      elCharChips.innerHTML = `<span style="font-size:12.5px;color:#64748b;">Loading character breakdown…</span>`;
      await ensureAllChunksLoaded();
      if (state.currentEntry !== entry) return;
    }

    const chips = [];
    const seen = new Set();
    for (const ch of chars) {
      if (seen.has(ch)) continue;
      seen.add(ch);
      const match = state.singleCharMap.get(ch);
      if (match) {
        chips.push(`
          <button class="char-chip" type="button" data-char-id="${escHtml(match.id)}">
            <span class="ch-hanzi">${escHtml(ch)}</span>
            <span class="ch-en">${escHtml(match.tp)} · ${escHtml(match.en.split('/')[0].trim())}</span>
          </button>`);
      }
    }

    if (chips.length > 0) {
      elCharBreakdown.style.display = 'block';
      elCharChips.innerHTML = chips.join('');
    } else {
      elCharBreakdown.style.display = 'none';
    }
  }

  function updateVoteButtons(entryId) {
    const v = state.votes[entryId];
    elRateUp.classList.toggle('voted', v === 'up');
    elRateDown.classList.toggle('voted', v === 'down');
    elRateUp.textContent = v === 'up' ? '👍 Great ✓' : '👍 Great';
    elRateDown.textContent = v === 'down' ? '👎 Weak ✓' : '👎 Weak';
  }

  function openDetailModal(entry) {
    if (!entry) return;
    state.currentEntry = entry;
    state.currentEdition = 'easy';

    elDetailEn.textContent = entry.en;
    elDetailTp.textContent = entry.tp;
    const dispDetailZh = state.scriptMode === 'trad'
      ? (entry.zh_trad || (window.TreesTextUtils ? window.TreesTextUtils.toTraditional(entry.zh) : entry.zh))
      : entry.zh;
    elDetailMeta.textContent = `(${dispDetailZh} / ${entry.py})`;

    if (entry.tones) {
      elDetailToneBtn.style.display = 'inline-flex';
      elDetailToneBtn.textContent = `🎵 ${entry.tones}`;
    } else {
      elDetailToneBtn.style.display = 'none';
    }

    elEditionTabs.style.display = entry.strict_html ? 'inline-flex' : 'none';
    renderDetailTrick();

    const hintsHtml = buildPhonicsHints(entry.tp, entry.tones);
    if (hintsHtml) {
      elDetailHints.style.display = 'block';
      elDetailHints.innerHTML = hintsHtml;
    } else {
      elDetailHints.style.display = 'none';
    }

    elToneStoryBox.classList.remove('open');
    elToneStoryBox.innerHTML = '';

    // Permalink to existing static SEO page if slug exists
    if (entry.slug) {
      elDetailPermalink.style.display = 'inline';
      elDetailPermalink.href = `./${encodeURIComponent(entry.slug)}.html`;
    } else {
      elDetailPermalink.style.display = 'none';
    }

    // Reset submit form
    elSubmitForm.classList.remove('open');
    elUserTrickInput.value = '';
    elSubmitStatus.textContent = '';

    updateVoteButtons(entry.id);
    renderCharBreakdown(entry);

    elDetailModal.classList.add('open');
    document.body.style.overflow = 'hidden';

    if (entry.id && window.history && window.history.replaceState) {
      window.history.replaceState(null, '', `#${encodeURIComponent(entry.id)}`);
    }
  }

  function closeDetailModal() {
    elDetailModal.classList.remove('open');
    document.body.style.overflow = '';
    if (window.location.hash && window.history && window.history.replaceState) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  async function toggleToneStory() {
    const entry = state.currentEntry;
    if (!entry || !entry.tones) return;
    if (elToneStoryBox.classList.contains('open')) {
      elToneStoryBox.classList.remove('open');
      return;
    }
    elToneStoryBox.classList.add('open');
    elToneStoryBox.innerHTML = `<p>Loading Tone Chain Story for <strong>${escHtml(entry.tones)}</strong>…</p>`;

    const chains = await ensureToneChains();
    const key = entry.tones.trim();
    const exact = chains[key];
    const firstTone = key.split(',')[0].trim();
    const data = exact || chains[firstTone];
    const usedKey = exact ? key : firstTone;

    if (!data) {
      elToneStoryBox.innerHTML = `<h4>🎵 Tone Anchor: ${escHtml(key)}</h4><p>Practice this tone melody aloud using the "Do" 4-Tone Method: <code>*</code> (high flat), <code>10</code> (rising "Will it do?"), <code>5</code> (low dip "Do you like reading?"), <code>4</code> (sharp drop "Yes, I do!").</p>`;
      return;
    }

    const scenesHtml = (data.scenes || []).map((s) => `<p>${escHtml(s)}</p>`).join('');
    const wordsHtml = data.words ? `<div class="tone-story-words">${escHtml(data.words)}</div>` : '';
    elToneStoryBox.innerHTML = `
      <h4>🎵 Tone Anchor Story (${escHtml(usedKey)})</h4>
      ${scenesHtml}
      ${wordsHtml}`;
  }

  async function submitVote(vote) {
    const entry = state.currentEntry;
    if (!entry) return;
    state.votes[entry.id] = vote;
    saveVotes();
    updateVoteButtons(entry.id);

    try {
      await fetch(`${API_BASE}/api/rate-trick`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: entry.id,
          hanzi: entry.zh,
          vote
        })
      });
    } catch {}
  }

  async function handleTrickSubmit(ev) {
    ev.preventDefault();
    const entry = state.currentEntry;
    if (!entry) return;
    const mnemonic = elUserTrickInput.value.trim();
    const author = elUserAuthorInput.value.trim() || 'Anonymous Learner';
    if (mnemonic.length < 4) {
      elSubmitStatus.style.color = '#b91c1c';
      elSubmitStatus.textContent = 'Please write a short English memory sentence (at least 4 characters).';
      return;
    }

    elSubmitTrickBtn.disabled = true;
    elSubmitStatus.style.color = '#475569';
    elSubmitStatus.textContent = 'Submitting & checking content guidelines…';

    try {
      const res = await fetch(`${API_BASE}/mnemonics/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hanzi: entry.zh,
          trees: entry.tp,
          pinyin: entry.py,
          meaning: entry.en,
          hook: entry.tones || '',
          mnemonic,
          author
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        elSubmitStatus.style.color = '#15803d';
        elSubmitStatus.textContent = '✅ Thank you! Your memory trick has been submitted to the community library.';
        elUserTrickInput.value = '';
      } else {
        elSubmitStatus.style.color = '#b91c1c';
        elSubmitStatus.textContent = `⚠️ ${data.message || data.error || 'Could not submit right now. Please try again later.'}`;
      }
    } catch {
      elSubmitStatus.style.color = '#b91c1c';
      elSubmitStatus.textContent = '⚠️ Network error. Please check your connection and try again.';
    } finally {
      elSubmitTrickBtn.disabled = false;
    }
  }

  async function selectLetter(letter) {
    state.activeLetter = letter.toUpperCase();
    state.query = '';
    elSearch.value = '';
    elClearSearch.classList.remove('visible');
    if (state.filter === 'tw') {
      state.filter = 'all';
      elFilterPills.querySelectorAll('.filter-pill').forEach((p) => {
        p.classList.toggle('active', p.dataset.filter === 'all');
      });
    }
    state.page = 1;
    renderAzBar();
    elStatus.textContent = `Loading letter ${state.activeLetter}…`;
    try {
      await loadLetterChunk(state.activeLetter);
    } catch {}
    renderGrid();
  }

  function changePage(delta) {
    state.page = Math.max(1, state.page + delta);
    renderGrid();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Event listeners
  elAzBar.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.az-btn');
    if (!btn || btn.disabled) return;
    selectLetter(btn.dataset.letter);
  });

  elFilterPills.addEventListener('click', async (ev) => {
    const pill = ev.target.closest('.filter-pill');
    if (!pill) return;
    state.filter = pill.dataset.filter;
    state.page = 1;
    elFilterPills.querySelectorAll('.filter-pill').forEach((p) => {
      p.classList.toggle('active', p === pill);
    });
    renderAzBar();
    if (state.filter === 'tw' && !state.allLoaded) {
      elStatus.textContent = 'Loading Taiwan Traditional (繁體) entries across A–Z…';
      await ensureAllChunksLoaded();
    }
    renderGrid();
  });

  let searchTimer = null;
  elSearch.addEventListener('input', () => {
    const val = elSearch.value;
    state.query = val;
    state.page = 1;
    elClearSearch.classList.toggle('visible', val.length > 0);
    renderAzBar();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      renderGrid();
      if (val.trim() && !state.allLoaded) {
        await ensureAllChunksLoaded();
        renderGrid();
      }
    }, 120);
  });

  elClearSearch.addEventListener('click', () => {
    elSearch.value = '';
    state.query = '';
    state.page = 1;
    elClearSearch.classList.remove('visible');
    renderAzBar();
    renderGrid();
    elSearch.focus();
  });

  elGrid.addEventListener('click', (ev) => {
    const card = ev.target.closest('.word-card');
    if (!card) return;
    const entry = state.byId.get(card.dataset.id);
    if (entry) {
      speakMandarin(entry.zh_trad || entry.zh);
      openDetailModal(entry);
    }
  });

  elPrevTop.addEventListener('click', () => changePage(-1));
  elNextTop.addEventListener('click', () => changePage(1));
  elPrevBottom.addEventListener('click', () => changePage(-1));
  elNextBottom.addEventListener('click', () => changePage(1));

  // Detail modal events
  elCloseDetail.addEventListener('click', closeDetailModal);
  elDetailModal.addEventListener('click', (ev) => {
    if (ev.target === elDetailModal) closeDetailModal();
  });
  elDetailSpeak.addEventListener('click', () => {
    if (state.currentEntry) speakMandarin(state.currentEntry.zh_trad || state.currentEntry.zh);
  });
  elDetailToneBtn.addEventListener('click', toggleToneStory);
  elEditionTabs.addEventListener('click', (ev) => {
    const tab = ev.target.closest('.edition-tab');
    if (!tab) return;
    state.currentEdition = tab.dataset.ed;
    renderDetailTrick();
  });
  elCharChips.addEventListener('click', (ev) => {
    const chip = ev.target.closest('.char-chip');
    if (!chip) return;
    const target = state.byId.get(chip.dataset.charId);
    if (target) {
      speakMandarin(target.zh_trad || target.zh);
      openDetailModal(target);
    }
  });
  elRateUp.addEventListener('click', () => submitVote('up'));
  elRateDown.addEventListener('click', () => submitVote('down'));
  elToggleSubmit.addEventListener('click', () => {
    elSubmitForm.classList.toggle('open');
    if (elSubmitForm.classList.contains('open')) elUserTrickInput.focus();
  });
  elCancelSubmitBtn.addEventListener('click', () => {
    elSubmitForm.classList.remove('open');
  });
  elSubmitForm.addEventListener('submit', handleTrickSubmit);

  // Methodology guide modal events
  elOpenGuide.addEventListener('click', () => {
    elGuideModal.classList.add('open');
    document.body.style.overflow = 'hidden';
  });
  elCloseGuide.addEventListener('click', () => {
    elGuideModal.classList.remove('open');
    document.body.style.overflow = '';
  });
  elGuideModal.addEventListener('click', (ev) => {
    if (ev.target === elGuideModal) {
      elGuideModal.classList.remove('open');
      document.body.style.overflow = '';
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if (elDetailModal.classList.contains('open')) closeDetailModal();
      if (elGuideModal.classList.contains('open')) {
        elGuideModal.classList.remove('open');
        document.body.style.overflow = '';
      }
    }
  });

  // Sync with global topbar language/script selector (Default: Traditional; 简体中文 -> Simplified)
  window.addEventListener('tp-lang-change', (ev) => {
    const lang = ev && ev.detail && ev.detail.lang;
    const nextScript = lang === 'zh-CN' ? 'simp' : 'trad';
    if (elSearch) {
      elSearch.placeholder = lang === 'zh-TW'
        ? '搜尋英文、漢字/繁體、拼音 (如 xie) 或 Trees Pinyin…'
        : (lang === 'zh-CN'
          ? '搜索英文、汉字/繁體、拼音 (如 xie) 或 Trees Pinyin…'
          : 'Search English, 漢字/繁體, Pinyin (e.g. xie), or Trees Pinyin...');
    }
    if (state.scriptMode !== nextScript) {
      state.scriptMode = nextScript;
      if (state.manifest) renderGrid();
    }
  });

  // Boot
  async function init() {
    if (window.TreesSiteNav) {
      state.scriptMode = window.TreesSiteNav.getScriptMode();
    }
    try {
      const res = await fetch(`${DATA_BASE}/manifest.json`);
      if (!res.ok) throw new Error('Manifest load failed');
      state.manifest = await res.json();

      const totalStr = Number(state.manifest.total || 0).toLocaleString();
      elTotalBadge.textContent = `${totalStr} Words`;
      elFooterMeta.textContent = `Trees Pinyin™ Public Open Lexicon · Version ${state.manifest.version || '3.2'} · ${totalStr} Entries · Updated ${state.manifest.updated || '2026'}`;

      renderAzBar();
      await loadLetterChunk('A');
      renderGrid();

      // Deep-link support via #ID hash
      const hashId = decodeURIComponent((window.location.hash || '').replace(/^#/, '')).trim();
      if (hashId) {
        let target = state.byId.get(hashId);
        if (!target) {
          await ensureAllChunksLoaded();
          target = state.byId.get(hashId);
        }
        if (target) openDetailModal(target);
      }
    } catch (err) {
      elStatus.textContent = 'Could not load dictionary index. Please refresh the page.';
      console.error(err);
    }
  }

  init();
})();
