(function () {
  'use strict';

  const P = window.PatternProcessor;
  const R = window.ChartRenderer;
  const I18N = window.I18N;

  const STITCH_ASPECT = { SC: 1.0, HDC: 1.3, DC: 1.6, C2C: 1.0 };
  const HOOKS = [
    { mm: 2.0, sts: 30, rows: 32 },
    { mm: 2.5, sts: 26, rows: 28 },
    { mm: 3.0, sts: 22, rows: 24 },
    { mm: 3.5, sts: 20, rows: 22 },
    { mm: 4.0, sts: 18, rows: 20 },
    { mm: 4.5, sts: 16, rows: 18 },
    { mm: 5.0, sts: 14, rows: 16 },
    { mm: 5.5, sts: 13, rows: 14 },
    { mm: 6.0, sts: 12, rows: 13 },
    { mm: 7.0, sts: 10, rows: 11 },
    { mm: 8.0, sts: 9,  rows: 10 },
    { mm: 9.0, sts: 8,  rows: 9  },
    { mm: 10.0, sts: 7, rows: 8  }
  ];
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  const $ = (id) => document.getElementById(id);

  function detectLang() {
    try {
      const saved = localStorage.getItem('wzorzec_lang');
      if (saved === 'pl' || saved === 'en') return saved;
    } catch (_) {}
    return (navigator.language || 'pl').toLowerCase().startsWith('pl') ? 'pl' : 'en';
  }

  const state = {
    lang: detectLang(),
    source: null, // { w, h, rgb, autoBgMask, bgMask, bgType, bgFrac, trimBox, looksGraphic, canvas }
    sourceName: 'cat',
    userCrop: null, // null or { x, y, w, h } in source coords
    autoTrim: true,
    wandActive: false,
    mode: 'tonal', // 'tonal' | 'color' | 'graphic' | 'stencil'
    tonePreset: 'warm',
    tonalCount: 4,
    detailBoost: 60,
    separateBg: true,
    numColors: 6,
    photoDetailBoost: 50,
    colorSepBg: true,
    dither: false,
    graphicColors: 4,
    outlineWeight: 36,
    stencilAdaptive: 55,
    stencilBias: -8,
    stencilEdge: 25,
    invert: false,
    stitchMode: 'SC',
    stitchAspect: 1.0,
    width: 72,
    height: 72,
    lockAspect: true,
    despeckle: true,
    showGrid: true,
    showLabels: false,
    hookSize: 4.0,
    useCustomGauge: false,
    customSts: 18,
    customRows: 20,
    viewTab: 'chart', // 'preview' | 'chart' | 'written'
    tool: 'inspect',  // 'inspect' | 'check' | 'paint'
    trackerOn: false,
    activeRow: 1,
    zoom: 1.0,
    palette: [],
    grid: [],
    doneGrid: [],
    undoStack: [],
    mergeOpenIdx: -1,
    activeBrush: 0,
    isPointerDown: false,
    dragCheckVal: true
  };

  function t(key) {
    const dict = I18N[state.lang] || I18N.pl;
    return dict[key] !== undefined ? dict[key] : (I18N.pl[key] || key);
  }

  function toast(msg, isErr) {
    const box = $('toastStack');
    const el = document.createElement('div');
    el.className = 'toast' + (isErr ? ' err' : '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  function activeCrop() {
    if (!state.source) return { x: 0, y: 0, w: 1, h: 1 };
    if (state.userCrop) return state.userCrop;
    if (state.autoTrim && state.source.bgType !== 'none') return state.source.trimBox;
    return { x: 0, y: 0, w: state.source.w, h: state.source.h };
  }

  function loadSourceFromCanvas(canvas, name, opts) {
    // Limit max working resolution to 1200px on longest side for snappy JS processing
    const sw = canvas.width, sh = canvas.height;
    const maxDim = 1200;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const work = document.createElement('canvas');
    work.width = w;
    work.height = h;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    wctx.drawImage(canvas, 0, 0, w, h);
    const imgData = wctx.getImageData(0, 0, w, h);
    const info = P.analyzeBackground(imgData.data, w, h);

    state.source = {
      w, h,
      rgb: info.rgb,
      autoBgMask: info.bgMask,
      bgMask: new Uint8Array(info.bgMask),
      bgType: info.bgType,
      bgFrac: info.bgFrac,
      trimBox: info.trimBox,
      looksGraphic: info.looksGraphic,
      rawCanvas: work
    };
    state.sourceName = name;
    state.userCrop = null;
    state.wandActive = false;
    $('btnBgWand').classList.remove('active');
    $('bgWandHint').classList.add('hidden');
    $('sourcePreview').parentElement.classList.remove('wand-active');

    if (opts && opts.forceMode) {
      state.mode = opts.forceMode;
      syncModeUI();
    } else if (opts && opts.autoPick) {
      state.mode = info.looksGraphic ? 'graphic' : 'tonal';
      syncModeUI();
    }

    drawSourcePreview();
    regenerate();
    updateBgStatus();
  }

  function updateBgStatus() {
    const s = state.source;
    if (!s) return;
    $('sourceDimsBadge').textContent = `${s.w}×${s.h}`;
    const line = $('autoBgStatus');
    const warn = $('busyBgWarn');

    if (s.bgType === 'none' && !hasManualMask()) {
      line.classList.add('hidden');
      warn.classList.toggle('hidden', state.mode === 'graphic');
    } else {
      warn.classList.add('hidden');
      let bgCount = 0;
      for (let i = 0; i < s.bgMask.length; i++) bgCount += s.bgMask[i];
      const pct = ((bgCount / s.bgMask.length) * 100).toFixed(0);
      if (s.bgType === 'alpha') {
        line.textContent = t('bgAlphaDetected').replace('{pct}', pct);
      } else if (state.autoTrim && !state.userCrop && (s.trimBox.w < s.w || s.trimBox.h < s.h)) {
        line.textContent = t('bgDetected').replace('{pct}', pct);
      } else {
        line.textContent = t('bgDetectedNoTrim').replace('{pct}', pct);
      }
      line.classList.remove('hidden');
    }
  }

  function hasManualMask() {
    if (!state.source) return false;
    for (let i = 0; i < state.source.bgMask.length; i++) {
      if (state.source.bgMask[i] !== state.source.autoBgMask[i]) return true;
    }
    return false;
  }

  function drawSourcePreview() {
    if (!state.source) return;
    const s = state.source;
    const crop = activeCrop();
    const prev = $('sourcePreview');
    const maxW = 240, maxH = 156;
    const scale = Math.min(maxW / crop.w, maxH / crop.h);
    const pw = Math.max(1, Math.round(crop.w * scale));
    const ph = Math.max(1, Math.round(crop.h * scale));
    prev.width = pw;
    prev.height = ph;
    const ctx = prev.getContext('2d');
    const img = ctx.createImageData(pw, ph);
    for (let y = 0; y < ph; y++) {
      const sy = Math.min(s.h - 1, Math.floor(crop.y + (y * crop.h) / ph));
      for (let x = 0; x < pw; x++) {
        const sx = Math.min(s.w - 1, Math.floor(crop.x + (x * crop.w) / pw));
        const si = sy * s.w + sx;
        const di = (y * pw + x) * 4;
        img.data[di]     = s.rgb[si * 3];
        img.data[di + 1] = s.rgb[si * 3 + 1];
        img.data[di + 2] = s.rgb[si * 3 + 2];
        img.data[di + 3] = s.bgMask[si] ? 0 : 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /* ---------------------------------------------------------
     Dimensions & Progress Persistence
  --------------------------------------------------------- */
  function calcDimensions() {
    const h = HOOKS.find((x) => Math.abs(x.mm - state.hookSize) < 0.01) || HOOKS[4];
    let sts10 = h.sts, rows10 = h.rows, wCm, hCm, gaugeStr;
    if (state.useCustomGauge) {
      sts10 = Math.max(1, parseFloat(state.customSts) || 18);
      rows10 = Math.max(1, parseFloat(state.customRows) || 20);
      wCm = (state.width / sts10) * 10;
      hCm = (state.height / rows10) * 10;
      gaugeStr = `${sts10}×${rows10} / 10cm (${t('manualGaugeNote')})`;
    } else if (state.stitchMode === 'C2C') {
      const blk = 0.38 * h.mm;
      wCm = state.width * blk;
      hCm = state.height * blk;
      gaugeStr = `~${blk.toFixed(2)} cm/blk`;
    } else {
      if (state.stitchMode === 'HDC') { sts10 = +(h.sts * 0.95).toFixed(1); rows10 = +(h.rows * 0.75).toFixed(1); }
      if (state.stitchMode === 'DC') { sts10 = +(h.sts * 0.90).toFixed(1); rows10 = +(h.rows * 0.55).toFixed(1); }
      wCm = (state.width / sts10) * 10;
      hCm = (state.height / rows10) * 10;
      gaugeStr = `~${sts10}×${rows10} / 10cm`;
    }
    return { wCm, hCm, wIn: wCm / 2.54, hIn: hCm / 2.54, gaugeStr, mm: h.mm.toFixed(1) };
  }

  function storageKey() {
    return `wzorzec_done_${state.sourceName}_${state.mode}_${state.stitchMode}_${state.width}x${state.height}`;
  }

  function saveProgress() {
    try {
      let s = '';
      for (let r = 0; r < state.height; r++) {
        for (let c = 0; c < state.width; c++) s += state.doneGrid[r][c] ? '1' : '0';
      }
      localStorage.setItem(storageKey(), s);
    } catch (_) {}
  }

  function loadProgress() {
    state.doneGrid = Array.from({ length: state.height }, () => new Array(state.width).fill(false));
    try {
      const s = localStorage.getItem(storageKey());
      if (s && s.length === state.width * state.height) {
        let i = 0;
        for (let r = 0; r < state.height; r++) {
          for (let c = 0; c < state.width; c++) state.doneGrid[r][c] = s[i++] === '1';
        }
      }
    } catch (_) {}
  }

  /* ---------------------------------------------------------
     Generate & Render
  --------------------------------------------------------- */
  function regenerate(preserveZoom) {
    if (!state.source) return;
    state.stitchAspect = STITCH_ASPECT[state.stitchMode] || 1.0;
    const res = P.generatePattern(state.source, {
      crop: activeCrop(),
      width: state.width,
      height: state.height,
      lockAspect: state.lockAspect,
      stitchAspect: state.stitchAspect,
      mode: state.mode,
      tonePreset: state.tonePreset,
      tonalCount: state.tonalCount,
      detailBoost: state.detailBoost,
      separateBg: state.separateBg,
      numColors: state.numColors,
      photoDetailBoost: state.photoDetailBoost,
      colorSepBg: state.colorSepBg,
      dither: state.dither,
      graphicColors: state.graphicColors,
      outlineWeight: state.outlineWeight,
      stencilAdaptive: state.stencilAdaptive,
      stencilBias: state.stencilBias,
      stencilEdge: state.stencilEdge,
      invert: state.invert,
      despeckle: state.despeckle
    });

    state.width = res.width;
    state.height = res.height;
    state.grid = res.grid;
    state.palette = res.palette;
    state.undoStack = [];
    state.mergeOpenIdx = -1;
    state.activeBrush = Math.min(state.activeBrush, Math.max(0, state.palette.length - 1));
    state.activeRow = 1;

    $('widthVal').textContent = state.width;
    $('heightVal').textContent = state.height;
    $('heightSlider').value = state.height;
    $('btnUndo').classList.add('hidden');

    loadProgress();
    if (!preserveZoom) fitZoom();
    renderAll();
    updateBgStatus();
  }

  function fitZoom() {
    const scroll = $('chartScroll');
    const isPrev = state.viewTab === 'preview';
    const baseCell = isPrev ? 12 : 20;
    const availW = Math.max(220, scroll.clientWidth - (isPrev ? 48 : 116));
    const availH = Math.max(240, scroll.clientHeight - (isPrev ? 48 : 96));
    const maxCellW = availW / Math.max(1, state.width);
    const maxCellH = (availH / Math.max(1, state.height)) / Math.max(0.5, state.stitchAspect);
    const idealCell = Math.max(isPrev ? 4 : 6, Math.min(isPrev ? 18 : 26, Math.min(maxCellW, maxCellH)));
    state.zoom = Math.max(0.3, Math.min(2.5, +(idealCell / baseCell).toFixed(2)));
    $('zoomLabel').textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function updateDimsUI() {
    const d = calcDimensions();
    const pfx = state.useCustomGauge ? '' : '~';
    $('dimCm').textContent = `${pfx}${d.wCm.toFixed(1)} × ${d.hCm.toFixed(1)} cm`;
    $('dimMeta').textContent = `${d.mm} mm · ${d.gaugeStr} · ${d.wIn.toFixed(1)}×${d.hIn.toFixed(1)} in`;
    $('printTitle').textContent = `Wzorzec — ${state.sourceName}`;
    $('printMeta').textContent = `${state.stitchMode} · ${state.width}×${state.height} · ${d.mm} mm · ${pfx}${d.wCm.toFixed(1)}×${d.hCm.toFixed(1)} cm`;
  }

  function updateProgressUI() {
    const tot = state.width * state.height;
    let done = 0;
    for (let r = 0; r < state.height; r++) {
      for (let c = 0; c < state.width; c++) if (state.doneGrid[r] && state.doneGrid[r][c]) done++;
    }
    const pct = tot ? (done / tot) * 100 : 0;
    $('progressText').textContent = `${pct.toFixed(0)}% (${done}/${tot})`;
    $('progressFill').style.width = `${pct.toFixed(1)}%`;

    if (state.trackerOn) {
      let n = 0, d = 0;
      for (let r = 0; r < state.height; r++) {
        for (let c = 0; c < state.width; c++) {
          if (R.isInActiveRow(state, r, c)) { n++; if (state.doneGrid[r][c]) d++; }
        }
      }
      $('btnMarkRow').textContent = (n > 0 && n === d) ? t('unmarkRow') : t('markRow');
    }
  }

  function updateTrackerUI() {
    const total = state.stitchMode === 'C2C' ? state.width + state.height - 1 : state.height;
    state.activeRow = Math.max(1, Math.min(total, state.activeRow));
    if (state.trackerOn) {
      const side = state.activeRow % 2 ? t('sideRS') : t('sideWS');
      const word = state.stitchMode === 'C2C' ? t('diagWord') : t('rowWord');
      $('trackerInfo').textContent = `${word} ${state.activeRow}/${total} · ${side}`;
      $('trackerBtns').classList.remove('hidden');
    } else {
      $('trackerInfo').textContent = '—';
      $('trackerBtns').classList.add('hidden');
    }
    updateProgressUI();
  }

  function recountPalette() {
    state.palette.forEach((p) => { p.count = 0; });
    for (let r = 0; r < state.height; r++) {
      for (let c = 0; c < state.width; c++) {
        const p = state.palette[state.grid[r][c]];
        if (p) p.count++;
      }
    }
  }

  function mergeColor(fromIdx, toIdx) {
    if (state.palette.length <= 2) return;
    pushUndo();
    if (toIdx === -1) {
      const src = state.palette[fromIdx];
      const sLab = P.rgbToLab(src.r, src.g, src.b);
      let bestD = Infinity;
      for (let i = 0; i < state.palette.length; i++) {
        if (i === fromIdx) continue;
        const p = state.palette[i];
        const d = P.labDistSq(sLab, P.rgbToLab(p.r, p.g, p.b));
        if (d < bestD) { bestD = d; toIdx = i; }
      }
    }
    for (let r = 0; r < state.height; r++) {
      for (let c = 0; c < state.width; c++) {
        let v = state.grid[r][c];
        if (v === fromIdx) v = toIdx;
        if (v > fromIdx) v--;
        state.grid[r][c] = v;
      }
    }
    state.palette.splice(fromIdx, 1);
    state.palette.forEach((p, i) => { p.letter = LETTERS[i] || String(i + 1); });
    recountPalette();
    state.mergeOpenIdx = -1;
    state.activeBrush = Math.min(state.activeBrush, state.palette.length - 1);
    renderAll();
    toast(t('mergedToast'));
  }

  function renderPalette() {
    const total = state.width * state.height;
    $('totalStsBadge').textContent = `${total} ${t('stsWord')(total)}`;
    const list = $('paletteList');
    list.innerHTML = '';

    state.palette.forEach((p, idx) => {
      const pct = ((p.count / Math.max(1, total)) * 100).toFixed(1);
      const item = document.createElement('div');
      item.className = 'pal-item' + (idx === state.activeBrush ? ' active' : '');

      const row = document.createElement('div');
      row.className = 'pal-row';
      row.innerHTML = `
        <div class="swatch-wrap">
          <input type="color" class="swatch-input" value="${p.hex}" aria-label="${p.letter}">
          <span class="swatch-letter" style="color:${R.textContrast(p.r, p.g, p.b)}">${p.letter}</span>
        </div>
        <div class="pal-meta">
          <div class="pal-top">
            <span>${p.hex}${p.isBg ? ` <span class="pal-tag">· ${t('bgTag')}</span>` : ''}</span>
            <span>${pct}%</span>
          </div>
          <div class="pal-bottom">
            <span>${p.count} ${t('stsWord')(p.count)}</span>
            ${state.palette.length > 2 ? `<button type="button" class="btn btn-sm btn-ghost merge-btn no-print">${t('mergeBtn')}</button>` : ''}
          </div>
        </div>
      `;

      row.addEventListener('click', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.closest('.merge-btn')) return;
        state.activeBrush = idx;
        renderPalette();
      });

      const ci = row.querySelector('input[type="color"]');
      ci.addEventListener('input', (e) => {
        const hex = e.target.value.toUpperCase();
        const [r, g, b] = P.hexToRgb(hex);
        p.r = r; p.g = g; p.b = b; p.hex = hex;
        R.renderChart($('crochetCanvas'), state);
        renderWritten();
      });
      ci.addEventListener('change', () => renderPalette());

      const mb = row.querySelector('.merge-btn');
      if (mb) {
        mb.addEventListener('click', (e) => {
          e.stopPropagation();
          state.mergeOpenIdx = state.mergeOpenIdx === idx ? -1 : idx;
          renderPalette();
        });
      }

      item.appendChild(row);

      if (state.mergeOpenIdx === idx && state.palette.length > 2) {
        const bar = document.createElement('div');
        bar.className = 'merge-bar no-print';
        const lbl = document.createElement('span');
        lbl.style.fontSize = '10.5px';
        lbl.textContent = t('mergeInto');
        bar.appendChild(lbl);

        const near = document.createElement('button');
        near.type = 'button';
        near.className = 'btn btn-sm btn-primary';
        near.textContent = t('mergeNearest');
        near.addEventListener('click', () => mergeColor(idx, -1));
        bar.appendChild(near);

        state.palette.forEach((tp, ti) => {
          if (ti === idx) return;
          const sw = document.createElement('button');
          sw.type = 'button';
          sw.className = 'merge-swatch';
          sw.style.background = tp.hex;
          sw.style.color = R.textContrast(tp.r, tp.g, tp.b);
          sw.textContent = tp.letter;
          sw.title = tp.hex;
          sw.addEventListener('click', () => mergeColor(idx, ti));
          bar.appendChild(sw);
        });
        item.appendChild(bar);
      }

      list.appendChild(item);
    });
  }

  function renderWritten() {
    const dims = calcDimensions();
    $('writtenSub').textContent = state.stitchMode === 'C2C' ? 'C2C' : `${t('sideRS')} / ${t('sideWS')}`;
    $('writtenOutput').textContent = R.buildWrittenText(state, t, dims);
  }

  function renderAll() {
    updateDimsUI();
    updateTrackerUI();
    if (!state.grid.length || !state.palette.length) return;
    R.renderChart($('crochetCanvas'), state);
    renderPalette();
    renderWritten();
  }

  function syncModeUI() {
    document.querySelectorAll('.mode-card').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.mode);
    });
    $('tonalControls').classList.toggle('hidden', state.mode !== 'tonal');
    $('colorControls').classList.toggle('hidden', state.mode !== 'color');
    $('graphicControls').classList.toggle('hidden', state.mode !== 'graphic');
    $('stencilControls').classList.toggle('hidden', state.mode !== 'stencil');
    updateBgStatus();
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    try { localStorage.setItem('wzorzec_lang', state.lang); } catch (_) {}
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    $('btnLangPL').classList.toggle('active', state.lang === 'pl');
    $('btnLangEN').classList.toggle('active', state.lang === 'en');
    $('btnLockAspect').textContent = state.lockAspect ? t('autoProp') : t('manualProp');
    $('hoverInfo').textContent = t('hoverPrompt');
    updateBgStatus();
    renderAll();
  }

  function pushUndo() {
    state.undoStack.push({
      grid: state.grid.map((r) => r.slice()),
      palette: state.palette.map((p) => ({ ...p }))
    });
    if (state.undoStack.length > 25) state.undoStack.shift();
    $('btnUndo').classList.remove('hidden');
  }

  /* ---------------------------------------------------------
     Crop Modal
  --------------------------------------------------------- */
  let cropRect = null; // in source coords
  let cropDragStart = null;
  let cropScale = 1;

  function openCropModal() {
    if (!state.source) return;
    const s = state.source;
    const c = $('cropCanvas');
    const maxW = 640, maxH = 440;
    cropScale = Math.min(1, maxW / s.w, maxH / s.h);
    c.width = Math.round(s.w * cropScale);
    c.height = Math.round(s.h * cropScale);
    cropRect = { ...(state.userCrop || activeCrop()) };
    drawCropCanvas();
    $('cropModal').classList.remove('hidden');
  }

  function drawCropCanvas() {
    const s = state.source;
    const c = $('cropCanvas');
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(s.rawCanvas, 0, 0, c.width, c.height);
    if (cropRect) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, c.width, c.height);
      const x = cropRect.x * cropScale, y = cropRect.y * cropScale;
      const w = cropRect.w * cropScale, h = cropRect.h * cropScale;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, w, h);
      ctx.drawImage(s.rawCanvas, 0, 0, c.width, c.height);
      ctx.restore();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 0.5, y + 0.5, Math.max(1, w - 1), Math.max(1, h - 1));
    }
  }

  function cropCanvasPt(e) {
    const rect = $('cropCanvas').getBoundingClientRect();
    const x = ((e.clientX - rect.left) * ($('cropCanvas').width / rect.width)) / cropScale;
    const y = ((e.clientY - rect.top) * ($('cropCanvas').height / rect.height)) / cropScale;
    return {
      x: Math.max(0, Math.min(state.source.w, x)),
      y: Math.max(0, Math.min(state.source.h, y))
    };
  }

  $('cropCanvas').addEventListener('pointerdown', (e) => {
    cropDragStart = cropCanvasPt(e);
    try { $('cropCanvas').setPointerCapture(e.pointerId); } catch (_) {}
  });
  $('cropCanvas').addEventListener('pointermove', (e) => {
    if (!cropDragStart) return;
    const pt = cropCanvasPt(e);
    const x = Math.min(cropDragStart.x, pt.x);
    const y = Math.min(cropDragStart.y, pt.y);
    const w = Math.max(20, Math.abs(pt.x - cropDragStart.x));
    const h = Math.max(20, Math.abs(pt.y - cropDragStart.y));
    cropRect = {
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(Math.min(state.source.w - x, w)),
      h: Math.round(Math.min(state.source.h - y, h))
    };
    drawCropCanvas();
  });
  $('cropCanvas').addEventListener('pointerup', () => { cropDragStart = null; });

  $('btnOpenCrop').addEventListener('click', openCropModal);
  $('btnCloseCrop').addEventListener('click', () => $('cropModal').classList.add('hidden'));
  $('btnCropCancel').addEventListener('click', () => $('cropModal').classList.add('hidden'));
  $('btnCropReset').addEventListener('click', () => {
    cropRect = { x: 0, y: 0, w: state.source.w, h: state.source.h };
    drawCropCanvas();
  });
  $('btnCropApply').addEventListener('click', () => {
    if (cropRect && cropRect.w >= 16 && cropRect.h >= 16) {
      state.userCrop = cropRect;
      drawSourcePreview();
      regenerate();
      toast(t('cropApplied'));
    }
    $('cropModal').classList.add('hidden');
  });

  /* ---------------------------------------------------------
     File upload / drag-drop / paste
  --------------------------------------------------------- */
  function loadFile(file) {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      toast(t('errRead'), true);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const name = (file.name || 'photo').replace(/\.[^/.]+$/, '');
      loadSourceFromCanvas(c, name, { autoPick: true });
      toast(t('loadedToast') + name);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast(t('errRead'), true);
    };
    img.src = url;
  }

  $('fileInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) loadFile(f);
    e.target.value = '';
  });

  const dz = $('dropZone');
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  document.addEventListener('paste', (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) { loadFile(f); break; }
      }
    }
  });

  /* ---------------------------------------------------------
     Background wand (Experimental)
  --------------------------------------------------------- */
  $('btnToggleAutoTrim').addEventListener('click', () => {
    state.autoTrim = !state.autoTrim;
    $('btnToggleAutoTrim').classList.toggle('active', state.autoTrim);
    if (state.autoTrim) state.userCrop = null;
    drawSourcePreview();
    regenerate();
  });

  $('btnBgWand').addEventListener('click', () => {
    state.wandActive = !state.wandActive;
    $('btnBgWand').classList.toggle('active', state.wandActive);
    $('bgWandHint').classList.toggle('hidden', !state.wandActive);
    $('sourcePreview').parentElement.classList.toggle('wand-active', state.wandActive);
  });

  $('btnResetBgMask').addEventListener('click', () => {
    if (!state.source) return;
    state.source.bgMask = new Uint8Array(state.source.autoBgMask);
    drawSourcePreview();
    regenerate();
  });

  $('sourcePreview').addEventListener('click', (e) => {
    if (!state.wandActive || !state.source) return;
    const prev = $('sourcePreview');
    const rect = prev.getBoundingClientRect();
    const crop = activeCrop();
    const px = ((e.clientX - rect.left) / rect.width) * crop.w + crop.x;
    const py = ((e.clientY - rect.top) / rect.height) * crop.h + crop.y;
    const n = P.floodFillErase(state.source.rgb, state.source.bgMask, state.source.w, state.source.h, px, py, 26);
    if (n > 0) {
      drawSourcePreview();
      regenerate();
      toast(t('wandApplied'));
    }
  });

  /* ---------------------------------------------------------
     Chart canvas interactions
  --------------------------------------------------------- */
  const canvas = $('crochetCanvas');
  function cellAt(e) {
    if (state.viewTab !== 'chart') return null;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    const m = R.getMetrics(state);
    const c = Math.floor((x - m.mL) / m.cellW);
    const r = Math.floor((y - m.mT) / m.cellH);
    return (r >= 0 && r < state.height && c >= 0 && c < state.width) ? { r, c } : null;
  }

  function applyCellTool(cell) {
    if (!cell) return;
    if (state.tool === 'check') {
      if (state.doneGrid[cell.r][cell.c] === state.dragCheckVal) return;
      state.doneGrid[cell.r][cell.c] = state.dragCheckVal;
      saveProgress();
      updateProgressUI();
      R.renderChart(canvas, state);
    } else if (state.tool === 'paint') {
      if (state.grid[cell.r][cell.c] === state.activeBrush) return;
      state.grid[cell.r][cell.c] = state.activeBrush;
      recountPalette();
      R.renderChart(canvas, state);
      renderPalette();
      renderWritten();
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (state.tool === 'inspect' || state.viewTab !== 'chart') return;
    const cell = cellAt(e);
    if (!cell) return;
    state.isPointerDown = true;
    if (state.tool === 'check') state.dragCheckVal = !state.doneGrid[cell.r][cell.c];
    if (state.tool === 'paint') pushUndo();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    applyCellTool(cell);
  });

  canvas.addEventListener('pointermove', (e) => {
    const cell = cellAt(e);
    if (cell) {
      const p = state.palette[state.grid[cell.r][cell.c]];
      $('hoverInfo').textContent = `${t('rowWord')} ${state.height - cell.r} · ${t('colWord')} ${cell.c + 1} · ${p ? p.letter : ''}`;
    } else {
      $('hoverInfo').textContent = t('hoverPrompt');
    }
    if (state.isPointerDown && cell && state.tool !== 'inspect') applyCellTool(cell);
  });

  canvas.addEventListener('pointerup', () => { state.isPointerDown = false; });
  canvas.addEventListener('pointerleave', () => { state.isPointerDown = false; });

  /* ---------------------------------------------------------
     Save / Load Project (.json) & Export
  --------------------------------------------------------- */
  $('btnSaveProject').addEventListener('click', () => {
    const payload = {
      app: 'Wzorzec',
      version: 1,
      sourceName: state.sourceName,
      stitchMode: state.stitchMode,
      stitchAspect: state.stitchAspect,
      width: state.width,
      height: state.height,
      hookSize: state.hookSize,
      palette: state.palette,
      grid: state.grid,
      doneGrid: state.doneGrid
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.sourceName.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'pattern'}.wzorzec.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast(t('savedToast'));
  });

  $('btnLoadProject').addEventListener('click', () => $('projectFileInput').click());
  $('projectFileInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const d = JSON.parse(String(reader.result));
        if (!d.grid || !d.palette || !d.width || !d.height) throw new Error('invalid');
        state.sourceName = d.sourceName || 'project';
        state.stitchMode = d.stitchMode || 'SC';
        state.stitchAspect = STITCH_ASPECT[state.stitchMode] || 1.0;
        state.width = d.width;
        state.height = d.height;
        state.hookSize = d.hookSize || 4.0;
        state.palette = d.palette;
        state.grid = d.grid;
        state.doneGrid = d.doneGrid || Array.from({ length: d.height }, () => new Array(d.width).fill(false));
        $('stitchMode').value = state.stitchMode;
        $('hookSelect').value = state.hookSize.toFixed(1);
        $('widthSlider').value = state.width;
        $('widthVal').textContent = state.width;
        $('heightVal').textContent = state.height;
        fitZoom();
        renderAll();
      } catch (_) {
        toast(t('errJson'), true);
      }
    };
    reader.readAsText(f);
    e.target.value = '';
  });

  $('btnExportPng').addEventListener('click', () => {
    const dims = calcDimensions();
    const ec = document.createElement('canvas');
    R.renderChart(ec, state, {
      export: true,
      title: `Wzorzec — ${state.sourceName}`,
      subtitle: `${state.stitchMode} | ${state.width}×${state.height} | ${dims.mm} mm | ~${dims.wCm.toFixed(1)}×${dims.hCm.toFixed(1)} cm (${dims.wIn.toFixed(1)}×${dims.hIn.toFixed(1)} in)`,
      legendTitle: t('legendTitle').toUpperCase()
    });
    const a = document.createElement('a');
    a.href = ec.toDataURL('image/png');
    a.download = `${state.sourceName.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'pattern'}-chart.png`;
    a.click();
  });

  $('btnPrint').addEventListener('click', () => {
    const prevTab = state.viewTab;
    state.viewTab = 'chart';
    R.renderChart($('crochetCanvas'), state);
    window.print();
    state.viewTab = prevTab;
    R.renderChart($('crochetCanvas'), state);
  });

  $('btnCopyWritten').addEventListener('click', async () => {
    const txt = $('writtenOutput').textContent;
    try {
      await navigator.clipboard.writeText(txt);
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast(t('copiedToast'));
  });

  $('btnDownloadTxt').addEventListener('click', () => {
    const blob = new Blob([$('writtenOutput').textContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.sourceName.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'pattern'}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  });

  /* ---------------------------------------------------------
     Wire controls
  --------------------------------------------------------- */
  $('btnLangPL').addEventListener('click', () => { state.lang = 'pl'; applyLanguage(); });
  $('btnLangEN').addEventListener('click', () => { state.lang = 'en'; applyLanguage(); });

  document.querySelectorAll('.chip[data-sample]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.sample;
      const modeMap = { crest: 'graphic', cat: 'tonal', botanical: 'graphic' };
      loadSourceFromCanvas(P.createSampleCanvas(kind), kind, { forceMode: modeMap[kind] });
    });
  });

  document.querySelectorAll('.mode-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      syncModeUI();
      regenerate(true);
    });
  });

  // Tonal controls
  $('tonePreset').addEventListener('change', (e) => { state.tonePreset = e.target.value; regenerate(true); });
  $('tonalCount').addEventListener('input', (e) => { state.tonalCount = +e.target.value; $('tonalCountVal').textContent = state.tonalCount; regenerate(true); });
  $('detailBoost').addEventListener('input', (e) => { state.detailBoost = +e.target.value; $('detailBoostVal').textContent = state.detailBoost + '%'; regenerate(true); });
  $('toggleKeepBgColor').addEventListener('change', (e) => { state.separateBg = e.target.checked; regenerate(true); });

  // Color controls
  $('colorsSlider').addEventListener('input', (e) => { state.numColors = +e.target.value; $('colorsVal').textContent = state.numColors; regenerate(true); });
  $('photoDetailBoost').addEventListener('input', (e) => { state.photoDetailBoost = +e.target.value; $('photoDetailBoostVal').textContent = state.photoDetailBoost + '%'; regenerate(true); });
  $('toggleColorSepBg').addEventListener('change', (e) => { state.colorSepBg = e.target.checked; regenerate(true); });
  $('toggleDither').addEventListener('change', (e) => { state.dither = e.target.checked; regenerate(true); });

  // Graphic controls
  $('graphicColorsSlider').addEventListener('input', (e) => { state.graphicColors = +e.target.value; $('graphicColorsVal').textContent = state.graphicColors; regenerate(true); });
  $('outlineWeight').addEventListener('input', (e) => { state.outlineWeight = +e.target.value; $('outlineWeightVal').textContent = state.outlineWeight + '%'; regenerate(true); });

  // Stencil controls
  $('stencilAdaptive').addEventListener('input', (e) => { state.stencilAdaptive = +e.target.value; $('stencilAdaptiveVal').textContent = state.stencilAdaptive + '%'; regenerate(true); });
  $('stencilBias').addEventListener('input', (e) => { state.stencilBias = +e.target.value; $('stencilBiasVal').textContent = state.stencilBias; regenerate(true); });
  $('stencilEdge').addEventListener('input', (e) => { state.stencilEdge = +e.target.value; $('stencilEdgeVal').textContent = state.stencilEdge + '%'; regenerate(true); });
  $('toggleInvert').addEventListener('change', (e) => { state.invert = e.target.checked; regenerate(true); });

  // Grid & Gauge
  $('stitchMode').addEventListener('change', (e) => { state.stitchMode = e.target.value; regenerate(); });
  $('widthSlider').addEventListener('input', (e) => { state.width = +e.target.value; regenerate(); });
  $('heightSlider').addEventListener('input', (e) => { if (!state.lockAspect) { state.height = +e.target.value; regenerate(); } });
  $('btnLockAspect').addEventListener('click', () => {
    state.lockAspect = !state.lockAspect;
    $('btnLockAspect').classList.toggle('active', state.lockAspect);
    $('btnLockAspect').textContent = state.lockAspect ? t('autoProp') : t('manualProp');
    $('heightSlider').disabled = state.lockAspect;
    if (state.lockAspect) regenerate();
  });
  $('toggleDespeckle').addEventListener('change', (e) => { state.despeckle = e.target.checked; regenerate(true); });
  $('toggleShowGrid').addEventListener('change', (e) => { state.showGrid = e.target.checked; R.renderChart($('crochetCanvas'), state); });
  $('toggleShowLabels').addEventListener('change', (e) => { state.showLabels = e.target.checked; R.renderChart($('crochetCanvas'), state); });

  $('hookSelect').addEventListener('change', (e) => { state.hookSize = parseFloat(e.target.value); updateDimsUI(); renderWritten(); });
  $('toggleCustomGauge').addEventListener('change', (e) => {
    state.useCustomGauge = e.target.checked;
    $('customGaugeInputs').classList.toggle('hidden', !state.useCustomGauge);
    updateDimsUI();
    renderWritten();
  });
  $('inputGaugeSts').addEventListener('input', (e) => { state.customSts = parseFloat(e.target.value) || 18; updateDimsUI(); renderWritten(); });
  $('inputGaugeRows').addEventListener('input', (e) => { state.customRows = parseFloat(e.target.value) || 20; updateDimsUI(); renderWritten(); });

  // View tabs
  function setViewTab(tab) {
    state.viewTab = tab;
    $('tabPreview').classList.toggle('active', tab === 'preview');
    $('tabChart').classList.toggle('active', tab === 'chart');
    $('tabWritten').classList.toggle('active', tab === 'written');
    $('panelCanvas').classList.toggle('hidden', tab === 'written');
    $('panelWritten').classList.toggle('hidden', tab !== 'written');
    $('chartTools').classList.toggle('hidden', tab === 'written');
    $('interactGroup').classList.toggle('hidden', tab !== 'chart');
    $('trackerStrip').classList.toggle('hidden', tab !== 'chart');
    if (tab !== 'written') {
      fitZoom();
      R.renderChart($('crochetCanvas'), state);
    }
  }
  $('tabPreview').addEventListener('click', () => setViewTab('preview'));
  $('tabChart').addEventListener('click', () => setViewTab('chart'));
  $('tabWritten').addEventListener('click', () => setViewTab('written'));

  // Tools
  function setTool(tool) {
    state.tool = tool;
    $('toolInspect').classList.toggle('active', tool === 'inspect');
    $('toolCheck').classList.toggle('active', tool === 'check');
    $('toolPaint').classList.toggle('active', tool === 'paint');
    canvas.style.touchAction = tool === 'inspect' ? 'auto' : 'none';
    canvas.style.cursor = tool === 'inspect' ? 'default' : (tool === 'paint' ? 'cell' : 'pointer');
  }
  $('toolInspect').addEventListener('click', () => setTool('inspect'));
  $('toolCheck').addEventListener('click', () => setTool('check'));
  $('toolPaint').addEventListener('click', () => setTool('paint'));

  $('btnUndo').addEventListener('click', () => {
    if (!state.undoStack.length) return;
    const snap = state.undoStack.pop();
    state.grid = snap.grid;
    state.palette = snap.palette;
    state.activeBrush = Math.min(state.activeBrush, state.palette.length - 1);
    $('btnUndo').classList.toggle('hidden', state.undoStack.length === 0);
    renderAll();
  });

  // Zoom
  $('btnZoomIn').addEventListener('click', () => {
    state.zoom = Math.min(2.5, +(state.zoom + 0.2).toFixed(2));
    $('zoomLabel').textContent = `${Math.round(state.zoom * 100)}%`;
    R.renderChart($('crochetCanvas'), state);
  });
  $('btnZoomOut').addEventListener('click', () => {
    state.zoom = Math.max(0.3, +(state.zoom - 0.15).toFixed(2));
    $('zoomLabel').textContent = `${Math.round(state.zoom * 100)}%`;
    R.renderChart($('crochetCanvas'), state);
  });
  $('btnZoomFit').addEventListener('click', () => {
    fitZoom();
    R.renderChart($('crochetCanvas'), state);
  });

  // Row tracker
  $('toggleTracker').addEventListener('change', (e) => {
    state.trackerOn = e.target.checked;
    updateTrackerUI();
    R.renderChart($('crochetCanvas'), state);
  });
  $('btnPrevRow').addEventListener('click', () => {
    if (state.activeRow > 1) { state.activeRow--; updateTrackerUI(); R.renderChart($('crochetCanvas'), state); }
  });
  $('btnNextRow').addEventListener('click', () => {
    const max = state.stitchMode === 'C2C' ? state.width + state.height - 1 : state.height;
    if (state.activeRow < max) { state.activeRow++; updateTrackerUI(); R.renderChart($('crochetCanvas'), state); }
  });
  $('btnMarkRow').addEventListener('click', () => {
    let n = 0, d = 0;
    for (let r = 0; r < state.height; r++) {
      for (let c = 0; c < state.width; c++) {
        if (R.isInActiveRow(state, r, c)) { n++; if (state.doneGrid[r][c]) d++; }
      }
    }
    const target = !(n > 0 && n === d);
    for (let r = 0; r < state.height; r++) {
      for (let c = 0; c < state.width; c++) {
        if (R.isInActiveRow(state, r, c)) state.doneGrid[r][c] = target;
      }
    }
    saveProgress();
    updateProgressUI();
    R.renderChart($('crochetCanvas'), state);
  });
  $('btnResetProgress').addEventListener('click', () => {
    state.doneGrid = Array.from({ length: state.height }, () => new Array(state.width).fill(false));
    saveProgress();
    updateProgressUI();
    R.renderChart($('crochetCanvas'), state);
    toast(t('clearedToast'));
  });

  document.addEventListener('keydown', (e) => {
    if (!state.trackerOn || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === 'ArrowUp') { e.preventDefault(); $('btnNextRow').click(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); $('btnPrevRow').click(); }
  });

  /* ---------------------------------------------------------
     Init
  --------------------------------------------------------- */
  HOOKS.forEach((h) => {
    const opt = document.createElement('option');
    opt.value = h.mm.toFixed(1);
    opt.textContent = `${h.mm.toFixed(1)} mm (~${h.sts}×${h.rows})`;
    if (h.mm === 4.0) opt.selected = true;
    $('hookSelect').appendChild(opt);
  });

  setTool('inspect');
  syncModeUI();
  $('stencilAdaptive').value = state.stencilAdaptive;
  $('stencilAdaptiveVal').textContent = state.stencilAdaptive + '%';
  $('stencilBias').value = state.stencilBias;
  $('stencilBiasVal').textContent = state.stencilBias;
  $('stencilEdge').value = state.stencilEdge;
  $('stencilEdgeVal').textContent = state.stencilEdge + '%';
  loadSourceFromCanvas(P.createSampleCanvas('cat'), 'cat', { forceMode: 'tonal' });
  applyLanguage();
})();
