import {arrange} from './music.js';
import {parseVerses} from './word-notation.js';
import {readings} from './mandarin.js';
import {analyzeVoice, singSample} from './voice-dsp.js';

const fixes = {祂: 'ta', 彀: 'gou', 藉: 'jie', 着: 'zhe', 著: 'zhe', 阿: 'a', 麼: 'me', 耶: 'ye'};
const sounds = new Set(readings.values());

export function autoLines(text) {
  return parseVerses(text).map(line => line.map(token => {
    const c = token.match(/\p{Script=Han}/u)?.[0];
    return fixes[c] || readings.get(c) || '?';
  }));
}

export function singingPlan(score, verse = 0, manual = '') {
  const verses = autoLines(score.lyrics);
  const rows = manual.trim() ? manual.trim().split(/\n\s*\n/).map(s => s.trim().split(/\s+/)) : null;
  const count = rows?.length || verses.length;
  if (!count) throw Error('請先在校對區輸入中文歌詞，或填寫試唱拼音。');
  if (!Number.isInteger(verse) || verse < 0 || verse > count) throw Error('找不到指定節次，請選 0 唱全部。');
  const sections = Object.keys(score.sections).map(section => ({section}));
  const one = {...score, form: sections};
  const notes = arrange(one, 'melody').ev;
  if (!notes.length) throw Error('樂譜沒有起音。');
  const size = verse ? 1 : count;
  if (sections.length * size > 64) throw Error('段落過多，請分節試唱。');
  const song = {...score, form: Array.from({length: size}, () => sections).flat()};
  const events = arrange(song, 'melody').ev;
  if (events.length !== size * notes.length) throw Error('請檢查第一音的跨節延音線。');
  const lines = [];
  for (let i = 0; i < count; i++) {
    if (verse && i !== verse - 1) continue;
    const line = rows ? rows[i] : verses[i];
    if (line.length !== notes.length) {
      throw Error('第 ' + (i + 1) + ' 節有 ' + line.length + ' 字，樂譜有 ' + notes.length +
        ' 個起音。請修正歌詞，或在試唱拼音用「-」延唱。');
    }
    line.forEach((s, j) => {
      if (s === '-' && j && Math.abs(notes[j - 1].t + notes[j - 1].d - notes[j].t) < 1e-6) return;
      if (!sounds.has(s)) throw Error('第 ' + (i + 1) + ' 節第 ' + (j + 1) + ' 音請填寫無聲調拼音。');
    });
    lines.push(line);
  }
  const flat = lines.flat();
  return {song, events: events.map((e, i) => ({...e, sound: flat[i]})), lines};
}

export function ustFile({song, events}) {
  const lines = ['[#VERSION]', 'UST Version1.2', '[#SETTING]', 'Tempo=' + song.bpm, 'Tracks=1', 'Mode2=True'];
  let pos = 0, index = 0;
  function add(end, lyric, p) {
    if (end <= pos) throw Error('音符過短，請延長後再匯出。');
    lines.push('[#' + String(index++).padStart(4, '0') + ']', 'Length=' + (end - pos),
      'Lyric=' + lyric, 'NoteNum=' + p, 'Intensity=100');
    pos = end;
  }
  for (const e of events) {
    const start = Math.round(e.t * 480);
    if (start > pos) add(start, 'R', 60);
    add(Math.round((e.t + e.d) * 480), e.sound === '-' ? '+' : e.sound, e.p);
  }
  return lines.concat('[#TRACKEND]', '').join('\r\n');
}

// 預設以聲門脈衝、擦音及三組共振峰合成，不呼叫語音朗讀服務。
const vowels = {
  a: [850, 1350, 2850], o: [520, 940, 2800], e: [550, 1640, 2730], i: [330, 2450, 3180],
  u: [350, 850, 2350], v: [340, 1870, 2520], n: [310, 1390, 2420], r: [470, 1520, 1820]
};

function syllable(sound) {
  const head = sound.match(/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs])/)?.[0] || '';
  let body = sound.slice(head.length).replace(/^yu/, 'v').replace(/^yi/, 'i').replace(/^y/, 'i')
    .replace(/^wu/, 'u').replace(/^w/, 'u');
  if ('jqx'.includes(head) && head) body = body.replace(/^u/, 'v');
  if (/^(zh|ch|sh|r|z|c|s)i$/.test(sound)) body = 'r';
  body = body.replace('iu', 'iou').replace('ui', 'uei').replace('ong', 'ung').replace('ng', 'n');
  const seq = [...body].filter(v => vowels[v]);
  if (!seq.length) seq.push('n');
  return {head, seq};
}

export function formant(out, sr, offset, duration, sound, pitch) {
  const {head, seq} = syllable(sound);
  const len = Math.floor(duration * sr), base = Math.round(offset * sr);
  const air = /^(f|s|sh|x|h|ch|c|q|t|k|p|zh|z|j)$/.test(head);
  const nasal = /^(m|n|l|r)$/.test(head);
  const attack = head ? Math.min(len * 0.28, sr * (air ? 0.096 : 0.052)) : 0;
  const mid = seq.length > 1 && 'iuv'.includes(seq[0]) && seq[1] !== 'n' ? 1 : 0;
  const y = [0, 0, 0], z = [0, 0, 0], coef = [0, 0, 0];
  const r = [95, 135, 180].map(b => Math.exp(-Math.PI * b / sr));
  let phase = 0, last = 0, seed = 35;
  for (let k = 0; k < len; k++) {
    const t = k / sr, u = Math.max(0, (k - attack) / (len - attack));
    if (!(k % 16)) {
      const x = k < attack && nasal ? -1 : Math.min(1, u * 5) * mid +
        Math.max(0, (u - 0.72) / 0.28) * (seq.length - 1 - mid);
      const a = vowels[seq[Math.floor(x)]] || vowels.n;
      const b = vowels[seq[Math.ceil(x)]] || a;
      for (let j = 0; j < 3; j++) {
        const f = a[j] + (b[j] - a[j]) * (x - Math.floor(x));
        coef[j] = 2 * r[j] * Math.cos(2 * Math.PI * f / sr);
      }
    }
    const midi = pitch(t) - 0.45 * Math.exp(-t * 38) + 0.13 * Math.sin(33 * t) * Math.min(1, t * 2);
    const step = 440 * 2 ** ((midi - 69) / 12) / sr;
    phase += step;
    const impulse = phase >= 1 ? 1 : 0;
    phase %= 1;
    let v = 0;
    for (let j = 0; j < 3; j++) {
      const value = impulse + coef[j] * y[j] - r[j] * r[j] * z[j];
      z[j] = y[j];
      y[j] = value;
      v += value * [0.085, 0.065, 0.036][j];
    }
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    if (k < attack && !nasal) v = (noise - last) * (air ? 0.095 : 0.04) * Math.sin(Math.PI * k / attack);
    last = noise;
    out[base + k] += Math.tanh(v) * Math.min(1, k / 120, (len - k) / 420);
  }
}

export async function renderVoice(plan, files, progress) {
  const sr = 16000, sec = 60 / plan.song.bpm;
  const words = [], cache = new Map();
  for (const e of plan.events) {
    if (e.sound !== '-') words.push({sound: e.sound, time: e.t * sec, notes: []});
    const w = words.at(-1);
    w.notes.push({at: e.t * sec - w.time, p: e.p});
    w.end = (e.t + e.d) * sec;
  }
  const out = new Float32Array(Math.ceil((words.at(-1).end + 0.1) * sr));
  const samples = new Map([...files].map(f => [f.name.replace(/\.wav$/i, ''), f]));
  for (const [i, w] of words.entries()) {
    const pitch = t => {
      let p = w.notes[0].p;
      for (let j = 1; j < w.notes.length; j++) {
        const n = w.notes[j];
        if (t < n.at - 0.03) break;
        p += (n.p - p) * Math.min(1, (t - n.at + 0.03) / 0.06);
      }
      return p;
    };
    const d = (w.end - w.time) * 0.97;
    if (samples.has(w.sound)) {
      if (!cache.has(w.sound)) {
        const file = samples.get(w.sound);
        if (file.size > 1000000) throw Error('每個音節錄音請控制在 1 MB 以內。');
        const ctx = new OfflineAudioContext(1, sr, sr);
        const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
        if (buffer.duration > 3) throw Error('單音錄音請勿超過三秒。');
        cache.set(w.sound, analyzeVoice(buffer.getChannelData(0), sr));
      }
      singSample(out, sr, w.time, d, cache.get(w.sound), pitch);
    } else formant(out, sr, w.time, d, w.sound, pitch);
    if (!(i % 12)) {
      progress(i / words.length);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  return {out, sr};
}
