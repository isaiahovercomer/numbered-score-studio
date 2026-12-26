// 介面語言與翻譯工具：已儲存的手動偏好優先，否則依系統首選語言（zh 開頭為繁中，其他為英文）。
import {UI_TEXT} from './i18n-dict.js';

export const LANG_KEY = 'lang';

export function normalizeLang(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (!v) return null;
  if (/^zh(?:[-_]|$)/.test(v)) return 'zh-Hant';
  if (/^en(?:[-_]|$)/.test(v)) return 'en';
  return null;
}

// 依系統「首選」語言：navigator.languages[0]（沒有時用 navigator.language）以 zh 開頭為繁中，其他為英文；
// 完全取不到語言資訊時維持繁中。
export function detectLanguage(nav = globalThis.navigator) {
  const list = Array.isArray(nav?.languages) ? nav.languages : [];
  const primary = list.length ? list[0] : nav?.language;
  if (typeof primary !== 'string' || !primary.trim()) return 'zh-Hant';
  return /^zh(?:[-_]|$)/i.test(primary.trim()) ? 'zh-Hant' : 'en';
}

export function readSavedLanguage(storage = globalThis.localStorage) {
  try {
    return normalizeLang(storage?.getItem?.(LANG_KEY));
  } catch {
    return null;
  }
}

export function resolveLanguage({storage = globalThis.localStorage, navigator = globalThis.navigator} = {}) {
  return readSavedLanguage(storage) || detectLanguage(navigator);
}

const isBrowser = () => typeof document !== 'undefined' && !!document.documentElement;
let currentLang = isBrowser() ? resolveLanguage() : 'zh-Hant';
const listeners = new Set();

export function getLang() {
  return currentLang;
}

export function isEn() {
  return currentLang === 'en';
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key, params = {}) {
  const dict = UI_TEXT[currentLang] || UI_TEXT['zh-Hant'];
  const raw = dict[key] ?? UI_TEXT['zh-Hant'][key] ?? key;
  return String(raw).replace(/\{(\w+)\}/g, (_, k) => (params[k] === undefined ? '' : String(params[k])));
}

export function sectionLabel(name) {
  if (name === 'verse') return t('secVerse');
  if (name === 'chorus') return t('secChorus');
  return name;
}

const CAT_KEYS = {'音高': 'catPitch', '拍數': 'catBeats', '和弦': 'catChord', '歌詞': 'catLyrics'};
export function categoryLabel(category) {
  return CAT_KEYS[category] ? t(CAT_KEYS[category]) : category;
}

export function formatFontName(font) {
  if (!isEn()) return font;
  if (font === '新細明體') return 'PMingLiU';
  if (font === '標楷體') return 'DFKai-SB';
  return font;
}

function translateWhere(text) {
  return text
    .replace(/主歌/g, 'Verse ')
    .replace(/副歌/g, 'Chorus ')
    .replace(/第 (\d+) 小節第 ([\d.]+) 拍（全曲第 (\d+) 小節）/g, 'bar $1, beat $2 (song bar $3)')
    .replace(/第 (\d+) 小節第 ([\d.]+) 拍/g, 'bar $1, beat $2');
}

const EXACT_EN_ERRORS = {
  '請選擇大調調性。': 'Please select a major key.',
  '每個音符拍數需大於 0，且不超過 32。': 'Each note duration must be greater than 0 and at most 32 beats.',
  '音高超出可用範圍。': 'Pitch is out of the supported range.',
  '樂譜缺少 sections 或 form。': 'Score is missing sections or form.',
  '此樂譜含自訂額外聲部，請先用原技能輸出；網頁版尚不支援此格式。':
    'This score includes custom extra parts not supported in the web studio yet.',
  '辨識備註格式不正確。': 'Invalid recognition notes format.',
  '段落數量過多。': 'Too many sections or form entries.',
  '樂譜段落格式不正確。': 'Invalid score section format.',
  '目前支援 C 到 B 的大調，請先轉為大調音階表示。': 'Only major keys C through B are supported.',
  '速度請設定為 40–200 BPM。': 'Tempo must be between 40 and 200 BPM.',
  '速度需為 40–200 BPM。': 'Tempo must be between 40 and 200 BPM.',
  '拍號格式不正確。': 'Invalid time signature format.',
  '缺少有效的音符資料。': 'Missing valid note data.',
  '不支援此調性。': 'Unsupported key.',
  '音符時間不連續或數值無效。': 'Note timings are discontinuous or invalid.',
  'Word 暫支援十六分音符格線，請修正非整格拍數。':
    'Word export currently supports a 16th-note grid; please adjust fractional beats.',
  'MusicXML 暫支援十六分音符格線，請修正非整格拍數。':
    'MusicXML export currently supports a 16th-note grid; please adjust fractional beats.',
  '連結延音與前音不符，請重新校對。': 'Tied note does not match the previous pitch; please proofread.',
  '和弦拍點超出小節。': 'Chord beat position exceeds bar length.',
  '和弦請用 F@0 C7@2，拍點從 0 起算且不能重複。':
    'Format chords as F@0 C7@2 with unique beat positions starting from 0.',
  '和弦位置無效。': 'Invalid chord position.',
  '原稿詞音位置不完整，請重新校對。': 'Original lyric-to-note positions are incomplete; please proofread.',
  '紙張只支援 Letter 或 A4。': 'Only Letter and A4 paper sizes are supported.',
  '節次樣式只支援圈圈數字或中文數字。': 'Only circled numbers or Chinese numerals are supported for stanza marks.',
  '歌詞排法只支援逐字方塊或內文整句。': 'Only character boxes or inline lines are supported for lyric layout.',
  'Word 字型版暫限中音及高低各一個八度；請先移調或校正音高。':
    'Word 01SMN notation supports the middle octave plus one octave up/down; please transpose or adjust pitch.',
  '草稿格式不支援': 'Unsupported draft format.',
  '請填入起點與終點秒數。': 'Enter both start and end times in seconds.',
  '區間須在錄音範圍內，且終點至少比起點晚 0.5 秒。':
    'Range must be within the recording, with end at least 0.5 s after start.',
  '小節拍數無效。': 'Invalid bar beat count.',
  '目前曲式中沒有選定的段落或遍次。': 'Selected section or pass is not in the song form.',
  '此小節已超過辨識時間表，請指定錄音 BPM 來估算。':
    'This bar is past the transcription timeline; specify a recording BPM to estimate.',
  '請先載入原錄音，並確認起點與 BPM。': 'Load the original recording first and verify offset and BPM.',
  '小節起點已超過下一個校準點，請核對段落起點與速度。':
    'Bar start passes the next calibration anchor; check section offset and tempo.',
  '這一小節不在錄音範圍內，請核對起點、BPM 或遍次。':
    'This bar is outside the recording range; check offset, BPM, or pass.',
  '起點須在錄音範圍內。': 'Start time must be within the recording duration.',
  '較晚段落的起點必須晚於前一個校準點。': 'A later section start must be after the previous calibration point.',
  '無法找到足夠的穩定單音，請使用清楚的獨奏錄音。':
    'Not enough steady solo notes found. Please use a clear monophonic recording.'
};

export function translateMessage(text) {
  if (!isEn() || !text) return text;
  const s = String(text);
  if (EXACT_EN_ERRORS[s]) return EXACT_EN_ERRORS[s];
  let m;
  if ((m = s.match(/^和弦過密：第 (.+) 行$/))) {
    return `Chords crowded on line(s): ${m[1].replace(/、/g, ', ')}`;
  }
  if ((m = s.match(/^檔案超過 (\d+) MB，請剪短錄音，或改用 MP3／M4A。$/))) {
    return `File exceeds ${m[1]} MB. Trim the recording or convert to MP3/M4A.`;
  }
  if ((m = s.match(/^錄音超過 (\d+) 分鐘（目前 (\d+) 分 (\d+) 秒），請剪短錄音後再試。$/))) {
    return `Recording exceeds ${m[1]} min (currently ${m[2]}m ${m[3]}s). Trim and try again.`;
  }
  if ((m = s.match(/^無法讀取音符「(.+)」，例如 1:0\.5 或 5,。$/))) {
    return `Cannot parse note "${m[1]}". Use notation like 1:0.5 or 5,.`;
  }
  if ((m = s.match(/^不支援和弦「(.+)」。可用 F、Bb、Dm、G7、Dm6、Cadd9、D7sus4、C\/E 等。$/))) {
    return `Unsupported chord "${m[1]}". Examples: F, Bb, Dm, G7, Dm6, Cadd9, D7sus4, C/E.`;
  }
  if ((m = s.match(/^找不到段落 (.+)。$/))) return `Section "${m[1]}" not found.`;
  if ((m = s.match(/^(.+) 第 (\d+) 小節沒有音符。$/))) {
    return `${sectionLabel(m[1])} bar ${m[2]} has no notes.`;
  }
  if ((m = s.match(/^(.+) 第 (\d+) 小節有無效音符。$/))) {
    return `${sectionLabel(m[1])} bar ${m[2]} contains an invalid note.`;
  }
  if ((m = s.match(/^(.+) 第 (\d+) 小節應為 ([\d.]+) 拍，目前 ([\d.]+) 拍。$/))) {
    return `${sectionLabel(m[1])} bar ${m[2]} should have ${m[3]} beats, currently ${m[4]}.`;
  }
  if ((m = s.match(/^單次輸出上限為 (\d+) 分鐘、(\d+) 小節。請減少遍數。$/))) {
    return `Single export limit is ${m[1]} min and ${m[2]} bars. Reduce repeats.`;
  }
  if ((m = s.match(/^和弦 (.+) 音高無效。$/))) return `Chord ${m[1]} has invalid pitches.`;
  if ((m = s.match(/^音符數超過 (\d+) 上限，請剪短錄音後再試。$/))) {
    return `Note count exceeds limit (${m[1]}). Trim the recording and retry.`;
  }
  if (s.startsWith('歌詞需逐字對位')) {
    return translateLyricText(s);
  }
  return translateLyricText(s);
}

export function translateLyricText(text) {
  if (!isEn() || !text) return text;
  return String(text)
    .split('\n')
    .map(line => {
      let out = line;
      out = out.replace(
        /^歌詞需逐字對位：全曲有 (\d+) 個起音，但第 (\d+) 節有 (\d+) 字。請修正後再匯出。/,
        'Lyrics must align one-to-one: score has $1 sounding notes, but stanza $2 has $3 chars. Fix before exporting.'
      );
      out = out.replace(
        /第 (\d+) 節沒有可對位的字（只有標點或節標）。/,
        'Stanza $1 has no alignable characters (only punctuation or stanza marks).'
      );
      out = out.replace(
        /第 (\d+) 節少 (\d+) 字：歌詞到第 (\d+) 個起音就用完了，從(.+)起的 (\d+) 個起音沒有字。/,
        (_, v, d, cnt, w, d2) =>
          `Stanza ${v} is short by ${d} char(s): runs out at note ${cnt}; ` +
          `${d2} note(s) from ${translateWhere(w)} have no lyrics.`
      );
      out = out.replace(
        /全曲沒有起音（只有休止），但第 (\d+) 節有 (\d+) 字。/,
        'The score has no sounding notes (rests only), but stanza $1 has $2 char(s).'
      );
      out = out.replace(
        /第 (\d+) 節多 (\d+) 字：全曲只有 (\d+) 個起音，從第 (\d+) 個字「(.+)」起的 (\d+) 個字沒有音可放（最後一個起音在(.+)）。/,
        (_, v, d, n, idx, ch, d2, w) =>
          `Stanza ${v} has ${d} extra char(s): score has ${n} sounding notes; ` +
          `${d2} char(s) from #${idx} "${ch}" have no notes (last note at ${translateWhere(w)}).`
      );
      out = out.replace(
        /第 (\d+) 節第 (\d+) 行 (\d+) 字，第 (\d+) 節同一行 (\d+) 字（差 (-?\d+) 字）。/,
        'Stanza $1 line $2 has $3 chars vs. $5 in stanza $4 (diff $6).'
      );
      out = out.replace(
        /第 (\d+) 節有 (\d+) 行，第 (\d+) 節有 (\d+) 行，行數不同，請先對齊分行。/,
        'Stanza $1 has $2 lines while stanza $3 has $4 lines; align line breaks first.'
      );
      out = out.replace(
        /字數等於「起音 (\d+)＋延音連結 (\d+)」：延音連結後的音不另配字，是否把延音也配了字？/,
        'Count equals "$1 attacks + $2 ties": tied continuations do not take a character—were ties given lyrics?'
      );
      out = out.replace(
        /每一節都(少|多) (\d+) 字：較可能是樂譜起音數有誤（例如漏標延音連結、多切了音），而不是歌詞打錯。/,
        (_, dir, d) =>
          `Every stanza is ${dir === '少' ? 'short by' : 'over by'} ${d} char(s): ` +
          'check note ties or split notes in the score rather than lyric typos.'
      );
      out = out.replace(/^…另有 (\d+) 則$/, '… and $1 more');
      return out;
    })
    .join('\n');
}

export function applyDomTranslations(doc = document) {
  if (!doc?.documentElement) return;
  doc.documentElement.lang = currentLang;
  doc.title = t('pageTitle');
  const desc = doc.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', t('pageDesc'));
  for (const el of doc.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of doc.querySelectorAll('[data-i18n-html]')) {
    el.innerHTML = t(el.dataset.i18nHtml);
  }
  for (const el of doc.querySelectorAll('[data-i18n-placeholder]')) {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  }
  for (const el of doc.querySelectorAll('[data-i18n-aria]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  }
  for (const el of doc.querySelectorAll('[data-i18n-alt]')) {
    el.setAttribute('alt', t(el.dataset.i18nAlt));
  }
  const toggle = doc.getElementById('langToggle');
  if (toggle) {
    toggle.textContent = t('langToggleText');
    toggle.setAttribute('aria-label', t('langToggleAria'));
    toggle.setAttribute('title', t('langToggleAria'));
    toggle.setAttribute('aria-pressed', String(currentLang === 'en'));
  }
}

export function setLang(lang, {persist = true, doc = globalThis.document, storage = globalThis.localStorage} = {}) {
  const next = normalizeLang(lang) || 'zh-Hant';
  currentLang = next;
  if (persist) {
    try {
      storage?.setItem?.(LANG_KEY, next);
    } catch {}
  }
  if (doc?.documentElement) applyDomTranslations(doc);
  for (const fn of listeners) {
    try {
      fn(next);
    } catch {}
  }
  return next;
}

export function toggleLang() {
  return setLang(currentLang === 'zh-Hant' ? 'en' : 'zh-Hant');
}

export function initI18n(doc = globalThis.document) {
  currentLang = resolveLanguage();
  if (doc?.documentElement) {
    applyDomTranslations(doc);
    const toggle = doc.getElementById('langToggle');
    if (toggle && !toggle.dataset.i18nBound) {
      toggle.dataset.i18nBound = '1';
      toggle.addEventListener('click', () => toggleLang());
    }
  }
  return currentLang;
}
