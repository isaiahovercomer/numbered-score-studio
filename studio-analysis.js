// 錄音來源與分析：選檔、解碼、背景 Worker 辨識旋律或估計和弦，並處理取消。
import {audioLimitError} from './audio-analysis.js';
import {SCORE_LIMITS} from './music.js';
import {fromTranscription} from './score-bridge.js';
import {$} from './dom.js';
import {t, translateMessage, onLangChange} from './i18n.js';

// 優先直接降採樣解碼；不支援的裝置重新讀檔並沿用渲染降採樣。
async function decodeMono8k(file) {
  let decoded;
  try {
    decoded = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await file.arrayBuffer());
  } catch {
    let context;
    try {
      context = new AudioContext();
      decoded = await context.decodeAudioData(await file.arrayBuffer());
    } catch {
      throw Error(t('errDecodeDevice'));
    } finally {
      await context?.close().catch(() => {});
    }
  }
  const error = audioLimitError({seconds: decoded.duration});
  if (error) throw Error(error);
  try {
    if (decoded.sampleRate !== 8000) {
      const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 8000), 8000);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start();
      decoded = await offline.startRendering();
    }
    const samples = new Float32Array(decoded.length);
    for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
      const data = decoded.getChannelData(channel);
      for (let i = 0; i < samples.length; i++) samples[i] += data[i] / decoded.numberOfChannels;
    }
    return samples;
  } catch {
    throw Error(t('errDecodeDevice'));
  }
}
function recordingError(error) {
  if (/單次輸出上限|樂譜段落格式不正確/.test(error.message)) {
    return t('errScoreTooLong', {min: SCORE_LIMITS.seconds / 60, bars: SCORE_LIMITS.bars});
  }
  if (/音符數超過/.test(error.message)) return t('errTooManyNotes', {notes: SCORE_LIMITS.notes});
  return translateMessage(error.message);
}

// chordState.timeline：估計出的和弦時間表，與 studio-chords.js 共用。
export function connectAnalysis({installScore, confirmReplacement, status, lock, isBusy, chordState, onTranscribed}) {
  let audioFile,
    sourceUrl,
    durationInvalid = false,
    analysisWorker,
    analyzing = false,
    generation = 0;
  const syncAnalyzeBtn = () => {
    const btn = $('analyze');
    const mode = $('analysisMode');
    if (btn && mode) btn.textContent = mode.value === 'chords' ? t('analyzeChords') : t('analyzeMelody');
  };
  const syncAudioName = () => {
    const el = $('audioName');
    if (el && !audioFile) el.textContent = t('audioNone');
  };
  syncAnalyzeBtn();
  syncAudioName();
  onLangChange(() => {
    syncAnalyzeBtn();
    syncAudioName();
  });
  for (const mode of ['Audio', 'Image', 'Data']) {
    const tab = $('tab' + mode);
    if (!tab) continue;
    tab.onclick = () => {
      for (const m of ['Audio', 'Image', 'Data']) {
        if ($('source' + m)) $('source' + m).hidden = m !== mode;
        $('tab' + m)?.setAttribute('aria-selected', String(m === mode));
      }
    };
  }
  const selectAudioFile = (file, inputEl) => {
    generation++;
    if (analyzing) {
      analysisWorker?.terminate();
      done();
    }
    chordState.timeline = [];
    if ($('chordTimeline')) $('chordTimeline').textContent = '';
    if ($('chordResults')) $('chordResults').hidden = true;
    audioFile = file || null;
    durationInvalid = false;
    $('analyze').disabled = true;
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    $('sourcePlayer').removeAttribute('src');
    $('sourcePlayer').hidden = true;
    if ($('audioName')) $('audioName').textContent = audioFile?.name || t('audioNone');
    if ($('analysisStatus')) $('analysisStatus').textContent = '';
    if (!audioFile) {
      if ($('audioImportBox')) $('audioImportBox').hidden = true;
      return;
    }
    if ($('audioImportBox')) $('audioImportBox').hidden = false;
    const error = audioLimitError({bytes: audioFile.size});
    if (error) {
      audioFile = null;
      if (inputEl) inputEl.value = '';
      if ($('analysisStatus')) $('analysisStatus').textContent = translateMessage(error);
      return;
    }
    sourceUrl = URL.createObjectURL(audioFile);
    $('sourcePlayer').src = sourceUrl;
    $('sourcePlayer').hidden = false;
    if ($('audioName')) $('audioName').textContent = audioFile.name;
    $('analyze').disabled = false;
  };
  $('audioFile').onchange = e => selectAudioFile(e.target.files[0], e.target);
  $('sourcePlayer').onloadedmetadata = () => {
    if (!audioFile) return;
    const seconds = $('sourcePlayer').duration;
    const error = Number.isFinite(seconds) ? audioLimitError({seconds}) : '';
    durationInvalid = !!error;
    if (error) $('analysisStatus').textContent = translateMessage(error);
    $('analyze').disabled = isBusy() || durationInvalid;
  };
  $('analysisMode').onchange = syncAnalyzeBtn;
  const done = () => {
    analyzing = false;
    lock(false);
    $('analyze').disabled = !audioFile || durationInvalid;
    $('cancelAnalysis').hidden = true;
    $('analysisProgress').hidden = true;
    analysisWorker = null;
  };
  $('cancelAnalysis').onclick = () => {
    generation++;
    analysisWorker?.terminate();
    done();
    $('analysisStatus').textContent = t('analysisCancelled');
  };
  $('analyze').onclick = async () => {
    if (!audioFile || durationInvalid || isBusy()) return;
    const operation = ++generation;
    try {
      analyzing = true;
      lock(true);
      $('cancelAnalysis').hidden = false;
      $('cancelAnalysis').disabled = false;
      $('analysisProgress').hidden = false;
      $('analysisProgress').value = 0;
      $('analysisStatus').textContent = t('analysisDecoding');
      const sr = 8000,
        samples = await decodeMono8k(audioFile);
      if (operation !== generation) return;
      const mode = $('analysisMode').value;
      const bpmRaw = String($('sourceBpm')?.value ?? $('bpm')?.value ?? '').trim();
      const bpm = bpmRaw ? Number(bpmRaw) : 0;
      const keyVal = $('sourceKey')?.value || $('key')?.value || 'auto';
      const rawMeter = $('sourceMeter')?.value || $('meter')?.value || 'auto';
      const meter = rawMeter === 'auto' ? 'auto' : rawMeter.split('/').map(Number);
      const pickupRaw = String($('pickup')?.value ?? '').trim();
      const pickup = pickupRaw === '' || pickupRaw === 'auto' ? 'auto' : Number(pickupRaw);
      if (mode === 'chords' && !bpm) throw Error(t('analysisNeedBpm'));
      analysisWorker = new Worker(new URL('./analysis-worker.js', import.meta.url), {type: 'module'});
      $('analysisStatus').textContent = mode === 'chords' ? t('analysisChordsBusy') : t('analysisMelodyBusy');
      analysisWorker.onerror = () => {
        $('analysisStatus').textContent = t('analysisCrashed');
        analysisWorker?.terminate();
        done();
      };
      analysisWorker.onmessage = ({data}) => {
        if (operation !== generation) return;
        if (data.progress !== undefined) {
          $('analysisProgress').value = data.progress * 100;
          return;
        }
        try {
          if (data.error) throw Error(data.error);
          if (mode === 'chords') {
            chordState.timeline = data.result;
            $('chordTimeline').textContent = chordState.timeline
              .map(c => `${c.time.toFixed(2)} s　${c.text}`)
              .join('\n');
            $('chordResults').hidden = false;
            $('analysisStatus').textContent = t('analysisChordsDone');
          } else {
            const s = fromTranscription(data.result, {meter: data.result.meter});
            if (confirmReplacement && !confirmReplacement()) {
              $('analysisStatus').textContent = t('analysisLoadCancelled');
              return;
            }
            installScore(s);
            onTranscribed?.(data.result);
            $('mode').value = 'melody';
            const summary = data.result.auto_summary;
            $('analysisStatus').textContent = summary
              ? `${summary}。${t('analysisMelodyDone')}`
              : t('analysisMelodyDone');
            status(summary || t('statusMelodyDone'));
          }
        } catch (e) {
          $('analysisStatus').textContent = recordingError(e);
        } finally {
          analysisWorker?.terminate();
          done();
        }
      };
      analysisWorker.postMessage(
        {
          samples,
          sampleRate: sr,
          mode,
          options: {
            key: keyVal,
            bpm: bpmRaw ? bpm : 'auto',
            meter,
            pickup,
            title: audioFile.name.replace(/\.[^.]+$/, '')
          }
        },
        [samples.buffer]
      );
    } catch (e) {
      if (operation === generation) {
        $('analysisStatus').textContent = recordingError(e);
        done();
      }
    }
  };
  return {selectAudioFile};
}
