import {KEYS, validateScore, chordVoicing, SCORE_LIMITS} from './music.js';

const ALLOWED_METERS = new Set(['4/4', '3/4', '2/4', '6/8']);
const REVIEW_CATEGORIES = new Set(['音高', '拍數', '和弦', '歌詞']);

function resolveMeter(input) {
  if (input == null) return [4, 4];
  const pair =
    typeof input === 'string'
      ? input.split('/').map(Number)
      : Array.isArray(input)
        ? input.map(Number)
        : [];
  if (pair.length !== 2 || !ALLOWED_METERS.has(`${pair[0]}/${pair[1]}`)) {
    throw Error('拍號格式不正確。');
  }
  return pair;
}

export function fromTranscription(d, options = {}) {
  if (!Array.isArray(d.notes) || !d.notes.length) throw Error('缺少有效的音符資料。');
  if (d.notes.length > SCORE_LIMITS.notes) {
    throw Error(`音符數超過 ${SCORE_LIMITS.notes} 上限，請剪短錄音後再試。`);
  }
  const key = d.target_key || d.source_key || 'C';
  if (!(key in KEYS)) throw Error('不支援此調性。');
  const meter = resolveMeter(options?.meter ?? d.meter);
  const barQ = Math.round((meter[0] * 16) / meter[1]);
  const pickupQ = d.pickup_beats ? Math.round(d.pickup_beats * 4) : 0;
  const bars = [];
  let bar = {notes: [], chord: '', tieFrom: []};
  let q = 0;
  let limit = pickupQ > 0 ? pickupQ : barQ;
  let used = 0;

  for (const n of d.notes) {
    if (
      n.q !== q ||
      !Number.isInteger(n.duration) ||
      n.duration < 1 ||
      n.duration > 512 ||
      !(n.midi === null || (Number.isInteger(n.midi) && n.midi >= 24 && n.midi <= 96))
    ) {
      throw Error('音符時間不連續或數值無效。');
    }
    let left = n.duration;
    let continuation = false;
    while (left) {
      const take = Math.min(left, limit - used);
      if (continuation && n.midi !== null) bar.tieFrom.push(bar.notes.length);
      bar.notes.push([n.midi, take / 4]);
      left -= take;
      q += take;
      used += take;
      continuation = true;
      if (used === limit) {
        bar.beats = limit / 4;
        bars.push(bar);
        bar = {notes: [], chord: '', tieFrom: []};
        used = 0;
        limit = barQ;
      }
    }
  }
  if (bar.notes.length) {
    bar.beats = used / 4;
    bars.push(bar);
  }
  let at = 0;
  for (const b of bars) {
    const barEnd = at + Math.round(b.beats * 4);
    b.chordChanges = (d.chords || [])
      .filter(c => c.q >= at && c.q < barEnd)
      .map(c => ({beat: (c.q - at) / 4, text: c.text}));
    b.chord = b.chordChanges[0]?.text || '';
    at = barEnd;
  }

  const s = {
    title: d.title || '旋律校對稿',
    key,
    bpm: Math.max(40, Math.min(200, d.bpm_estimate || 117)),
    meter,
    sections: {verse: bars},
    form: [{section: 'verse', intensity: 1, strings: false, flute: false}],
    chords: {},
    warnings: d.review_notes || ['音訊辨識校對稿：請核對音高、休止、拍號與弱起。'],
    lyrics: '',
    provenance: d.source || 'skill-import'
  };
  if (Array.isArray(d.review_items) && d.review_items.length) {
    const items = d.review_items
      .filter(
        item =>
          item &&
          Number.isInteger(item.index) &&
          item.index >= 0 &&
          item.index < bars.length &&
          REVIEW_CATEGORIES.has(item.category)
      )
      .map(item => ({
        section: 'verse',
        index: item.index,
        category: item.category,
        ...(item.reason ? {reason: String(item.reason)} : {})
      }));
    if (items.length) s.reviewItems = items;
  }
  if (d.systems?.length) {
    const count = Math.max(...d.systems.map(x => x.lyrics?.length || 0));
    const cn = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
    s.lyrics = Array.from({length: count}, (_, i) => {
      const chunks = d.systems.map(x => (x.lyrics?.[i]?.syllables || []).join(''));
      return (cn[i] || i + 1) + '、\n' + chunks.join('\n');
    }).join('\n\n');
    s.notationLayout = {
      systems: d.systems,
      fingerprint: JSON.stringify([s.sections, s.key, s.lyrics])
    };
  }
  validateScore(s);
  return s;
}

export function writtenEvents(s) {
  validateScore(s);
  const events = [];
  const changes = [];
  let q = 0;
  for (const [, bars] of Object.entries(s.sections)) {
    for (const b of bars) {
      let at = q;
      for (const [i, n] of b.notes.entries()) {
        const d = Math.round(n[1] * 4);
        if (Math.abs(d - n[1] * 4) > 1e-7) {
          throw Error('Word 暫支援十六分音符格線，請修正非整格拍數。');
        }
        const tied = b.tieFrom?.includes(i);
        if (tied) {
          const prev = events.at(-1);
          if (!prev || prev.midi !== n[0] || n[0] === null) {
            throw Error('連結延音與前音不符，請重新校對。');
          }
          prev.duration += d;
        } else {
          events.push({q: at, midi: n[0], duration: d});
        }
        at += d;
      }
      const cs = b.chordChanges?.length ? b.chordChanges : b.chord ? [{beat: 0, text: b.chord}] : [];
      for (const c of cs) {
        if (!Number.isFinite(c.beat) || c.beat < 0 || c.beat >= (at - q) / 4) {
          throw Error('和弦拍點超出小節。');
        }
        chordVoicing(c.text);
        changes.push({q: q + c.beat * 4, text: c.text});
      }
      q = at;
    }
  }
  return {events, changes};
}

export function parseChordChanges(text, beats) {
  if (!text.trim()) return [];
  const seen = new Set();
  return text
    .trim()
    .split(/\s+/)
    .map(t => {
      const [symbol, b = '0'] = t.split('@');
      chordVoicing(symbol);
      const beat = Number(b);
      if (!Number.isFinite(beat) || beat < 0 || beat >= beats || seen.has(beat)) {
        throw Error('和弦請用 F@0 C7@2，拍點從 0 起算且不能重複。');
      }
      seen.add(beat);
      return {text: symbol, beat};
    })
    .sort((a, b) => a.beat - b.beat);
}
