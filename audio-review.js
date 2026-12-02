// 原錄音校對：僅控制本機播放器，不修改譜面或分析輸入。
import {t, translateMessage, onLangChange} from './i18n.js';

export function validateLoop(start, end, duration) {
  if (String(start).trim() === '' || String(end).trim() === '') throw Error('請填入起點與終點秒數。');
  start = Number(start);
  end = Number(end);
  if (![start, end, duration].every(Number.isFinite) || start < 0 || end > duration || end - start < 0.5) {
    throw Error('區間須在錄音範圍內，且終點至少比起點晚 0.5 秒。');
  }
  return {start, end};
}

export function connectAudioReview(player) {
  const panel = document.createElement('fieldset');
  panel.hidden = true;
  panel.id = 'audioReview';
  panel.style.cssText = 'min-width:0;margin:12px 0;padding:12px;border:1px solid #ccc;border-radius:8px';
  panel.innerHTML = `
    <legend id="reviewLegend">${t('reviewLegend')}</legend>
    <label><span id="reviewRateLabel">${t('reviewRateLabel')}</span><select id="reviewRate">
      <option value="0.5" id="reviewOpt05">${t('reviewRate05')}</option>
      <option value="0.75" id="reviewOpt075">${t('reviewRate075')}</option>
      <option value="1" id="reviewOpt1" selected>${t('reviewRate1')}</option></select></label>
    <div class="analysis-settings">
      <label><span id="reviewStartLabel">${t('reviewStartLabel')}</span>
        <input id="reviewStart" type="number" min="0" step="0.01" value="0"></label>
      <label><span id="reviewEndLabel">${t('reviewEndLabel')}</span>
        <input id="reviewEnd" type="number" min="0" step="0.01"></label>
    </div>
    <button type="button" id="reviewMarkStart" class="quiet wide">${t('reviewMarkStart')}</button>
    <button type="button" id="reviewMarkEnd" class="quiet wide">${t('reviewMarkEnd')}</button>
    <button type="button" id="reviewLoop" class="secondary wide" aria-pressed="false">${t('reviewLoopStart')}</button>
    <p class="hint" id="reviewStatus" role="status" aria-live="polite"></p>
    <p class="hint" id="reviewHint">${t('reviewHint')}</p>`;
  player.after(panel);
  const el = id => panel.querySelector('#' + id);
  let loop = null;
  let revision = 0,
    timer;
  const syncText = () => {
    const pairs = [
      ['reviewLegend', 'reviewLegend'],
      ['reviewRateLabel', 'reviewRateLabel'],
      ['reviewOpt05', 'reviewRate05'],
      ['reviewOpt075', 'reviewRate075'],
      ['reviewOpt1', 'reviewRate1'],
      ['reviewStartLabel', 'reviewStartLabel'],
      ['reviewEndLabel', 'reviewEndLabel'],
      ['reviewMarkStart', 'reviewMarkStart'],
      ['reviewMarkEnd', 'reviewMarkEnd'],
      ['reviewHint', 'reviewHint']
    ];
    for (const [id, key] of pairs) {
      const node = el(id);
      if (node) node.textContent = t(key);
    }
    const loopBtn = el('reviewLoop');
    if (loopBtn) {
      loopBtn.textContent = loop ? (loop.bar ? t('reviewBarStop') : t('reviewLoopStop')) : t('reviewLoopStart');
    }
  };
  onLangChange(syncText);
  const stop = () => {
    clearTimeout(timer);
    revision++;
    loop = null;
    el('reviewLoop').textContent = t('reviewLoopStart');
    el('reviewLoop').setAttribute('aria-pressed', 'false');
  };
  const rate = () => {
    player.preservesPitch = true;
    player.playbackRate = Number(el('reviewRate').value);
  };
  const reset = () => {
    stop();
    panel.hidden = true;
    el('reviewStatus').textContent = '';
  };
  player.addEventListener('loadstart', reset);
  player.addEventListener('emptied', reset);
  player.addEventListener('loadedmetadata', () => {
    if (!Number.isFinite(player.duration) || player.duration <= 0) return;
    el('reviewStart').value = '0';
    el('reviewEnd').value = String(Math.floor(player.duration * 100) / 100);
    panel.hidden = false;
    rate();
  });
  player.addEventListener('error', () => {
    stop();
    panel.hidden = true;
  });
  el('reviewRate').onchange = rate;
  for (const side of ['Start', 'End']) {
    el('reviewMark' + side).onclick = () => {
      stop();
      el('review' + side).value = String(Math.floor(Math.min(player.currentTime, player.duration) * 100) / 100);
    };
    el('review' + side).oninput = stop;
  }
  el('reviewLoop').onclick = async () => {
    if (loop) {
      stop();
      player.pause();
      return;
    }
    const operation = ++revision;
    let playing = false;
    try {
      loop = validateLoop(el('reviewStart').value, el('reviewEnd').value, player.duration);
      player.currentTime = loop.start;
      el('reviewLoop').textContent = t('reviewLoopStop');
      el('reviewLoop').setAttribute('aria-pressed', 'true');
      el('reviewStatus').textContent = t('reviewLoopRange', {start: loop.start, end: loop.end});
      playing = true;
      await player.play();
    } catch (e) {
      if (operation !== revision) return;
      stop();
      if (e.name === 'AbortError') return;
      el('reviewStatus').textContent = playing ? t('reviewPlayFail') : translateMessage(e.message);
    }
  };
  function boundary() {
    if (!loop?.bar || player.paused) return;
    if (player.currentTime < loop.start - 0.01) player.currentTime = loop.start;
    if (player.currentTime >= loop.end) {
      if (loop.repeat) player.currentTime = loop.start;
      else {
        player.pause();
        stop();
        return;
      }
    }
    clearTimeout(timer);
    timer = setTimeout(boundary, Math.max(20, ((loop.end - player.currentTime) * 1000) / player.playbackRate));
  }
  for (const event of ['playing', 'seeked', 'ratechange']) player.addEventListener(event, boundary);
  player.addEventListener('pause', () => clearTimeout(timer));
  player.addEventListener('timeupdate', () => {
    if (loop?.bar) {
      boundary();
      return;
    }
    if (loop && !player.paused && (player.currentTime >= loop.end || player.currentTime < loop.start)) {
      player.currentTime = loop.start;
    }
  });
  player.addEventListener('ended', () => {
    if (!loop) return;
    if (loop.bar && !loop.repeat) {
      stop();
      return;
    }
    player.currentTime = loop.start;
    const operation = revision;
    player.play().catch(e => {
      if (operation !== revision) return;
      stop();
      if (e.name !== 'AbortError') el('reviewStatus').textContent = t('reviewResumeFail');
    });
  });
  return {
    cancelBar() {
      if (loop?.bar) {
        player.pause();
        stop();
      }
    },
    async playBar(range, repeat) {
      stop();
      const operation = revision;
      loop = {...range, bar: true, repeat};
      el('reviewStart').value = range.start.toFixed(2);
      el('reviewEnd').value = range.end.toFixed(2);
      el('reviewLoop').textContent = t('reviewBarStop');
      el('reviewLoop').setAttribute('aria-pressed', 'true');
      player.currentTime = range.start;
      try {
        await player.play();
        boundary();
      } catch (e) {
        if (revision !== operation) return;
        stop();
        throw Error(t('reviewBarPlayFail'));
      }
    }
  };
}
