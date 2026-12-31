/**
 * Trees Pinyin™ — Unified Site-Wide Navigation & Global Language/Script Controller
 * Ensures pixel-identical topbar across all pages (zero layout jump) and synchronizes
 * English / 简体中文 / 繁體中文 across the entire site via localStorage (`tp_site_lang`).
 */
(function (global) {
  'use strict';

  const STORAGE_LANG_KEY = 'tp_site_lang';
  const VALID_LANGS = ['en', 'zh-CN', 'zh-TW'];

  const NAV_LABELS = {
    converter: { en: '🌳 Read Anything', 'zh-CN': '🌳 见词能读', 'zh-TW': '🌳 見詞能讀' },
    sounds:    { en: '🔤 Sound Chart',   'zh-CN': '🔤 发音表',   'zh-TW': '🔤 發音表' },
    mnemonics: { en: '🃏 Memory Hints',  'zh-CN': '🃏 参考记忆', 'zh-TW': '🃏 參考記憶' },
    dialogues: { en: '💬 Dialogues',     'zh-CN': '💬 口语对话', 'zh-TW': '💬 口語對話' },
    kids:      { en: '🍎 Kids Cards',    'zh-CN': '🍎 儿童卡片', 'zh-TW': '🍎 兒童卡片' },
    stories:   { en: '📚 Storybooks',    'zh-CN': '📚 动画绘本', 'zh-TW': '📚 動畫繪本' },
    classics:  { en: '📜 Classics',      'zh-CN': '📜 古诗经典', 'zh-TW': '📜 古詩經典' },
    videos:    { en: '🎬 Videos',        'zh-CN': '🎬 视频教程', 'zh-TW': '🎬 影片教學' },
    funhub:    { en: '🔥 Challenges',    'zh-CN': '🔥 趣味挑战', 'zh-TW': '🔥 趣味挑戰' },
    more:      { en: '✨ More ▾',        'zh-CN': '✨ 更多 ▾',   'zh-TW': '✨ 更多 ▾' }
  };

  function setupStreamlinedNav() {
    const nav = document.querySelector('.tp-unified-topbar .tp-nav-links');
    if (!nav || nav.querySelector('.tp-nav-more-wrap')) return;
    const topMoved = [
      nav.querySelector('[data-tp-nav="dialogues"]'),
      nav.querySelector('[data-tp-nav="kids"]'),
      nav.querySelector('[data-tp-nav="stories"]'),
      nav.querySelector('[data-tp-nav="classics"]'),
      nav.querySelector('[data-tp-nav="videos"]')
    ].filter(Boolean);
    const auxItems = [
      nav.querySelector('[data-tp-nav="mnemonics"]'),
      nav.querySelector('[data-tp-nav="sounds"]'),
      nav.querySelector('[data-tp-nav="funhub"]')
    ].filter(Boolean);
    const secondary = [...topMoved, ...auxItems];
    if (secondary.length === 0) return;

    const wrap = document.createElement('div');
    wrap.className = 'tp-nav-more-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'tpNavMoreBtn';
    btn.className = 'tp-nav-item tp-nav-more-btn';
    btn.setAttribute('data-tp-nav', 'more');
    btn.setAttribute('aria-expanded', 'false');
    btn.textContent = '✨ More ▾';

    const menu = document.createElement('div');
    menu.id = 'tpNavMoreMenu';
    menu.className = 'tp-nav-more-menu';

    const langSel = nav.querySelector('#tpGlobalLangSelect');
    if (langSel) {
      nav.insertBefore(wrap, langSel);
    } else {
      nav.appendChild(wrap);
    }

    topMoved.forEach((item) => menu.appendChild(item));
    if (topMoved.length && auxItems.length) {
      const divider = document.createElement('div');
      divider.className = 'tp-nav-more-divider';
      divider.style.cssText = 'height:1px;background:#e5e7eb;margin:4px 6px;';
      menu.appendChild(divider);
    }
    auxItems.forEach((item) => menu.appendChild(item));
    wrap.appendChild(btn);
    wrap.appendChild(menu);

    const syncActiveBadge = () => {
      const hasActiveChild = secondary.some((el) => el.classList.contains('active'));
      btn.classList.toggle('active', hasActiveChild);
    };
    syncActiveBadge();

    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const nextOpen = !menu.classList.contains('open');
      menu.classList.toggle('open', nextOpen);
      btn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    });

    menu.addEventListener('click', () => {
      menu.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
      setTimeout(syncActiveBadge, 20);
    });

    nav.addEventListener('click', (ev) => {
      if (!wrap.contains(ev.target)) {
        menu.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
        setTimeout(syncActiveBadge, 20);
      }
    });

    document.addEventListener('mousedown', (ev) => {
      if (!wrap.contains(ev.target) && menu.classList.contains('open')) {
        menu.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && menu.classList.contains('open')) {
        menu.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  function getLang() {
    try {
      const saved = localStorage.getItem(STORAGE_LANG_KEY);
      if (VALID_LANGS.includes(saved)) return saved;
      // Migrate legacy homepage lang key if present
      const legacy = localStorage.getItem('tp_ui_lang') || localStorage.getItem('uiLang');
      if (legacy === 'zh' || legacy === 'zh-CN') return 'zh-CN';
      if (legacy === 'zh-TW' || legacy === 'tw') return 'zh-TW';
    } catch {}
    return 'en';
  }

  function getScriptMode(lang) {
    const l = lang || getLang();
    // Default across the entire site is Traditional Chinese ('trad'); switch to Simplified ('simp') only when 'zh-CN' is chosen
    return l === 'zh-CN' ? 'simp' : 'trad';
  }

  function applyDomI18n(lang) {
    const l = VALID_LANGS.includes(lang) ? lang : 'en';
    const keyAttr = l === 'zh-CN' ? 'data-i18n-zh-cn' : (l === 'zh-TW' ? 'data-i18n-zh-tw' : 'data-i18n-en');
    const phAttr = l === 'zh-CN' ? 'data-ph-zh-cn' : (l === 'zh-TW' ? 'data-ph-zh-tw' : 'data-ph-en');

    // Translate unified nav items
    document.querySelectorAll('[data-tp-nav]').forEach((el) => {
      const id = el.getAttribute('data-tp-nav');
      if (NAV_LABELS[id] && NAV_LABELS[id][l]) {
        el.textContent = NAV_LABELS[id][l];
      }
    });

    // Translate any declarative page elements
    document.querySelectorAll(`[${keyAttr}]`).forEach((el) => {
      const txt = el.getAttribute(keyAttr);
      if (txt !== null) el.textContent = txt;
    });
    document.querySelectorAll(`[${phAttr}]`).forEach((el) => {
      const ph = el.getAttribute(phAttr);
      if (ph !== null) el.setAttribute('placeholder', ph);
    });

    // Sync select box value
    const sel = document.getElementById('tpGlobalLangSelect');
    if (sel && sel.value !== l) sel.value = l;

    // Update <html lang="...">
    document.documentElement.lang = l === 'zh-TW' ? 'zh-Hant' : (l === 'zh-CN' ? 'zh-Hans' : 'en');
  }

  function syncLegacyHomeAndClassics(lang) {
    // Sync with index.html / classics/index.html legacy uiLangBtn if present
    try {
      const wantZh = lang === 'zh-CN' || lang === 'zh-TW';
      const legacyBtn = document.getElementById('uiLangBtn');
      if (legacyBtn) {
        const curText = (legacyBtn.textContent || '').trim();
        // Legacy button shows "中文" when currently EN, and "EN" when currently ZH
        const currentlyEn = /中文/.test(curText);
        if ((wantZh && currentlyEn) || (!wantZh && !currentlyEn)) {
          legacyBtn.click();
        }
      }
      // Sync script toggle on homepage or classics (#chkTrad / #chkSimp / switchScriptMode)
      const targetScript = getScriptMode(lang);
      if (typeof global.switchScriptMode === 'function') {
        global.switchScriptMode(targetScript);
      } else {
        const chkTrad = document.getElementById('chkTrad');
        const chkSimp = document.getElementById('chkSimp');
        if (targetScript === 'simp' && chkSimp && !chkSimp.checked) {
          chkSimp.checked = true;
          if (chkTrad) chkTrad.checked = false;
          chkSimp.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (targetScript === 'trad' && chkTrad && !chkTrad.checked) {
          chkTrad.checked = true;
          if (chkSimp) chkSimp.checked = false;
          chkTrad.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    } catch {}
  }

  function setLang(lang, options = {}) {
    const next = VALID_LANGS.includes(lang) ? lang : 'en';
    const scriptMode = getScriptMode(next);
    try {
      localStorage.setItem(STORAGE_LANG_KEY, next);
      localStorage.setItem('tp_script_mode', scriptMode);
    } catch {}

    applyDomI18n(next);
    if (!options.skipLegacySync) {
      syncLegacyHomeAndClassics(next);
    }

    window.dispatchEvent(new CustomEvent('tp-lang-change', {
      detail: { lang: next, scriptMode }
    }));
  }

  function t(dict, lang) {
    const l = lang || getLang();
    if (!dict) return '';
    return dict[l] || dict.en || '';
  }

  function setupDraggableModalCards() {
    if (document.getElementById('tpModalDragStyle')) return;
    const st = document.createElement('style');
    st.id = 'tpModalDragStyle';
    st.textContent = `
      #wordModal .modal-card, #detailModal .modal-card { cursor: grab; }
      #wordModal .modal-card.tp-dragging, #detailModal .modal-card.tp-dragging { cursor: grabbing; user-select: none; }
      #wordModal .wm-trick, #detailModal .detail-trick-box, #wordModal .tp-etym-panel, #detailModal .tp-etym-panel { cursor: text; }
    `;
    document.head.appendChild(st);

    document.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const t = e.target;
      if (!t || !t.closest) return;
      const card = t.closest('#wordModal .modal-card, #detailModal .modal-card');
      if (!card) return;
      if (t.closest('button, a, input, textarea, select, summary, label, [role="button"], .wm-trick, .detail-trick-box, .wm-tone-story, .tp-etym-panel')) {
        return;
      }

      const startX = e.clientX;
      const startY = e.clientY;
      const baseX = Number(card._tpDragX) || 0;
      const baseY = Number(card._tpDragY) || 0;
      const rect = card.getBoundingClientRect();
      const origLeft = rect.left - baseX;
      const origTop = rect.top - baseY;
      let moved = false;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        if (!moved) {
          moved = true;
          card.style.animation = 'none';
          card.classList.add('tp-dragging');
        }
        ev.preventDefault();
        const curW = card.offsetWidth || rect.width;
        const curH = card.offsetHeight || rect.height;
        const minX = 6 - origLeft;
        const maxX = Math.max(minX, window.innerWidth - curW - 6 - origLeft);
        const minY = 6 - origTop;
        const maxY = Math.max(minY, window.innerHeight - Math.min(curH, 80) - origTop);
        const nx = Math.max(minX, Math.min(maxX, baseX + dx));
        const ny = Math.max(minY, Math.min(maxY, baseY + dy));
        card._tpDragX = nx;
        card._tpDragY = ny;
        card.style.transform = `translate3d(${nx}px, ${ny}px, 0)`;
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        card.classList.remove('tp-dragging');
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

    // Reset position back to center whenever the modal closes
    document.querySelectorAll('#wordModal, #detailModal').forEach((backdrop) => {
      const obs = new MutationObserver(() => {
        if (!backdrop.classList.contains('open')) {
          const card = backdrop.querySelector('.modal-card');
          if (card) {
            card._tpDragX = 0;
            card._tpDragY = 0;
            card.style.transform = '';
          }
        }
      });
      obs.observe(backdrop, { attributes: true, attributeFilter: ['class'] });
    });
  }

  function init() {
    setupStreamlinedNav();
    setupDraggableModalCards();
    const sel = document.getElementById('tpGlobalLangSelect');
    const curLang = getLang();
    if (sel) {
      sel.value = curLang;
      sel.addEventListener('change', () => {
        setLang(sel.value);
      });
    }
    applyDomI18n(curLang);
    // Defer legacy sync slightly so page scripts finish binding their listeners
    setTimeout(() => {
      syncLegacyHomeAndClassics(curLang);
      window.dispatchEvent(new CustomEvent('tp-lang-change', {
        detail: { lang: curLang, scriptMode: getScriptMode(curLang) }
      }));
    }, 80);
  }

  global.TreesSiteNav = {
    getLang,
    setLang,
    getScriptMode,
    applyDomI18n,
    t
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
