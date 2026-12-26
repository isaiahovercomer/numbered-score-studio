import {validateScore} from './music.js';
import {writtenEvents} from './score-bridge.js';
import {widths} from './font-metrics.js';
import {applyWordingToScore, wordingHints} from './wording.js';
import {PAPERS, resolveOptions} from './word-options.js';
import {verseMark, keyName, token, parseVerses, chordLabel} from './word-notation.js';
import {chordTextWidth, staggerChords, tokenizeChord} from './word-chords.js';
import {
  run,
  chordRuns,
  buildSpacedRuns,
  continuousParagraph,
  box,
  tie,
  zipStore,
  resetShapeIds,
  lyricParagraph
} from './word-docx.js';

// 公開 API 維持不變：其他檔案仍從 word-export.js 匯入這些名稱。
export {PAPERS, PRESETS, DEFAULT_PRESET, resolveOptions} from './word-options.js';
export {verseMark, keyName, token, parseVerses, chordLabel} from './word-notation.js';
export {wordingHints, applyWording, applyWordingToScore, describeChanges} from './wording.js';
export {tokenizeChord, chordTextWidth, staggerChords} from './word-chords.js';

const advance = raw => [...raw].reduce((n, c) => n + (widths[c] ?? 1), 0) * 14;
// 估算連續文字歌詞在標楷體／Times New Roman 混排時的顯示寬度（pt）。
function textWidthPt(text, pt = 14) {
  let w = 0;
  for (const c of text) {
    if (/[\u0020-\u007E]/.test(c)) w += pt * 0.5;
    else w += pt;
  }
  return w;
}

export function layout(s, options) {
  const o = resolveOptions(options);
  validateScore(s);
  const {events, changes} = writtenEvents(s);
  const verses = parseVerses(s.lyrics);
  const count = events.filter(e => e.midi !== null).length;
  if (verses.some(v => v.length !== count)) {
    throw Error(
      `歌詞需逐字對位：本譜有 ${count} 個起音，目前各節為 ${verses.map(v => v.length).join('、')} 字。` +
        '請以空行分節，或先清空歌詞匯出純譜。英語及一字多音請匯入已對位的技能 JSON。'
    );
  }
  const pieces = [];
  let attack = 0;
  const beats = (s.meter[0] * 4) / s.meter[1];
  let barEnd = (Object.values(s.sections)[0][0].beats ?? beats) * 4;
  const barEnds = [];
  let bq = 0;
  for (const bs of Object.values(s.sections)) {
    for (const b of bs) {
      bq += b.notes.reduce((n, x) => n + x[1] * 4, 0);
      barEnds.push(bq);
    }
  }
  for (const e of events) {
    let at = e.q;
    let left = e.duration;
    let part = 0;
    while (left) {
      barEnd = barEnds.find(v => v > at) ?? at + left;
      const cap = Math.min(left, barEnd - at);
      const duration = [16, 12, 8, 6, 4, 3, 2, 1].find(v => v <= cap);
      const text = token(e.midi, duration, s.key);
      const lyrics = e.midi !== null && part === 0 ? verses.map(v => v[attack]) : [];
      const inside = changes.filter(c => c.q >= at && c.q < at + duration);
      let width = Math.max(advance(text), ...lyrics.map(t => [...t].length * o.lyricPt + 2), 16);
      if (inside.length) width = Math.max(width, ...inside.map(c => c.text.length * 6 + 10), inside.length * 34);
      pieces.push({
        text,
        q: at,
        duration,
        midi: e.midi,
        lyrics,
        tied: e.midi !== null && part > 0,
        tieNext: e.midi !== null && left > duration,
        endBar: at + duration === barEnd,
        isFinalBar: false,
        width,
        chords: inside
      });
      left -= duration;
      at += duration;
      part++;
    }
    if (e.midi !== null) attack++;
  }
  if (pieces.length && pieces.at(-1).endBar) pieces.at(-1).isFinalBar = true;
  const systems = [];
  let row = [];
  let x = 0;
  for (const p of pieces) {
    const w = p.width + (p.endBar ? 14 : 3);
    if (x + w > o.wrapMax && row.length) {
      systems.push(row);
      row = [];
      x = 0;
    }
    p.x = x;
    row.push(p);
    x += w;
  }
  if (row.length) systems.push(row);
  const maxWidth = Math.max(...systems.map(r => r.at(-1).x + r.at(-1).width + 14));
  const offset = (o.usable - maxWidth - 32) / 2 + 32;
  const reference = referenceRows(s, o);
  const chordRows = reference ? reference.systems.map(r => r.chordItems) : systems.map(r => rowChords(r, offset, o));
  const warnings = chordRows.flatMap((items, i) => {
    const total = items.reduce((n, c) => n + chordTextWidth(c.label), 0) + Math.max(0, items.length - 1) * 2;
    return total > o.usable ? [`和弦過密：第 ${i + 1} 行`] : [];
  });
  return {systems, verses, offset, count, options: o, warnings};
}

// 預先掃描整行和弦中心位置與顯示文字。
function rowChords(row, offset, o) {
  return row.flatMap(p =>
    p.chords.map(c => ({
      cx: offset + p.x + 7 + ((c.q - p.q) / p.duration) * p.width,
      label: chordLabel(c.text, o.chordAccidentals)
    }))
  );
}

// 標題區：嚴格遵守 OOXML w:pPr 子元素順序（w:tabs -> w:spacing -> w:ind -> w:jc）。
function headerXml(s, o, ref) {
  const title = s.title || '簡譜';
  if (o.classic) {
    const para = (text, size, align, bold = false) =>
      `<w:p><w:pPr><w:spacing w:before="0" w:after="80"/><w:jc w:val="${align}"/></w:pPr>` +
      `${run(text, '標楷體', size, '000000', false, '標楷體', false, bold)}</w:p>`;
    const meta = `1=${s.key}　${s.meter.join('/')}　♩ = ${s.bpm}`;
    return ref
      ? `<w:p><w:pPr><w:spacing w:after="80"/><w:jc w:val="center"/></w:pPr>${run(s.title, '標楷體', 22)}</w:p>` +
          `<w:p><w:pPr><w:jc w:val="right"/></w:pPr>${run(meta, '標楷體', 11)}</w:p>`
      : para(title, o.titlePt, 'center', o.titleBold) + para(meta, 11, 'right');
  }
  const f = o.textFont;
  const a = o.textAscii;
  const right = `${s.meter.join('/')}${o.tempo ? `　♩ = ${s.bpm}` : ''}`;
  const titleLine = Math.round(o.titlePt * 24);
  const titleP =
    `<w:p><w:pPr><w:spacing w:before="0" w:after="60" w:line="${titleLine}" w:lineRule="exact"/>` +
    `<w:jc w:val="center"/></w:pPr>${run(title, o.titleFont, o.titlePt, '000000', false, a, false, o.titleBold)}</w:p>`;
  const metaPos = Math.round((o.usable - 14) * 20);
  const metaP =
    `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="${metaPos}"/></w:tabs>` +
    `<w:spacing w:before="0" w:after="80" w:line="280" w:lineRule="exact"/><w:ind w:left="500"/></w:pPr>` +
    `${run(keyName(s.key), f, o.metaPt, '000000', false, a)}<w:r><w:tab/></w:r>` +
    `${run(right, f, o.metaPt, '000000', false, a)}</w:p>`;
  return titleP + metaP;
}

// 節次標記方塊（僅 boxes 模式使用）：圈圈數字緊貼第一字左側；中文數字左移 32 pt。
function markBox(vi, x, y, o) {
  return o.verseMarks === 'circled'
    ? box(verseMark(vi, 'circled'), x - 16, y, 16, 19, o.textFont, o.lyricPt, '000000', false, o.textAscii)
    : box(verseMark(vi, 'chinese'), x - 32, y, 30, 19, o.textFont, o.lyricPt, '000000', false, o.textAscii);
}

// 收集本行所有連結線座標（音符上方、和弦下方，整數 EMU，非文字框）。
function rowTies(row, offset, tieY = 9) {
  let xml = '';
  let tieStart = null;
  for (const [i, p] of row.entries()) {
    const x = offset + p.x;
    if (p.tied && tieStart === null) tieStart = offset;
    if (p.tied && !p.tieNext && tieStart !== null) {
      xml += tie(tieStart, tieY, x + 7 - tieStart);
      tieStart = null;
    }
    if (p.tieNext && !p.tied) tieStart = x + 7;
    if (i === row.length - 1 && tieStart !== null) {
      xml += tie(tieStart, tieY, x + p.width + 7 - tieStart);
      tieStart = null;
    }
  }
  return xml;
}

// 譜行方塊（boxes 與 inline 模式使用）：音符、小節線／終止線、和弦、連結線。
function rowShapes(row, offset, o, extra = () => '') {
  let shapes = '';
  let chordIndex = 0;
  const placed = staggerChords(rowChords(row, offset, o), {right: o.usable});
  for (const [i, p] of row.entries()) {
    const x = offset + p.x;
    shapes += box(p.text, x, 12, Math.max(p.width, advance(p.text)) + 2, 25, '01SMN', 14);
    if (p.endBar) {
      const barChar = p.isFinalBar ? '|' : '\\';
      shapes += box(barChar, x + p.width, 12, 14, 25, '01SMN', 14);
    }
    shapes += extra(p, i, x);
    for (const c of p.chords) {
      const cx = placed[chordIndex++];
      const w = Math.max(20, c.text.length * 6 + 4);
      const label = chordLabel(c.text, o.chordAccidentals);
      shapes += box(label, cx - w / 2, 0, w, 13, 'Times New Roman', 10, '9C2323', true);
    }
  }
  shapes += rowTies(row, offset, 9);
  return shapes;
}

// 連續文字排法（2026-12-15 規格）：和弦列、簡譜列、各節歌詞列皆為連續文字＋空格對齊（0 文字框、0 表格）。
function continuousRow(chordItems, scoreItems, tieXml, lyricRows, nVerses, mark, o) {
  let xml = '';
  if (chordItems.length) {
    const placed = staggerChords(chordItems, {right: o.usable});
    const cItems = chordItems
      .map((c, i) => {
        const w = chordTextWidth(c.label, 10);
        return {x: Math.max(0, placed[i] - w / 2), xml: chordRuns(c.label), width: w};
      })
      .sort((a, b) => a.x - b.x);
    xml += continuousParagraph(buildSpacedRuns(cItems), {line: 13, after: 0, keepNext: true});
  }
  const scoreXml = buildSpacedRuns(scoreItems) + tieXml;
  xml += continuousParagraph(scoreXml, {
    line: 20,
    after: nVerses ? 0 : 80,
    keepNext: nVerses > 0
  });
  for (let vi = 0; vi < nVerses; vi++) {
    const items = [];
    const first = lyricRows[0];
    if (mark(vi) && first) {
      const mText = verseMark(vi, o.verseMarks);
      const mShift = o.verseMarks === 'circled' ? 16 : 32;
      items.push({
        x: Math.max(0, first.pos - mShift),
        xml: run(mText, o.lyricFont, o.lyricPt, '000000', false, o.lyricAscii),
        width: textWidthPt(mText, o.lyricPt)
      });
    }
    for (const it of lyricRows) {
      const t = it.texts[vi] ?? '';
      if (!t) continue;
      items.push({
        x: it.pos,
        xml: run(t, o.lyricFont, o.lyricPt, '000000', false, o.lyricAscii),
        width: textWidthPt(t, o.lyricPt)
      });
    }
    const isLast = vi === nVerses - 1;
    xml += continuousParagraph(buildSpacedRuns(items), {
      line: o.lyricLine,
      after: isLast ? 80 : 0,
      keepNext: !isLast
    });
  }
  return xml;
}

// 內文整句：譜行段落（只放浮動方塊，固定行高）＋每節一個歌詞內文段落（標楷體、定位點對準音符），以 keepNext 串成一組。
function inlineRow(shapes, items, nVerses, mark, scorePt, o) {
  const sp = `<w:spacing w:before="0" w:after="0" w:line="${scorePt * 20}" w:lineRule="exact"/>`;
  let xml = `<w:p><w:pPr><w:keepNext/>${sp}</w:pPr>${shapes}</w:p>`;
  for (let vi = 0; vi < nVerses; vi++) {
    const line = items.map(it => ({pos: it.pos, text: it.texts[vi]}));
    if (mark(vi) && line.length)
      line.unshift({pos: line[0].pos - (o.verseMarks === 'circled' ? 16 : 32), text: verseMark(vi, o.verseMarks)});
    xml += lyricParagraph(line, {
      last: vi === nVerses - 1,
      after: (o.rowBase - 29) * 20,
      font: o.lyricFont,
      size: o.lyricPt,
      ascii: o.lyricAscii,
      line: o.lyricLine
    });
  }
  return xml;
}

// 官方用字：只影響輸出（標題、歌詞、技能參考資料音節），呼叫端的原稿 score 不會被修改；前後等長，逐字對位不變。
export function wordingChanges(s, options) {
  return resolveOptions(options).wording ? applyWordingToScore(s).changes : [];
}

export function wordDocumentXml(s0, options, onLayout) {
  resetShapeIds();
  const s = resolveOptions(options).wording ? applyWordingToScore(s0).score : s0;
  const info = layout(s, options);
  onLayout?.(info);
  const {systems, verses, offset, options: o} = info;
  let body = headerXml(s, o, false);
  const reference = referenceBody(s, o);
  // 節次標記放在全曲第一個有字的列（通常是第一列；前奏整列休止時往後移），永遠不會消失。
  const markRow = systems.findIndex(row => row.some(p => p.lyrics.length));
  if (reference) {
    body = reference;
  } else {
    for (const [ri, row] of systems.entries()) {
      if (o.lyricLayout === 'continuous') {
        const chordItems = rowChords(row, offset, o);
        const scoreItems = [];
        for (const p of row) {
          const x = offset + p.x;
          scoreItems.push({x, xml: run(p.text, '01SMN', 14), width: advance(p.text)});
          if (p.endBar) {
            const barChar = p.isFinalBar ? '|' : '\\';
            scoreItems.push({x: x + p.width, xml: run(barChar, '01SMN', 14), width: advance(barChar)});
          }
        }
        const lyricRows = row.filter(p => p.lyrics.length).map(p => ({pos: offset + p.x, texts: p.lyrics}));
        body += continuousRow(
          chordItems,
          scoreItems,
          rowTies(row, offset, -3),
          lyricRows,
          verses.length,
          () => ri === markRow,
          o
        );
        continue;
      }
      if (o.lyricLayout === 'inline' && verses.length) {
        const items = row.filter(p => p.lyrics.length).map(p => ({pos: offset + p.x, texts: p.lyrics}));
        body += inlineRow(rowShapes(row, offset, o), items, verses.length, () => ri === markRow, 38, o);
        continue;
      }
      const height = o.rowBase + verses.length * 19;
      // 節次標記放在第一個有字的音旁邊（曲子以休止符開頭時不會消失；與內文整句一致）。
      const markAt = ri === markRow ? row.findIndex(p => p.lyrics.length) : -1;
      const lyricShapes = (p, i, x) => {
        let out = '';
        for (const [vi, t] of p.lyrics.entries()) {
          out += box(
            t,
            x,
            38 + vi * 19,
            Math.max(p.width, [...t].length * o.lyricPt + 2),
            19,
            o.textFont,
            o.lyricPt,
            '000000',
            false,
            o.lyricAscii
          );
          if (i === markAt) out += markBox(vi, x, 38 + vi * 19, o);
        }
        return out;
      };
      const shapes = rowShapes(row, offset, o, lyricShapes);
      const pPr = `<w:keepLines/><w:spacing w:line="${height * 20}" w:lineRule="exact" w:after="100"/>`;
      body += `<w:p><w:pPr>${pPr}</w:pPr>${shapes}</w:p>`;
    }
  }

  const nsW = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const nsWp = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
  const nsA = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const nsWps = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<w:document xmlns:w="${nsW}" xmlns:wp="${nsWp}" xmlns:a="${nsA}" xmlns:wps="${nsWps}">` +
    `<w:body>${body}<w:sectPr><w:pgSz w:w="${PAPERS[o.paper].w}" w:h="${PAPERS[o.paper].h}"/>` +
    `<w:pgMar w:top="${o.marginTop}" w:right="${o.marginLR}" w:bottom="${o.marginBottom}" ` +
    `w:left="${o.marginLR}" w:header="0" w:footer="0"/></w:sectPr></w:body></w:document>`
  );
}

export function wordBlob(s0, options) {
  const xml = wordDocumentXml(s0, options);
  const ct =
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ' +
    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  const rels =
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" ' +
    'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" ' +
    'Target="word/document.xml"/></Relationships>';
  return zipStore({'[Content_Types].xml': ct, '_rels/.rels': rels, 'word/document.xml': xml});
}

function referenceRows(s, o) {
  const ref = s.notationLayout;
  if (!ref || ref.fingerprint !== JSON.stringify([s.sections, s.key, s.lyrics])) return null;
  const metrics = raw => {
    let x = 0;
    let tied = false;
    const p = [];
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (c === '0') tied = true;
      if ('1234567qwertyuasdfghjQWERTYUASDFGHJ!@#$%^&\`p;'.includes(c)) {
        p.push({x, attack: !tied && !'\`p;'.includes(c), index: i});
        tied = false;
      }
      x += (widths[c] ?? 0) * 14;
    }
    return p;
  };
  const systems = ref.systems.map(r => ({
    ...r,
    raw: r.raw
      .replace(/9=0/g, '90')
      .replace(/([1-7])([/]+)9=\\0/g, (_, n, d) => n + '9' + [...d].map(() => '=/').join('') + '=\\0')
  }));
  const maxWidth = Math.max(...systems.map(r => advance(r.raw)));
  const off = (o.usable - maxWidth - 32) / 2 + 32;
  const {changes} = writtenEvents(s);
  for (const [ri, r] of systems.entries()) {
    const positions = metrics(r.raw);
    r.positions = positions;
    const end = systems[ri + 1]?.note_q[0] ?? Infinity;
    r.chordItems = changes
      .filter(c => c.q >= r.note_q[0] && c.q < end)
      .map(c => {
        let i = r.note_q.findIndex(q => q === c.q);
        let x;
        if (i >= 0) x = positions[i].x;
        else {
          i = r.note_q.findLastIndex(q => q < c.q);
          if (i < 0) throw Error('和弦位置無效。');
          const next = r.note_q[i + 1] ?? c.q + 1;
          x =
            positions[i].x +
            ((c.q - r.note_q[i]) / (next - r.note_q[i])) *
              ((positions[i + 1]?.x ?? positions[i].x + 14) - positions[i].x);
        }
        return {cx: off + x + 7, label: chordLabel(c.text, o.chordAccidentals), text: c.text};
      });
  }
  return {systems, off};
}

function referenceBody(s, o) {
  const ref = referenceRows(s, o);
  if (!ref) return null;
  const {systems, off} = ref;
  const markRow = vi => systems.findIndex(r => r.lyrics[vi]?.syllables.length);
  let body = headerXml(s, o, true);
  for (const [ri, r] of systems.entries()) {
    const positions = r.positions;
    const attacks = positions.filter(p => p.attack);
    if (o.lyricLayout === 'continuous') {
      for (const v of r.lyrics) {
        if (v.syllables.some((_, i) => !attacks[i])) throw Error('原稿詞音位置不完整，請重新校對。');
      }
      const scoreRaw = ri === systems.length - 1 && !r.raw.endsWith('|') ? r.raw + '|' : r.raw;
      const scoreItems = [{x: off, xml: run(scoreRaw, '01SMN', 14), width: advance(scoreRaw)}];
      const n = r.lyrics.length ? Math.max(...r.lyrics.map(v => v.syllables.length)) : 0;
      const lyricRows = Array.from({length: n}, (_, i) => ({
        pos: off + attacks[i].x,
        texts: r.lyrics.map(v => v.syllables[i] ?? '')
      }));
      body += continuousRow(r.chordItems, scoreItems, '', lyricRows, r.lyrics.length, vi => ri === markRow(vi), o);
      continue;
    }
    let shapes = box(r.raw, off, 12, advance(r.raw) + 3, 28, '01SMN', 14);
    const inline = o.lyricLayout === 'inline' && r.lyrics.length;
    for (const [vi, v] of r.lyrics.entries()) {
      if (inline) {
        if (v.syllables.some((_, i) => !attacks[i])) throw Error('原稿詞音位置不完整，請重新校對。');
        continue;
      }
      for (const [i, t] of v.syllables.entries()) {
        if (!attacks[i]) throw Error('原稿詞音位置不完整，請重新校對。');
        shapes += box(
          t,
          off + attacks[i].x,
          40 + vi * 19,
          Math.max(16, [...t].length * o.lyricPt + 2),
          19,
          o.textFont,
          o.lyricPt,
          '000000',
          false,
          o.lyricAscii
        );
      }
      if (ri === markRow(vi)) shapes += markBox(vi, off, 40 + vi * 19, o);
    }
    const placed = staggerChords(r.chordItems, {right: o.usable});
    for (const [i, c] of r.chordItems.entries()) {
      const w = Math.max(20, c.text.length * 6 + 4);
      shapes += box(c.label, placed[i] - w / 2, 0, w, 13, 'Times New Roman', 10, '9C2323', true);
    }
    if (inline) {
      const n = Math.max(...r.lyrics.map(v => v.syllables.length));
      const items = Array.from({length: n}, (_, i) => ({
        pos: off + attacks[i].x,
        texts: r.lyrics.map(v => v.syllables[i] ?? '')
      }));
      body += inlineRow(shapes, items, r.lyrics.length, vi => ri === markRow(vi), 40, o);
      continue;
    }
    const lineTw = (o.rowBase + 2 + r.lyrics.length * 19) * 20;
    body += `<w:p><w:pPr><w:keepLines/><w:spacing w:line="${lineTw}" w:lineRule="exact" w:after="100"/></w:pPr>${shapes}</w:p>`;
  }
  return body;
}
