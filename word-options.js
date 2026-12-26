// Word 版式選項：紙張、版式預設（lsm 官方／classic 原版）與選項解析。純資料與驗證，不產生任何 XML。
// ── 版式選項 ───────────────────────────────────────────────────────────────
// lsm：對齊 2026-12-15 簡譜規格（A4 預設、標楷體 24pt 粗體標題、①②③、連續文字＋空格對齊、0 文字框 0 表格）。
// classic：本專案原有版式（A4、標楷體 22pt、一、二、三、）。
// 兩者皆可個別覆寫 paper／verseMarks／tempo／wording／lyricLayout（continuous 連續文字、inline 內文整句、boxes 逐字方塊）。
// Word 不輸出版權行（Isaiah 2026-10-25 決定）。
export const PAPERS = {letter: {w: 12240, h: 15840, name: 'Letter'}, a4: {w: 11906, h: 16838, name: 'A4'}};
export const PRESETS = {
  lsm: {
    paper: 'a4',
    verseMarks: 'circled',
    tempo: false,
    keyStyle: 'lsm',
    titleFont: '標楷體',
    titlePt: 24,
    titleBold: true,
    textFont: '新細明體',
    textAscii: 'Times New Roman',
    lyricPt: 14,
    metaPt: 10,
    marginLR: 650,
    marginTop: 1140,
    marginBottom: 650,
    rowBase: 34,
    wording: true,
    lyricLayout: 'continuous',
    // 官方標語歌頁和弦寫「F♯m」：升降記號顯示為 ♯／♭（只改顯示）。
    chordAccidentals: 'symbol'
  },
  classic: {
    paper: 'a4',
    verseMarks: 'chinese',
    tempo: true,
    keyStyle: 'classic',
    titleFont: '標楷體',
    titlePt: 22,
    titleBold: false,
    textFont: '標楷體',
    textAscii: undefined,
    lyricPt: 13.5,
    metaPt: 11,
    marginLR: 567,
    marginTop: 567,
    marginBottom: 567,
    rowBase: 44,
    wording: false,
    lyricLayout: 'inline',
    chordAccidentals: 'ascii'
  }
};
export const DEFAULT_PRESET = 'lsm';
export function resolveOptions(o = {}) {
  const preset = PRESETS[o.preset] ? o.preset : DEFAULT_PRESET;
  const r = {...PRESETS[preset], preset};
  for (const k of ['paper', 'verseMarks', 'tempo', 'wording', 'lyricLayout'])
    if (o[k] !== undefined && o[k] !== null) r[k] = o[k];
  if (!PAPERS[r.paper]) throw Error('紙張只支援 Letter 或 A4。');
  if (!['circled', 'chinese'].includes(r.verseMarks)) throw Error('節次樣式只支援圈圈數字或中文數字。');
  if (!['continuous', 'boxes', 'inline'].includes(r.lyricLayout))
    throw Error('歌詞排法只支援連續文字、內文整句或逐字方塊。');
  if (r.lyricLayout === 'inline' || r.lyricLayout === 'continuous') {
    // 連續文字／內文整句：歌詞一律標楷體 14 pt。
    r.lyricFont = '標楷體';
    r.lyricPt = 14;
    r.lyricLine = r.lyricLayout === 'continuous' ? 18 : 20;
  } else if (r.preset === 'lsm') {
    // 舊版逐字方塊在 lsm 版式維持明體 12 pt。
    r.lyricPt = 12;
  }
  // 歌詞的英文與數字一律 Times New Roman（兩種版式、所有排法皆同；Isaiah 決定）；中文字型不變。
  r.lyricAscii = 'Times New Roman';
  r.titleBold = Boolean(r.titleBold);
  r.tempo = Boolean(r.tempo);
  r.wording = Boolean(r.wording);
  const page = PAPERS[r.paper];
  r.pageW = page.w / 20;
  r.pageH = page.h / 20;
  r.usable = r.pageW - (2 * r.marginLR) / 20;
  r.wrapMax = r.usable - 68.6;
  r.classic = r.keyStyle === 'classic';
  return r;
}
