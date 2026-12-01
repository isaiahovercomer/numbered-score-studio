import {connectReviewList} from './review-list.js';
import {connectBarListening} from './bar-listening.js';
import {connectMobileWorkspace} from './mobile-workspace.js';
import {connectTour} from './tour.js';
import {connectProjectSession} from './project-session.js';
import {connectStudio} from './studio.js';
import {fromTranscription, parseChordChanges} from './score-bridge.js';
import {parseNotes, formatNotes, chordVoicing, validateScore, midiBytes} from './music.js';
import {renderAudio} from './audio.js';
import {musicXmlBlob} from './musicxml.js';
import {explainLyricError} from './lyrics-diagnose.js';
import {$} from './dom.js';
import {buildMixer} from './mixer.js';
import {transposeScore, buildForm} from './score-edit.js';
import {registerModelContext} from './webmcp.js';
let session, listening, checklist;
let score,
  current,
  config = {},
  imageData,
  playUrl,
  imageUrl,
  busy = false;
const names = {verse: '主歌', chorus: '副歌'},
  mix = {melody: 1, arpeggio: 1, cello: 1, violin: 1, flute: 1};
const label = n => names[n] || n;
function status(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}
function invalidate() {
  if (playUrl) {
    URL.revokeObjectURL(playUrl);
    playUrl = null;
  }
  $('player').pause();
  $('player').removeAttribute('src');
  $('player').hidden = true;
  $('download').hidden = true;
}
function changed() {
  listening?.update();
  session?.capture();
  invalidate();
  try {
    const v = validateScore(score);
    $('duration').textContent =
      `${Math.floor(Math.round(v.seconds) / 60)}:${String(Math.round(v.seconds) % 60).padStart(2, '0')}`;
    $('barCount').textContent = `${v.bars} 小節`;
    status('設定已更新，可以重新試聽。');
  } catch (e) {
    $('duration').textContent = '待修正';
    status(e.message, true);
  }
  $('formChips').replaceChildren(
    ...score.form.map(f => {
      const s = document.createElement('span');
      s.textContent = label(f.section);
      return s;
    })
  );
}
function editor() {
  listening?.update();
  $('sectionTabs').replaceChildren(
    ...Object.keys(score.sections).map(s => {
      const b = document.createElement('button');
      b.textContent = label(s);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(s === current));
      b.onclick = () => {
        current = s;
        editor();
      };
      return b;
    })
  );
  $('measures').replaceChildren(
    ...score.sections[current].map((bar, i) => {
      const row = document.createElement('div');
      row.className = 'measure';
      const n = document.createElement('button');
      n.type = 'button';
      n.className = 'bar-number';
      n.setAttribute('aria-label', `試聽${label(current)}第 ${i + 1} 小節原錄音`);
      n.onclick = () => listening?.play(i);
      n.textContent = String(i + 1).padStart(2, '0');
      const ch = document.createElement('input');
      ch.value = bar.chordChanges?.length
        ? bar.chordChanges.map(c => c.text + (c.beat ? '@' + c.beat.toFixed(2).replace(/\.?0+$/, '') : '')).join(' ')
        : bar.chord || '';
      ch.setAttribute('aria-label', `${label(current)}第 ${i + 1} 小節和絃`);
      const note = document.createElement('input');
      note.value = formatNotes(bar.notes, score.key);
      note.setAttribute('aria-label', `${label(current)}第 ${i + 1} 小節音符`);
      const total = document.createElement('span');
      total.className = 'beat-total';
      const check = () => {
        const sum = bar.notes.reduce((a, n) => a + n[1], 0),
          expected = bar.beats ?? (score.meter[0] * 4) / score.meter[1];
        total.textContent = `${sum}/${expected}`;
        row.classList.toggle('bad', Math.abs(sum - expected) > 0.00001);
      };
      check();
      note.oninput = note.onchange = () => {
        try {
          bar.notes = parseNotes(note.value, score.key);
          delete bar.tieFrom;
          delete bar._invalid;
          check();
          changed();
        } catch (e) {
          bar._invalid = true;
          row.classList.add('bad');
          invalidate();
          session?.update();
          status(e.message, true);
        }
      };
      ch.oninput = ch.onchange = () => {
        try {
          const changes = parseChordChanges(ch.value, bar.beats ?? (score.meter[0] * 4) / score.meter[1]);
          score.chords ??= {};
          for (const c of changes) score.chords[c.text] = chordVoicing(c.text);
          bar.chordChanges = changes;
          bar.chord = changes[0]?.text || '';
          delete bar._chordInvalid;
          changed();
        } catch (e) {
          bar._chordInvalid = true;
          invalidate();
          session?.update();
          status(e.message, true);
        }
      };
      row.addEventListener('focusin', () => checklist?.select(i));
      row.append(n, ch, note, total);
      return row;
    })
  );
  checklist?.render();
}
function installScore(s, keepAlignment = false) {
  validateScore(s);
  if (!keepAlignment) listening?.clearMap();
  score = structuredClone(s);
  current = Object.keys(score.sections)[0];
  $('title').value = score.title || '未命名樂曲';
  $('key').value = score.key;
  $('meter').value = score.meter.join('/');
  $('bpm').value = score.bpm;
  $('lyrics').value = score.lyrics || '';
  $('warnings').textContent = (score.warnings || []).join('\n');
  const secs = Object.keys(score.sections),
    first = secs[0];
  $('repeats').value = score.form.filter(f => f.section === first).length || 1;
  $('finalChorus').checked = score.form.length > 1 && score.form.length % secs.length === 1;
  editor();
  changed();
  document.dispatchEvent(new Event('scorechange'));
}
function confirmReplacement() {
  return !score || confirm('載入新樂譜會取代目前作品。請先下載 JSON 備份；確定繼續嗎？');
}
async function example() {
  if (busy) return;
  try {
    const r = await fetch('./example.json');
    if (!r.ok) throw Error('範例載入失敗');
    const next = await r.json();
    if (confirmReplacement()) installScore(next);
  } catch (e) {
    status(e.message, true);
  }
}
function currentScore() {
  if (!Number.isInteger(Number($('repeats').value)) || Number($('repeats').value) < 1 || Number($('repeats').value) > 8)
    throw Error('遍數請輸入 1–8。');
  if (
    Object.values(score.sections)
      .flat()
      .some(b => b._invalid || b._chordInvalid)
  )
    throw Error('請先修正標示有誤的音符或和絃。');
  validateScore(score);
  return structuredClone(score);
}
function form() {
  const n = Number($('repeats').value);
  if (!Number.isInteger(n) || n < 1 || n > 8) {
    session?.update();
    status('遍數請輸入 1–8。', true);
    return;
  }
  score.form = buildForm(score.sections, n, $('finalChorus').checked);
  changed();
}
function download(blob, name) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function safeName() {
  return (score.title || 'score').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 70);
}
function lock(value) {
  busy = value;
  for (const el of document.querySelectorAll('input,select,textarea,button')) el.disabled = value;
  $('recognize').disabled = value || !imageData || !config.recognitionEndpoint;
  session?.update();
}
async function render(preview) {
  if (busy) return;
  try {
    const s = currentScore(),
      mode = $('mode').value;
    lock(true);
    invalidate();
    $('progress').hidden = false;
    if (!preview && validateScore(s).seconds > 300) {
      status('長樂譜合成約需 1–3 分鐘，手機可能記憶體不足，建議用電腦。');
      // 先讓瀏覽器繪出提醒，再開始合成。
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const blob = await renderAudio(s, mode, {...mix}, preview, (v, t) => {
      $('progress').value = v;
      status(t);
    });
    playUrl = URL.createObjectURL(blob);
    $('player').src = playUrl;
    $('player').hidden = false;
    $('download').href = playUrl;
    $('download').download = safeName() + (preview ? '_試聽' : '_完整') + '.mp3';
    $('download').textContent = preview ? '下載試聽 MP3' : '下載完整 MP3';
    $('download').hidden = false;
    $('progress').value = 100;
    status(preview ? '前 8 小節已完成。喜歡這個音色，就產生完整版本。' : '完整演奏已完成，可以播放或下載。');
  } catch (e) {
    status(e.message, true);
  } finally {
    lock(false);
    $('progress').hidden = true;
  }
}
buildMixer($('mixer'), mix, invalidate);
$('loadExample').onclick = example;
$('title').oninput = $('title').onchange = () => {
  score.title = $('title').value;
  changed();
};
$('bpm').oninput = $('bpm').onchange = () => {
  score.bpm = Number($('bpm').value);
  changed();
};
$('meter').onchange = () => {
  score.meter = $('meter').value.split('/').map(Number);
  editor();
  changed();
};
$('key').onchange = () => {
  transposeScore(score, $('key').value);
  editor();
  changed();
};
$('repeats').oninput = $('repeats').onchange = form;
$('finalChorus').onchange = form;
$('mode').onchange = changed;
$('lyrics').oninput = () => {
  score.lyrics = $('lyrics').value;
  session?.schedule();
};
$('addBar').onclick = () => {
  score.sections[current].push({chord: score.key, notes: [[null, (score.meter[0] * 4) / score.meter[1]]]});
  editor();
  changed();
};
$('preview').onclick = () => render(true);
$('render').onclick = () => render(false);
$('midi').onclick = () => {
  try {
    download(new Blob([midiBytes(currentScore(), $('mode').value, mix)], {type: 'audio/midi'}), safeName() + '.mid');
  } catch (e) {
    status(e.message, true);
  }
};
$('musicxml').onclick = () => {
  let s;
  try {
    s = currentScore();
    download(musicXmlBlob(s), safeName() + '.musicxml');
  } catch (e) {
    status(s ? explainLyricError(e, s) : e.message, true);
  }
};
$('saveJson').onclick = () => {
  try {
    download(new Blob([JSON.stringify(currentScore(), null, 2)], {type: 'application/json'}), safeName() + '.json');
  } catch (e) {
    status(e.message, true);
  }
};
$('jsonFile').onchange = async e => {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 1024 * 1024) throw Error('樂譜檔案不可超過 1 MB。');
    const data = JSON.parse(await f.text());
    if (!confirmReplacement()) return;
    installScore(data.notes ? fromTranscription(data) : data);
    if (
      Object.values(score.sections)
        .flat()
        .some(b => !b.chord)
    )
      $('mode').value = 'melody';
    studio.updateCount();
  } catch (e) {
    status(e.message, true);
  } finally {
    $('jsonFile').value = '';
  }
};
$('imageFile').onchange = async e => {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 6 * 1024 * 1024)
      throw Error('請選擇 6 MB 以內的 PNG、JPG 或 WebP 圖片。');
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = URL.createObjectURL(f);
    $('scoreImage').src = imageUrl;
    $('scoreImage').hidden = false;
    imageData = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(f);
    });
    $('recognize').disabled = !config.recognitionEndpoint;
    status(
      config.recognitionEndpoint
        ? '圖片已選取。按 AI 讀取後，請核對音符與拍數。'
        : '圖片已載入供對照；網站管理者尚未啟用 AI 讀譜。'
    );
  } catch (e) {
    imageData = null;
    $('recognize').disabled = true;
    status(e.message, true);
  }
};
$('recognize').onclick = async () => {
  if (!imageData || !config.recognitionEndpoint || busy) return;
  if (!navigator.onLine) { status('AI 讀譜需要網路；離線時仍可手動校對及匯出 Word。', true); return; }
  try {
    lock(true);
    status('AI 正在讀取簡譜，約需 30–90 秒…');
    const r = await fetch(config.recognitionEndpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({image: imageData}),
      signal: AbortSignal.timeout(120000)
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error || '讀譜服務暫時無法使用。');
    if (!confirmReplacement()) return;
    installScore(result.score);
    status('AI 已完成讀譜。請對照圖片核對高低音、拍數與和絃後，再產生演奏。');
  } catch (e) {
    status(e.name === 'TimeoutError' ? '讀譜逾時，請稍後重試。' : e.message, true);
  } finally {
    lock(false);
  }
};
try {
  config = await (await fetch('./config.json')).json();
} catch {}
if (!config.recognitionEndpoint)
  $('aiInfo').textContent = 'AI 讀譜尚未啟用。你仍可載入圖片對照、匯入 JSON 或編輯音符，並免費產生音樂。';
const studio = connectStudio({getScore: currentScore, installScore, confirmReplacement, status, download, lock,
  isBusy: () => busy,
  updateScore: s => installScore(s, true), onTranscribed: result => listening?.setMap(result)});
listening = connectBarListening(studio.review, () => ({score, current, name: label(current)}));
checklist = connectReviewList({state: () => ({score, current}), label, save: () => session?.capture(),
  jump(section, index, category) {
    current = section;
    editor();
    const row = $('measures').children[index];
    checklist.select(index);
    const inputs = row.querySelectorAll('input');
    const target = category === '歌詞' ? $('lyrics') : inputs[category === '和弦' ? 0 : 1];
    if (category === '歌詞') target.closest('details').open = true;
    target.scrollIntoView({block: 'center'});
    target.focus({preventScroll: true});
  }});
await example();
session = connectProjectSession({getScore: currentScore, isBusy: () => busy, installScore(s) {
  const withoutMarks = value => JSON.stringify({...value, reviewItems: undefined});
  installScore(s, !!score && withoutMarks(score) === withoutMarks(s));
}});
await session.start();
studio.updateCount();
registerModelContext({
  getScore: currentScore,
  getMode: () => $('mode').value,
  mix,
  stage: input => {
    if (busy) throw Error('Rendering in progress');
    installScore(input);
    return {title: score.title, ...validateScore(score)};
  }
});


connectMobileWorkspace();
connectTour();
