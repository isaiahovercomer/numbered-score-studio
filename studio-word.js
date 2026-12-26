// Word 匯出面板：版式選項、說明文字、匯出與官方用字回報。
import {connectSheetPreview} from './sheet-preview.js';
import {exportScorePdfBlob} from './pdf-export.js';
import {wordBlob, layout, PRESETS, PAPERS, wordingHints, wordingChanges, describeChanges} from './word-export.js';
import {$} from './dom.js';
import {explainLyricError} from './lyrics-diagnose.js';
import {t, isEn, formatFontName, translateMessage, onLangChange} from './i18n.js';

export function connectWordExport({getScore, status, download}) {
  let lastWarnings = [];
  const wordOptions = () => ({
    preset: $('wordPreset').value,
    paper: $('wordPaper').value,
    verseMarks: $('wordMarks').value,
    tempo: $('wordTempo').checked,
    wording: $('wordWording').checked,
    lyricLayout: $('wordLyricLayout').value
  });
  const wordHint = () => {
    const o = wordOptions(),
      p = PRESETS[o.preset];
    const fontDesc =
      o.lyricLayout === 'continuous'
        ? t('wordHintContinuousFont')
        : o.lyricLayout === 'inline'
          ? t('wordHintInlineFont')
          : t('wordHintBoxesFont', {font: formatFontName(p.textFont)});
    $('wordHint').innerHTML =
      t('wordHintLine1', {paper: PAPERS[o.paper].name, fontDesc}) + '<br>' + t('wordHintLine2');
    for (const warning of lastWarnings) {
      $('wordHint').append(document.createElement('br'), document.createTextNode(translateMessage(warning)));
    }
  };
  wordHint();
  onLangChange(wordHint);
  $('wordPreset').onchange = () => {
    const p = PRESETS[$('wordPreset').value];
    $('wordPaper').value = p.paper;
    $('wordMarks').value = p.verseMarks;
    $('wordTempo').checked = p.tempo;
    $('wordWording').checked = p.wording;
    $('wordLyricLayout').value = p.lyricLayout;
    lastWarnings = [];
    wordHint();
  };
  for (const id of ['wordPaper', 'wordMarks', 'wordTempo', 'wordWording', 'wordLyricLayout'])
    $(id).onchange = () => {
      lastWarnings = [];
      wordHint();
    };
  $('exportWord').onclick = () => {
    let s;
    try {
      s = getScore();
      const o = wordOptions();
      lastWarnings = layout(s, o).warnings;
      wordHint();
      download(wordBlob(s, o), (s.title || '詞譜') + '_' + PAPERS[o.paper].name + '.docx');
      const text = (s.title || '') + '\n\n' + (s.lyrics || ''),
        changes = wordingChanges(s, o),
        hints = wordingHints(text, {applied: o.wording}),
        sep = isEn() ? '; ' : '；',
        shown = hints.slice(0, 4).join(sep) + (hints.length > 4 ? t('wordStatusMore', {n: hints.length}) : '');
      const parts = [t('wordStatusBase', {font: formatFontName(PRESETS[o.preset].textFont)})];
      if (o.wording) {
        parts.push(
          changes.length ? t('wordStatusApplied', {changes: describeChanges(changes)}) : t('wordStatusNoChange')
        );
      }
      if (hints.length) {
        parts.push(o.wording ? t('wordStatusConfirm', {hints: shown}) : t('wordStatusRemind', {hints: shown}));
      }
      status(parts.join(isEn() ? ' ' : ''));
    } catch (e) {
      status(translateMessage(s ? explainLyricError(e, s) : e.message), true);
    }
  };
  const pdfBtn = $('exportPdf');
  if (pdfBtn) {
    pdfBtn.onclick = async () => {
      let s;
      try {
        s = getScore();
        const o = wordOptions();
        status(t('pdfStatusRendering'));
        const blob = await exportScorePdfBlob(s, o);
        const safe = (s.title || '詞譜').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 70);
        download(blob, safe + '.pdf');
        status(t('pdfStatusDone'));
      } catch (e) {
        status(translateMessage(s ? explainLyricError(e, s) : e.message), true);
      }
    };
  }
  connectSheetPreview({
    getScore,
    options: wordOptions,
    download: () => $('exportWord').click(),
    report: (e, score) => status(translateMessage(score ? explainLyricError(e, score) : e.message), true)
  });
  return {wordOptions};
}
