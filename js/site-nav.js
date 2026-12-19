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
    converter: { en: '🌳 Converter',     'zh-CN': '🌳 转换器',   'zh-TW': '🌳 轉換器' },
    sounds:    { en: '🔤 Sound Chart',   'zh-CN': '🔤 发音表',   'zh-TW': '🔤 發音表' },
    mnemonics: { en: '🃏 Memory Tricks', 'zh-CN': '🃏 记忆词典', 'zh-TW': '🃏 記憶詞典' },
    dialogues: { en: '💬 Dialogues',     'zh-CN': '💬 口语对话', 'zh-TW': '💬 口語對話' },
    kids:      { en: '🍎 Kids Cards',    'zh-CN': '🍎 儿童卡片', 'zh-TW': '🍎 兒童卡片' },
    stories:   { en: '📚 Storybooks',    'zh-CN': '📚 动画绘本', 'zh-TW': '📚 動畫繪本' },
    classics:  { en: '📜 Classics',      'zh-CN': '📜 古诗经典', 'zh-TW': '📜 古詩經典' },
    funhub:    { en: '🔥 Challenges',    'zh-CN': '🔥 趣味挑战', 'zh-TW': '🔥 趣味挑戰' }
  };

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

  function init() {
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
