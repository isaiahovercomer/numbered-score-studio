// 歌詞：匯入 TXT 與「起音／節數／字數」即時統計。
import {writtenEvents} from './score-bridge.js';
import {parseVerses} from './word-export.js';
import {$} from './dom.js';
import {diagnoseLyrics, formatDiagnosis} from './lyrics-diagnose.js';
import {t, isEn, translateLyricText, translateMessage, onLangChange} from './i18n.js';

export function connectLyrics({getScore, installScore, status}) {
  async function importLyricFile(f) {
    if (!f) return;
    if (f.size > 100000) throw Error(t('lyricsTooBig'));
    let text = (await f.text()).replace(/^\uFEFF/, '');
    const s = getScore();
    if (text.trimStart().startsWith(s.title + '\n') || text.trimStart().startsWith(s.title + '\r\n'))
      text = text.trimStart().slice(s.title.length).trimStart();
    if (s.lyrics?.trim() && !confirm(t('lyricsConfirmReplace'))) return;
    s.lyrics = text;
    installScore(s);
    updateCount();
  }
  $('lyricFile').onchange = async e => {
    try {
      await importLyricFile(e.target.files[0]);
    } catch (e) {
      status(translateMessage(e.message), true);
    } finally {
      e.target.value = '';
    }
  };
  function updateCount() {
    try {
      const s = getScore(),
        count = writtenEvents(s).events.filter(e => e.midi !== null).length,
        verses = parseVerses(s.lyrics);
      const sep = isEn() ? ' / ' : '／';
      $('lyricCount').textContent = verses.length
        ? t('lyricsCountWithVerses', {
            attacks: count,
            verses: verses.length,
            counts: verses.map(v => v.length).join(sep)
          })
        : t('lyricsCountNone', {attacks: count});
      $('lyricDiag').textContent = translateLyricText(formatDiagnosis(diagnoseLyrics(s)));
    } catch {
      if ($('lyricCount')) $('lyricCount').textContent = '';
      if ($('lyricDiag')) $('lyricDiag').textContent = '';
    }
  }
  $('lyrics').addEventListener('input', updateCount);
  document.addEventListener('scorechange', updateCount);
  onLangChange(updateCount);
  return {updateCount, importLyricFile};
}
