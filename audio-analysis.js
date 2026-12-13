import {
  detectKey,
  detectMeter,
  estimateBpm,
  detectPickup,
  quantizeEvents,
  reverseCheck,
  resolveAnalysisOptions,
  formatAutoSummary,
  keyDisplayName,
  minorDisplayName
} from './audio-infer.js';

export {
  detectKey,
  detectMeter,
  estimateBpm,
  detectPickup,
  quantizeEvents,
  reverseCheck,
  resolveAnalysisOptions,
  formatAutoSummary
};

export const AUDIO_LIMITS = {seconds: 600, bytes: 120 * 1024 * 1024};

export function audioLimitError({bytes, seconds}) {
  if (bytes > AUDIO_LIMITS.bytes) {
    return `檔案超過 ${AUDIO_LIMITS.bytes / 1024 / 1024} MB，請剪短錄音，或改用 MP3／M4A。`;
  }
  if (seconds > AUDIO_LIMITS.seconds) {
    const rounded = Math.ceil(seconds);
    const minutes = Math.floor(rounded / 60);
    const rest = rounded % 60;
    return `錄音超過 ${AUDIO_LIMITS.seconds / 60} 分鐘（目前 ${minutes} 分 ${rest} 秒），請剪短錄音後再試。`;
  }
  return '';
}

// Local experimental monophonic pitch tracker, not Chordino or a separation model.
const median = a => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)] || 0;
};

export function detectPitch(y, start, size, sr) {
  let energy = 0;
  let mean = 0;
  for (let i = 0; i < size; i++) mean += y[start + i] || 0;
  mean /= size;
  for (let i = 0; i < size; i++) energy += ((y[start + i] || 0) - mean) ** 2;
  const rms = Math.sqrt(energy / size);
  if (rms < 0.006) return {midi: null, midiFloat: null, confidence: 0, rms};

  let best = 0;
  let lagBest = 0;
  const values = [];
  const minLag = Math.floor(sr / 1100);
  const maxLag = Math.ceil(sr / 90);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let cross = 0;
    let a = 0;
    let b = 0;
    for (let i = 0; i < size - lag; i++) {
      const x = (y[start + i] || 0) - mean;
      const z = (y[start + i + lag] || 0) - mean;
      cross += x * z;
      a += x * x;
      b += z * z;
    }
    values[lag] = cross / Math.sqrt(a * b + 1e-20);
  }
  // Prefer the first strong local maximum to reduce octave-down errors.
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (values[lag] > values[lag - 1] && values[lag] >= values[lag + 1] && values[lag] > best) {
      best = values[lag];
      lagBest = lag;
      if (best > 0.92) break;
    }
  }
  if (best < 0.7) return {midi: null, midiFloat: null, confidence: best, rms};
  const denom = values[lagBest - 1] - 2 * best + values[lagBest + 1] || 1;
  const delta = (0.5 * (values[lagBest - 1] - values[lagBest + 1])) / denom;
  let midiFloat = 69 + 12 * Math.log2(sr / (lagBest + delta) / 440);
  let midi = Math.round(midiFloat);

  const spectral = m => {
    let re = 0;
    let im = 0;
    const omega = (2 * Math.PI * 440 * 2 ** ((m - 69) / 12)) / sr;
    for (let i = 0; i < size; i++) {
      const v = ((y[start + i] || 0) - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
      re += v * Math.cos(omega * i);
      im += v * Math.sin(omega * i);
    }
    return Math.hypot(re, im);
  };
  if (midi <= 78 && spectral(midi + 12) > spectral(midi) * 5.5) {
    midi += 12;
    midiFloat += 12;
  }
  const inRange = midi >= 36 && midi <= 90;
  return {midi: inRange ? midi : null, midiFloat: inRange ? midiFloat : null, confidence: best, rms};
}

export function analyzeMelody(samples, sr, options = {}, progress = () => {}) {
  const {
    bpm: rawBpm,
    pickup: rawPickup,
    key: rawKey,
    meter: rawMeter,
    title = '旋律校對稿'
  } = options || {};
  const limitError = audioLimitError({seconds: samples.length / sr});
  if (limitError) throw Error(limitError);

  const hop = Math.round(sr * 0.02);
  const hopSec = hop / sr;
  const size = Math.round(sr * 0.096);
  const frames = [];
  for (let start = 0; start + size <= samples.length; start += hop) {
    frames.push({...detectPitch(samples, start, size, sr), time: (start + size / 2) / sr});
    if (frames.length % 100 === 0) progress((start / samples.length) * 0.65);
  }
  for (let i = 2; i < frames.length - 2; i++) {
    const p = frames
      .slice(i - 2, i + 3)
      .map(x => x.midi)
      .filter(x => x !== null);
    if (p.length >= 3) frames[i].smooth = median(p);
  }

  // Detect attacks from energy rises; do not create a new note merely because
  // a decaying tone's autocorrelation jumps down an octave.
  const energy = frames.map((_, i) =>
    median(frames.slice(Math.max(0, i - 1), i + 2).map(v => v.rms))
  );
  const rises = energy.map((v, i) => Math.max(0, v - (energy[i - 1] || 0)));
  const maxRise = Math.max(...rises);
  const candidates = [];
  for (let i = 1; i < rises.length - 1; i++) {
    if (rises[i] >= rises[i - 1] && rises[i] > rises[i + 1] && rises[i] > maxRise * 0.065) {
      if (candidates.length && i - candidates.at(-1) < 8) {
        if (rises[i] > rises[candidates.at(-1)]) candidates[candidates.length - 1] = i;
      } else {
        candidates.push(i);
      }
    }
  }

  const events = [];
  for (const i of candidates) {
    const start = Math.max(0, frames[i].time - 0.04);
    const window = frames.slice(i + 1, i + 7);
    const weights = new Map();
    for (const f of window) {
      if (f.midi !== null) weights.set(f.midi, (weights.get(f.midi) || 0) + f.rms * f.confidence);
    }
    if (!weights.size) continue;
    const midi = [...weights].sort((a, b) => b[1] - a[1])[0][0];
    const amplitude = Math.max(...window.map(f => f.rms));
    const local = Math.max(...energy.slice(Math.max(0, i - 50), i + 50));
    if (amplitude < local * 0.22) continue;
    if (events.length && midi === events.at(-1).midi && rises[i] < amplitude * 0.08) continue;
    const confidence = median(window.map(f => f.confidence));
    if (confidence < 0.7) continue;
    const pitched = window.filter(f => f.midiFloat !== null).map(f => f.midiFloat);
    const midiFloat = pitched.length ? median(pitched) : midi;
    events.push({start, end: start + 0.1, midi, midiFloat, confidence, strength: amplitude});
  }
  if (events.length < 2) throw Error('無法找到足夠的穩定單音，請使用清楚的獨奏錄音。');
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const next = events[i + 1]?.start ?? samples.length / sr;
    const active = frames.filter(f => f.time >= e.start && f.time < next && f.rms > 0.012);
    e.end = active.at(-1)?.time ?? next;
  }

  const manualBpm =
    rawBpm !== undefined && rawBpm !== null && rawBpm !== '' && rawBpm !== 'auto' && Number(rawBpm) !== 0
      ? Number(rawBpm)
      : 0;
  if (manualBpm && (!Number.isFinite(manualBpm) || manualBpm < 40 || manualBpm > 200)) {
    throw Error('速度需為 40–200 BPM。');
  }
  const bpmInfo = estimateBpm(rises, {hopSec});
  const adoptedBpm = manualBpm || bpmInfo.bpm;
  if (!Number.isFinite(adoptedBpm) || adoptedBpm < 40 || adoptedBpm > 200) {
    throw Error('速度需為 40–200 BPM。');
  }

  const meterInfo = detectMeter(rises, adoptedBpm, {hopSec});
  const preResolved = resolveAnalysisOptions(
    {key: rawKey, meter: rawMeter, bpm: rawBpm, pickup: rawPickup},
    {meterInfo, bpm: bpmInfo.bpm}
  );
  const pickupQ = detectPickup(events, adoptedBpm, preResolved.meter);
  const notes = quantizeEvents(events, adoptedBpm);
  const keyInfo = detectKey(notes);
  const resolved = resolveAnalysisOptions(
    {key: rawKey, meter: rawMeter, bpm: rawBpm, pickup: rawPickup},
    {keyInfo, meterInfo, bpm: bpmInfo.bpm, pickupQ}
  );
  const reviewItems = reverseCheck(
    notes,
    {events, frames},
    {
      bpm: resolved.bpm,
      meter: resolved.meter,
      pickupQ: resolved.pickupQ,
      offsetSec: events[0]?.start ?? 0
    }
  );
  const autoSummary = formatAutoSummary(resolved);
  const pickupText =
    resolved.pickupBeats > 0 ? `弱起 ${Number(resolved.pickupBeats.toFixed(2))} 拍` : '無弱起';
  const minorTag =
    resolved.auto.key && resolved.detected.key.mode === 'minor'
      ? `（原偵測 ${minorDisplayName(resolved.detected.key.tonic)}）`
      : '';
  const reviewNotes = [
    `瀏覽器單音辨識實驗稿；採用 ${keyDisplayName(resolved.key)}${minorTag}、拍號 ${resolved.meter.join('/')}、` +
      `${resolved.bpm} BPM、${pickupText}。`
  ];
  if (autoSummary) reviewNotes.push(autoSummary + '。');
  if (reviewItems.length) {
    reviewNotes.push(`音高／時值反向比對標記 ${reviewItems.length} 項待校對，已列入待校對清單。`);
  }
  reviewNotes.push('音高、同音重複、長音及休止必須人工校對。');
  progress(1);

  return {
    title,
    target_key: resolved.key,
    source_key: resolved.key,
    bpm_estimate: resolved.bpm,
    pickup_beats: resolved.pickupBeats,
    meter: resolved.meter,
    notes,
    events,
    review_items: reviewItems,
    detected: resolved.detected,
    auto_used: resolved.auto,
    auto_summary: autoSummary,
    source: 'browser-autocorrelation-experimental',
    review_notes: reviewNotes
  };
}

// Chroma-template estimate from audio, distinct from melody harmonization.
export function estimateChords(samples, sr, bpm = 120, progress = () => {}) {
  const limitError = audioLimitError({seconds: samples.length / sr});
  if (limitError) throw Error(limitError);
  const hop = Math.round(sr * 0.25);
  const size = Math.round(sr * 0.12);
  const out = [];
  const masks = {major: [0, 4, 7], minor: [0, 3, 7], seventh: [0, 4, 7, 10]};
  const names = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const step = Math.round(((sr * 60) / bpm) * 2);

  for (let offset = 0; offset < samples.length; offset += step) {
    const chroma = new Float64Array(12);
    let energy = 0;
    const endWin = Math.min(samples.length - size, offset + ((sr * 60) / bpm) * 2);
    for (let start = offset; start < endWin; start += hop) {
      for (let midi = 40; midi <= 83; midi++) {
        const f = 440 * 2 ** ((midi - 69) / 12);
        const w = (2 * Math.PI * f) / sr;
        let re = 0;
        let im = 0;
        for (let j = 0; j < size; j++) {
          const x = samples[start + j] * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (size - 1)));
          re += x * Math.cos(w * j);
          im += x * Math.sin(w * j);
        }
        const v = Math.sqrt(re * re + im * im);
        chroma[midi % 12] += v;
        energy += v;
      }
    }
    let best = {score: -Infinity, text: 'N'};
    for (let root = 0; root < 12; root++) {
      for (const [type, mask] of Object.entries(masks)) {
        let v = 0;
        for (let pc = 0; pc < 12; pc++) {
          v += chroma[pc] * (mask.includes((pc - root + 12) % 12) ? 1 / mask.length : -0.09);
        }
        if (v > best.score) {
          best = {score: v, text: names[root] + (type === 'minor' ? 'm' : type === 'seventh' ? '7' : '')};
        }
      }
    }
    const text = energy < 0.5 ? 'N' : best.text;
    if (out.at(-1)?.text !== text) out.push({time: offset / sr, text});
    progress(offset / samples.length);
  }
  return out;
}
