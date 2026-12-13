import {connectAudioReview} from './audio-review.js';
// 工作室面板：把錄音分析、Word 匯出、歌詞、和弦四個功能區接到 app.js 提供的樂譜操作。
import {connectAnalysis} from './studio-analysis.js';
import {connectWordExport} from './studio-word.js';
import {connectLyrics} from './studio-lyrics.js';
import {connectChords} from './studio-chords.js';

export function connectStudio({
  getScore, installScore, confirmReplacement, status, download, lock, isBusy, onTranscribed,
  updateScore = installScore}) {
  const review = connectAudioReview(document.getElementById('sourcePlayer'));
  const chordState = {timeline: []};
  const analysis = connectAnalysis({installScore, confirmReplacement, status, lock, isBusy, chordState, onTranscribed});
  const word = connectWordExport({getScore, status, download});
  const {updateCount, importLyricFile} = connectLyrics({getScore, installScore: updateScore, status});
  connectChords({getScore, installScore: updateScore, status, download, chordState});
  return {
    updateCount,
    review,
    selectAudioFile: analysis.selectAudioFile,
    importLyricFile,
    wordOptions: word.wordOptions
  };
}

