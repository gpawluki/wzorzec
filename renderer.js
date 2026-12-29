(function (global) {
  'use strict';

  function textContrast(r, g, b) {
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.56 ? '#1D211F' : '#FFFFFF';
  }

  function luminance(r, g, b) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  function getMetrics(state) {
    const aspect = state.stitchAspect || 1.0;
    const isPreview = state.viewTab === 'preview';
    const cellW = Math.max(4, Math.round((isPreview ? 12 : 20) * state.zoom));
    const cellH = Math.max(4, Math.round(cellW * aspect));
    if (isPreview) {
      return { cellW, cellH, mL: 12, mR: 12, mT: 12, mB: 12, isPreview: true };
    }
    return { cellW, cellH, mL: 44, mR: 40, mT: 30, mB: 32, isPreview: false };
  }

  function isInActiveRow(state, r, c) {
    if (!state.trackerOn) return true;
    if (state.stitchMode === 'C2C') {
      return ((state.height - 1 - r) + (state.width - 1 - c) + 1) === state.activeRow;
    }
    return (state.height - r) === state.activeRow;
  }

  function renderChart(canvas, state, opts) {
    const isExport = !!(opts && opts.export);
    const isPreview = !isExport && state.viewTab === 'preview';
    const aspect = state.stitchAspect || 1.0;
    const m = getMetrics(state);
    const cellW = isExport ? 22 : m.cellW;
    const cellH = isExport ? Math.round(22 * aspect) : m.cellH;
    const mL = isExport ? 52 : m.mL;
    const mR = isExport ? 44 : m.mR;
    const mT = isExport ? 36 : m.mT;
    const mB = isExport ? 36 : m.mB;
    const chartW = state.width * cellW;
    const chartH = state.height * cellH;
    const headerH = isExport ? 64 : 0;
    const legendRows = Math.ceil(state.palette.length / 3);
    const legendH = isExport ? (legendRows * 26 + 44) : 0;

    canvas.width = chartW + mL + mR;
    canvas.height = headerH + chartH + mT + mB + legendH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (isExport && opts.title) {
      ctx.fillStyle = '#1D211F';
      ctx.font = 'bold 17px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(opts.title, mL, 28);
      ctx.fillStyle = '#5F6460';
      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(opts.subtitle || '', mL, 48);
    }

    const ox = mL;
    const oy = headerH + mT;
    const showGrid = !isPreview && (state.showGrid || isExport);
    const showLabels = !isPreview && state.showLabels && cellW >= 13;

    // 1. Cells
    for (let r = 0; r < state.height; r++) {
      for (let c = 0; c < state.width; c++) {
        const p = state.palette[state.grid[r][c]];
        if (!p) continue;
        const x = ox + c * cellW;
        const y = oy + r * cellH;
        ctx.fillStyle = p.hex;
        ctx.fillRect(x, y, cellW, cellH);

        // Adaptive subtle grid edge on right/bottom so dark yarn STAYS dark
        if (showGrid) {
          const lum = luminance(p.r, p.g, p.b);
          ctx.fillStyle = lum > 110 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.18)';
          ctx.fillRect(x + cellW - 1, y, 1, cellH);
          ctx.fillRect(x, y + cellH - 1, cellW, 1);
        }

        // Row tracker dimming
        if (!isExport && !isPreview && state.trackerOn && !isInActiveRow(state, r, c)) {
          ctx.fillStyle = 'rgba(255,255,255,0.72)';
          ctx.fillRect(x, y, cellW, cellH);
        }

        // Optional letter overlay
        if (showLabels) {
          ctx.fillStyle = textContrast(p.r, p.g, p.b);
          ctx.font = `600 ${Math.max(8, Math.floor(Math.min(cellW, cellH) * 0.48))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(p.letter, x + cellW / 2, y + cellH / 2 + 0.5);
        }

        // Checked-off mark
        if (!isExport && !isPreview && state.doneGrid[r] && state.doneGrid[r][c]) {
          ctx.fillStyle = 'rgba(255,255,255,0.34)';
          ctx.fillRect(x, y, cellW, cellH);
          ctx.strokeStyle = textContrast(p.r, p.g, p.b) === '#FFFFFF' ? 'rgba(255,255,255,0.92)' : 'rgba(29,33,31,0.85)';
          ctx.lineWidth = Math.max(1.2, cellW * 0.09);
          const pad = Math.max(1.5, cellW * 0.2);
          ctx.beginPath();
          ctx.moveTo(x + pad, y + pad);
          ctx.lineTo(x + cellW - pad, y + cellH - pad);
          ctx.moveTo(x + cellW - pad, y + pad);
          ctx.lineTo(x + pad, y + cellH - pad);
          ctx.stroke();
        }
      }
    }

    // 2. Crisp 5-stitch guides & border
    if (showGrid) {
      ctx.strokeStyle = 'rgba(29,33,31,0.52)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 0; c <= state.width; c++) {
        if (c === 0 || c === state.width || c % 5 === 0) {
          const x = ox + c * cellW + 0.5;
          ctx.moveTo(x, oy);
          ctx.lineTo(x, oy + chartH);
        }
      }
      for (let r = 0; r <= state.height; r++) {
        const rowNum = state.height - r;
        if (r === 0 || r === state.height || rowNum % 5 === 0) {
          const y = oy + r * cellH + 0.5;
          ctx.moveTo(ox, y);
          ctx.lineTo(ox + chartW, y);
        }
      }
      ctx.stroke();
    } else if (isPreview) {
      ctx.strokeStyle = 'rgba(29,33,31,0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(ox + 0.5, oy + 0.5, chartW - 1, chartH - 1);
    }

    // 3. Active row frame
    if (!isExport && !isPreview && state.trackerOn && state.stitchMode !== 'C2C') {
      const rr = state.height - state.activeRow;
      if (rr >= 0 && rr < state.height) {
        ctx.strokeStyle = '#B5452A';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(ox - 1, oy + rr * cellH - 1, chartW + 2, cellH + 2);
      }
    }

    // 4. Axis numbers
    if (!isPreview) {
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      const rStep = cellH < 13 ? 5 : 1;
      for (let r = 0; r < state.height; r++) {
        const rowNum = state.height - r;
        if (rStep > 1 && rowNum !== 1 && rowNum !== state.height && !(rowNum % 5 === 0 && state.height - rowNum >= 3 && rowNum >= 4)) continue;
        const y = oy + r * cellH + cellH / 2;
        ctx.fillStyle = (!isExport && state.trackerOn && rowNum === state.activeRow) ? '#B5452A' : '#5F6460';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'right';
        ctx.fillText(String(rowNum), ox - 7, y);
        ctx.textAlign = 'left';
        ctx.fillText(String(rowNum), ox + chartW + 7, y);
      }

      const cStep = cellW < 14 ? 5 : 1;
      ctx.fillStyle = '#5F6460';
      for (let c = 0; c < state.width; c++) {
        const colNum = c + 1;
        if (cStep > 1 && colNum !== 1 && colNum !== state.width && !(colNum % 5 === 0 && state.width - colNum >= 3 && colNum >= 4)) continue;
        const x = ox + c * cellW + cellW / 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(String(colNum), x, oy - 6);
        ctx.textBaseline = 'top';
        ctx.fillText(String(colNum), x, oy + chartH + 7);
      }
    }

    // 5. Export legend
    if (isExport) {
      const ly = oy + chartH + mB + 8;
      ctx.fillStyle = '#1D211F';
      ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(opts.legendTitle || 'YARN LEGEND', mL, ly);
      const colW = Math.max(165, chartW / 3);
      const total = state.width * state.height;
      state.palette.forEach((p, i) => {
        const lx = mL + (i % 3) * colW;
        const y = ly + 18 + Math.floor(i / 3) * 24;
        ctx.fillStyle = p.hex;
        ctx.fillRect(lx, y, 15, 15);
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 0.5, y + 0.5, 14, 14);
        ctx.fillStyle = '#1D211F';
        ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textBaseline = 'middle';
        const pct = ((p.count / Math.max(1, total)) * 100).toFixed(1);
        ctx.fillText(`${p.letter}: ${p.hex}  ${p.count} (${pct}%)`, lx + 22, y + 8);
      });
    }
  }

  function compressRun(arr, palette) {
    if (!arr.length) return '';
    const out = [];
    let cur = arr[0], n = 1;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] === cur) n++;
      else { out.push(`${palette[cur].letter}×${n}`); cur = arr[i]; n = 1; }
    }
    out.push(`${palette[cur].letter}×${n}`);
    return out.join(', ');
  }

  function buildWrittenText(state, t, dims) {
    const tot = state.width * state.height;
    const lines = [
      `WZORZEC — ${state.sourceName}`,
      `${state.stitchMode} | ${state.width}×${state.height} (${tot} ${t('stsWord')(tot)}) | ${dims.mm} mm | ~${dims.wCm.toFixed(1)}×${dims.hCm.toFixed(1)} cm (${dims.wIn.toFixed(1)}×${dims.hIn.toFixed(1)} in)`,
      '',
      `${t('legendTitle').toUpperCase()}:`
    ];
    state.palette.forEach((p) => {
      const pct = ((p.count / Math.max(1, tot)) * 100).toFixed(1);
      const tag = p.isBg ? ` [${t('bgTag')}]` : '';
      lines.push(`  ${p.letter} = ${p.hex}${tag}  (${p.count} ${t('stsWord')(p.count)}, ${pct}%)`);
    });
    lines.push('');

    if (state.stitchMode === 'C2C') {
      const diags = state.width + state.height - 1;
      for (let dg = 0; dg < diags; dg++) {
        const cells = [];
        for (let r = 0; r < state.height; r++) {
          const c = (state.width - 1) - (dg - (state.height - 1 - r));
          if (c >= 0 && c < state.width) cells.push(state.grid[r][c]);
        }
        if ((dg + 1) % 2 === 0) cells.reverse();
        const side = (dg + 1) % 2 ? t('sideRS') : t('sideWS');
        lines.push(`${t('diagWord')} ${dg + 1} [${side}]: ${compressRun(cells, state.palette)}`);
      }
    } else {
      for (let rowNum = 1; rowNum <= state.height; rowNum++) {
        const arr = state.grid[state.height - rowNum].slice();
        if (rowNum % 2 === 1) arr.reverse();
        const side = rowNum % 2 ? t('sideRS') : t('sideWS');
        lines.push(`${t('rowWord')} ${rowNum} [${side}]: ${compressRun(arr, state.palette)}`);
      }
    }
    return lines.join('\n');
  }

  global.ChartRenderer = {
    textContrast,
    getMetrics,
    isInActiveRow,
    renderChart,
    buildWrittenText
  };
})(window);
