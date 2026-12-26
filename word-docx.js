// DOCX 底層：XML 跳脫、文字／圖形錨點、連續文字對齊與未壓縮 ZIP 封裝。只負責產生 OOXML 片段。
import {tokenizeChord} from './word-chords.js';

const enc = new TextEncoder();
// 先移除 XML 1.0 不允許的控制字元（從 PDF 或網頁貼上時常夾帶 \u000B、\u000C 等），否則 Word 會判定檔案毀損。
const XML_INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const esc = s =>
  String(s)
    .replace(XML_INVALID, '')
    .replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'})[c]);

export function run(text, font, size, color = '000000', sub = false, ascii = font, italic = false, bold = false) {
  const sz = Math.round(size * 2);
  const bXml = bold ? '<w:b/><w:bCs/>' : '';
  const iXml = italic ? '<w:i/>' : '';
  const vXml = sub ? `<w:vertAlign w:val="${sub === 'super' ? 'superscript' : 'subscript'}"/>` : '';
  return (
    `<w:r><w:rPr><w:rFonts w:ascii="${ascii}" w:hAnsi="${ascii}" w:eastAsia="${font}"/>` +
    `${bXml}${iXml}<w:color w:val="${color}"/><w:sz w:val="${sz}"/>${vXml}</w:rPr>` +
    `<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
  );
}

// 統一和弦文字 run：所有數字一律右下角下標（subscript），絕不上標；♯／♭（僅 lsm）使用上標。
export function chordRuns(label, {font = 'Times New Roman', size = 10, color = '9C2323'} = {}) {
  return tokenizeChord(label)
    .map(tok => {
      const shift = tok.kind === 'digit' ? true : tok.kind === 'accidental' ? 'super' : false;
      return run(tok.text, font, size, color, shift);
    })
    .join('');
}

// 連續文字＋空格對齊：以 01SMN 空白（14pt = 7pt）搭配微調字級空白，達成無文字框、無表格的精準對齊。
export function buildSpacedRuns(items, {spaceFont = '01SMN', spacePt = 14, unitPt = 7} = {}) {
  let xml = '';
  let cur = 0;
  for (const it of items) {
    const target = Math.max(cur, it.x);
    let need = target - cur;
    if (need > 0.05) {
      const whole = Math.floor(need / unitPt + 1e-6);
      if (whole > 0) {
        xml += run(' '.repeat(whole), spaceFont, spacePt, '000000', false, spaceFont);
        need -= whole * unitPt;
        cur += whole * unitPt;
      }
      if (need > 0.25) {
        const hp = Math.round((need / unitPt) * spacePt * 2);
        if (hp >= 2) {
          const finePt = hp / 2;
          xml += run(' ', spaceFont, finePt, '000000', false, spaceFont);
          cur += (finePt / spacePt) * unitPt;
        }
      }
    }
    xml += it.xml;
    cur += it.width;
  }
  return xml;
}

// 連續文字段落：嚴格遵守 OOXML w:pPr 子元素順序（keepNext, keepLines, autoSpaceDE, autoSpaceDN, snapToGrid, spacing, ind, jc）。
export function continuousParagraph(
  content,
  {line, before = 0, after = 0, keepNext = false, keepLines = true, jc = 'left', indLeft = 0} = {}
) {
  const kn = keepNext ? '<w:keepNext/>' : '';
  const kl = keepLines ? '<w:keepLines/>' : '';
  const sp = `<w:spacing w:before="${Math.round(before)}" w:after="${Math.round(after)}" w:line="${Math.round(line * 20)}" w:lineRule="exact"/>`;
  const ind = `<w:ind w:left="${Math.round(indLeft)}" w:right="0" w:firstLine="0"/>`;
  const pPr =
    `<w:pPr>${kn}${kl}<w:autoSpaceDE w:val="0"/><w:autoSpaceDN w:val="0"/><w:snapToGrid w:val="0"/>` +
    `${sp}${ind}<w:jc w:val="${jc}"/></w:pPr>`;
  return `<w:p>${pPr}${content}</w:p>`;
}

// 內文歌詞段落：每項一個左定位點（twip，相對左邊界）＋ Tab ＋文字。pPr 子元素須依 OOXML 順序。
// items = [{pos, text}]（pos 單位 pt，由小到大）；last = 本列最後一節（不加 keepNext、加段後距 after）。
export function lyricParagraph(items, {last = false, after = 0, font, size, ascii, line}) {
  if (items.length > 64) throw Error('一行歌詞超過 64 個定位點，Word 無法開啟；請把版面改窄或分行。');
  const tabs = items.map(it => `<w:tab w:val="left" w:pos="${Math.round(it.pos * 20)}"/>`).join('');
  const pPr =
    `<w:pPr>${last ? '' : '<w:keepNext/>'}<w:tabs>${tabs}</w:tabs>` +
    '<w:autoSpaceDE w:val="0"/><w:autoSpaceDN w:val="0"/><w:snapToGrid w:val="0"/>' +
    `<w:spacing w:before="0" w:after="${last ? after : 0}" w:line="${Math.round(line * 20)}" w:lineRule="exact"/>` +
    '<w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="left"/></w:pPr>';
  const runs = items.map(it => '<w:r><w:tab/></w:r>' + run(it.text, font, size, '000000', false, ascii)).join('');
  return `<w:p>${pPr}${runs}</w:p>`;
}

let shapeId = 0;
export const resetShapeIds = () => {
  shapeId = 0;
};
const emu = v => Math.round(v * 12700);
function anchor(x, y, w, h, inner, {txBox = true} = {}) {
  const cNv = txBox ? '<wps:cNvSpPr txBox="1"/>' : '<wps:cNvSpPr/>';
  return (
    '<w:r><w:drawing>' +
    `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${++shapeId}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">` +
    `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>${emu(x)}</wp:posOffset>` +
    `</wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${emu(w)}" cy="${emu(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>` +
    `<wp:docPr id="${shapeId}" name="Score ${shapeId}"/><wp:cNvGraphicFramePr/><a:graphic>` +
    '<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp>' +
    `${cNv}${inner}</wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`
  );
}
export function box(text, x, y, w, h, font, size, color = '000000', chord = false, ascii = font) {
  const content = chord ? chordRuns(text, {font, size, color}) : run(text, font, size, color, false, ascii);
  return anchor(
    x,
    y,
    w,
    h,
    `<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm>` +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></wps:spPr>' +
      `<wps:txbx><w:txbxContent><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${Math.round(h * 20)}" w:lineRule="exact"/>` +
      `<w:jc w:val="${chord ? 'center' : 'left'}"/></w:pPr>${content}</w:p></w:txbxContent></wps:txbx>` +
      '<wps:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"><a:noAutofit/></wps:bodyPr>',
    {txBox: true}
  );
}
// 連音線 DrawingML 圖形：所有 EMU 座標與尺寸皆四捨五入為整數，且非文字框（無 txBox="1"）。
export function tie(x, y, width) {
  if (width < 2) return '';
  const w = emu(width);
  const h = emu(5);
  const edge = Math.round(Math.min(emu(7), w / 3));
  const rightEdge = w - edge;
  return anchor(
    x,
    y,
    width,
    5,
    `<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>` +
      '<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/>' +
      `<a:pathLst><a:path w="${w}" h="${h}" fill="none"><a:moveTo><a:pt x="0" y="${h}"/></a:moveTo>` +
      `<a:cubicBezTo><a:pt x="0" y="0"/><a:pt x="${edge}" y="0"/><a:pt x="${edge}" y="0"/></a:cubicBezTo>` +
      `<a:lnTo><a:pt x="${rightEdge}" y="0"/></a:lnTo>` +
      `<a:cubicBezTo><a:pt x="${rightEdge}" y="0"/><a:pt x="${w}" y="0"/><a:pt x="${w}" y="${h}"/></a:cubicBezTo>` +
      '</a:path></a:pathLst></a:custGeom><a:noFill/><a:ln w="6350">' +
      '<a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln></wps:spPr><wps:bodyPr/>',
    {txBox: false}
  );
}
export function zipStore(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  const u16 = n => [n & 255, (n >>> 8) & 255];
  const u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  const crc = data => {
    let c = 0xffffffff;
    for (const b of data) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name);
    const b = enc.encode(text);
    const c = crc(b);
    const header = new Uint8Array([
      ...u32(0x04034b50),
      ...u16(20),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(33),
      ...u32(c),
      ...u32(b.length),
      ...u32(b.length),
      ...u16(n.length),
      ...u16(0),
      ...n
    ]);
    chunks.push(header, b);
    central.push(
      new Uint8Array([
        ...u32(0x02014b50),
        ...u16(20),
        ...u16(20),
        ...u16(0),
        ...u16(0),
        ...u16(0),
        ...u16(33),
        ...u32(c),
        ...u32(b.length),
        ...u32(b.length),
        ...u16(n.length),
        ...u16(0),
        ...u16(0),
        ...u16(0),
        ...u16(0),
        ...u32(0),
        ...u32(offset),
        ...n
      ])
    );
    offset += header.length + b.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  return new Blob(
    [
      ...chunks,
      ...central,
      new Uint8Array([
        ...u32(0x06054b50),
        ...u16(0),
        ...u16(0),
        ...u16(central.length),
        ...u16(central.length),
        ...u32(size),
        ...u32(offset),
        ...u16(0)
      ])
    ],
    {type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
  );
}
