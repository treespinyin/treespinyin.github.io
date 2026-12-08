/**
 * Minimal runtime bridge so ../js/studio-pinyin.js runs natively
 * on the standalone Classics Reader page without loading the AI Translator studio.
 */
var currentLang = (function () {
  try {
    return localStorage.getItem('tp_classics_ui_lang') === 'zh' ? 'zh' : 'en';
  } catch (e) {
    return 'en';
  }
})();

var currentScriptMode = (function () {
  try {
    return localStorage.getItem('tp_script_mode') === 'simp' ? 'simp' : 'trad';
  } catch (e) {
    return 'trad';
  }
})();

var activeEditCol = null;
var studioRecordPopups = false;

var userCustomEdits = (function () {
  try {
    return JSON.parse(localStorage.getItem('tp_custom_char_edits_v2') || '{}') || {};
  } catch (e) {
    return {};
  }
})();

function syncStudioRowVisibility() {}
function renderMnemonicsPack() {}
function checkAndRemindProfanity() { return false; }

function speakNativeBrowserTTS(text) {
  if (!text || typeof window.speechSynthesis === 'undefined') return;
  try {
    if (window.ClassicsAudio && typeof window.ClassicsAudio.stop === 'function') {
      window.ClassicsAudio.stop();
    }
    window.speechSynthesis.cancel();
    const cleanTxt = String(text).trim();
    const isSingleChar = cleanTxt.length === 1 && /[\u4e00-\u9fa5]/.test(cleanTxt);
    const utter = new SpeechSynthesisUtterance(isSingleChar ? `${cleanTxt}。` : cleanTxt);
    const twVoice = (window.TreesTextUtils && typeof window.TreesTextUtils.pickTaiwanFemaleVoice === 'function')
      ? window.TreesTextUtils.pickTaiwanFemaleVoice()
      : null;
    if (twVoice) {
      utter.voice = twVoice;
      utter.lang = twVoice.lang || 'zh-TW';
    } else {
      utter.lang = 'zh-TW';
    }
    utter.rate = isSingleChar ? 1.0 : 0.86;
    utter.pitch = isSingleChar ? 1.0 : 1.04;
    window.speechSynthesis.speak(utter);
  } catch (e) {}
}

function speakSingleOrSentence(text) {
  if (!text) return;
  speakNativeBrowserTTS(text);
}
