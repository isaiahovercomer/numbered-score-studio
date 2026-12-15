// 功能導覽步驟：只在點擊頂列「使用說明」時開啟，不於首次開頁自動彈出。
export const TOUR_VERSION = 7;
export const TOUR_KEY = 'numbered-score-studio.tour-version';
export const TOUR_STEPS = [
  {
    since: 1,
    target: '#unifiedDropzone',
    title: '① 匯入：拖放或點選檔案',
    text: '支援錄音（MP3/WAV/M4A）、簡譜圖片、PDF 譜、樂譜 JSON 與歌詞 TXT，系統會自動判斷類型。'
  },
  {
    since: 1,
    target: '.song-settings',
    title: '設定曲名、調性、拍號與速度',
    text: '全站共用這組設定。支援 4/4、3/4、2/4、6/8 拍；修改調性會同步移調，弱起拍數收在下方進階設定。'
  },
  {
    since: 1,
    target: '#workspaceEdit',
    title: '② 校對：左邊編輯、右邊即時預覽',
    text: '逐小節核對和弦（如 Dm6、Cadd9、D7sus4、C/E）與簡譜音符，右側即時顯示詞譜預覽。'
  },
  {
    since: 1,
    target: '.edit-tools',
    title: '工具選單：版本、對聽與待校對',
    text: '復原重做、版本紀錄、待校對清單、小節對聽與建議和弦都收在這裡，需要時展開即可。'
  },
  {
    since: 1,
    target: '#exportWord',
    title: '③ 下載 Word 與 PDF 詞譜',
    text: '預設為 A4 官方標語歌版式（01SMN 14pt、標楷體歌詞、深紅下標和弦）；也可直接下載 PDF、MP3、MIDI 與 MusicXML。'
  },
  {
    since: 6,
    target: '.mp3-options',
    title: '展開 Word 與 MP3 設定',
    text: '需要調整紙張（A4／Letter）、官方用字、編曲風格或五軌混音滑桿時，展開對應設定區即可。'
  },
  {
    since: 7,
    target: '#singing',
    title: '中文人聲試唱',
    text: '在下載區校對拼音，選清唱或鋼琴伴奏，產生試唱 MP3 或匯出 OpenUtau 檔案。'
  }
];
export function tourSteps(seen, version = TOUR_VERSION, steps = TOUR_STEPS) {
  const previous = Number.isInteger(seen) && seen >= 0 ? seen : 0;
  return previous >= version ? [] : steps.filter(step => step.since > previous && step.since <= version);
}
export function readTourVersion(storage) {
  try {
    const value = Number(storage.getItem(TOUR_KEY));
    return Number.isInteger(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}
