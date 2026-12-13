// Suno 參考音檔預設設定與 4 MB 大小檢核（純函式，可在 Node 直接測試）。
export const SUNO_MAX_BYTES = 4 * 1024 * 1024;

export const SUNO_PRESET = Object.freeze({
  channels: 1,
  kbps: 96,
  suffix: '_suno_96k_mono.mp3',
  mix: Object.freeze({
    melody: 1,
    arpeggio: 0.2,
    cello: 0.2,
    violin: 0,
    flute: 0
  })
});

export function sunoPreset() {
  return {
    channels: SUNO_PRESET.channels,
    kbps: SUNO_PRESET.kbps,
    suffix: SUNO_PRESET.suffix,
    mix: {...SUNO_PRESET.mix}
  };
}

export function sunoFileName(title = 'score') {
  const base = String(title || 'score').trim() || 'score';
  return `${base}${SUNO_PRESET.suffix}`;
}

export function sunoSizeWarning(bytes) {
  if (!Number.isFinite(bytes) || bytes <= SUNO_MAX_BYTES) return '';
  const mb = (Math.ceil((bytes / (1024 * 1024)) * 100) / 100).toFixed(2);
  return `Suno 參考檔超過 4 MB（目前 ${mb} MB），建議縮短全曲遍數或只匯出一段`;
}
