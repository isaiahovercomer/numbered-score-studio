// PDF 上傳匯入與轉圖模組：純函式供 Node 測試，瀏覽器端動態載入 PDF.js 轉成圖片送既有的 AI 讀譜流程。
export const PDF_LIMITS = {
  bytes: 20 * 1024 * 1024,
  pages: 20,
  imageBytes: 5.5 * 1024 * 1024,
  maxEdge: 2400
};

export const PDFJS_VERSION = '4.8.69';
export const PDFJS_MODULE_URL = new URL('./vendor/pdfjs/pdf.min.mjs', import.meta.url).href;
export const PDFJS_WORKER_URL = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const AUDIO_EXTS = /\.(mp3|wav|m4a|aac|ogg|flac|webm)$/i;
const IMAGE_EXTS = /\.(png|jpe?g|webp)$/i;

export function detectImportKind(file) {
  if (!file) return 'unknown';
  const type = String(file.type || '').toLowerCase().trim();
  const name = String(file.name || '').toLowerCase().trim();
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (type === 'application/json' || name.endsWith('.json')) return 'json';
  if (type === 'text/plain' || name.endsWith('.txt')) return 'lyrics';
  if (IMAGE_MIMES.has(type) || IMAGE_EXTS.test(name)) return 'image';
  if (type.startsWith('audio/') || AUDIO_EXTS.test(name)) return 'audio';
  return 'unknown';
}

export function validatePdfFile(file) {
  if (!file || detectImportKind(file) !== 'pdf') {
    throw Error('請選擇 PDF 檔案。');
  }
  if (!file.size || file.size <= 0) {
    throw Error('PDF 檔案為空，請確認檔案內容。');
  }
  if (file.size > PDF_LIMITS.bytes) {
    const mb = Math.round(PDF_LIMITS.bytes / 1024 / 1024);
    throw Error(`PDF 檔案超過 ${mb} MB 上限，請先拆分或壓縮後再上傳。`);
  }
}

export function hasPdfHeader(bytes) {
  if (!bytes || bytes.length < 5) return false;
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const head = Math.min(view.length, 1024);
  const text = String.fromCharCode(...view.subarray(0, head));
  return text.includes('%PDF-');
}

export function parsePageSelection(input, total) {
  if (!Number.isInteger(total) || total < 1) {
    throw Error('PDF 沒有可讀取的頁面。');
  }
  const raw = String(input ?? '').trim();
  if (!raw) return [1];
  if (/^(all|全部|全部頁)$/i.test(raw)) {
    return Array.from({length: total}, (_, i) => i + 1);
  }
  const pages = new Set();
  const parts = raw.split(/[,，、\s]+/).filter(Boolean);
  if (!parts.length) return [1];
  for (const part of parts) {
    const single = part.match(/^(\d+)$/);
    if (single) {
      const n = Number(single[1]);
      if (n < 1 || n > total) {
        throw Error(`頁碼 ${n} 超出範圍（本 PDF 共 ${total} 頁）。`);
      }
      pages.add(n);
      continue;
    }
    const range = part.match(/^(\d+)\s*[-–~]\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start > end) {
        throw Error('頁碼範圍起點不可大於終點（例如請寫 1-3）。');
      }
      if (start < 1 || end > total) {
        throw Error(`頁碼範圍 ${start}-${end} 超出範圍（本 PDF 共 ${total} 頁）。`);
      }
      for (let n = start; n <= end; n++) pages.add(n);
      continue;
    }
    throw Error('頁碼格式不正確，請輸入例如「1」、「1,3-5」或「全部」。');
  }
  return [...pages].sort((a, b) => a - b);
}

export function computeRenderScale(
  pageWidth,
  pageHeight,
  {targetScale = 2, maxEdge = PDF_LIMITS.maxEdge} = {}
) {
  if (!Number.isFinite(pageWidth) || !Number.isFinite(pageHeight) || pageWidth <= 0 || pageHeight <= 0) {
    throw Error('PDF 頁面尺寸無效。');
  }
  const longest = Math.max(pageWidth, pageHeight);
  const clamped = Math.min(targetScale, maxEdge / longest);
  const scale = Math.max(0.25, Number(clamped.toFixed(4)));
  return {
    scale,
    width: Math.max(1, Math.round(pageWidth * scale)),
    height: Math.max(1, Math.round(pageHeight * scale))
  };
}

export function estimateDataUrlBytes(dataUrl) {
  const idx = String(dataUrl || '').indexOf(',');
  if (idx < 0) return 0;
  const b64 = dataUrl.slice(idx + 1);
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

export function mergeRecognizedScores(scores) {
  if (!Array.isArray(scores) || !scores.length) {
    throw Error('沒有可合併的辨識結果。');
  }
  const base = structuredClone(scores[0]);
  if (scores.length === 1) return base;
  const sectionNames = Object.keys(base.sections);
  const targetSection = sectionNames[sectionNames.length - 1] || 'verse';
  base.sections[targetSection] ??= [];
  const warningList = [...(base.warnings || [])];
  const lyricParts = base.lyrics?.trim() ? [base.lyrics.trim()] : [];
  for (let i = 1; i < scores.length; i++) {
    const next = scores[i];
    for (const bars of Object.values(next.sections || {})) {
      for (const bar of bars) {
        base.sections[targetSection].push(structuredClone(bar));
      }
    }
    if (next.chords) {
      base.chords = {...(base.chords || {}), ...next.chords};
    }
    if (next.lyrics?.trim()) {
      lyricParts.push(next.lyrics.trim());
    }
    for (const w of next.warnings || []) {
      const labeled = `第 ${i + 1} 頁：${w}`;
      if (!warningList.includes(labeled)) warningList.push(labeled);
    }
  }
  base.lyrics = lyricParts.join('\n');
  base.warnings = warningList;
  return base;
}

let cachedPdfJs = null;

export async function loadPdfJs(importer) {
  if (!importer && cachedPdfJs) return cachedPdfJs;
  const loader = importer || (url => import(url));
  try {
    const mod = await loader(PDFJS_MODULE_URL);
    if (mod?.GlobalWorkerOptions) {
      mod.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    }
    if (!importer) cachedPdfJs = mod;
    return mod;
  } catch {
    throw Error('無法載入 PDF 解析引擎（PDF.js），請重新整理頁面後再試。');
  }
}

export async function openPdfDocument(file, importer) {
  validatePdfFile(file);
  const buf = await file.arrayBuffer();
  const data = new Uint8Array(buf);
  if (!hasPdfHeader(data)) {
    throw Error('這個檔案不是有效的 PDF 文件。');
  }
  const pdfjs = await loadPdfJs(importer);
  let doc;
  try {
    const task = pdfjs.getDocument({data});
    doc = await task.promise;
  } catch (e) {
    if (e?.name === 'PasswordException') {
      throw Error('此 PDF 已加密，請先解除密碼保護後再上傳。');
    }
    throw Error('無法讀取此 PDF，檔案可能已損毀或格式不支援。');
  }
  if (doc.numPages > PDF_LIMITS.pages) {
    await doc.destroy?.().catch?.(() => {});
    throw Error(`PDF 共 ${doc.numPages} 頁，超過 ${PDF_LIMITS.pages} 頁上限，請先拆分後再上傳。`);
  }
  if (doc.numPages < 1) {
    await doc.destroy?.().catch?.(() => {});
    throw Error('PDF 沒有可讀取的頁面。');
  }
  return doc;
}

export async function renderPdfPageToDataUrl(
  doc,
  pageNumber,
  {targetScale = 2, maxEdge = PDF_LIMITS.maxEdge, maxBytes = PDF_LIMITS.imageBytes} = {}
) {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({scale: 1});
  const attempts = [
    {scaleFactor: 1, mime: 'image/png', quality: undefined},
    {scaleFactor: 0.75, mime: 'image/png', quality: undefined},
    {scaleFactor: 1, mime: 'image/jpeg', quality: 0.88},
    {scaleFactor: 0.75, mime: 'image/jpeg', quality: 0.8},
    {scaleFactor: 0.6, mime: 'image/jpeg', quality: 0.75}
  ];
  let last = null;
  for (const step of attempts) {
    const sizing = computeRenderScale(base.width, base.height, {
      targetScale: targetScale * step.scaleFactor,
      maxEdge
    });
    const viewport = page.getViewport({scale: sizing.scale});
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({canvasContext: ctx, viewport}).promise;
    const dataUrl =
      step.mime === 'image/jpeg' ? canvas.toDataURL('image/jpeg', step.quality) : canvas.toDataURL('image/png');
    const bytes = estimateDataUrlBytes(dataUrl);
    last = {dataUrl, mime: step.mime, width: canvas.width, height: canvas.height, bytes};
    if (bytes <= maxBytes) return last;
  }
  throw Error(`PDF 第 ${pageNumber} 頁轉圖後仍超過 6 MB 上限，請先降低頁面解析度。`);
}
