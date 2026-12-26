// 直接下載 PDF：不依賴外部字型，將詞譜預覽逐頁繪製到 canvas 後封裝為最小 %PDF-1.4 文件。
import {previewPages} from './preview-score.js';
import {drawNotes} from './preview-notes.js';
import {widths} from './font-metrics.js';

export const PDF_PAPERS = {
  a4: {w: 595.28, h: 841.89, name: 'A4'},
  letter: {w: 612, h: 792, name: 'Letter'}
};

const enc = new TextEncoder();

function concatChunks(chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export function buildPdf(pages, paper = 'a4') {
  const size = PDF_PAPERS[paper];
  if (!size) throw Error('紙張只支援 Letter 或 A4。');
  if (!Array.isArray(pages) || !pages.length) throw Error('沒有可輸出的 PDF 頁面。');
  for (const [i, p] of pages.entries()) {
    if (
      !p ||
      !(p.jpegBytes instanceof Uint8Array) ||
      !p.jpegBytes.length ||
      !Number.isFinite(p.width) ||
      p.width <= 0 ||
      !Number.isFinite(p.height) ||
      p.height <= 0
    ) {
      throw Error(`PDF 第 ${i + 1} 頁圖像資料無效。`);
    }
  }

  const pw = Number(size.w.toFixed(2));
  const ph = Number(size.h.toFixed(2));
  const chunks = [];
  let offset = 0;
  const pushBytes = bytes => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = s => pushBytes(enc.encode(s));

  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const pageIds = pages.map((_, i) => 3 + i * 3);
  const offsets = [0];
  const beginObj = id => {
    offsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };
  const endObj = () => pushStr('\nendobj\n');

  beginObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();

  beginObj(2);
  pushStr(`<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] >>`);
  endObj();

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const pageId = 3 + i * 3;
    const imgId = 4 + i * 3;
    const contentId = 5 + i * 3;
    const w = Math.round(p.width);
    const h = Math.round(p.height);

    beginObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] ` +
        `/Resources << /XObject << /Im1 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    endObj();

    beginObj(imgId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream');
    endObj();

    const stream = `q\n${pw} 0 0 ${ph} 0 0 cm\n/Im1 Do\nQ\n`;
    const streamBytes = enc.encode(stream);
    beginObj(contentId);
    pushStr(`<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('endstream');
    endObj();
  }

  const totalObjs = 2 + pages.length * 3;
  const xrefOffset = offset;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjs; id++) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return concatChunks(chunks);
}

export function pdfBlob(pages, paper = 'a4') {
  return new Blob([buildPdf(pages, paper)], {type: 'application/pdf'});
}

export function dataUrlToBytes(dataUrl) {
  const idx = String(dataUrl || '').indexOf(',');
  if (idx < 0) throw Error('無效的圖像資料網址。');
  const bin = atob(dataUrl.slice(idx + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function canvasFont(fontName, size, bold = false) {
  const family =
    fontName === '標楷體'
      ? '"DFKai-SB", "BiauKai", "Kaiti TC", "STKaiti", serif'
      : fontName === '新細明體'
        ? '"PMingLiU", "MingLiU", "Songti TC", "Noto Serif TC", serif'
        : fontName === 'Times New Roman'
          ? '"Times New Roman", Times, Georgia, serif'
          : `"${fontName}", serif`;
  return `${bold ? 'bold ' : ''}${size}px ${family}`;
}

function drawRunsOnCanvas(ctx, runs, x, baseline, anchor = 'start') {
  const measured = runs.map(r => {
    const scale = r.shift ? 0.65 : 1;
    const sz = r.size * scale;
    const font = canvasFont(r.font || 'serif', sz, r.bold);
    ctx.font = font;
    return {...r, sz, font, width: ctx.measureText(r.text).width};
  });
  const totalWidth = measured.reduce((sum, r) => sum + r.width, 0);
  let cursor = anchor === 'middle' ? x - totalWidth / 2 : anchor === 'end' ? x - totalWidth : x;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (const r of measured) {
    const dy = r.shift === 'subscript' ? r.size * 0.22 : r.shift === 'superscript' ? -r.size * 0.35 : 0;
    ctx.font = r.font;
    ctx.fillStyle = r.color || '#000000';
    ctx.fillText(r.text, cursor, baseline + dy);
    cursor += r.width;
  }
  return totalWidth;
}

function paintGroupOnCanvas(ctx, group, useLocalFont) {
  let y = group.y;
  const draw = {
    text(tx, ty, value, size) {
      ctx.font = `${size}px "Times New Roman", system-ui, sans-serif`;
      ctx.fillStyle = '#111111';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(value, tx, ty);
    },
    line(x1, ly, x2) {
      ctx.beginPath();
      ctx.moveTo(x1, ly);
      ctx.lineTo(x2, ly);
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    },
    vertical(vx, y1, y2) {
      ctx.beginPath();
      ctx.moveTo(vx, y1);
      ctx.lineTo(vx, y2);
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1;
      ctx.stroke();
    },
    dot(dx, dy) {
      ctx.beginPath();
      ctx.arc(dx, dy, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = '#111111';
      ctx.fill();
    },
    tie(tx, ty, w) {
      const e = Math.min(7, w / 3);
      ctx.beginPath();
      ctx.moveTo(tx, ty + 5);
      ctx.bezierCurveTo(tx, ty, tx + e, ty, tx + e, ty);
      ctx.lineTo(tx + w - e, ty);
      ctx.bezierCurveTo(tx + w - e, ty, tx + w, ty, tx + w, ty + 5);
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  };

  for (const p of group.row) {
    for (const s of p.shapes) {
      if (s.tie) {
        draw.tie(s.x, y + s.y, s.w);
        continue;
      }
      const r = s.runs[0];
      if (r?.font === '01SMN') {
        if (useLocalFont) {
          ctx.font = '14px Preview01SMN, serif';
          ctx.fillStyle = '#111111';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(r.text, s.x, y + s.y + 15);
        } else {
          drawNotes(r.text, s.x, y + s.y, draw);
        }
      } else if (r) {
        drawRunsOnCanvas(
          ctx,
          s.runs,
          s.x + (s.center ? s.w / 2 : 0),
          y + s.y + r.size,
          s.center ? 'middle' : 'start'
        );
      }
    }
    for (const chunk of p.chunks) {
      const list = chunk.runs || [chunk.run];
      if (list.length === 1 && !chunk.isScore) {
        drawRunsOnCanvas(ctx, list, chunk.x, y + list[0].size, chunk.anchor);
        continue;
      }
      let cx = chunk.x;
      let buf = [];
      const flushBuf = () => {
        if (!buf.length) return;
        cx += drawRunsOnCanvas(ctx, buf, cx, y + buf[0].size, 'start');
        buf = [];
      };
      for (const r of list) {
        if (r.font === '01SMN' && /^ +$/.test(r.text)) {
          flushBuf();
          cx += r.text.length * 0.5 * r.size;
        } else if (r.font === '01SMN') {
          flushBuf();
          if (useLocalFont) {
            ctx.font = `${r.size}px Preview01SMN, serif`;
            ctx.fillStyle = '#111111';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(r.text, cx, y + 15);
          } else {
            drawNotes(r.text, cx, y, draw);
          }
          cx += [...r.text].reduce((n, ch) => n + (widths[ch] ?? 1), 0) * r.size;
        } else {
          buf.push(r);
        }
      }
      flushBuf();
    }
    y += p.line + p.after;
  }
}

async function detectLocal01Smn() {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return false;
  try {
    const font = new FontFace('Preview01SMN', 'local("01SMN"), local("01smn")');
    document.fonts.add(await font.load());
    return true;
  } catch {
    return false;
  }
}

export async function exportScorePdfBlob(score, options = {}, {scale = 2.2, quality = 0.92} = {}) {
  const {pages, o} = previewPages(score, options);
  const useLocalFont = await detectLocal01Smn();
  const left = o.marginLR / 20;
  const top = o.marginTop / 20;
  const contentH = o.pageH - top - o.marginBottom / 20;
  const rendered = [];

  for (const groups of pages) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(o.pageW * scale);
    canvas.height = Math.round(o.pageH * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(left, top, o.usable, contentH);
    ctx.clip();
    ctx.translate(left, 0);
    for (const g of groups) {
      paintGroupOnCanvas(ctx, g, useLocalFont);
    }
    ctx.restore();

    const jpegBytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', quality));
    rendered.push({jpegBytes, width: canvas.width, height: canvas.height});
  }
  return pdfBlob(rendered, o.paper);
}

export const renderScoreToPdfBlob = exportScorePdfBlob;
