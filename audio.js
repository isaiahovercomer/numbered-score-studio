import {arrange} from './music.js';
import {t} from './i18n.js';
let manifest, context;
const buffers = new Map(),
  peaks = new Map();
export async function loadSamples(urls, load, progress, concurrency = 4) {
  let next = 0;
  await Promise.all(Array.from({length: Math.min(concurrency, urls.length)}, async () => {
    while (next < urls.length) {
      const url = urls[next++];
      await load(url);
      progress();
    }
  }));
}
export async function renderAudio(score, mode, mix, preview, onProgress, encodeOptions = {}) {
  const channels = encodeOptions?.channels === 1 ? 1 : 2;
  const kbps =
    Number.isFinite(encodeOptions?.kbps) && encodeOptions.kbps > 0
      ? Math.round(encodeOptions.kbps)
      : 192;
  const {ev, seconds} = arrange(score, mode, mix, preview);
  if (!ev.length && !encodeOptions.voice) throw Error(t('audioMuted'));
  context ??= new AudioContext();
  await context.resume();
  if (!manifest && ev.length) {
    const response = await fetch('./samples.json');
    if (!response.ok) throw Error(t('audioManifestFail'));
    manifest = await response.json();
  }
  const sampleFor = event => {
    const inst = ['melody', 'arpeggio'].includes(event.part) ? 'piano' : event.part;
    const sample = manifest[inst].samples.reduce((a, b) =>
      Math.abs(a.pitch - event.p) <= Math.abs(b.pitch - event.p) ? a : b
    );
    if (Math.abs(sample.pitch - event.p) > 12) {
      throw Error(t('audioOutOfRange', {p: event.p, inst}));
    }
    return {inst, ...sample};
  };
  const needed = new Map(
    ev.map(event => {
      const sample = sampleFor(event);
      return [sample.url, sample];
    })
  );
  let done = 0;
  await loadSamples([...needed.keys()], async url => {
    if (!buffers.has(url)) {
      const response = await fetch(url);
      if (!response.ok) throw Error(t('audioSampleFail'));
      buffers.set(url, await context.decodeAudioData(await response.arrayBuffer()));
    }
  }, () => onProgress(5 + (20 * ++done) / needed.size, t('audioPreparing')));
  const sr = 44100,
    offline = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const master = offline.createGain();
  master.gain.value = 0.65;
  master.connect(offline.destination);
  if (encodeOptions.voice) {
    const {out, sr: rate} = encodeOptions.voice;
    const buffer = offline.createBuffer(1, out.length, rate);
    buffer.copyToChannel(out, 0);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(master);
    source.start(0);
  }
  const sec = 60 / score.bpm;
  const schedule = event => {
    const sample = sampleFor(event),
      buffer = buffers.get(sample.url);
    const source = offline.createBufferSource(),
      gain = offline.createGain(),
      pan = offline.createStereoPanner();
    source.buffer = buffer;
    source.playbackRate.value = 2 ** ((event.p - sample.pitch) / 12);
    const t = event.t * sec,
      d = event.d * sec;
    const attack = sample.inst === 'piano' ? 0.003 : sample.inst === 'flute' ? 0.04 : 0.13;
    if (sample.inst !== 'piano' && d > (buffer.duration / source.playbackRate.value) * 0.8) {
      source.loop = true;
      source.loopStart = buffer.duration * 0.25;
      source.loopEnd = buffer.duration * 0.75;
    }
    if (!peaks.has(sample.url)) {
      const data = buffer.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
      peaks.set(sample.url, peak);
    }
    const level = event.g * (sample.inst === 'piano' ? 1 : 0.38 / Math.max(0.01, peaks.get(sample.url)));
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + Math.min(attack, d / 4));
    gain.gain.setValueAtTime(level, t + Math.max(d - 0.05, attack));
    gain.gain.linearRampToValueAtTime(0, t + d + 0.15);
    pan.pan.value = event.pan;
    source.connect(gain).connect(pan).connect(master);
    source.start(t);
    source.stop(t + d + 0.16);
  };
  const order = [...ev].sort((a, b) => a.t - b.t);
  let next = 0;
  const scheduleUntil = end => {
    while (next < order.length && order[next].t * sec < end) schedule(order[next++]);
  };
  const fallback = () => {
    scheduleUntil(Infinity);
    if (offline.state === 'suspended') return offline.resume();
  };
  scheduleUntil(20);
  for (let at = 10; at < seconds; at += 10) {
    try {
      offline
        .suspend(at)
        .then(() => {
          scheduleUntil(at + 20);
          return offline.resume();
        })
        .catch(() => fallback()?.catch(() => {}));
    } catch {
      fallback()?.catch(() => {});
      break;
    }
  }
  onProgress(30, t('audioSynthesizing'));
  const rendered = await offline.startRendering();
  const left = rendered.getChannelData(0);
  const right = rendered.getChannelData(1);
  let mono = null;
  if (channels === 1) {
    mono = new Float32Array(left.length);
    let peak = 0;
    for (let i = 0; i < left.length; i++) {
      const v = (left[i] + right[i]) * 0.5;
      mono[i] = v;
      peak = Math.max(peak, Math.abs(v));
    }
    if (!Number.isFinite(peak) || peak === 0) throw Error(t('audioInvalid'));
    const gain = 0.85 / peak;
    for (let i = 0; i < mono.length; i++) mono[i] *= gain;
  } else {
    let peak = 0;
    for (let i = 0; i < left.length; i++) {
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    }
    if (!Number.isFinite(peak) || peak === 0) throw Error(t('audioInvalid'));
    const gain = 0.85 / peak;
    for (let i = 0; i < left.length; i++) {
      left[i] *= gain;
      right[i] *= gain;
    }
  }
  onProgress(55, t('audioEncoding'));
  return await new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./encode-worker.js', import.meta.url));
    const fail = error => {
      clearTimeout(timer);
      worker.terminate();
      reject(error);
    };
    const timer = setTimeout(
      () => fail(Error(t('audioTimeout'))),
      Math.max(180000, seconds * 500)
    );
    let offset = 0;
    const total = left.length;
    const sendNext = () => {
      if (offset === total) {
        worker.postMessage({finish: true});
        return;
      }
      const end = Math.min(offset + sr * 10, total);
      if (channels === 1) {
        const l = mono.slice(offset, end);
        offset = end;
        worker.postMessage({left: l}, [l.buffer]);
      } else {
        const l = left.slice(offset, end);
        const r = right.slice(offset, end);
        offset = end;
        worker.postMessage({left: l, right: r}, [l.buffer, r.buffer]);
      }
    };
    worker.onmessage = ({data}) => {
      try {
        if (data.error) {
          fail(Error(data.error));
          return;
        }
        if (data.ready) {
          onProgress(55 + (offset / total) * 44, t('audioEncoding'));
          sendNext();
          return;
        }
        clearTimeout(timer);
        worker.terminate();
        resolve(new Blob([data.bytes], {type: 'audio/mpeg'}));
      } catch (error) {
        fail(error);
      }
    };
    worker.onerror = () => fail(Error(t('audioEncodeFail')));
    worker.postMessage({sr, channels, kbps});
  });
}
