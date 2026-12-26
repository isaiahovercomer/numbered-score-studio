import {previewPages} from './preview-score.js';
import {drawNotes} from './preview-notes.js';
import {widths} from './font-metrics.js';
import {t, translateMessage, onLangChange} from './i18n.js';
const ns = 'http://www.w3.org/2000/svg';
function node(tag, attrs = {}, parent) {
  const el = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent?.append(el);
  return el;
}
let localFont;
function loadNotation() {
  if (!localFont)
    localFont = (async () => {
      try {
        const font = new FontFace('Preview01SMN', 'local("01SMN"), local("01smn")');
        document.fonts.add(await font.load());
        return true;
      } catch {
        return false;
      }
    })();
  return localFont;
}
function paint(svg, group, font) {
  let y = group.y,
    unknown = false;
  const draw = {
    text(x, y, value, size) {
      node('text', {x, y, 'font-size': size}, svg).textContent = value;
    },
    line(x, y, end) {
      node('line', {x1: x, y1: y, x2: end, y2: y, stroke: '#111', 'stroke-width': 0.8}, svg);
    },
    vertical(x, y, end) {
      node('line', {x1: x, y1: y, x2: x, y2: end, stroke: '#111'}, svg);
    },
    dot(x, y) {
      node('circle', {cx: x, cy: y, r: 1.1}, svg);
    },
    tie(x, y, w) {
      const e = Math.min(7, w / 3);
      const d = `M ${x} ${y + 5} C ${x} ${y} ${x + e} ${y} ${x + e} ${y}
          H ${x + w - e} C ${x + w - e} ${y} ${x + w} ${y} ${x + w} ${y + 5}`;
      node('path', {d, fill: 'none', stroke: '#111', 'stroke-width': 0.5}, svg);
    }
  };
  function textRuns(runs, x, baseline, anchor = 'start') {
    const tNode = node('text', {x, y: baseline, 'text-anchor': anchor, 'xml:space': 'preserve'}, svg);
    for (const r of runs) {
      const shift = r.shift === 'subscript' ? 'sub' : r.shift === 'superscript' ? 'super' : 'baseline';
      const attrs = {
        'font-size': r.size * (r.shift ? 0.65 : 1),
        'baseline-shift': shift,
        fill: r.color,
        'font-family': r.font + ', serif'
      };
      if (r.bold) attrs['font-weight'] = 'bold';
      node('tspan', attrs, tNode).textContent = r.text;
    }
  }
  for (const p of group.row) {
    for (const s of p.shapes) {
      if (s.tie) {
        draw.tie(s.x, y + s.y, s.w);
        continue;
      }
      const r = s.runs[0];
      if (r?.font === '01SMN') {
        if (font)
          node(
            'text',
            {x: s.x, y: y + s.y + 15, 'font-family': 'Preview01SMN', 'font-size': 14, 'xml:space': 'preserve'},
            svg
          ).textContent = r.text;
        else unknown = drawNotes(r.text, s.x, y + s.y, draw) || unknown;
      } else if (r)
        textRuns(s.runs, s.x + (s.center ? s.w / 2 : 0), y + s.y + r.size, s.center ? 'middle' : 'start');
    }
    for (const chunk of p.chunks) {
      const list = chunk.runs || [chunk.run];
      if (list.length === 1 && !chunk.isScore) {
        textRuns(list, chunk.x, y + list[0].size, chunk.anchor);
        continue;
      }
      let cx = chunk.x;
      let buf = [];
      const flushBuf = () => {
        if (!buf.length) return;
        textRuns(buf, cx, y + buf[0].size, 'start');
        for (const br of buf) {
          const scale = br.shift ? 0.65 : 1;
          for (const ch of br.text) cx += (/[\u0020-\u007E]/.test(ch) ? 0.5 : 1) * br.size * scale;
        }
        buf = [];
      };
      for (const r of list) {
        if (r.font === '01SMN' && /^ +$/.test(r.text)) {
          flushBuf();
          cx += r.text.length * 0.5 * r.size;
        } else if (r.font === '01SMN') {
          flushBuf();
          if (font) {
            node(
              'text',
              {x: cx, y: y + 15, 'font-family': 'Preview01SMN', 'font-size': r.size, 'xml:space': 'preserve'},
              svg
            ).textContent = r.text;
          } else {
            unknown = drawNotes(r.text, cx, y, draw) || unknown;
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
  return unknown;
}
export function renderPreviewPageSvg(model, pageIndex, {font = false, enlarged = false} = {}) {
  const {pages, o} = model;
  const top = o.marginTop / 20;
  const h = o.pageH - top - o.marginBottom / 20;
  const svg = node('svg', {
    viewBox: `0 0 ${o.pageW} ${o.pageH}`,
    role: 'img',
    'aria-label': t('sheetSvgAria', {n: pageIndex + 1})
  });
  if (enlarged) svg.style.width = (o.pageW * 96) / 72 + 'px';
  const ink = node(
    'svg',
    {
      x: o.marginLR / 20,
      y: top,
      width: o.usable,
      height: h,
      viewBox: `0 ${top} ${o.usable} ${h}`,
      overflow: 'hidden'
    },
    svg
  );
  const unknown = (pages[pageIndex] || []).map(g => paint(ink, g, font)).some(Boolean);
  return {svg, unknown};
}
export function loadLocalNotationFont() {
  return loadNotation();
}
export function connectSheetPreview({getScore, options, download, report}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet-dialog';
  dialog.setAttribute('aria-labelledby', 'sheetTitle');
  dialog.innerHTML = `<header><div><h2 id="sheetTitle">${t('sheetTitle')}</h2>
    <p id="sheetPages" role="status"></p></div>
    <button id="sheetClose" data-kind="tool" type="button">${t('sheetClose')}</button></header>
    <div class="sheet-stage" tabindex="0" aria-label="${t('sheetStageAria')}"></div>
    <p class="sheet-info" id="sheetInfo"></p>
    <footer><button id="sheetPrev" data-kind="tool" type="button">${t('sheetPrev')}</button>
    <button id="sheetNext" data-kind="tool" type="button">${t('sheetNext')}</button>
    <button id="sheetZoom" data-kind="tool" type="button" aria-pressed="false">${t('sheetZoomIn')}</button>
    <button id="sheetWord" data-kind="primary" type="button">${t('sheetWord')}</button></footer>`;
  document.body.append(dialog);
  const el = id => dialog.querySelector('#' + id);
  const stage = dialog.querySelector('.sheet-stage');
  let model,
    index,
    enlarged,
    font = false,
    revision = 0;
  function syncChrome() {
    el('sheetTitle').textContent = t('sheetTitle');
    el('sheetClose').textContent = t('sheetClose');
    stage.setAttribute('aria-label', t('sheetStageAria'));
    el('sheetPrev').textContent = t('sheetPrev');
    el('sheetNext').textContent = t('sheetNext');
    el('sheetZoom').textContent = enlarged ? t('sheetZoomFit') : t('sheetZoomIn');
    el('sheetWord').textContent = t('sheetWord');
  }
  function render() {
    const {pages, o, warnings} = model;
    const {svg, unknown} = renderPreviewPageSvg(model, index, {font, enlarged});
    stage.replaceChildren(svg);
    stage.scrollTop = stage.scrollLeft = 0;
    el('sheetPages').textContent = t('sheetPages', {paper: o.paper.toUpperCase(), n: index + 1, total: pages.length});
    el('sheetInfo').textContent = [
      font ? t('sheetFontLocal') : t('sheetFontFallback'),
      t('sheetPagingNote'),
      unknown ? t('sheetUnknownGlyph') : '',
      ...warnings.map(translateMessage)
    ]
      .filter(Boolean)
      .join(' ');
    el('sheetPrev').disabled = index === 0;
    el('sheetNext').disabled = index === pages.length - 1;
    el('sheetZoom').textContent = enlarged ? t('sheetZoomFit') : t('sheetZoomIn');
    el('sheetZoom').setAttribute('aria-pressed', String(enlarged));
  }
  onLangChange(() => {
    syncChrome();
    if (dialog.open && model) render();
  });
  const trigger = document.getElementById('sheetPreview');
  trigger.onclick = () => {
    let score;
    try {
      score = getScore();
      model = previewPages(score, options());
      index = 0;
      enlarged = false;
      const token = ++revision;
      render();
      dialog.showModal();
      loadNotation().then(loaded => {
        if (loaded && !font && dialog.open && token === revision) {
          font = true;
          render();
        }
      });
    } catch (e) {
      report(e, score);
    }
  };
  el('sheetClose').onclick = () => dialog.close();
  el('sheetPrev').onclick = () => {
    if (index > 0) {
      index--;
      render();
    }
  };
  el('sheetNext').onclick = () => {
    if (index < model.pages.length - 1) {
      index++;
      render();
    }
  };
  el('sheetZoom').onclick = () => {
    enlarged = !enlarged;
    render();
  };
  el('sheetWord').onclick = download;
  dialog.addEventListener('close', () => {
    revision++;
    model = null;
    stage.replaceChildren();
    trigger.focus({preventScroll: true});
  });
}
