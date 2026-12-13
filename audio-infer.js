// 純函式音訊推論模組（可在 Node 直接測試）：調性、拍號、BPM、弱起、16 分格量化與反向音高／時值比對。
import {KEYS} from './music.js';

export const KEY_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Krumhansl–Kessler 大小調音級權重輪廓（從主音 0 開始）。
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const median = arr => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export function keyDisplayName(key) {
  if (!key || typeof key !== 'string') return 'C大調';
  return (key.endsWith('b') ? '降' : '') + key[0] + '大調';
}

export function minorDisplayName(tonic) {
  if (!tonic || typeof tonic !== 'string') return 'A小調';
  return (tonic.endsWith('b') ? '降' : '') + tonic[0] + '小調';
}

function pearson(xs, ys) {
  const n = xs.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  return denom > 1e-12 ? num / denom : 0;
}

// a. Krumhansl–Schmuckler 調性偵測：以時值加權的音級直方圖比對 24 個大小調。
export function detectKey(notes = []) {
  const hist = new Float64Array(12);
  let total = 0;
  for (const n of notes) {
    if (!n) continue;
    const midi = Array.isArray(n) ? n[0] : n.midi;
    if (midi === null || midi === undefined || !Number.isFinite(midi)) continue;
    let weight = 1;
    if (Array.isArray(n) && Number.isFinite(n[1]) && n[1] > 0) {
      weight = n[1];
    } else if (Number.isFinite(n.duration) && n.duration > 0) {
      weight = n.duration;
    } else if (Number.isFinite(n.end) && Number.isFinite(n.start) && n.end > n.start) {
      weight = n.end - n.start;
    }
    const pc = ((Math.round(midi) % 12) + 12) % 12;
    hist[pc] += weight;
    total += weight;
  }
  if (total <= 0) {
    return {tonic: 'C', mode: 'major', key: 'C', confidence: 0, relativeNote: ''};
  }
  let best = {pc: 0, mode: 'major', r: -Infinity};
  for (let root = 0; root < 12; root++) {
    const rotated = Array.from({length: 12}, (_, i) => hist[(root + i) % 12]);
    const rMaj = pearson(rotated, MAJOR_PROFILE);
    if (rMaj > best.r) best = {pc: root, mode: 'major', r: rMaj};
    const rMin = pearson(rotated, MINOR_PROFILE);
    if (rMin > best.r) best = {pc: root, mode: 'minor', r: rMin};
  }
  const tonic = KEY_NAMES[best.pc];
  const key = best.mode === 'minor' ? KEY_NAMES[(best.pc + 3) % 12] : tonic;
  const confidence = Number(clamp(best.r, 0, 1).toFixed(3));
  const relativeNote =
    best.mode === 'minor' ? `${minorDisplayName(tonic)}（以關係大調 ${keyDisplayName(key)} 表示）` : '';
  return {tonic, mode: best.mode, key, confidence, relativeNote};
}

function isNumericEnvelope(input) {
  return (
    ArrayBuffer.isView(input) ||
    (Array.isArray(input) && input.length > 0 && typeof input[0] === 'number')
  );
}

// 將起音時間點或事件陣列轉為平滑的起音強度包絡，便於自相關分析。
function buildOnsetEnvelope(input, hopSec = 0.01) {
  if (!input || !input.length) return {env: new Float64Array(0), hopSec, startSec: 0};
  if (isNumericEnvelope(input) && !(Array.isArray(input) && input.length <= 2000 && looksLikeTimestamps(input))) {
    const env = smoothEnvelope(input, hopSec);
    return {env, hopSec, startSec: 0};
  }
  const items = [];
  for (const x of input) {
    if (typeof x === 'number' && Number.isFinite(x)) {
      items.push({time: x, weight: 1});
    } else if (x && typeof x === 'object') {
      const time = Number.isFinite(x.start) ? x.start : Number.isFinite(x.time) ? x.time : null;
      if (time === null) continue;
      const weight = Number.isFinite(x.strength)
        ? x.strength
        : Number.isFinite(x.amplitude)
          ? x.amplitude
          : Number.isFinite(x.rms)
            ? x.rms
            : 1;
      items.push({time, weight: Math.max(0.01, weight)});
    }
  }
  if (!items.length) return {env: new Float64Array(0), hopSec, startSec: 0};
  items.sort((a, b) => a.time - b.time);
  const startSec = items[0].time;
  const span = Math.max(0.5, items.at(-1).time - startSec + 0.2);
  const len = Math.ceil(span / hopSec) + 8;
  const env = new Float64Array(len);
  const sigma = 0.02 / hopSec;
  const radius = Math.max(2, Math.ceil(sigma * 3));
  for (const item of items) {
    const center = (item.time - startSec) / hopSec;
    const lo = Math.max(0, Math.floor(center - radius));
    const hi = Math.min(len - 1, Math.ceil(center + radius));
    for (let i = lo; i <= hi; i++) {
      const d = (i - center) / sigma;
      env[i] += item.weight * Math.exp(-0.5 * d * d);
    }
  }
  return {env, hopSec, startSec};
}

function looksLikeTimestamps(arr) {
  if (arr.length < 2) return false;
  for (let i = 1; i < arr.length; i++) {
    if (!(arr[i] > arr[i - 1])) return false;
  }
  return true;
}

function smoothEnvelope(input, hopSec) {
  const n = input.length;
  const out = new Float64Array(n);
  const sigma = Math.max(0.5, 0.018 / hopSec);
  const radius = Math.min(6, Math.ceil(sigma * 2.5));
  const kernel = [];
  let sum = 0;
  for (let k = -radius; k <= radius; k++) {
    const w = Math.exp(-0.5 * (k / sigma) ** 2);
    kernel.push(w);
    sum += w;
  }
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = i + k;
      if (j >= 0 && j < n) acc += Math.max(0, input[j]) * kernel[k + radius];
    }
    out[i] = acc / sum;
  }
  return out;
}

function sampleAcf(acf, lag) {
  const lo = Math.floor(lag);
  const hi = lo + 1;
  if (lo < 0 || hi >= acf.length) return 0;
  const frac = lag - lo;
  return acf[lo] * (1 - frac) + acf[hi] * frac;
}

// c. 起音包絡自相關／tempogram BPM 估計（40–200 BPM，偏好 60–140 BPM 處理倍頻／半頻）。
export function estimateBpm(onsetsOrEnvelope, hopSecOrOptions = {}) {
  const opts =
    typeof hopSecOrOptions === 'number' ? {hopSec: hopSecOrOptions} : hopSecOrOptions || {};
  const minBpm = opts.minBpm ?? 40;
  const maxBpm = opts.maxBpm ?? 200;
  const isEnv =
    ArrayBuffer.isView(onsetsOrEnvelope) ||
    (Array.isArray(onsetsOrEnvelope) &&
      onsetsOrEnvelope.length > 0 &&
      typeof onsetsOrEnvelope[0] === 'number' &&
      !looksLikeTimestamps(onsetsOrEnvelope));
  const hopSec = opts.hopSec ?? (isEnv ? 0.02 : 0.01);
  const {env} = isEnv
    ? {env: smoothEnvelope(onsetsOrEnvelope, hopSec)}
    : buildOnsetEnvelope(onsetsOrEnvelope, hopSec);
  const n = env.length;
  if (n < 10) return {bpm: 120, confidence: 0};

  let energy0 = 0;
  for (let i = 0; i < n; i++) energy0 += env[i] * env[i];
  if (energy0 <= 1e-12) return {bpm: 120, confidence: 0};

  const maxLag = Math.min(n - 2, Math.ceil(((60 / minBpm) * 4) / hopSec) + 2);
  const acf = new Float64Array(maxLag + 1);
  acf[0] = 1;
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    const count = n - lag;
    for (let i = 0; i < count; i++) sum += env[i] * env[i + lag];
    const overlap = Math.max(0.35, count / n);
    acf[lag] = sum / (energy0 * overlap);
  }

  const harmonics = [
    [1, 1.0],
    [2, 0.55],
    [3, 0.35],
    [4, 0.25]
  ];
  // 對數速度先驗：以 108 BPM 為中心偏好 60–140 BPM，避免平手時誤選半頻或倍頻。
  const tempoPrior = bpm => {
    const base = Math.exp(-0.5 * (Math.log2(bpm / 108) / 0.78) ** 2);
    return bpm >= 60 && bpm <= 140 ? base : base * 0.88;
  };

  let bestBpm = 120;
  let bestScore = -Infinity;
  let bestRaw = 0;
  for (let bpm = minBpm; bpm <= maxBpm; bpm += 0.5) {
    const baseLag = 60 / bpm / hopSec;
    let acc = 0;
    let wSum = 0;
    for (const [mult, w] of harmonics) {
      const lag = baseLag * mult;
      if (lag < maxLag - 1) {
        acc += w * sampleAcf(acf, lag);
        wSum += w;
      }
    }
    if (wSum <= 0) continue;
    const raw = acc / wSum;
    const score = raw * tempoPrior(bpm);
    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
      bestRaw = raw;
    }
  }
  const bpm = clamp(Math.round(bestBpm), minBpm, maxBpm);
  return {bpm, confidence: Number(clamp(bestRaw, 0, 1).toFixed(3))};
}

function extractBeatAccents(onsetsOrEnvelope, bpm, hopSec) {
  const beatSec = 60 / bpm;
  const isEnv =
    ArrayBuffer.isView(onsetsOrEnvelope) ||
    (Array.isArray(onsetsOrEnvelope) &&
      onsetsOrEnvelope.length > 0 &&
      typeof onsetsOrEnvelope[0] === 'number' &&
      !looksLikeTimestamps(onsetsOrEnvelope));
  const {env, hopSec: step} = isEnv
    ? {env: smoothEnvelope(onsetsOrEnvelope, hopSec), hopSec}
    : buildOnsetEnvelope(onsetsOrEnvelope, 0.01);
  if (!env.length) return [];

  const totalSec = env.length * step;
  const beatCount = Math.floor(totalSec / beatSec);
  if (beatCount < 4) return [];

  // 尋找最佳拍點相位，使每拍重音對齊節拍格線。
  const phaseSteps = 20;
  let bestPhase = 0;
  let bestEnergy = -1;
  for (let s = 0; s < phaseSteps; s++) {
    const phi = (s / phaseSteps) * beatSec;
    let sum = 0;
    for (let k = 0; k < beatCount; k++) {
      const idx = Math.round((phi + k * beatSec) / step);
      if (idx >= 0 && idx < env.length) sum += env[idx];
    }
    if (sum > bestEnergy) {
      bestEnergy = sum;
      bestPhase = phi;
    }
  }

  const halfWin = Math.max(1, Math.round((beatSec * 0.25) / step));
  const accents = [];
  for (let k = 0; k <= beatCount; k++) {
    const center = Math.round((bestPhase + k * beatSec) / step);
    if (center >= env.length) break;
    const lo = Math.max(0, center - halfWin);
    const hi = Math.min(env.length - 1, center + halfWin);
    let peak = 0;
    for (let i = lo; i <= hi; i++) if (env[i] > peak) peak = env[i];
    accents.push(peak);
  }
  return accents;
}

function zeroMeanAcf(arr, lag) {
  const n = arr.length;
  if (lag <= 0 || lag >= n) return 0;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += arr[i];
  mean /= n;
  let denom = 0;
  for (let i = 0; i < n; i++) denom += (arr[i] - mean) ** 2;
  if (denom <= 1e-12) return 0;
  let num = 0;
  const count = n - lag;
  for (let i = 0; i < count; i++) num += (arr[i] - mean) * (arr[i + lag] - mean);
  return num / (denom * (count / n));
}

// b. 拍號偵測：比較 3/4 與 4/4（可選 2/4、6/8）的小節週期重音自相關。
export function detectMeter(onsetsOrEnvelope, bpm = 120, options = {}) {
  const hopSec = options.hopSec ?? 0.02;
  const candidates = options.candidates || (options.allowExtra ? [[4, 4], [3, 4], [2, 4], [6, 8]] : [[4, 4], [3, 4]]);
  if (!Number.isFinite(bpm) || bpm <= 0) return {meter: [4, 4], confidence: 0};

  const accents = extractBeatAccents(onsetsOrEnvelope, bpm, hopSec);
  if (accents.length < 6) return {meter: [4, 4], confidence: 0};

  let mean = 0;
  for (const a of accents) mean += a;
  mean /= accents.length;
  let variance = 0;
  for (const a of accents) variance += (a - mean) ** 2;
  variance /= accents.length;
  // 若每拍強度幾乎相同（無明顯重拍週期），保守回傳預設 4/4。
  if (mean <= 1e-9 || Math.sqrt(variance) / mean < 0.05) {
    return {meter: [4, 4], confidence: 0};
  }

  const scored = candidates.map(m => {
    const key = `${m[0]}/${m[1]}`;
    if (key === '6/8') {
      // 6/8 以八分音符（每拍半拍）檢查 3 連群與 6 八分週期。
      const eighthAccents = extractBeatAccents(onsetsOrEnvelope, bpm * 2, hopSec);
      const r6 = zeroMeanAcf(eighthAccents, 6);
      const r3 = zeroMeanAcf(eighthAccents, 3);
      const score = 0.7 * r6 + 0.3 * r3;
      return {meter: [6, 8], score};
    }
    const beats = Math.round((m[0] * 4) / m[1]);
    const r1 = zeroMeanAcf(accents, beats);
    const r2 = accents.length > beats * 2 + 1 ? zeroMeanAcf(accents, beats * 2) : r1;
    let score = 0.75 * r1 + 0.25 * r2;
    // 若為 2/4，只有在 4 拍沒有明顯更強超週期時才優於 4/4。
    if (key === '2/4' && accents.length > 5) {
      const r4 = zeroMeanAcf(accents, 4);
      if (r4 > r1 * 1.05) score -= 0.15;
    }
    return {meter: [m[0], m[1]], score};
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  const second = scored[1] || {score: 0};
  if (best.score <= 0.02) return {meter: [4, 4], confidence: 0};
  const margin = Math.max(0, best.score - second.score);
  const confidence = Number(clamp(best.score * 0.6 + Math.min(1, margin) * 0.4, 0, 1).toFixed(3));
  return {meter: best.meter, confidence};
}

// d. 弱起偵測：拍號與 BPM 確定後，尋找第一個重拍，回傳弱起拍數（16 分格，0 表示無弱起）。
export function detectPickup(onsetsOrEnvelope, bpm = 120, meter = [4, 4], options = {}) {
  const m = Array.isArray(meter) && meter.length === 2 ? meter : [4, 4];
  const barQ = Math.round((m[0] * 16) / m[1]);
  if (!Number.isFinite(bpm) || bpm <= 0 || barQ <= 0) return 0;
  const qSec = 60 / bpm / 4;
  const hopSec = options.hopSec ?? 0.02;

  const points = [];
  if (isNumericEnvelope(onsetsOrEnvelope) && !looksLikeTimestamps(onsetsOrEnvelope)) {
    const env = onsetsOrEnvelope;
    let firstIdx = -1;
    let peak = 0;
    for (let i = 0; i < env.length; i++) if (env[i] > peak) peak = env[i];
    if (peak <= 1e-9) return 0;
    const thresh = peak * 0.15;
    for (let i = 1; i < env.length - 1; i++) {
      if (env[i] >= thresh && env[i] >= env[i - 1] && env[i] > env[i + 1]) {
        if (firstIdx < 0) firstIdx = i;
        points.push({time: (i - firstIdx) * hopSec, weight: env[i]});
      }
    }
  } else if (Array.isArray(onsetsOrEnvelope)) {
    const sorted = onsetsOrEnvelope
      .map(x => {
        if (typeof x === 'number') return {time: x, weight: 1};
        const time = Number.isFinite(x?.start) ? x.start : Number.isFinite(x?.time) ? x.time : null;
        if (time === null) return null;
        const weight = Number.isFinite(x.strength)
          ? x.strength
          : Number.isFinite(x.amplitude)
            ? x.amplitude
            : Number.isFinite(x.rms)
              ? x.rms
              : 1;
        return {time, weight: Math.max(0.01, weight)};
      })
      .filter(Boolean)
      .sort((a, b) => a.time - b.time);
    if (sorted.length < 2) return 0;
    const t0 = sorted[0].time;
    for (const item of sorted) points.push({time: item.time - t0, weight: item.weight});
  }
  if (points.length < 2) return 0;

  const hist = new Float64Array(barQ);
  const counts = new Uint32Array(barQ);
  for (const pt of points) {
    const q = Math.round(pt.time / qSec);
    const pos = ((q % barQ) + barQ) % barQ;
    hist[pos] += pt.weight;
    counts[pos] += 1;
  }

  let bestPos = 0;
  let bestVal = hist[0];
  for (let p = 1; p < barQ; p++) {
    // 偏好整拍與半拍的弱起位置；只有明顯高於第 0 格才判為弱起，避免無重音時誤判。
    const val = hist[p];
    if (val > bestVal) {
      bestVal = val;
      bestPos = p;
    }
  }
  if (bestPos === 0 || bestVal <= hist[0] * 1.15) return 0;
  // 若第 0 格幾乎沒有多數小節重音而 bestPos 顯著領先，回傳弱起 16 分格數。
  return bestPos;
}

// e. 16 分音符格量化（q 單位 1 = 16 分音符），支援附點（3、6 格）與跨拍／跨小節切分。
export function quantizeEvents(events, bpm, options = {}) {
  if (!Array.isArray(events) || !events.length) return [];
  const beatSec = 60 / bpm;
  const qSec = beatSec / 4;
  const restThreshold = options.restThresholdBeats ?? 0.9;
  const t0 = events[0].start;

  const startQs = [];
  for (let i = 0; i < events.length; i++) {
    let sq = Math.round((events[i].start - t0) / qSec);
    if (i === 0) sq = 0;
    else if (sq <= startQs[i - 1]) sq = startQs[i - 1] + 1;
    startQs.push(sq);
  }

  const notes = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const next = events[i + 1];
    const sq = startQs[i];
    let totalQ;
    if (next) {
      totalQ = Math.max(1, startQs[i + 1] - sq);
    } else {
      const endSec = Number.isFinite(e.end) && e.end > e.start ? e.end : e.start + beatSec;
      totalQ = Math.max(1, Math.round((endSec - t0) / qSec) - sq);
    }
    const silence = next && Number.isFinite(e.end) ? next.start - e.end : 0;
    let restQ = 0;
    if (silence > beatSec * restThreshold && totalQ > 1) {
      restQ = Math.min(totalQ - 1, Math.max(1, Math.round(silence / qSec)));
    }
    const soundingQ = totalQ - restQ;
    notes.push({
      q: sq,
      duration: soundingQ,
      midi: e.midi,
      confidence: e.confidence ?? 1
    });
    if (restQ > 0) {
      notes.push({
        q: sq + soundingQ,
        duration: restQ,
        midi: null,
        confidence: 0.5
      });
    }
  }
  return notes;
}

function pitchOf(entry) {
  if (!entry) return null;
  if (Number.isFinite(entry.midiFloat)) return entry.midiFloat;
  if (Number.isFinite(entry.freq) && entry.freq > 0) return 69 + 12 * Math.log2(entry.freq / 440);
  if (Number.isFinite(entry.midi)) return entry.midi;
  return null;
}

function barIndexForQ(q, barQ, pickupQ) {
  if (pickupQ > 0) {
    return q < pickupQ ? 0 : 1 + Math.floor((q - pickupQ) / barQ);
  }
  return Math.floor(q / barQ);
}

// f. 反向比對：將量化後簡譜的每音以時間對回原偵測音高／時值，找出偏差過大的小節並標明原因。
export function reverseCheck(quantizedNotes = [], detected = [], options = {}) {
  if (!Array.isArray(quantizedNotes) || !quantizedNotes.length) return [];
  const bpm = options.bpm ?? 120;
  const meter = Array.isArray(options.meter) && options.meter.length === 2 ? options.meter : [4, 4];
  const barQ = Math.round((meter[0] * 16) / meter[1]);
  const pickupQ = Number.isFinite(options.pickupQ)
    ? Math.max(0, Math.round(options.pickupQ))
    : Math.max(0, Math.round((options.pickupBeats || 0) * 4));
  const section = options.section || 'verse';
  const pitchThreshold = options.pitchThresholdCents ?? 50;
  const durThreshold = options.durationThresholdBeats ?? 1;
  const beatSec = 60 / bpm;
  const qSec = beatSec / 4;

  let frames = [];
  let events = [];
  if (Array.isArray(detected)) {
    if (detected.length && ('start' in detected[0] || 'end' in detected[0])) events = detected;
    else frames = detected;
  } else if (detected && typeof detected === 'object') {
    frames = Array.isArray(detected.frames) ? detected.frames : [];
    events = Array.isArray(detected.events) ? detected.events : [];
  }
  if (!frames.length && !events.length) return [];

  const firstFrameTime = frames.find(f => pitchOf(f) !== null)?.time ?? 0;
  const offsetSec = Number.isFinite(options.offsetSec)
    ? options.offsetSec
    : events.length && Number.isFinite(events[0].start)
      ? events[0].start
      : firstFrameTime;

  const sounding = quantizedNotes.filter(n => n && n.midi !== null && Number.isFinite(n.midi));
  const bestByKey = new Map();
  const record = (barIdx, category, severity, reason, extra) => {
    const key = `${section}:${barIdx}:${category}`;
    const prev = bestByKey.get(key);
    if (!prev || severity > prev.severity) {
      bestByKey.set(key, {
        severity,
        item: {section, index: barIdx, bar: barIdx + 1, category, reason, ...extra}
      });
    }
  };

  for (let sIdx = 0; sIdx < sounding.length; sIdx++) {
    const note = sounding[sIdx];
    const barIdx = barIndexForQ(note.q, barQ, pickupQ);
    const tStart = offsetSec + note.q * qSec;
    const tEnd = offsetSec + (note.q + note.duration) * qSec;

    // 1. 音高偏差檢核（優先使用逐幀音高，否則使用對齊事件）。
    const pitchDiffs = [];
    if (frames.length) {
      for (const f of frames) {
        if (!Number.isFinite(f.time) || f.time < tStart || f.time > tEnd) continue;
        const p = pitchOf(f);
        if (p !== null) pitchDiffs.push(Math.abs(p - note.midi) * 100);
      }
      if (!pitchDiffs.length) {
        for (const f of frames) {
          if (!Number.isFinite(f.time) || f.time < tStart - 0.04 || f.time > tEnd + 0.04) continue;
          const p = pitchOf(f);
          if (p !== null) pitchDiffs.push(Math.abs(p - note.midi) * 100);
        }
      }
    }
    if (!pitchDiffs.length && events.length) {
      for (const ev of events) {
        const evStart = ev.start ?? 0;
        const evEnd = Number.isFinite(ev.end) && ev.end > evStart ? ev.end : evStart + 0.05;
        if (evEnd > tStart && evStart < tEnd) {
          const p = pitchOf(ev);
          if (p !== null) pitchDiffs.push(Math.abs(p - note.midi) * 100);
        }
      }
      if (!pitchDiffs.length && events.length === sounding.length) {
        const p = pitchOf(events[sIdx]);
        if (p !== null) pitchDiffs.push(Math.abs(p - note.midi) * 100);
      }
    }
    if (pitchDiffs.length) {
      const medCents = median(pitchDiffs);
      if (medCents > pitchThreshold) {
        const rounded = Math.round(medCents);
        record(
          barIdx,
          '音高',
          medCents,
          `第 ${barIdx + 1} 小節：音高與原錄音相差約 ${rounded} 音分`,
          {cents: rounded}
        );
      }
    }

    // 2. 時值偏差檢核（若提供事件起訖時間）。
    if (events.length) {
      let matched = null;
      if (events.length === sounding.length) {
        matched = events[sIdx];
      } else {
        let bestOverlap = 0;
        for (const ev of events) {
          const evStart = ev.start ?? 0;
          const evEnd = Number.isFinite(ev.end) && ev.end > evStart ? ev.end : evStart;
          const ov = Math.min(tEnd, evEnd) - Math.max(tStart, evStart);
          if (ov > bestOverlap) {
            bestOverlap = ov;
            matched = ev;
          }
        }
      }
      if (matched && Number.isFinite(matched.start) && Number.isFinite(matched.end) && matched.end > matched.start) {
        const detectedBeats = (matched.end - matched.start) / beatSec;
        const quantizedBeats = note.duration / 4;
        const beatDiff = Math.abs(quantizedBeats - detectedBeats);
        if (beatDiff > durThreshold) {
          const shown = Number(beatDiff.toFixed(1));
          record(
            barIdx,
            '拍數',
            beatDiff,
            `第 ${barIdx + 1} 小節：時值與原錄音相差約 ${shown} 拍`,
            {beatDiff: shown}
          );
        }
      }
    }
  }

  return [...bestByKey.values()]
    .map(x => x.item)
    .sort((a, b) => a.index - b.index || a.category.localeCompare(b.category));
}

function parseMeterChoice(raw) {
  if (raw === undefined || raw === null || raw === '' || raw === 'auto') return null;
  if (Array.isArray(raw) && raw.length === 2 && Number.isFinite(raw[0]) && Number.isFinite(raw[1])) {
    return [Number(raw[0]), Number(raw[1])];
  }
  if (typeof raw === 'string' && /^\d+\/\d+$/.test(raw.trim())) {
    return raw.trim().split('/').map(Number);
  }
  return null;
}

// g. 決定自動與手選優先序：手選一律尊重手選；選自動（或空白）時套用偵測結果。
export function resolveAnalysisOptions(rawOptions = {}, detected = {}) {
  const keyAuto =
    rawOptions.key === undefined ||
    rawOptions.key === null ||
    rawOptions.key === '' ||
    rawOptions.key === 'auto';
  const manualMeter = parseMeterChoice(rawOptions.meter);
  const meterAuto = !manualMeter;
  const bpmNum = Number(rawOptions.bpm);
  const bpmAuto =
    rawOptions.bpm === undefined ||
    rawOptions.bpm === null ||
    rawOptions.bpm === '' ||
    rawOptions.bpm === 'auto' ||
    !bpmNum;
  const pickupAuto =
    rawOptions.pickup === undefined ||
    rawOptions.pickup === null ||
    rawOptions.pickup === '' ||
    rawOptions.pickup === 'auto';

  const detKey = detected.keyInfo || {tonic: 'C', mode: 'major', key: 'C', confidence: 0, relativeNote: ''};
  const detMeter = detected.meterInfo || {meter: [4, 4], confidence: 0};
  const detBpm = Number.isFinite(detected.bpm) ? detected.bpm : detected.bpmInfo?.bpm || 120;
  const detPickupQ = Number.isFinite(detected.pickupQ) ? Math.max(0, Math.round(detected.pickupQ)) : 0;

  const key = keyAuto ? detKey.key : rawOptions.key in KEYS ? rawOptions.key : 'C';
  const meter = meterAuto ? detMeter.meter : manualMeter;
  const bpm = bpmAuto ? clamp(Math.round(detBpm), 40, 200) : bpmNum;
  const pickupQ = pickupAuto ? detPickupQ : Math.max(0, Math.round(Number(rawOptions.pickup) * 4));
  const pickupBeats = pickupQ / 4;

  return {
    key,
    meter,
    bpm,
    pickupQ,
    pickupBeats,
    auto: {key: keyAuto, meter: meterAuto, bpm: bpmAuto, pickup: pickupAuto},
    detected: {
      key: detKey,
      meter: detMeter,
      bpm: detBpm,
      pickupQ,
      pickupBeats: detPickupQ / 4
    }
  };
}

function formatBeatsText(beats) {
  const rounded = Number(beats.toFixed(2));
  return String(rounded);
}

// 格式化自動偵測摘要，供分析狀態列顯示。
export function formatAutoSummary(resolved) {
  if (!resolved?.auto) return '';
  const parts = [];
  if (resolved.auto.key) {
    const info = resolved.detected?.key || {key: resolved.key, mode: 'major', confidence: 0};
    const conf = Number(info.confidence || 0).toFixed(2);
    if (info.mode === 'minor') {
      parts.push(`${keyDisplayName(info.key)}（原偵測 ${minorDisplayName(info.tonic)}，信心 ${conf}）`);
    } else {
      parts.push(`${keyDisplayName(info.key)}（信心 ${conf}）`);
    }
  }
  if (resolved.auto.meter) {
    parts.push(`${resolved.meter[0]}/${resolved.meter[1]}`);
  }
  if (resolved.auto.bpm) {
    parts.push(`${resolved.bpm} BPM`);
  }
  if (resolved.auto.pickup) {
    parts.push(resolved.pickupBeats > 0 ? `弱起 ${formatBeatsText(resolved.pickupBeats)} 拍` : '無弱起');
  }
  return parts.length ? `自動偵測：${parts.join('、')}` : '';
}
