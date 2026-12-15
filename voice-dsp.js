// 以局部自相關找出基音週期，在母音區做音高同步疊加，保留子音與韻尾。
export function analyzeVoice(x, sr) {
  let peak = 0;
  for (const a of x) peak = Math.max(peak, Math.abs(a));
  if (!peak) throw Error('音節沒有聲音');
  const threshold = peak * 0.012;
  const start = Math.max(0, x.findIndex(a => Math.abs(a) > threshold) - Math.round(sr * 0.01));
  const end = x.findLastIndex(a => Math.abs(a) > threshold);
  const frames = [];
  const hop = Math.round(sr * 0.005);
  for (let i = start; i < end; i += hop) {
    let score = -1, period = 0, power = 0;
    for (let lag = Math.round(sr / 420); lag < sr / 95; lag++) {
      let ab = 0, aa = 0, bb = 0;
      for (let j = i - hop * 2; j < i + hop * 2; j += 2) {
        const a = x[j] || 0, b = x[j + lag] || 0;
        aa += a * a;
        ab += a * b;
        bb += b * b;
      }
      const r = ab / Math.sqrt(aa * bb + 1e-12) - lag * 9 / sr;
      if (r > score) {
        score = r;
        period = lag;
        power = Math.sqrt(aa / (2 * hop));
      }
    }
    if (score > 0.47 && power > peak * 0.025) frames.push({i, score, period, power});
  }
  if (!frames.length) throw Error('找不到有聲段');
  const best = frames.reduce((a, b) => a.score * a.power ** 0.6 > b.score * b.power ** 0.6 ? a : b);
  const marks = [];
  // 從最清楚的週期向兩側找相同相位。
  for (const dir of [-1, 1]) {
    let at = best.i;
    while (at >= frames[0].i && at <= frames.at(-1).i) {
      const frame = frames.reduce((a, b) => Math.abs(a.i - at) < Math.abs(b.i - at) ? a : b);
      if (dir > 0 || at !== best.i) marks.push({at, period: frame.period, power: frame.power});
      let top = -Infinity, next;
      const p = frame.period;
      for (let k = Math.floor(p * 0.81); k <= p * 1.19; k++) {
        let ab = 0, aa = 0, bb = 0;
        for (let j = at - (p >> 1); j < at + (p >> 1); j++) {
          const a = x[j] || 0, b = x[j + k * dir] || 0;
          ab += a * b;
          aa += a * a;
          bb += b * b;
        }
        const r = ab / Math.sqrt(aa * bb + 1e-12) - 2 * (k / p - 1) ** 2;
        if (r > top) {
          top = r;
          next = at + k * dir;
        }
      }
      at = next;
    }
  }
  marks.sort((a, b) => a.at - b.at);
  return {marks, x, start, end, center: best.i, gain: Math.min(0.19 / best.power, 0.88 / peak)};
}

export function singSample(out, sr, offset, duration, sample, pitch) {
  const {marks, x, start, end, center, gain} = sample;
  const first = marks[0].at, last = marks.at(-1).at;
  const len = Math.floor(duration * sr);
  const lead = Math.min(first - start, Math.floor(len * 0.38));
  const tail = Math.min(end - last, Math.floor(len * 0.18));
  const base = Math.round(offset * sr);
  const fade = Math.min(Math.floor(sr * 0.009), lead);
  for (let i = 0; i < lead; i++) {
    out[base + i] += x[first - lead + i] * gain * Math.min(1, (lead - i) / fade, i / 30);
  }
  const span = len - lead - tail;
  let index = 0;
  for (let n = 0; n < span;) {
    const u = n / span;
    const a = Math.min(0.38, (center - first) * 1.4 / span);
    const b = Math.min(0.42, (last - center) * 1.45 / span);
    const source = u < a ? first + (center - first) * u / a
      : u > 1 - b ? last - (last - center) * (1 - u) / b : center;
    while (index + 1 < marks.length && marks[index].at + marks[index + 1].at < 2 * source) index++;
    const {at, period} = marks[index];
    const sec = n / sr;
    const midi = pitch((n + lead) / sr) - 0.65 * Math.exp(-sec * 46)
      + 0.14 * Math.sin(sec * 33) * Math.min(1, sec * 2.1);
    const step = sr / (440 * 2 ** ((midi - 69) / 12));
    const scale = gain * Math.min(1.1, step / period) * (0.94 + 0.06 * Math.sin(6 * u));
    for (let j = -period; j <= period; j++) {
      const k = Math.round(n) + j;
      if (k < -fade || k >= span) continue;
      const w = (1 + Math.cos(Math.PI * j / period)) * 0.5;
      const env = Math.min(1, (k + fade) / Math.max(1, fade), (span - k) / (sr * 0.024));
      out[base + lead + k] += scale * w * (x[at + j] || 0) * env;
    }
    n += step;
  }
  for (let j = 0; j < tail; j++) {
    out[base + len - tail + j] += gain * x[last + j] * Math.min(1, j / 100, (tail - j) / 60);
  }
}
