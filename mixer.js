// 混音器：每個聲部一支音量滑桿。
import {t, onLangChange} from './i18n.js';

const PARTS = [
  ['melody', 'partMelody'],
  ['arpeggio', 'partArpeggio'],
  ['cello', 'partCello'],
  ['violin', 'partViolin'],
  ['flute', 'partFlute']
];

// 在 container 內建立各聲部音量滑桿；滑桿改變時更新 mix 並呼叫 onChange（讓舊的試聽失效）。
export function buildMixer(container, mix, onChange) {
  const labels = [];
  const controls = [];
  for (const [part, key] of PARTS) {
    const div = document.createElement('div');
    div.className = 'channel';
    const lab = document.createElement('label');
    lab.htmlFor = 'mix-' + part;
    const title = document.createElement('span');
    title.textContent = t(key);
    labels.push([title, key]);
    const val = document.createElement('output');
    const initial = Math.round((mix[part] ?? 1) * 100);
    val.textContent = initial + '%';
    const range = document.createElement('input');
    range.id = 'mix-' + part;
    range.type = 'range';
    range.min = 0;
    range.max = 150;
    range.value = initial;
    range.oninput = () => {
      mix[part] = Number(range.value) / 100;
      val.textContent = range.value + '%';
      onChange();
    };
    controls.push({part, range, val});
    lab.append(title, val);
    div.append(lab, range);
    container.append(div);
  }
  onLangChange(() => {
    for (const [el, key] of labels) el.textContent = t(key);
  });
  return {
    sync() {
      for (const {part, range, val} of controls) {
        const pct = Math.round((mix[part] ?? 1) * 100);
        range.value = pct;
        val.textContent = pct + '%';
      }
    }
  };
}
