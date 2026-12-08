/**
 * Trees Pinyin Sound Chart (sounds/sounds.js)
 * - 所有 Trees 拼法在執行時由官方 TreesCompiler 即時算出，與轉換器 100% 一致
 * - 發音使用瀏覽器內建中文語音（speechSynthesis），0 API、0 成本、可離線
 */
(function () {
  'use strict';

  const C = () => (typeof TreesCompiler !== 'undefined' ? TreesCompiler : null);
  const tr = (pyNum) => { const c = C(); try { return c ? c.compile(pyNum) : pyNum; } catch (e) { return pyNum; } };

  const MASTER_RULES = [
    // Row 1: 日元, 日, 元
    {
      title: '1. 3 Posture Cues in 2 Words',
      tag: '(r)th4 yee(oo)an2',
      hint: 'Master <b>日元</b> + <b>鸡肉</b> to lock in all 3 posture cues: <b>(r)th</b> (日/肉), <b>ee(oo)</b> (元), and <b>(y)j</b> (鸡).',
      hz: '日元',
      py: 'rì yuán',
      en: 'Japanese Yen'
    },
    {
      title: '2. Curled-tongue (r)th',
      tag: '(r)th4',
      hint: 'Hold curled-tongue <b>(r)</b> posture and buzz into <b>th</b> (like <i>s</i> in <i>pleasure</i> with tongue curled back).',
      hz: '日',
      py: 'rì',
      en: 'sun / day'
    },
    {
      title: '3. Say "yen" with rounded lips',
      tag: 'yee(oo)an2',
      hint: '<i>"If you can say \'yen\' in Chinese, you can pronounce any Chinese word."</i> Keep lips rounded from <b>ee(oo)</b> and glide into <b>yen</b>.',
      hz: '元',
      py: 'yuán',
      en: 'yuan'
    },
    // Row 2: 鱼, 鸡, 鸡肉
    {
      title: '4. Say ee(oo) like French "salut"',
      tag: 'yee(oo)2',
      hint: 'Say <b>ee</b> while rounding your lips into <b>oo</b> (just like the <i>u</i> in French <i>salut</i>) — without moving your tongue.',
      hz: '鱼',
      py: 'yú',
      en: 'fish'
    },
    {
      title: '5. Hold "y" posture for (y)j',
      tag: '(y)jee',
      hint: 'Silently hold the <b>"y"</b> tongue &amp; lip posture before <b>j</b> so <b>(y)j</b> matches Mandarin <i>j</i>.',
      hz: '鸡',
      py: 'jī',
      en: 'chicken'
    },
    {
      title: '6. Combine (y)j + (r)th',
      tag: '(y)jee (r)thoh4',
      hint: 'Pair <b>(y)j</b> (鸡) with curled <b>(r)th</b> (肉) in one smooth beat. Together with <b>日元</b>, all 3 posture cues are locked!',
      hz: '鸡肉',
      py: 'jī ròu',
      en: 'chicken meat'
    },
    // Row 3: 二, 人, 来自
    {
      title: '7. Standalone er (curls -r)',
      tag: 'uh-er4',
      hint: 'Standalone <b>二</b> also curls the <i>r</i>: start with a relaxed <b>uh</b> and glide into American <b>er</b> (Tone 4 drop).',
      hz: '二',
      py: 'èr',
      en: 'two'
    },
    {
      title: '8. Hyphen er-n & (r)th',
      tag: '(r)ther-n2',
      hint: 'Curled <b>(r)th</b> + <b>er-n</b> (British <i>her</i> + <i>n</i>, no curling on <i>er</i>). Hyphen keeps italic <i>rn</i> from looking like <i>m</i>.',
      hz: '人',
      py: 'rén',
      en: 'person'
    },
    {
      title: '9. Vowel airflow + Memory Hook',
      tag: 'Lie2 ds4',
      hint: 'Sounds like <b>Lies</b>: <i>"The truth LIES in where you come FROM."</i> Every character carries a vowel — <b>ds4</b> carries a brief voiced airflow.',
      hz: '来自',
      py: 'lái zì',
      en: 'come from'
    },
    // Row 4: 这, 儿, 快乐
    {
      title: '10. Drop the curling -r',
      tag: '(r)dser4',
      hint: 'Say <b>er</b> &amp; <b>ar</b> softly without curling the <i>r</i> (like British <i>her</i> or <i>bar</i>) — except standalone <b>二</b> and <b>儿</b>.',
      hz: '这',
      py: 'zhè',
      en: 'this'
    },
    {
      title: '11. Standalone er (curls -r)',
      tag: '(uh)-er',
      hint: 'Standalone <b>儿</b> <i>does</i> curl the <i>r</i>: a light <b>(uh)</b> glide into American <b>er</b>.',
      hz: '儿',
      py: 'ér',
      en: 'son / child'
    },
    {
      title: '12. ( ), Hyphen -, Capital L',
      tag: 'kooie4 Ler4',
      hint: 'Sounds like <b><u>qui</u>(te) <u>lo</u>(vely)</b> — skip letters in <b>( )</b>. Hyphen in <b>er-n / er-ng</b> prevents <i>rn</i> looking like <i>m</i>. <b>L</b> is always L (never I).',
      hz: '快乐',
      py: 'kuài lè',
      en: 'happy'
    }
  ];

  // [pinyin 標籤, 英文提示, 例字拼音(數字調), 例字, 英文意思]
  const INITIALS = [
    ['b', 'Like <b>b</b> in "boy" — no puff of air.', 'ba4', '爸', 'dad'],
    ['p', 'Like <b>p</b> in "pie" — with a strong puff of air.', 'pa4', '怕', 'afraid'],
    ['m', 'Like <b>m</b> in "me".', 'ma1', '妈', 'mom'],
    ['f', 'Like <b>f</b> in "fun".', 'fan4', '饭', 'meal'],
    ['d', 'Like <b>d</b> in "do" — no puff of air.', 'da4', '大', 'big'],
    ['t', 'Like <b>t</b> in "top" — with a puff of air.', 'ta1', '他', 'he'],
    ['n', 'Like <b>n</b> in "no".', 'ni3', '你', 'you'],
    ['l', 'Like <b>l</b> in "love". Written with a capital <b>L</b> so it never looks like "I".', 'lai2', '来', 'come'],
    ['g', 'Like <b>g</b> in "go".', 'ge1', '哥', 'big brother'],
    ['k', 'Like <b>k</b> in "kite" — with a puff of air.', 'kan4', '看', 'look'],
    ['h', 'Like <b>h</b> in "hot", a little raspier.', 'hao3', '好', 'good'],
    ['j', 'Like <b>j</b> in "jeep" — written <b>(y)j</b> with tongue tip down behind your lower teeth.', 'jia1', '家', 'home'],
    ['q', 'Like "<b>ch</b>eese" said with a flat tongue — spelled <b>ts</b> + ee.', 'qi1', '七', 'seven'],
    ['x', 'Like "<b>see</b>" — a soft hiss with a flat tongue.', 'xie4', '谢', 'thank'],
    ['zh', '<b>(r)</b> curl your tongue back, then say <b>ds</b> — like "j" in "judge".', 'zhong1', '中', 'middle'],
    ['ch', '<b>(r)</b> curl your tongue back, then say <b>ts</b> — like "ch" in "church".', 'chi1', '吃', 'eat'],
    ['sh', '<b>(r)</b> curl your tongue back, then say <b>s</b> — like "sh" in "shirt".', 'shui3', '水', 'water'],
    ['r', '<b>(r)</b> curl your tongue back and buzz — like "s" in "pleasure".', 'ren2', '人', 'person'],
    ['z', 'Like <b>ds</b> in "kids".', 'zai4', '在', 'at'],
    ['c', 'Like <b>ts</b> in "cats" — never like "k" or "s"!', 'cai4', '菜', 'dish'],
    ['s', 'Like <b>s</b> in "sun".', 'san1', '三', 'three'],
    ['y', 'Like <b>y</b> in "yes".', 'yao4', '要', 'want'],
    ['w', 'Like <b>w</b> in "we".', 'wo3', '我', 'I / me']
  ];

  const FINALS = [
    ['a', 'Like "<b>ah</b>" in "father".', 'ba1', '八', 'eight'],
    ['o', 'Say "<b>oo</b>" then "<b>er</b>" quickly — like "wore" without the r.', 'bo1', '波', 'wave'],
    ['e', 'Like "<b>er</b>" in "her" (no r sound).', 'ge1', '哥', 'big brother'],
    ['i', 'Like "<b>ee</b>" in "see".', 'mi3', '米', 'rice'],
    ['u', 'Like "<b>oo</b>" in "food".', 'bu4', '不', 'not'],
    ['ü', 'Say "<b>ee</b>", then round your lips like "oo".', 'lv4', '绿', 'green'],
    ['ai', 'Like "<b>ie</b>" in "pie".', 'lai2', '来', 'come'],
    ['ei', 'Like "<b>ay</b>" in "day".', 'mei2', '没', 'not have'],
    ['ui', '"<b>oo</b>" + "<b>ay</b>" — like "way".', 'dui4', '对', 'correct'],
    ['ao', 'Like "<b>ow</b>" in "how" (spelled aw).', 'hao3', '好', 'good'],
    ['ou', 'Like "<b>oh</b>" in "go".', 'dou1', '都', 'all'],
    ['iu', '"<b>ee</b>" + "<b>oh</b>" — like "yo".', 'liu4', '六', 'six'],
    ['ie', '"<b>ee</b>" + "<b>er</b>" — like "ye" in "yes".', 'bie2', '别', "don't"],
    ['üe', '"<b>ee(oo)</b>" + "<b>er</b>".', 'xue2', '学', 'study'],
    ['an', 'Like "<b>ahn</b>".', 'kan4', '看', 'look'],
    ['en', '"<b>er</b>" + "<b>n</b>" — like "en" in "chicken".', 'men2', '们', '(plural)'],
    ['in', 'Like "<b>een</b>" in "seen".', 'xin1', '新', 'new'],
    ['un', 'Like "<b>oon</b>" in "soon".', 'chun1', '春', 'spring'],
    ['ün', '"<b>ee(oo)</b>" + "<b>n</b>".', 'qun2', '裙', 'skirt'],
    ['ang', 'Like "<b>ahng</b>".', 'mang2', '忙', 'busy'],
    ['eng', '"<b>er</b>" + "<b>ng</b>" — like "ung" in "lung".', 'leng3', '冷', 'cold'],
    ['ing', 'Like "<b>ing</b>" in "sing".', 'ming2', '名', 'name'],
    ['ong', 'A short "<b>er</b>" sliding into "<b>oong</b>" with round lips.', 'zhong1', '中', 'middle'],
    ['ia', '"<b>ee</b>" + "<b>ah</b>" — like "yah".', 'jia1', '家', 'home'],
    ['ian', '"<b>ee</b>" + "<b>an</b>", said quickly together.', 'tian1', '天', 'sky / day'],
    ['iao', '"<b>ee</b>" + "<b>aw</b>" — like "yow".', 'xiao3', '小', 'small'],
    ['iang', '"<b>ee</b>" + "<b>ang</b>" — like "yahng".', 'liang3', '两', 'two'],
    ['iong', '"<b>ee</b>" + "<b>er-oong</b>".', 'xiong2', '熊', 'bear'],
    ['ua', '"<b>oo</b>" + "<b>ah</b>" — like "wah".', 'hua1', '花', 'flower'],
    ['uai', '"<b>oo</b>" + "<b>ie</b>" — like "why".', 'kuai4', '快', 'fast'],
    ['uan', '"<b>oo</b>" + "<b>an</b>" — like "wahn".', 'chuan2', '船', 'boat'],
    ['uang', '"<b>oo</b>" + "<b>ang</b>" — like "wahng".', 'huang2', '黄', 'yellow'],
    ['uo', '"<b>oo</b>" + "<b>er</b>" — like "war" without the r.', 'duo1', '多', 'many'],
    ['üan', '"<b>ee(oo)</b>" + "<b>an</b>".', 'yuan2', '元', 'dollar'],
    ['er', 'A soft "<b>uh</b>" sliding into "<b>er</b>" — like American "are".', 'er4', '二', 'two']
  ];

  // 標準拼音的「英語讀者陷阱」→ Trees 修正
  const SPECIAL = [
    ['x', 'Pinyin trap: English readers say "ks". It\'s actually "<b>see</b>".', 'xie4', '谢', 'thank'],
    ['q', 'Pinyin trap: looks like "kw". It\'s actually "<b>tsee</b>".', 'qing3', '请', 'please'],
    ['c', 'Pinyin trap: looks like "k" or "s". It\'s actually "<b>ts</b>" as in "cats".', 'cai4', '菜', 'dish'],
    ['zh', 'Pinyin trap: "zh" isn\'t an English sound. Curl back + "<b>ds</b>".', 'zhi1', '知', 'know'],
    ['shi', 'Pinyin trap: not "she"! The "i" is silent — just a curled "<b>s</b>".', 'shi4', '是', 'to be'],
    ['ri', 'Pinyin trap: not "ree". A curled, buzzing "<b>(r)th</b>".', 'ri4', '日', 'sun / day'],
    ['zi / ci / si', 'Pinyin trap: not "zee / see". The "i" is silent: <b>ds / ts / s</b>.', 'si4', '四', 'four'],
    ['ü / yu', 'Pinyin trap: the dots disappear after j/q/x/y. Always "<b>ee(oo)</b>".', 'yu2', '鱼', 'fish'],
    ['e', 'Pinyin trap: not "eh" like "bed". It\'s "<b>er</b>".', 'he1', '喝', 'drink'],
    ['ou', 'Pinyin trap: not "ow" like "out". It\'s "<b>oh</b>".', 'zou3', '走', 'walk'],
    ['ao', 'Pinyin trap: not "ay-oh". It\'s "<b>ow</b>" as in "how".', 'gao1', '高', 'tall']
  ];

  const TONES = [
    { n: 1, py: 'du1', mark: 'dū', hz: '督', en: 'supervise', label: 'Tone 1 (doo)', hint: "Do me a favor. (High and steady, but we omit the number marker '1'.)", pts: '6,8 94,8', color: 'var(--t1)' },
    { n: 2, py: 'du2', mark: 'dú', hz: '读', en: 'read', label: 'Tone 2 ( doo2 )', hint: 'Will it do? (Rising like a question)', pts: '6,30 94,6', color: 'var(--t2)' },
    { n: 3, py: 'du3', mark: 'dǔ', hz: '笃', en: 'sincere', label: 'Tone 3 ( doo3 )', hint: 'Do you like reading? (Dipping and rising with curiosity)', pts: '6,22 45,40 94,12', color: 'var(--t3)' },
    { n: 4, py: 'du4', mark: 'dù', hz: '度', en: 'degree', label: 'Tone 4 ( doo4 )', hint: 'Yes, I do. (Falling with emphasis and certainty)', pts: '6,6 94,40', color: 'var(--t4)' }
  ];

  const TONE_MARK = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', 'ü': 'ǖǘǚǜ' };
  function markPinyin(num) {
    const m = String(num).match(/^([a-zü:v]+)([1-5])?$/i);
    if (!m) return num;
    let [, s, t] = m;
    s = s.replace(/v|u:/g, 'ü');
    const tone = parseInt(t || '5', 10);
    if (tone === 5) return s;
    let idx = s.search(/[ae]/);
    if (idx < 0) idx = s.indexOf('ou');
    if (idx < 0) { // 最後一個元音
      for (let i = s.length - 1; i >= 0; i--) if ('aeiouü'.includes(s[i])) { idx = i; break; }
    }
    if (idx < 0) return s;
    const v = s[idx];
    return s.slice(0, idx) + TONE_MARK[v][tone - 1] + s.slice(idx + 1);
  }

  // ---------------- 語音（全網統一台灣國語女聲） ----------------
  let zhVoice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    if (window.TreesTextUtils && typeof window.TreesTextUtils.pickTaiwanFemaleVoice === 'function') {
      const picked = window.TreesTextUtils.pickTaiwanFemaleVoice();
      if (picked) {
        zhVoice = picked;
        return zhVoice;
      }
    }
    const vs = speechSynthesis.getVoices() || [];
    const tw = vs.find(v => /zh[-_]?tw|cmn[-_]?tw/i.test(v.lang || '') || /meijia|hsiaochen|國語/i.test(v.name || ''));
    const zh = vs.filter(v => /^zh|cmn/i.test(v.lang || ''));
    zhVoice = tw || zh.find(v => /zh[-_]TW/i.test(v.lang)) || zh[0] || null;
    return zhVoice;
  }
  function speak(text, card) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    if (!zhVoice) pickVoice();
    const cleanTxt = String(text || '').trim();
    const isSingleChar = cleanTxt.length === 1 && /[\u4e00-\u9fa5]/.test(cleanTxt);
    const u = new SpeechSynthesisUtterance(isSingleChar ? `${cleanTxt}。` : cleanTxt);
    u.lang = (zhVoice && zhVoice.lang) || 'zh-TW';
    if (zhVoice) u.voice = zhVoice;
    u.rate = isSingleChar ? 1.0 : 0.86;
    u.pitch = isSingleChar ? 1.0 : 1.05;
    document.querySelectorAll('.card.playing').forEach(c => c.classList.remove('playing'));
    if (card) {
      card.classList.add('playing');
      const clear = () => card.classList.remove('playing');
      u.onend = clear; u.onerror = clear;
      setTimeout(clear, 2500);
    }
    speechSynthesis.speak(u);
  }

  // ---------------- 渲染 ----------------
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  function getToneAnchor(pyStr) {
    const map = { '1': '*', '2': '10', '3': '5', '4': '4', '5': '*' };
    const toneChars = {
      'ā':'1','ē':'1','ī':'1','ō':'1','ū':'1','ǖ':'1',
      'á':'2','é':'2','í':'2','ó':'2','ú':'2','ǘ':'2',
      'ǎ':'3','ě':'3','ǐ':'3','ǒ':'3','ǔ':'3','ǚ':'3',
      'à':'4','è':'4','ì':'4','ò':'4','ù':'4','ǜ':'4'
    };
    const parts = String(pyStr || '').split(/[\s,，]+/).filter(Boolean);
    return parts.map(p => {
      const mNum = p.match(/([1-5])$/);
      if (mNum) return map[mNum[1]] || '*';
      for (const ch of p) {
        if (toneChars[ch]) return map[toneChars[ch]];
      }
      return '*';
    }).join(', ');
  }

  let toneChainsData = null;
  async function loadToneChains() {
    if (toneChainsData) return toneChainsData;
    try {
      const r = await fetch('../data/tone_chains.json');
      if (r.ok) toneChainsData = await r.json();
    } catch (e) {}
    return toneChainsData || {};
  }

  function formatToneScene(text) {
    return esc(text).replace(/\[([^\]]+)\]/g, '<mark>$1</mark>');
  }

  async function openToneChainModal(anchor, enHint) {
    const modal = document.getElementById('soundToneModal');
    const titleEl = document.getElementById('soundToneTitle');
    const bodyEl = document.getElementById('soundToneBody');
    if (!modal || !titleEl || !bodyEl) return;

    titleEl.textContent = `🎵 Tone Chain (${anchor})`;
    bodyEl.innerHTML = '<p style="color:#64748b;">⏳ Loading tone memory story...</p>';
    modal.hidden = false;

    const chains = await loadToneChains();
    const entry = chains[String(anchor || '').trim()];
    if (!entry || !Array.isArray(entry.scenes) || !entry.scenes.length) {
      bodyEl.innerHTML = '<p style="color:#64748b;">No tone story found for this pattern.</p>';
      return;
    }
    let scenes = entry.scenes.slice();
    const kws = String(enHint || '').toLowerCase().match(/[a-z]{3,}/g) || [];
    if (scenes.length > 1 && kws.length) {
      const matched = scenes.filter(s => kws.some(w => s.toLowerCase().includes(w)));
      if (matched.length) scenes = [...matched, ...scenes.filter(s => !matched.includes(s))];
    }
    bodyEl.innerHTML = scenes.slice(0, 3).map(s => `<p>${formatToneScene(s)}</p>`).join('');
  }

  function anchorHtml(anchor, enHint) {
    return `<span role="button" tabindex="0" class="tone-anchor-btn" data-anchor="${esc(anchor)}" data-en="${esc(enHint)}" title="Click for tone memory story">${esc(anchor)}</span>`;
  }

  function bindAnchorClick(card) {
    const btn = card.querySelector('.tone-anchor-btn');
    if (!btn) return;
    const trigger = (e) => {
      e.stopPropagation();
      e.preventDefault();
      openToneChainModal(btn.getAttribute('data-anchor'), btn.getAttribute('data-en'));
    };
    btn.addEventListener('click', trigger);
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') trigger(e);
    });
  }

  function soundCard(bigTrees, pyTag, hint, exPy, exHz, exEn) {
    const card = el('button', 'card');
    card.type = 'button';
    card.setAttribute('aria-label', `${pyTag}: hear ${exHz}`);
    const anchor = getToneAnchor(exPy);
    card.innerHTML = `
      <div class="card-top"><span class="trees">${esc(bigTrees)}</span><span class="py">${esc(pyTag)}</span></div>
      <div class="hint">${hint}</div>
      <div class="ex"><span class="ex-en">${esc(exEn)}</span> — <span class="ex-tr">${esc(tr(exPy))}</span> <span class="ex-hz">(${esc(exHz)} / ${esc(markPinyin(exPy))} / ${anchorHtml(anchor, exEn)})</span></div>`;
    bindAnchorClick(card);
    card.addEventListener('click', () => speak(exHz, card));
    return card;
  }

  function render() {
    const c = C();
    const initMap = (c && c.INITIALS) || {};
    const finalMap = (c && c.FINALS) || {};

    const rg = document.getElementById('rulesGrid');
    if (rg) {
      MASTER_RULES.forEach(r => {
        const card = el('button', 'card');
        card.type = 'button';
        card.style.borderLeft = '4px solid var(--green-main)';
        card.setAttribute('aria-label', `${r.en} (${r.tag}): hear ${r.hz}`);
        const anchor = getToneAnchor(r.py);
        card.innerHTML = `
          <div class="card-top"><span class="trees" style="font-size:22px;">${esc(r.tag)}</span><span class="py">${esc(r.en)}</span></div>
          <div style="font-size:14.5px; font-weight:800; color:#0f172a;">${esc(r.title)}</div>
          <div class="hint" style="min-height:4.2em;">${r.hint}</div>
          <div class="ex"><span class="ex-en">${esc(r.en)}</span> — <span class="ex-tr">${esc(r.tag)}</span> <span class="ex-hz">(${esc(r.hz)} / ${esc(r.py)} / ${anchorHtml(anchor, r.en)})</span></div>`;
        bindAnchorClick(card);
        card.addEventListener('click', () => speak(r.hz, card));
        rg.appendChild(card);
      });
    }

    const tg = document.getElementById('toneGrid');
    TONES.forEach(t => {
      const card = el('button', 'card tone-card');
      card.type = 'button';
      const anchor = getToneAnchor(t.py);
      card.innerHTML = `
        <div class="card-top"><span class="trees" style="color:${t.color}">${esc(tr(t.py))}</span><span class="py">${esc(t.mark)}</span></div>
        <div class="tone-label" style="color:${t.color}">${esc(t.label)}</div>
        <div class="contour"><svg viewBox="0 0 100 46" preserveAspectRatio="none"><polyline points="${t.pts}" fill="none" stroke="${t.color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
        <div class="hint">${esc(t.hint)}</div>
        <div class="ex"><span class="ex-en">${esc(t.en)}</span> — <span class="ex-tr">${esc(tr(t.py))}</span> <span class="ex-hz">(${esc(t.hz)} / ${esc(t.mark)} / ${anchorHtml(anchor, t.en)})</span></div>`;
      bindAnchorClick(card);
      card.addEventListener('click', () => speak(t.hz, card));
      tg.appendChild(card);
    });

    const ig = document.getElementById('initialGrid');
    INITIALS.forEach(([p, hint, exPy, hz, en]) => ig.appendChild(soundCard(initMap[p] || p, p, hint, exPy, hz, en)));

    const fg = document.getElementById('finalGrid');
    FINALS.forEach(([p, hint, exPy, hz, en]) => {
      const key = p.replace('ü', 'v');
      let big = finalMap[p] || finalMap[key] || p;
      if (p === 'er') big = tr('er2').replace(/\d$/, '');
      fg.appendChild(soundCard(big, p, hint, exPy, hz, en));
    });

    const sg = document.getElementById('specialGrid');
    SPECIAL.forEach(([p, hint, exPy, hz, en]) => sg.appendChild(soundCard(tr(exPy), p, hint, exPy, hz, en)));

    const rapBtn = document.getElementById('toneRapBtn');
    if (rapBtn) {
      rapBtn.addEventListener('click', () => speak('督，读，笃，度', rapBtn));
    }

    const toneModal = document.getElementById('soundToneModal');
    const toneClose = document.getElementById('soundToneClose');
    if (toneClose && toneModal) toneClose.addEventListener('click', () => { toneModal.hidden = true; });
    if (toneModal) toneModal.addEventListener('click', (e) => { if (e.target === toneModal) toneModal.hidden = true; });
    loadToneChains();
  }

  function init() {
    render();
    if ('speechSynthesis' in window) {
      pickVoice();
      speechSynthesis.onvoiceschanged = pickVoice;
      // 部分瀏覽器語音列表延遲載入；3 秒後仍無中文語音才提示
      setTimeout(() => { if (!pickVoice()) document.getElementById('voiceWarn').style.display = 'block'; }, 3000);
    }
    const form = document.getElementById('practiceForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        const v = document.getElementById('practiceInput').value.trim();
        if (!v) { e.preventDefault(); document.getElementById('practiceInput').focus(); }
      });
    }
  }

  if (document.readyState === 'complete') init();
  else document.addEventListener('DOMContentLoaded', init);
})();
