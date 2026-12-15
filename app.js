import {connectReviewList} from './review-list.js';
import {connectBarListening} from './bar-listening.js';
import {connectMobileWorkspace} from './mobile-workspace.js';
import {connectTour} from './tour.js';
import {connectProjectSession} from './project-session.js';
import {connectStudio} from './studio.js';
import {fromTranscription, parseChordChanges} from './score-bridge.js';
import {parseNotes, formatNotes, chordVoicing, validateScore, midiBytes} from './music.js';
import {renderAudio} from './audio.js';
import {sunoPreset, sunoFileName, sunoSizeWarning} from './suno-preset.js';
import {musicXmlBlob} from './musicxml.js';
import {explainLyricError} from './lyrics-diagnose.js';
import {$} from './dom.js';
import {buildMixer} from './mixer.js';
import {transposeScore, buildForm} from './score-edit.js';
import {registerModelContext} from './webmcp.js';
import {initI18n, t, sectionLabel, translateMessage, onLangChange} from './i18n.js';
import {previewPages} from './preview-score.js';
import {renderPreviewPageSvg, loadLocalNotationFont} from './sheet-preview.js';
import {
  detectImportKind,
  openPdfDocument,
  parsePageSelection,
  renderPdfPageToDataUrl,
  mergeRecognizedScores
} from './pdf-import.js';

initI18n();

let session, listening, checklist, studio;
let score = null,
  current = null,
  config = {},
  imageData = null,
  pdfDoc = null,
  playUrl = null,
  imageUrl = null,
  lastPreviewMode = null,
  busy = false,
  liveModel = null,
  livePage = 0,
  liveFont = false,
  liveTimer = null;

const mix = {melody: 1, arpeggio: 1, cello: 1, violin: 1, flute: 1};
const label = n => sectionLabel(n);

function status(text, error = false) {
  $('status').textContent = error ? translateMessage(text) : text;
  $('status').classList.toggle('error', error);
}

function invalidate() {
  if (playUrl) {
    URL.revokeObjectURL(playUrl);
    playUrl = null;
  }
  lastPreviewMode = null;
  $('player').pause();
  $('player').removeAttribute('src');
  $('player').hidden = true;
  $('download').hidden = true;
}

function createBlankScore() {
  const rawKey = $('key').value;
  const key = !rawKey || rawKey === 'auto' ? 'F' : rawKey;
  const rawMeter = $('meter').value;
  const meter = (!rawMeter || rawMeter === 'auto' ? '4/4' : rawMeter).split('/').map(Number);
  const bpm = Math.max(40, Math.min(200, Number($('bpm').value) || 88));
  const beats = (meter[0] * 4) / meter[1];
  const title = $('title').value.trim() || t('untitledScore');
  const bars = Array.from({length: 4}, () => ({chord: key, notes: [[null, beats]]}));
  return {
    title,
    key,
    bpm,
    meter,
    sections: {verse: bars},
    form: [{section: 'verse', intensity: 1}],
    chords: {[key]: chordVoicing(key)},
    lyrics: '',
    warnings: []
  };
}

function syncVisibility() {
  const hasScore = !!score;
  $('emptyState').hidden = hasScore;
  $('editorBody').hidden = !hasScore;
  if (!hasScore) {
    $('scoreSummary').textContent = '';
    $('barCount').textContent = '';
    $('duration').textContent = '—';
  }
}

function renderLivePreview() {
  const stage = $('livePreviewStage');
  const info = $('livePageInfo');
  const note = $('livePreviewNote');
  const prevBtn = $('livePrevPage');
  const nextBtn = $('liveNextPage');
  if (!stage) return;
  if (!score) {
    liveModel = null;
    stage.innerHTML = `<p class="hint">${t('livePreviewEmpty')}</p>`;
    if (info) info.textContent = '';
    if (note) note.textContent = '';
    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = true;
    return;
  }
  try {
    const s = currentScore();
    const opts = studio?.wordOptions ? studio.wordOptions() : {};
    liveModel = previewPages(s, opts);
    if (livePage >= liveModel.pages.length) livePage = Math.max(0, liveModel.pages.length - 1);
    const {svg} = renderPreviewPageSvg(liveModel, livePage, {font: liveFont});
    stage.replaceChildren(svg);
    if (info) info.textContent = `${livePage + 1} / ${liveModel.pages.length}`;
    if (prevBtn) prevBtn.disabled = livePage <= 0;
    if (nextBtn) nextBtn.disabled = livePage >= liveModel.pages.length - 1;
    if (note) {
      note.textContent = liveModel.warnings.map(translateMessage).join(' ');
    }
  } catch (e) {
    liveModel = null;
    if (info) info.textContent = '';
    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = true;
    if (note) note.textContent = translateMessage(score ? explainLyricError(e, score) : e.message);
  }
}

function scheduleLivePreview() {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(renderLivePreview, 120);
}

function refreshScoreMeta() {
  syncVisibility();
  if (!score) return;
  $('scoreSummary').textContent = `${score.key} · ${score.meter.join('/')} · ${score.bpm} BPM`;
  try {
    const v = validateScore(score);
    $('duration').textContent =
      `${Math.floor(Math.round(v.seconds) / 60)}:${String(Math.round(v.seconds) % 60).padStart(2, '0')}`;
    $('barCount').textContent = t('barCount', {n: v.bars});
  } catch {
    $('duration').textContent = t('durationNeedsFix');
  }
  $('formChips').replaceChildren(
    ...score.form.map(f => {
      const s = document.createElement('span');
      s.textContent = label(f.section);
      return s;
    })
  );
}

function changed() {
  listening?.update();
  session?.capture();
  invalidate();
  refreshScoreMeta();
  if (score) {
    try {
      validateScore(score);
      status(t('statusUpdated'));
    } catch (e) {
      $('duration').textContent = t('durationNeedsFix');
      status(e.message, true);
    }
  }
  scheduleLivePreview();
}

function editor() {
  if (!score) {
    syncVisibility();
    return;
  }
  listening?.update();
  $('sectionTabs').replaceChildren(
    ...Object.keys(score.sections).map(s => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label(s);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(s === current));
      b.onclick = () => {
        current = s;
        editor();
      };
      return b;
    })
  );
  $('measures').replaceChildren(
    ...score.sections[current].map((bar, i) => {
      const row = document.createElement('div');
      row.className = 'measure';
      const n = document.createElement('button');
      n.type = 'button';
      n.className = 'bar-number';
      n.setAttribute('aria-label', t('barAriaPlay', {sec: label(current), n: i + 1}));
      n.onclick = () => listening?.play(i);
      n.textContent = String(i + 1).padStart(2, '0');
      const ch = document.createElement('input');
      ch.value = bar.chordChanges?.length
        ? bar.chordChanges.map(c => c.text + (c.beat ? '@' + c.beat.toFixed(2).replace(/\.?0+$/, '') : '')).join(' ')
        : bar.chord || '';
      ch.setAttribute('aria-label', t('barAriaChord', {sec: label(current), n: i + 1}));
      const note = document.createElement('input');
      note.value = formatNotes(bar.notes, score.key);
      note.setAttribute('aria-label', t('barAriaNotes', {sec: label(current), n: i + 1}));
      const total = document.createElement('span');
      total.className = 'beat-total';
      const check = () => {
        const sum = bar.notes.reduce((a, x) => a + x[1], 0);
        const expected = bar.beats ?? (score.meter[0] * 4) / score.meter[1];
        total.textContent = `${sum}/${expected}`;
        row.classList.toggle('bad', Math.abs(sum - expected) > 0.00001);
      };
      check();
      note.oninput = note.onchange = () => {
        try {
          bar.notes = parseNotes(note.value, score.key);
          delete bar.tieFrom;
          delete bar._invalid;
          check();
          changed();
        } catch (e) {
          bar._invalid = true;
          row.classList.add('bad');
          invalidate();
          session?.update();
          status(e.message, true);
        }
      };
      ch.oninput = ch.onchange = () => {
        try {
          const changes = parseChordChanges(ch.value, bar.beats ?? (score.meter[0] * 4) / score.meter[1]);
          score.chords ??= {};
          for (const c of changes) score.chords[c.text] = chordVoicing(c.text);
          bar.chordChanges = changes;
          bar.chord = changes[0]?.text || '';
          delete bar._chordInvalid;
          changed();
        } catch (e) {
          bar._chordInvalid = true;
          invalidate();
          session?.update();
          status(e.message, true);
        }
      };
      row.addEventListener('focusin', () => checklist?.select(i));
      row.append(n, ch, note, total);
      return row;
    })
  );
  checklist?.render();
}

function installScore(s, keepAlignment = false) {
  validateScore(s);
  if (!keepAlignment) listening?.clearMap();
  score = structuredClone(s);
  current = Object.keys(score.sections)[0];
  livePage = 0;
  $('title').value = score.title || t('untitledScore');
  $('key').value = score.key;
  $('meter').value = score.meter.join('/');
  $('bpm').value = score.bpm;
  $('singText').value = '';
  $('singVerse').value = '0';
  $('lyrics').value = score.lyrics || '';
  $('warnings').textContent = (score.warnings || []).join('\n');
  const secs = Object.keys(score.sections);
  const first = secs[0];
  $('repeats').value = score.form.filter(f => f.section === first).length || 1;
  $('finalChorus').checked = score.form.length > 1 && score.form.length % secs.length === 1;
  editor();
  changed();
  document.dispatchEvent(new Event('scorechange'));
}

function confirmReplacement() {
  return !score || confirm(t('confirmReplace'));
}

async function example() {
  if (busy) return;
  try {
    const r = await fetch('./example.json');
    if (!r.ok) throw Error(t('errExampleLoad'));
    const next = await r.json();
    if (confirmReplacement()) installScore(next);
  } catch (e) {
    status(e.message, true);
  }
}

function currentScore() {
  if (!score) throw Error(t('errNoScoreYet'));
  if (!Number.isInteger(Number($('repeats').value)) || Number($('repeats').value) < 1 || Number($('repeats').value) > 8)
    throw Error(t('errRepeatsRange'));
  if (
    Object.values(score.sections)
      .flat()
      .some(b => b._invalid || b._chordInvalid)
  )
    throw Error(t('errFixInvalid'));
  validateScore(score);
  return structuredClone(score);
}

function form() {
  if (!score) return;
  const n = Number($('repeats').value);
  if (!Number.isInteger(n) || n < 1 || n > 8) {
    session?.update();
    status(t('errRepeatsRange'), true);
    return;
  }
  score.form = buildForm(score.sections, n, $('finalChorus').checked);
  changed();
}

function download(blob, name) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function safeName() {
  return (score?.title || 'score').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 70);
}

function lock(value) {
  busy = value;
  for (const el of document.querySelectorAll('input,select,textarea,button')) el.disabled = value;
  $('recognize').disabled = value || (!imageData && !pdfDoc) || !config.recognitionEndpoint;
  session?.update();
}

async function render(preview) {
  if (busy) return;
  try {
    const s = currentScore();
    const mode = $('mode').value;
    lock(true);
    invalidate();
    $('progress').hidden = false;
    if (!preview && validateScore(s).seconds > 300) {
      status(t('statusLongRender'));
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const blob = await renderAudio(s, mode, {...mix}, preview, (v, text) => {
      $('progress').value = v;
      status(text);
    });
    playUrl = URL.createObjectURL(blob);
    lastPreviewMode = preview;
    $('player').src = playUrl;
    $('player').hidden = false;
    $('download').href = playUrl;
    $('download').download = safeName() + (preview ? '_試聽' : '_完整') + '.mp3';
    $('download').textContent = preview ? t('downloadPreviewMp3') : t('downloadFullMp3');
    $('download').hidden = false;
    $('progress').value = 100;
    status(preview ? t('statusPreviewDone') : t('statusFullDone'));
  } catch (e) {
    status(e.message, true);
  } finally {
    lock(false);
    $('progress').hidden = true;
  }
}

async function renderSuno() {
  if (busy) return;
  try {
    const s = currentScore();
    const preset = sunoPreset();
    Object.assign(mix, preset.mix);
    mixerCtrl.sync();
    const mode = $('mode').value;
    lock(true);
    invalidate();
    $('progress').hidden = false;
    if (validateScore(s).seconds > 300) {
      status(t('statusLongRender'));
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const blob = await renderAudio(
      s,
      mode,
      {...mix},
      false,
      (v, text) => {
        $('progress').value = v;
        status(text);
      },
      {channels: preset.channels, kbps: preset.kbps}
    );
    const name = sunoFileName(safeName());
    playUrl = URL.createObjectURL(blob);
    lastPreviewMode = 'suno';
    $('player').src = playUrl;
    $('player').hidden = false;
    $('download').href = playUrl;
    $('download').download = name;
    $('download').textContent = t('downloadSunoMp3');
    $('download').hidden = false;
    $('progress').value = 100;
    download(blob, name);
    const warn = sunoSizeWarning(blob.size);
    status(warn || t('statusSunoDone'), !!warn);
  } catch (e) {
    status(e.message, true);
  } finally {
    lock(false);
    $('progress').hidden = true;
  }
}

async function handleJsonFile(f) {
  if (!f) return;
  if (f.size > 1024 * 1024) throw Error(t('errJsonSize'));
  const data = JSON.parse(await f.text());
  if (!confirmReplacement()) return;
  installScore(data.notes ? fromTranscription(data) : data);
  if (
    Object.values(score.sections)
      .flat()
      .some(b => !b.chord)
  ) {
    $('mode').value = 'melody';
  }
  studio.updateCount();
}

async function handlePdfUpload(file) {
  if (pdfDoc) {
    await pdfDoc.destroy?.().catch?.(() => {});
    pdfDoc = null;
  }
  imageData = null;
  $('imageImportBox').hidden = false;
  const doc = await openPdfDocument(file);
  pdfDoc = doc;
  const preview = await renderPdfPageToDataUrl(doc, 1, {targetScale: 1.4});
  $('scoreImage').src = preview.dataUrl;
  $('scoreImage').hidden = false;
  $('pdfControls').hidden = false;
  $('pdfPages').value = '1';
  $('pdfInfo').textContent = t('pdfLoadedStatus', {pages: doc.numPages});
  $('recognize').disabled = !config.recognitionEndpoint;
  status(config.recognitionEndpoint ? t('pdfLoadedStatus', {pages: doc.numPages}) : t('statusImageNoAi'));
}

async function handleImageOrPdfFile(f) {
  if (!f) return;
  if (detectImportKind(f) === 'pdf') {
    await handlePdfUpload(f);
    return;
  }
  if (pdfDoc) {
    await pdfDoc.destroy?.().catch?.(() => {});
    pdfDoc = null;
  }
  $('pdfControls').hidden = true;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 6 * 1024 * 1024) {
    throw Error(t('errImageSpec'));
  }
  $('imageImportBox').hidden = false;
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = URL.createObjectURL(f);
  $('scoreImage').src = imageUrl;
  $('scoreImage').hidden = false;
  imageData = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(f);
  });
  $('recognize').disabled = !config.recognitionEndpoint;
  status(config.recognitionEndpoint ? t('statusImageReady') : t('statusImageNoAi'));
}

async function handleUnifiedFile(file) {
  if (!file) return;
  const kind = detectImportKind(file);
  try {
    if (kind === 'audio') {
      $('imageImportBox').hidden = true;
      listening?.clearMap();
      studio.selectAudioFile(file);
    } else if (kind === 'image' || kind === 'pdf') {
      await handleImageOrPdfFile(file);
    } else if (kind === 'json') {
      await handleJsonFile(file);
    } else if (kind === 'lyrics') {
      if (!score) installScore(createBlankScore());
      await studio.importLyricFile(file);
    } else {
      throw Error(t('errUnsupportedFile'));
    }
  } catch (e) {
    status(translateMessage(e.message), true);
  }
}

async function recognizeImageData(dataUrl) {
  const notation = $('notationMode')?.value || 'auto';
  const r = await fetch(config.recognitionEndpoint, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({image: dataUrl, notation}),
    signal: AbortSignal.timeout(120000)
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || t('errAiUnavailable'));
  return result.score;
}

onLangChange(() => {
  if (score) {
    editor();
    refreshScoreMeta();
  }
  renderLivePreview();
  if (!config.recognitionEndpoint) $('aiInfo').textContent = t('aiInfoDisabled');
  if (lastPreviewMode !== null) {
    $('download').textContent =
      lastPreviewMode === 'sing' ? t('singDownload') : lastPreviewMode === 'suno'
        ? t('downloadSunoMp3')
        : lastPreviewMode
          ? t('downloadPreviewMp3')
          : t('downloadFullMp3');
  }
});

const mixerCtrl = buildMixer($('mixer'), mix, invalidate);
$('loadExample').onclick = example;
$('emptyLoadExample').onclick = example;
$('createBlank').onclick = () => {
  if (confirmReplacement()) installScore(createBlankScore());
};

$('unifiedFile').onchange = async e => {
  await handleUnifiedFile(e.target.files[0]);
  e.target.value = '';
};
const dropzone = $('unifiedDropzone');
const setDropActive = active => {
  dropzone.classList.toggle('drag-over', active);
  dropzone.classList.toggle('dragover', active);
};
dropzone.addEventListener('dragenter', e => {
  e.preventDefault();
  setDropActive(true);
});
dropzone.addEventListener('dragover', e => {
  e.preventDefault();
  setDropActive(true);
});
dropzone.addEventListener('dragleave', e => {
  if (!e.relatedTarget || !dropzone.contains(e.relatedTarget)) setDropActive(false);
});
dropzone.addEventListener('drop', async e => {
  e.preventDefault();
  setDropActive(false);
  await handleUnifiedFile(e.dataTransfer?.files?.[0]);
});

$('title').oninput = $('title').onchange = () => {
  if (!score) return;
  score.title = $('title').value;
  changed();
};
$('bpm').oninput = $('bpm').onchange = () => {
  if (!score || $('bpm').value === '') return;
  score.bpm = Number($('bpm').value);
  changed();
};
$('meter').onchange = () => {
  if (!score || $('meter').value === 'auto') return;
  score.meter = $('meter').value.split('/').map(Number);
  editor();
  changed();
};
$('key').onchange = () => {
  if (!score || $('key').value === 'auto') return;
  transposeScore(score, $('key').value);
  editor();
  changed();
};
$('repeats').oninput = $('repeats').onchange = form;
$('finalChorus').onchange = form;
$('mode').onchange = changed;
$('lyrics').oninput = () => {
  if (!score) return;
  if (lastPreviewMode === 'sing') invalidate();
  score.lyrics = $('lyrics').value;
  session?.schedule();
  scheduleLivePreview();
};
$('addBar').onclick = () => {
  if (!score) return;
  score.sections[current].push({chord: score.key, notes: [[null, (score.meter[0] * 4) / score.meter[1]]]});
  editor();
  changed();
};
$('livePrevPage').onclick = () => {
  if (livePage > 0) {
    livePage--;
    renderLivePreview();
  }
};
$('liveNextPage').onclick = () => {
  if (liveModel && livePage < liveModel.pages.length - 1) {
    livePage++;
    renderLivePreview();
  }
};
for (const id of ['wordPreset', 'wordPaper', 'wordMarks', 'wordTempo', 'wordWording', 'wordLyricLayout']) {
  $(id)?.addEventListener('change', scheduleLivePreview);
}

$('preview').onclick = () => render(true);
$('singFill').onclick = async () => {
  try {
    const {autoLines} = await import('./singing.js');
    const lines = autoLines(currentScore().lyrics);
    if (!lines.length) throw Error(t('singMissing'));
    $('singText').value = lines.map(a => a.join(' ')).join('\n\n');
    invalidate();
  } catch (e) {
    status(e.message, true);
  }
};
for (const id of ['singVerse', 'singText', 'singFiles', 'singMode']) $(id).oninput = invalidate;

async function sing(ust) {
  if (busy) return;
  try {
    const s = currentScore();
    lock(true);
    const {singingPlan, ustFile, renderVoice} = await import('./singing.js');
    const plan = singingPlan(s, Number($('singVerse').value), $('singText').value);
    if (ust) {
      download(new Blob([ustFile(plan)], {type: 'text/plain'}), safeName() + '.ust');
      return;
    }
    invalidate();
    $('progress').hidden = false;
    status(t('singWorking'));
    const voice = await renderVoice(plan, $('singFiles').files, n => { $('progress').value = n * 30; });
    const blob = await renderAudio(plan.song, $('singMode').value, {melody: 0, arpeggio: 0.65}, false,
      (v, msg) => {
        $('progress').value = 30 + 0.7 * v;
        status(msg);
      }, {voice});
    playUrl = URL.createObjectURL(blob);
    $('player').src = playUrl;
    $('player').hidden = false;
    $('download').href = playUrl;
    $('download').download = safeName() + '_試唱.mp3';
    $('download').textContent = t('singDownload');
    $('download').hidden = false;
    lastPreviewMode = 'sing';
    status(t('singReady'));
  } catch (e) {
    status(e.message, true);
  } finally {
    lock(false);
    $('progress').hidden = true;
  }
}
$('singGo').onclick = () => sing(false);
$('singUst').onclick = () => sing(true);
$('render').onclick = () => render(false);
$('sunoExport').onclick = () => renderSuno();
$('midi').onclick = () => {
  try {
    download(new Blob([midiBytes(currentScore(), $('mode').value, mix)], {type: 'audio/midi'}), safeName() + '.mid');
  } catch (e) {
    status(e.message, true);
  }
};
$('musicxml').onclick = () => {
  let s;
  try {
    s = currentScore();
    download(musicXmlBlob(s), safeName() + '.musicxml');
  } catch (e) {
    status(s ? explainLyricError(e, s) : e.message, true);
  }
};
$('saveJson').onclick = () => {
  try {
    download(new Blob([JSON.stringify(currentScore(), null, 2)], {type: 'application/json'}), safeName() + '.json');
  } catch (e) {
    status(e.message, true);
  }
};
$('jsonFile').onchange = async e => {
  try {
    await handleJsonFile(e.target.files[0]);
  } catch (err) {
    status(err.message, true);
  } finally {
    $('jsonFile').value = '';
  }
};
$('pdfAllPages')?.addEventListener('click', () => {
  if ($('pdfPages')) $('pdfPages').value = '全部';
});
$('imageFile').onchange = async e => {
  try {
    await handleImageOrPdfFile(e.target.files[0]);
  } catch (err) {
    imageData = null;
    pdfDoc = null;
    $('pdfControls').hidden = true;
    $('recognize').disabled = true;
    status(err.message, true);
  }
};
$('recognize').onclick = async () => {
  if ((!imageData && !pdfDoc) || !config.recognitionEndpoint || busy) return;
  if (!navigator.onLine) {
    status(t('errAiOffline'), true);
    return;
  }
  try {
    lock(true);
    let recognized;
    if (pdfDoc) {
      const pages = parsePageSelection($('pdfPages')?.value || '1', pdfDoc.numPages);
      const scores = [];
      for (const [idx, pageNum] of pages.entries()) {
        status(t('pdfReadingPage', {page: pageNum, done: idx + 1, total: pages.length}));
        const rendered = await renderPdfPageToDataUrl(pdfDoc, pageNum);
        scores.push(await recognizeImageData(rendered.dataUrl));
      }
      recognized = mergeRecognizedScores(scores);
    } else {
      status(t('statusAiReading'));
      recognized = await recognizeImageData(imageData);
    }
    if (!confirmReplacement()) return;
    installScore(recognized);
    status(t('statusAiDone'));
  } catch (e) {
    status(e.name === 'TimeoutError' ? t('errAiTimeout') : e.message, true);
  } finally {
    lock(false);
  }
};

try {
  config = await (await fetch('./config.json')).json();
} catch {}
if (!config.recognitionEndpoint) $('aiInfo').textContent = t('aiInfoDisabled');

studio = connectStudio({
  getScore: currentScore,
  installScore,
  confirmReplacement,
  status,
  download,
  lock,
  isBusy: () => busy,
  updateScore: s => installScore(s, true),
  onTranscribed: result => listening?.setMap(result)
});
listening = connectBarListening(studio.review, () => ({score, current, name: label(current)}));
checklist = connectReviewList({
  state: () => ({score, current}),
  label,
  save: () => session?.capture(),
  jump(section, index, category) {
    current = section;
    editor();
    const row = $('measures').children[index];
    checklist.select(index);
    const inputs = row.querySelectorAll('input');
    const target = category === '歌詞' ? $('lyrics') : inputs[category === '和弦' ? 0 : 1];
    target.scrollIntoView({block: 'center'});
    target.focus({preventScroll: true});
  }
});

session = connectProjectSession({
  getScore: currentScore,
  isBusy: () => busy,
  installScore(s) {
    const withoutMarks = value => JSON.stringify({...value, reviewItems: undefined});
    installScore(s, !!score && withoutMarks(score) === withoutMarks(s));
  }
});
await session.start();
syncVisibility();
studio.updateCount();
loadLocalNotationFont().then(loaded => {
  if (loaded) {
    liveFont = true;
    renderLivePreview();
  }
});
renderLivePreview();

registerModelContext({
  getScore: currentScore,
  getMode: () => $('mode').value,
  mix,
  stage: input => {
    if (busy) throw Error('Rendering in progress');
    installScore(input);
    return {title: score.title, ...validateScore(score)};
  }
});

connectMobileWorkspace();
connectTour();
