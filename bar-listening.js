import {$} from './dom.js';
import {locateBar, clipRange, onsetMap, latestAnchor, saveAnchor} from './bar-audition.js';
import {t, translateMessage, onLangChange} from './i18n.js';

export function connectBarListening(review, state) {
  let points,
    signature,
    lastSection,
    anchors = [],
    layout,
    anchorView;
  const player = $('sourcePlayer');
  const shape = score =>
    JSON.stringify([
      score.bpm,
      score.meter,
      score.form.map(f => f.section),
      Object.entries(score.sections).map(([key, bars]) => [key, bars.map(b => b.beats ?? null)])
    ]);
  const geometry = score =>
    JSON.stringify([
      score.meter,
      score.form.map(f => f.section),
      Object.entries(score.sections).map(([key, bars]) => [key, bars.map(b => b.beats ?? null)])
    ]);
  const selected = () => {
    const {score, current, name} = state(),
      pass = Number($('barPass').value);
    const beat = locateBar(score, current, 0, pass).first;
    return {beat, title: t('barAnchorTitle', {sec: name, pass})};
  };
  const syncAnchor = (force = false) => {
    const {score} = state();
    if (!score || !$('barPass').value) {
      $('anchorInfo').textContent = t('barNotInForm');
      return;
    }
    const target = selected(),
      exact = anchors.find(a => a.beat === target.beat);
    const key = JSON.stringify([target, exact?.seconds]);
    if (force || key !== anchorView) {
      $('anchorTime').value = exact?.seconds ?? '';
      anchorView = key;
    }
    $('anchorInfo').textContent = exact
      ? t('barAnchorSet', {title: target.title, sec: exact.seconds})
      : t('barAnchorUnset', {title: target.title});
  };
  const say = text => {
    $('barStatus').textContent = text;
  };
  const stop = () => {
    review.cancelBar();
  };
  const reset = () => {
    stop();
    points = signature = null;
    anchors = [];
    anchorView = null;
    layout = null;
    $('anchorInfo').textContent = '';
    $('anchorTime').value = '';
    $('barOffset').value = '0';
    $('barTempo').value = '';
    say(t('barStatusDefault'));
  };
  const rebuildPasses = () => {
    const {score, current} = state();
    if (!score) return;
    const count = score.form.filter(f => f.section === current).length,
      select = $('barPass');
    const pass = Number(select.value) || 1;
    select.replaceChildren(
      ...Array.from({length: count}, (_, i) => new Option(t('barPassOption', {n: i + 1}), i + 1))
    );
    select.value = String(Math.min(pass, count));
    syncAnchor(true);
  };
  onLangChange(rebuildPasses);
  $('audioFile').addEventListener('change', () => {
    reset();
    syncAnchor(true);
  });
  const setTime = now => {
    try {
      if (!player.getAttribute('src') || !Number.isFinite(player.duration)) throw Error(t('barNeedAudio'));
      const seconds = now
        ? Math.round(player.currentTime * 1000) / 1000
        : $('anchorTime').value === ''
          ? NaN
          : Number($('anchorTime').value);
      anchors = saveAnchor(anchors, {...selected(), seconds}, player.duration);
      layout = geometry(state().score);
      stop();
      syncAnchor(true);
    } catch (e) {
      $('anchorInfo').textContent = translateMessage(e.message);
    }
  };
  $('anchorSet').onclick = () => setTime(false);
  $('anchorNow').onclick = () => setTime(true);
  $('anchorClear').onclick = () => {
    try {
      const {beat} = selected();
      anchors = anchors.filter(a => a.beat !== beat);
      stop();
      syncAnchor(true);
    } catch (e) {
      $('anchorInfo').textContent = translateMessage(e.message);
    }
  };
  $('barPass').addEventListener('change', () => syncAnchor(true));
  $('barStop').onclick = () => {
    stop();
    say(t('barStopped'));
  };
  for (const id of ['barOffset', 'barTempo', 'barPass', 'barRepeat']) $(id).addEventListener('input', stop);
  return {
    clearMap: reset,
    setMap(data) {
      points = onsetMap(data.notes, data.events);
      if (points) {
        signature = shape(state().score);
        $('barOffset').value = points[0][1].toFixed(3);
      }
    },
    update() {
      stop();
      const {score, current} = state();
      if (!score) return;
      if (anchors.length && geometry(score) !== layout) {
        anchors = [];
        anchorView = null;
      }
      const count = score.form.filter(f => f.section === current).length,
        select = $('barPass');
      if (lastSection === current && select.options.length === count) {
        syncAnchor();
        return;
      }
      const pass = lastSection === current ? Number(select.value) || 1 : 1;
      lastSection = current;
      select.replaceChildren(
        ...Array.from({length: count}, (_, i) => new Option(t('barPassOption', {n: i + 1}), i + 1))
      );
      select.value = String(Math.min(pass, count));
      syncAnchor(true);
    },
    async play(index) {
      stop();
      try {
        if (!player.getAttribute('src') || !Number.isFinite(player.duration)) throw Error(t('barNeedAudioImport'));
        const {score, current, name} = state(),
          pass = Number($('barPass').value);
        const raw = $('barTempo').value,
          useMap = points && !raw && signature === shape(score);
        const bounds = locateBar(score, current, index, pass),
          anchor = latestAnchor(anchors, bounds.first);
        const next = anchors.find(a => a.beat > bounds.first);
        const range = clipRange(bounds, {
          duration: player.duration,
          origin: anchor?.beat ?? 0,
          nextSeconds: next?.seconds ?? Infinity,
          offset: anchor?.seconds ?? ($('barOffset').value === '' ? NaN : Number($('barOffset').value)),
          bpm: raw ? Number(raw) : score.bpm,
          points: useMap ? points : null
        });
        const method = useMap ? t('barMethodOnset') : t('barMethodTempo');
        const cal = anchor ? t('barCalPrefix', {title: anchor.title}) : '';
        say(
          t('barPlayingInfo', {
            sec: name,
            pass,
            bar: index + 1,
            start: range.start.toFixed(2),
            end: range.end.toFixed(2),
            method,
            cal
          })
        );
        await review.playBar(range, $('barRepeat').checked);
      } catch (e) {
        say(translateMessage(e.message));
      }
    }
  };
}
