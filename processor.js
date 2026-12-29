(function (global) {
  'use strict';

  const TONE_PRESETS = {
    warm: {
      bg: [252, 250, 247],
      3: [[236, 224, 206], [148, 122, 98], [30, 24, 20]],
      4: [[238, 228, 212], [186, 156, 128], [106, 82, 64], [26, 20, 18]],
      5: [[242, 234, 222], [198, 172, 146], [144, 114, 90], [82, 60, 46], [24, 18, 16]],
      6: [[244, 238, 228], [210, 188, 166], [170, 142, 116], [124, 96, 74], [74, 54, 42], [24, 18, 16]]
    },
    mono: {
      bg: [255, 255, 255],
      3: [[232, 232, 230], [134, 134, 132], [26, 26, 26]],
      4: [[236, 236, 234], [174, 174, 172], [100, 100, 98], [24, 24, 24]],
      5: [[240, 240, 238], [192, 192, 190], [138, 138, 136], [78, 78, 76], [22, 22, 22]],
      6: [[242, 242, 240], [204, 204, 202], [160, 160, 158], [116, 116, 114], [70, 70, 68], [22, 22, 22]]
    },
    slate: {
      bg: [248, 250, 252],
      3: [[224, 230, 236], [122, 134, 148], [24, 30, 38]],
      4: [[228, 234, 240], [164, 176, 190], [88, 102, 118], [22, 28, 36]],
      5: [[234, 238, 244], [186, 196, 208], [132, 144, 158], [72, 84, 98], [20, 26, 34]],
      6: [[238, 242, 246], [198, 206, 216], [154, 166, 180], [110, 122, 138], [64, 76, 90], [20, 26, 34]]
    },
    terracotta: {
      bg: [252, 249, 244],
      3: [[240, 226, 208], [176, 112, 82], [44, 28, 22]],
      4: [[242, 230, 214], [206, 152, 120], [138, 74, 52], [38, 24, 20]],
      5: [[244, 234, 220], [216, 174, 144], [172, 110, 80], [108, 56, 40], [34, 22, 18]],
      6: [[246, 238, 226], [224, 192, 166], [190, 136, 106], [148, 88, 64], [96, 50, 36], [32, 20, 16]]
    }
  };

  function clamp255(v) {
    return v < 0 ? 0 : (v > 255 ? 255 : Math.round(v));
  }

  function rgbToHexClean(r, g, b) {
    return ('#' +
      clamp255(r).toString(16).padStart(2, '0') +
      clamp255(g).toString(16).padStart(2, '0') +
      clamp255(b).toString(16).padStart(2, '0')).toUpperCase();
  }

  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function rgbToLab(r, g, b) {
    let sr = r / 255, sg = g / 255, sb = b / 255;
    sr = sr > 0.04045 ? Math.pow((sr + 0.055) / 1.055, 2.4) : sr / 12.92;
    sg = sg > 0.04045 ? Math.pow((sg + 0.055) / 1.055, 2.4) : sg / 12.92;
    sb = sb > 0.04045 ? Math.pow((sb + 0.055) / 1.055, 2.4) : sb / 12.92;
    const x = (sr * 0.4124 + sg * 0.3576 + sb * 0.1805) / 0.95047;
    const y = (sr * 0.2126 + sg * 0.7152 + sb * 0.0722) / 1.00000;
    const z = (sr * 0.0193 + sg * 0.1192 + sb * 0.9505) / 1.08883;
    const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
    const fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }

  function labDistSq(a, b) {
    const d0 = a[0] - b[0], d1 = a[1] - b[1], d2 = a[2] - b[2];
    return d0 * d0 + d1 * d1 + d2 * d2;
  }

  /* ---------------------------------------------------------
     Background detection, speck removal & auto-trim
  --------------------------------------------------------- */
  function analyzeBackground(rgba, w, h) {
    const total = w * h;
    const bgMask = new Uint8Array(total);
    let transparentCount = 0;
    for (let i = 0; i < total; i++) {
      if (rgba[i * 4 + 3] < 245) transparentCount++;
    }

    let bgType = 'none'; // 'alpha' | 'solid' | 'none'
    let rgb = new Uint8ClampedArray(total * 3);

    if (transparentCount / total > 0.03) {
      bgType = 'alpha';
      for (let i = 0; i < total; i++) {
        const a = rgba[i * 4 + 3];
        const af = a / 255;
        rgb[i * 3]     = Math.round(rgba[i * 4]     * af + 255 * (1 - af));
        rgb[i * 3 + 1] = Math.round(rgba[i * 4 + 1] * af + 255 * (1 - af));
        rgb[i * 3 + 2] = Math.round(rgba[i * 4 + 2] * af + 255 * (1 - af));
        if (a < 128) bgMask[i] = 1;
      }
    } else {
      for (let i = 0; i < total; i++) {
        rgb[i * 3]     = rgba[i * 4];
        rgb[i * 3 + 1] = rgba[i * 4 + 1];
        rgb[i * 3 + 2] = rgba[i * 4 + 2];
      }
      // Sample border pixels to find median border color
      const br = [], bg = [], bb = [];
      const step = Math.max(1, Math.floor((w + h) / 400));
      for (let x = 0; x < w; x += step) {
        const top = x * 3, bot = ((h - 1) * w + x) * 3;
        br.push(rgb[top], rgb[bot]);
        bg.push(rgb[top + 1], rgb[bot + 1]);
        bb.push(rgb[top + 2], rgb[bot + 2]);
      }
      for (let y = 0; y < h; y += step) {
        const l = (y * w) * 3, r = (y * w + (w - 1)) * 3;
        br.push(rgb[l], rgb[r]);
        bg.push(rgb[l + 1], rgb[r + 1]);
        bb.push(rgb[l + 2], rgb[r + 2]);
      }
      const med = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s[s.length >> 1]; };
      const mr = med(br), mg = med(bg), mb = med(bb);

      let closeBorder = 0;
      for (let i = 0; i < br.length; i++) {
        const dr = br[i] - mr, dg = bg[i] - mg, db = bb[i] - mb;
        if (dr * dr + dg * dg + db * db < 22 * 22) closeBorder++;
      }

      if (closeBorder / Math.max(1, br.length) > 0.38) {
        const tolSq = 24 * 24;
        const isClose = (idx) => {
          const dr = rgb[idx * 3] - mr;
          const dg = rgb[idx * 3 + 1] - mg;
          const db = rgb[idx * 3 + 2] - mb;
          return dr * dr + dg * dg + db * db < tolSq;
        };
        const queue = new Int32Array(total);
        let qh = 0, qt = 0;
        const tryPush = (idx) => {
          if (!bgMask[idx] && isClose(idx)) {
            bgMask[idx] = 1;
            queue[qt++] = idx;
          }
        };
        for (let x = 0; x < w; x++) {
          tryPush(x);
          tryPush((h - 1) * w + x);
        }
        for (let y = 0; y < h; y++) {
          tryPush(y * w);
          tryPush(y * w + (w - 1));
        }
        while (qh < qt) {
          const cur = queue[qh++];
          const y = (cur / w) | 0;
          const x = cur - y * w;
          if (x > 0) tryPush(cur - 1);
          if (x + 1 < w) tryPush(cur + 1);
          if (y > 0) tryPush(cur - w);
          if (y + 1 < h) tryPush(cur + w);
        }
        let bgCount = 0;
        for (let i = 0; i < total; i++) bgCount += bgMask[i];
        if (bgCount / total >= 0.05 && bgCount / total <= 0.92) {
          bgType = 'solid';
        } else {
          bgMask.fill(0);
        }
      }
    }

    // Remove tiny isolated foreground dust specks (< 0.2% area) when background exists
    let bgCount = 0;
    for (let i = 0; i < total; i++) bgCount += bgMask[i];
    if (bgType !== 'none' && bgCount < total) {
      const minKeep = Math.max(20, Math.floor(total * 0.002));
      const visited = new Int32Array(total);
      const stack = new Int32Array(total);
      const comp = [];
      for (let i = 0; i < total; i++) {
        if (bgMask[i] || visited[i]) continue;
        let sp = 0;
        stack[sp++] = i;
        visited[i] = 1;
        comp.length = 0;
        while (sp > 0) {
          const cur = stack[--sp];
          comp.push(cur);
          const y = (cur / w) | 0;
          const x = cur - y * w;
          if (x > 0 && !bgMask[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; stack[sp++] = cur - 1; }
          if (x + 1 < w && !bgMask[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; stack[sp++] = cur + 1; }
          if (y > 0 && !bgMask[cur - w] && !visited[cur - w]) { visited[cur - w] = 1; stack[sp++] = cur - w; }
          if (y + 1 < h && !bgMask[cur + w] && !visited[cur + w]) { visited[cur + w] = 1; stack[sp++] = cur + w; }
        }
        if (comp.length < minKeep) {
          for (let k = 0; k < comp.length; k++) bgMask[comp[k]] = 1;
        }
      }
      // Check we didn't accidentally clear everything
      let fgLeft = 0;
      for (let i = 0; i < total; i++) if (!bgMask[i]) fgLeft++;
      if (fgLeft === 0) {
        bgMask.fill(0);
        bgType = 'none';
      }
    }

    // Compute auto-trim bounding box
    let minX = w, minY = h, maxX = -1, maxY = -1;
    let finalBg = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (bgMask[idx]) {
          finalBg++;
        } else {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const bgFrac = finalBg / total;
    let trimBox = { x: 0, y: 0, w, h };
    if (bgType !== 'none' && maxX >= minX && maxY >= minY && bgFrac > 0.05) {
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const padX = Math.round(bw * 0.04);
      const padY = Math.round(bh * 0.04);
      const tx = Math.max(0, minX - padX);
      const ty = Math.max(0, minY - padY);
      const tx2 = Math.min(w, maxX + 1 + padX);
      const ty2 = Math.min(h, maxY + 1 + padY);
      trimBox = { x: tx, y: ty, w: tx2 - tx, h: ty2 - ty };
    }

    // Estimate whether image is flat graphic/logo vs natural photo (foreground-aware!)
    const hist = new Map();
    const sStep = Math.max(1, Math.floor(total / 8000));
    let fgSamples = 0, flatPairs = 0, totalPairs = 0, highSatCount = 0;
    for (let i = 0; i < total; i += sStep) {
      if (bgMask[i]) continue;
      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      hist.set(key, (hist.get(key) || 0) + 1);
      fgSamples++;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx > 60 && (mx - mn) / mx > 0.45) highSatCount++;
    }
    const rowStep = Math.max(1, Math.floor(h / 120));
    const colStep = Math.max(1, Math.floor(w / 120));
    for (let y = 0; y < h; y += rowStep) {
      for (let x = 0; x + 1 < w; x += colStep) {
        const i = y * w + x;
        if (bgMask[i] || bgMask[i + 1]) continue;
        const d = Math.max(
          Math.abs(rgb[i * 3] - rgb[(i + 1) * 3]),
          Math.abs(rgb[i * 3 + 1] - rgb[(i + 1) * 3 + 1]),
          Math.abs(rgb[i * 3 + 2] - rgb[(i + 1) * 3 + 2])
        );
        if (d <= 6) flatPairs++;
        totalPairs++;
      }
    }
    const topBins = Array.from(hist.values()).sort((a, b) => b - a);
    const sigBins = topBins.filter((c) => c / Math.max(1, fgSamples) >= 0.015).length;
    const top6Share = topBins.slice(0, 6).reduce((a, b) => a + b, 0) / Math.max(1, fgSamples);
    const flatRatio = flatPairs / Math.max(1, totalPairs);
    const satRatio = highSatCount / Math.max(1, fgSamples);
    const looksGraphic = fgSamples > 50 && sigBins <= 8 && top6Share >= 0.78 && (flatRatio >= 0.68 || (top6Share >= 0.85 && satRatio >= 0.25));

    return { rgb, bgMask, bgType, bgFrac, trimBox, looksGraphic };
  }

  /* ---------------------------------------------------------
     Flood-fill background wand (Experimental)
  --------------------------------------------------------- */
  function floodFillErase(rgb, mask, w, h, seedX, seedY, tol = 28) {
    const sx = Math.max(0, Math.min(w - 1, Math.round(seedX)));
    const sy = Math.max(0, Math.min(h - 1, Math.round(seedY)));
    const sIdx = sy * w + sx;
    const sr = rgb[sIdx * 3], sg = rgb[sIdx * 3 + 1], sb = rgb[sIdx * 3 + 2];
    const tolSq = tol * tol * 3;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qh = 0, qt = 0;
    const push = (idx) => {
      if (visited[idx]) return;
      visited[idx] = 1;
      const dr = rgb[idx * 3] - sr;
      const dg = rgb[idx * 3 + 1] - sg;
      const db = rgb[idx * 3 + 2] - sb;
      if (dr * dr + dg * dg + db * db <= tolSq) {
        mask[idx] = 1;
        queue[qt++] = idx;
      }
    };
    push(sIdx);
    while (qh < qt) {
      const cur = queue[qh++];
      const y = (cur / w) | 0;
      const x = cur - y * w;
      if (x > 0) push(cur - 1);
      if (x + 1 < w) push(cur + 1);
      if (y > 0) push(cur - w);
      if (y + 1 < h) push(cur + w);
    }
    return qt;
  }

  /* ---------------------------------------------------------
     Filters (separable Gaussian, Box, fast Bilateral)
  --------------------------------------------------------- */
  function gaussianKernel(sigma) {
    const r = Math.max(1, Math.ceil(sigma * 2.5));
    const k = new Float32Array(r * 2 + 1);
    let sum = 0;
    for (let i = -r; i <= r; i++) {
      const v = Math.exp(-0.5 * (i / sigma) * (i / sigma));
      k[i + r] = v;
      sum += v;
    }
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    return { k, r };
  }

  function gaussianBlurGray(src, w, h, sigma) {
    if (sigma <= 0.1) return new Float32Array(src);
    const { k, r } = gaussianKernel(sigma);
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let i = -r; i <= r; i++) {
          const xx = x + i < 0 ? 0 : (x + i >= w ? w - 1 : x + i);
          sum += src[row + xx] * k[i + r];
        }
        tmp[row + x] = sum;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let i = -r; i <= r; i++) {
          const yy = y + i < 0 ? 0 : (y + i >= h ? h - 1 : y + i);
          sum += tmp[yy * w + x] * k[i + r];
        }
        out[y * w + x] = sum;
      }
    }
    return out;
  }

  function gaussianBlurRgb(src, w, h, sigma) {
    if (sigma <= 0.1) return new Float32Array(src);
    const { k, r } = gaussianKernel(sigma);
    const tmp = new Float32Array(w * h * 3);
    const out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sr = 0, sg = 0, sb = 0;
        for (let i = -r; i <= r; i++) {
          const xx = x + i < 0 ? 0 : (x + i >= w ? w - 1 : x + i);
          const idx = (y * w + xx) * 3;
          const wt = k[i + r];
          sr += src[idx] * wt;
          sg += src[idx + 1] * wt;
          sb += src[idx + 2] * wt;
        }
        const di = (y * w + x) * 3;
        tmp[di] = sr; tmp[di + 1] = sg; tmp[di + 2] = sb;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sr = 0, sg = 0, sb = 0;
        for (let i = -r; i <= r; i++) {
          const yy = y + i < 0 ? 0 : (y + i >= h ? h - 1 : y + i);
          const idx = (yy * w + x) * 3;
          const wt = k[i + r];
          sr += tmp[idx] * wt;
          sg += tmp[idx + 1] * wt;
          sb += tmp[idx + 2] * wt;
        }
        const di = (y * w + x) * 3;
        out[di] = sr; out[di + 1] = sg; out[di + 2] = sb;
      }
    }
    return out;
  }

  function boxBlurGray(src, w, h, radius) {
    const r = Math.max(0, Math.round(radius));
    if (r === 0) return new Float32Array(src);
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    // Prefix sums for O(1) window average regardless of radius!
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const pref = new Float64Array(w + 1);
      for (let x = 0; x < w; x++) pref[x + 1] = pref[x] + src[row + x];
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r);
        const x1 = Math.min(w - 1, x + r);
        tmp[row + x] = (pref[x1 + 1] - pref[x0]) / (x1 - x0 + 1);
      }
    }
    const pref = new Float64Array(h + 1);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) pref[y + 1] = pref[y] + tmp[y * w + x];
      for (let y = 0; y < h; y++) {
        const y0 = Math.max(0, y - r);
        const y1 = Math.min(h - 1, y + r);
        out[y * w + x] = (pref[y1 + 1] - pref[y0]) / (y1 - y0 + 1);
      }
    }
    return out;
  }

  function bilateralGray(src, w, h, radius = 2, sigmaS = 1.8, sigmaR = 22) {
    const out = new Float32Array(w * h);
    const invS = 1 / (2 * sigmaS * sigmaS);
    const invR = 1 / (2 * sigmaR * sigmaR);
    const spW = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        spW.push({ dx, dy, ws: Math.exp(-(dx * dx + dy * dy) * invS) });
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = src[y * w + x];
        let sum = 0, wsum = 0;
        for (let k = 0; k < spW.length; k++) {
          const s = spW[k];
          const nx = x + s.dx, ny = y + s.dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const v = src[ny * w + nx];
          const d = v - c;
          const wt = s.ws * Math.exp(-(d * d) * invR);
          sum += v * wt;
          wsum += wt;
        }
        out[y * w + x] = sum / wsum;
      }
    }
    return out;
  }

  function bilateralRgb(src, w, h, radius = 2, sigmaS = 1.8, sigmaR = 22) {
    const out = new Float32Array(w * h * 3);
    const invS = 1 / (2 * sigmaS * sigmaS);
    const invR = 1 / (2 * sigmaR * sigmaR);
    const spW = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        spW.push({ dx, dy, ws: Math.exp(-(dx * dx + dy * dy) * invS) });
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ci = (y * w + x) * 3;
        const cr = src[ci], cg = src[ci + 1], cb = src[ci + 2];
        let sr = 0, sg = 0, sb = 0, wsum = 0;
        for (let k = 0; k < spW.length; k++) {
          const s = spW[k];
          const nx = x + s.dx, ny = y + s.dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const ni = (ny * w + nx) * 3;
          const nr = src[ni], ng = src[ni + 1], nb = src[ni + 2];
          const d2 = ((nr - cr) * (nr - cr) + (ng - cg) * (ng - cg) + (nb - cb) * (nb - cb)) / 3;
          const wt = s.ws * Math.exp(-d2 * invR);
          sr += nr * wt; sg += ng * wt; sb += nb * wt;
          wsum += wt;
        }
        out[ci] = sr / wsum; out[ci + 1] = sg / wsum; out[ci + 2] = sb / wsum;
      }
    }
    return out;
  }

  /* ---------------------------------------------------------
     Resampling helpers (crop region + mask -> working buffers)
  --------------------------------------------------------- */
  function resampleRegion(rgb, bgMask, srcW, srcH, crop, dstW, dstH) {
    const outRgb = new Float32Array(dstW * dstH * 3);
    const outBg = new Float32Array(dstW * dstH);
    const cx = crop.x, cy = crop.y, cw = crop.w, ch = crop.h;

    for (let dy = 0; dy < dstH; dy++) {
      const sy0 = cy + (dy * ch) / dstH;
      const sy1 = cy + ((dy + 1) * ch) / dstH;
      const iy0 = Math.max(0, Math.floor(sy0));
      const iy1 = Math.min(srcH - 1, Math.floor(sy1 - 1e-6));
      for (let dx = 0; dx < dstW; dx++) {
        const sx0 = cx + (dx * cw) / dstW;
        const sx1 = cx + ((dx + 1) * cw) / dstW;
        const ix0 = Math.max(0, Math.floor(sx0));
        const ix1 = Math.min(srcW - 1, Math.floor(sx1 - 1e-6));
        let sr = 0, sg = 0, sb = 0, sbg = 0, cnt = 0;
        const stepY = Math.max(1, Math.floor((iy1 - iy0 + 1) / 8));
        const stepX = Math.max(1, Math.floor((ix1 - ix0 + 1) / 8));
        for (let y = iy0; y <= iy1; y += stepY) {
          for (let x = ix0; x <= ix1; x += stepX) {
            const si = y * srcW + x;
            sr += rgb[si * 3];
            sg += rgb[si * 3 + 1];
            sb += rgb[si * 3 + 2];
            sbg += bgMask[si];
            cnt++;
          }
        }
        const di = dy * dstW + dx;
        if (cnt > 0) {
          outRgb[di * 3]     = sr / cnt;
          outRgb[di * 3 + 1] = sg / cnt;
          outRgb[di * 3 + 2] = sb / cnt;
          outBg[di] = sbg / cnt;
        }
      }
    }
    return { rgb: outRgb, bg: outBg };
  }

  function resampleAreaRgb(srcRgb, srcW, srcH, dstW, dstH) {
    const out = new Float32Array(dstW * dstH * 3);
    for (let dy = 0; dy < dstH; dy++) {
      const y0 = Math.floor((dy * srcH) / dstH);
      const y1 = Math.max(y0 + 1, Math.floor(((dy + 1) * srcH) / dstH));
      for (let dx = 0; dx < dstW; dx++) {
        const x0 = Math.floor((dx * srcW) / dstW);
        const x1 = Math.max(x0 + 1, Math.floor(((dx + 1) * srcW) / dstW));
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * srcW + x) * 3;
            sr += srcRgb[i]; sg += srcRgb[i + 1]; sb += srcRgb[i + 2]; cnt++;
          }
        }
        const di = (dy * dstW + dx) * 3;
        out[di] = sr / cnt; out[di + 1] = sg / cnt; out[di + 2] = sb / cnt;
      }
    }
    return out;
  }

  function resampleAreaGray(srcGray, srcW, srcH, dstW, dstH) {
    const out = new Float32Array(dstW * dstH);
    for (let dy = 0; dy < dstH; dy++) {
      const y0 = Math.floor((dy * srcH) / dstH);
      const y1 = Math.max(y0 + 1, Math.floor(((dy + 1) * srcH) / dstH));
      for (let dx = 0; dx < dstW; dx++) {
        const x0 = Math.floor((dx * srcW) / dstW);
        const x1 = Math.max(x0 + 1, Math.floor(((dx + 1) * srcW) / dstW));
        let sum = 0, cnt = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            sum += srcGray[y * srcW + x];
            cnt++;
          }
        }
        out[dy * dstW + dx] = sum / cnt;
      }
    }
    return out;
  }

  function percentile(arr, p) {
    if (!arr.length) return 0;
    const s = Array.from(arr).sort((a, b) => a - b);
    const idx = (p / 100) * (s.length - 1);
    const lo = Math.floor(idx), hi = Math.ceil(idx);
    if (lo === hi) return s[lo];
    return s[lo] + (s[hi] - s[lo]) * (idx - lo);
  }

  function computeOtsu(vals) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < vals.length; i++) hist[clamp255(vals[i])]++;
    const total = vals.length;
    if (!total) return 128;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, maxVar = -1, thr = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF);
      if (v > maxVar) { maxVar = v; thr = t; }
    }
    return thr;
  }

  /* ---------------------------------------------------------
     Weighted CIELAB K-Means++
  --------------------------------------------------------- */
  function quantizeLab(fgRgbList, k, weightPow = 0.42) {
    const binsMap = new Map();
    for (let i = 0; i < fgRgbList.length; i++) {
      const r = fgRgbList[i][0], g = fgRgbList[i][1], b = fgRgbList[i][2];
      const key = ((Math.round(r) >> 3) << 10) | ((Math.round(g) >> 3) << 5) | (Math.round(b) >> 3);
      const e = binsMap.get(key);
      if (e) { e.n++; e.r += r; e.g += g; e.b += b; }
      else { binsMap.set(key, { n: 1, r, g, b }); }
    }
    const bins = Array.from(binsMap.values()).map((b) => {
      const rgb = [b.r / b.n, b.g / b.n, b.b / b.n];
      return { n: b.n, rgb, lab: rgbToLab(rgb[0], rgb[1], rgb[2]) };
    }).sort((a, b) => b.n - a.n);

    if (!bins.length) return [{ rgb: [245, 243, 238], lab: rgbToLab(245, 243, 238) }];
    const targetK = Math.min(k, bins.length);
    const centers = [{ rgb: bins[0].rgb.slice(), lab: bins[0].lab.slice() }];

    while (centers.length < targetK) {
      let bestScore = -1, bestBin = bins[0];
      for (let i = 0; i < bins.length; i++) {
        let minD = Infinity;
        for (let j = 0; j < centers.length; j++) {
          const d = labDistSq(bins[i].lab, centers[j].lab);
          if (d < minD) minD = d;
        }
        const score = Math.pow(bins[i].n, weightPow) * minD;
        if (score > bestScore) { bestScore = score; bestBin = bins[i]; }
      }
      centers.push({ rgb: bestBin.rgb.slice(), lab: bestBin.lab.slice() });
    }

    for (let iter = 0; iter < 12; iter++) {
      const sums = centers.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < bins.length; i++) {
        let best = 0, bestD = Infinity;
        for (let j = 0; j < centers.length; j++) {
          const d = labDistSq(bins[i].lab, centers[j].lab);
          if (d < bestD) { bestD = d; best = j; }
        }
        const w = bins[i].n;
        sums[best][0] += bins[i].rgb[0] * w;
        sums[best][1] += bins[i].rgb[1] * w;
        sums[best][2] += bins[i].rgb[2] * w;
        sums[best][3] += w;
      }
      for (let j = 0; j < centers.length; j++) {
        if (sums[j][3] > 0) {
          const rgb = [
            sums[j][0] / sums[j][3],
            sums[j][1] / sums[j][3],
            sums[j][2] / sums[j][3]
          ];
          centers[j] = { rgb, lab: rgbToLab(rgb[0], rgb[1], rgb[2]) };
        }
      }
    }
    return centers.map((c) => ({
      rgb: [clamp255(c.rgb[0]), clamp255(c.rgb[1]), clamp255(c.rgb[2])],
      lab: c.lab
    }));
  }

  function nearestLab(r, g, b, centers) {
    const lab = rgbToLab(r, g, b);
    let best = 0, bestD = Infinity;
    for (let i = 0; i < centers.length; i++) {
      const d = labDistSq(lab, centers[i].lab);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function despeckle(grid, rows, cols) {
    const out = grid.map((r) => r.slice());
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cur = grid[r][c];
        let same = 0, best = cur, bestN = 0;
        const freq = new Map();
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
              const v = grid[nr][nc];
              if (v === cur) { same++; break; }
              const cnt = (freq.get(v) || 0) + 1;
              freq.set(v, cnt);
              if (cnt > bestN) { bestN = cnt; best = v; }
            }
          }
          if (same > 0) break;
        }
        if (same === 0) out[r][c] = best;
      }
    }
    return out;
  }

  /* ---------------------------------------------------------
     Mode 1: Tonal Portrait (Recommended for faces & pets)
  --------------------------------------------------------- */
  function processTonal(src, crop, cols, rows, opts) {
    const ww = Math.min(360, cols * 3);
    const hh = Math.min(480, rows * 3);
    const ws = resampleRegion(src.rgb, src.bgMask, src.w, src.h, crop, ww, hh);
    const lum = new Float32Array(ww * hh);
    for (let i = 0; i < ww * hh; i++) {
      lum[i] = 0.299 * ws.rgb[i * 3] + 0.587 * ws.rgb[i * 3 + 1] + 0.114 * ws.rgb[i * 3 + 2];
    }
    const lumB = bilateralGray(lum, ww, hh, 2, 1.8, 22);
    const blur = gaussianBlurGray(lum, ww, hh, 1.3);
    const boost = (opts.detailBoost ?? 60) / 100;
    const lumE = new Float32Array(ww * hh);
    for (let i = 0; i < ww * hh; i++) {
      const v = lumB[i] + boost * (lum[i] - blur[i]);
      lumE[i] = v < 0 ? 0 : (v > 255 ? 255 : v);
    }

    const cells = resampleAreaGray(lumE, ww, hh, cols, rows);
    const cBg = resampleAreaGray(ws.bg, ww, hh, cols, rows);

    let bgCount = 0;
    for (let i = 0; i < cBg.length; i++) if (cBg[i] > 0.5) bgCount++;
    const hasBg = opts.separateBg && (bgCount / cBg.length > 0.04);

    const fgVals = [];
    for (let i = 0; i < cells.length; i++) {
      if (!hasBg || cBg[i] <= 0.5) fgVals.push(cells[i]);
    }
    const p2 = percentile(fgVals, 2);
    const p98 = percentile(fgVals, 98);
    const stretch = p98 > p2 + 12;

    const fgS = fgVals.map((v) => stretch ? Math.max(0, Math.min(255, (v - p2) * 255 / (p98 - p2))) : v);
    const kFg = Math.max(3, Math.min(6, opts.tonalCount || 4));
    let centers = [];
    for (let j = 0; j < kFg; j++) {
      centers.push(percentile(fgS, 8 + (84 * j) / (kFg - 1)));
    }
    for (let iter = 0; iter < 18; iter++) {
      const sums = new Float64Array(kFg);
      const cnts = new Uint32Array(kFg);
      for (let i = 0; i < fgS.length; i++) {
        let best = 0, bestD = Infinity;
        for (let j = 0; j < kFg; j++) {
          const d = Math.abs(fgS[i] - centers[j]);
          if (d < bestD) { bestD = d; best = j; }
        }
        sums[best] += fgS[i];
        cnts[best]++;
      }
      let moved = 0;
      for (let j = 0; j < kFg; j++) {
        if (cnts[j] > 0) {
          const nv = sums[j] / cnts[j];
          moved = Math.max(moved, Math.abs(nv - centers[j]));
          centers[j] = nv;
        }
      }
      if (moved < 0.3) break;
    }
    centers.sort((a, b) => b - a); // descending: 0 = lightest, kFg-1 = darkest

    const preset = TONE_PRESETS[opts.tonePreset] || TONE_PRESETS.warm;
    const shades = preset[kFg] || preset[4];

    const grid = [];
    for (let r = 0; r < rows; r++) {
      const row = new Array(cols);
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (hasBg && cBg[idx] > 0.5) {
          row[c] = 0;
          continue;
        }
        const v = stretch ? Math.max(0, Math.min(255, (cells[idx] - p2) * 255 / (p98 - p2))) : cells[idx];
        let best = 0, bestD = Infinity;
        for (let j = 0; j < kFg; j++) {
          const d = Math.abs(v - centers[j]);
          if (d < bestD) { bestD = d; best = j; }
        }
        row[c] = hasBg ? best + 1 : best;
      }
      grid.push(row);
    }

    const rawPalette = hasBg ? [{ rgb: preset.bg.slice(), isBg: true }] : [];
    for (let j = 0; j < kFg; j++) rawPalette.push({ rgb: shades[j].slice(), isBg: false });
    return { grid, rawPalette };
  }

  /* ---------------------------------------------------------
     Mode 2: Color Photo (Portrait-aware CIELAB)
  --------------------------------------------------------- */
  function processColor(src, crop, cols, rows, opts) {
    const ww = Math.min(360, cols * 3);
    const hh = Math.min(480, rows * 3);
    const ws = resampleRegion(src.rgb, src.bgMask, src.w, src.h, crop, ww, hh);
    const smB = bilateralRgb(ws.rgb, ww, hh, 2, 1.8, 22);
    const blur = gaussianBlurRgb(smB, ww, hh, 1.3);
    const boost = (opts.photoDetailBoost ?? 50) / 100;
    const smE = new Float32Array(ww * hh * 3);
    for (let i = 0; i < smE.length; i++) {
      const v = smB[i] + boost * (ws.rgb[i] - blur[i]);
      smE[i] = v < 0 ? 0 : (v > 255 ? 255 : v);
    }

    const cells = resampleAreaRgb(smE, ww, hh, cols, rows);
    const cBg = resampleAreaGray(ws.bg, ww, hh, cols, rows);

    let bgCount = 0;
    for (let i = 0; i < cBg.length; i++) if (cBg[i] > 0.5) bgCount++;
    const hasBg = opts.colorSepBg && (bgCount / cBg.length > 0.04);

    const fgList = [];
    for (let i = 0; i < cols * rows; i++) {
      if (!hasBg || cBg[i] <= 0.5) {
        fgList.push([cells[i * 3], cells[i * 3 + 1], cells[i * 3 + 2]]);
      }
    }

    const totalColors = Math.max(2, Math.min(16, opts.numColors || 6));
    const kFg = Math.max(1, totalColors - (hasBg ? 1 : 0));
    const centers = quantizeLab(fgList, kFg, 0.42);

    const grid = [];
    if (opts.dither) {
      const buf = new Float32Array(cells);
      for (let r = 0; r < rows; r++) {
        const row = new Array(cols);
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          if (hasBg && cBg[i] > 0.5) { row[c] = 0; continue; }
          const pi = i * 3;
          const or = buf[pi], og = buf[pi + 1], ob = buf[pi + 2];
          const best = nearestLab(or, og, ob, centers);
          row[c] = hasBg ? best + 1 : best;
          const nr = centers[best].rgb[0], ng = centers[best].rgb[1], nb = centers[best].rgb[2];
          const er = or - nr, eg = og - ng, eb = ob - nb;
          const spread = (rr, cc, w) => {
            if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) {
              const ni = rr * cols + cc;
              if (hasBg && cBg[ni] > 0.5) return;
              buf[ni * 3]     = Math.max(0, Math.min(255, buf[ni * 3] + er * w));
              buf[ni * 3 + 1] = Math.max(0, Math.min(255, buf[ni * 3 + 1] + eg * w));
              buf[ni * 3 + 2] = Math.max(0, Math.min(255, buf[ni * 3 + 2] + eb * w));
            }
          };
          spread(r, c + 1, 7 / 16);
          spread(r + 1, c - 1, 3 / 16);
          spread(r + 1, c, 5 / 16);
          spread(r + 1, c + 1, 1 / 16);
        }
        grid.push(row);
      }
    } else {
      for (let r = 0; r < rows; r++) {
        const row = new Array(cols);
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          if (hasBg && cBg[i] > 0.5) { row[c] = 0; continue; }
          const pi = i * 3;
          const best = nearestLab(cells[pi], cells[pi + 1], cells[pi + 2], centers);
          row[c] = hasBg ? best + 1 : best;
        }
        grid.push(row);
      }
    }

    const rawPalette = hasBg ? [{ rgb: [255, 255, 255], isBg: true }] : [];
    centers.forEach((ct) => rawPalette.push({ rgb: ct.rgb.slice(), isBg: false }));
    return { grid, rawPalette };
  }

  /* ---------------------------------------------------------
     Mode 3: Graphic / Logo (Crisp outline preservation)
  --------------------------------------------------------- */
  function processGraphic(src, crop, cols, rows, opts) {
    const ww = Math.min(Math.max(cols * 4, 160), 640);
    const hh = Math.min(Math.max(rows * 4, 160), 640);
    const ws = resampleRegion(src.rgb, src.bgMask, src.w, src.h, crop, ww, hh);
    const cBg = resampleAreaGray(ws.bg, ww, hh, cols, rows);

    const cells = new Float32Array(cols * rows * 3);
    const outlineFrac = (opts.outlineWeight ?? 36) / 100;

    for (let r = 0; r < rows; r++) {
      const y0 = Math.floor((r * hh) / rows);
      const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * hh) / rows));
      for (let c = 0; c < cols; c++) {
        const x0 = Math.floor((c * ww) / cols);
        const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * ww) / cols));
        let darkN = 0, drSum = 0, dgSum = 0, dbSum = 0, tot = 0;
        const bins = new Map();
        let bestKey = 0, bestCnt = -1;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * ww + x) * 3;
            const pr = ws.rgb[i], pg = ws.rgb[i + 1], pb = ws.rgb[i + 2];
            const lum = 0.299 * pr + 0.587 * pg + 0.114 * pb;
            tot++;
            if (lum < 70) { darkN++; drSum += pr; dgSum += pg; dbSum += pb; }
            const key = (((Math.round(pr) >> 4) << 8) | ((Math.round(pg) >> 4) << 4) | (Math.round(pb) >> 4));
            const e = bins.get(key);
            if (e) { e.n++; e.r += pr; e.g += pg; e.b += pb; if (e.n > bestCnt) { bestCnt = e.n; bestKey = key; } }
            else { bins.set(key, { n: 1, r: pr, g: pg, b: pb }); if (1 > bestCnt) { bestCnt = 1; bestKey = key; } }
          }
        }
        const di = (r * cols + c) * 3;
        if (darkN / tot >= outlineFrac) {
          cells[di] = drSum / darkN;
          cells[di + 1] = dgSum / darkN;
          cells[di + 2] = dbSum / darkN;
        } else {
          const b = bins.get(bestKey);
          cells[di] = b.r / b.n;
          cells[di + 1] = b.g / b.n;
          cells[di + 2] = b.b / b.n;
        }
      }
    }

    const hasAlphaBg = src.bgType === 'alpha' && (() => {
      let bgCount = 0;
      for (let i = 0; i < cBg.length; i++) if (cBg[i] > 0.5) bgCount++;
      return bgCount / cBg.length > 0.04;
    })();

    const fgList = [];
    for (let i = 0; i < cols * rows; i++) {
      if (!hasAlphaBg || cBg[i] <= 0.5) fgList.push([cells[i * 3], cells[i * 3 + 1], cells[i * 3 + 2]]);
    }
    const totalColors = Math.max(2, Math.min(12, opts.graphicColors || 4));
    const kFg = Math.max(1, totalColors - (hasAlphaBg ? 1 : 0));
    const centers = quantizeLab(fgList, kFg, 0.52);

    const grid = [];
    for (let r = 0; r < rows; r++) {
      const row = new Array(cols);
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (hasAlphaBg && cBg[i] > 0.5) { row[c] = 0; continue; }
        const pi = i * 3;
        const best = nearestLab(cells[pi], cells[pi + 1], cells[pi + 2], centers);
        row[c] = hasAlphaBg ? best + 1 : best;
      }
      grid.push(row);
    }
    const rawPalette = hasAlphaBg ? [{ rgb: [255, 255, 255], isBg: true }] : [];
    centers.forEach((ct) => rawPalette.push({ rgb: ct.rgb.slice(), isBg: false }));
    return { grid, rawPalette };
  }

  /* ---------------------------------------------------------
     Mode 4: 2-Color Portrait Stencil (EXPERIMENTAL)
  --------------------------------------------------------- */
  function processStencil(src, crop, cols, rows, opts) {
    const ww = cols * 2, hh = rows * 2;
    const ws = resampleRegion(src.rgb, src.bgMask, src.w, src.h, crop, ww, hh);
    const lum = new Float32Array(ww * hh);
    for (let i = 0; i < ww * hh; i++) {
      lum[i] = 0.299 * ws.rgb[i * 3] + 0.587 * ws.rgb[i * 3 + 1] + 0.114 * ws.rgb[i * 3 + 2];
    }
    const lumS = bilateralGray(lum, ww, hh, 2, 1.8, 20);

    const fgVals = [];
    for (let i = 0; i < ww * hh; i++) if (ws.bg[i] <= 0.5) fgVals.push(lumS[i]);
    const p3 = fgVals.length > 20 ? percentile(fgVals, 3) : 0;
    const p97 = fgVals.length > 20 ? percentile(fgVals, 97) : 255;
    const stretch = p97 > p3 + 15;
    const lumN = new Float32Array(ww * hh);
    const fgN = [];
    for (let i = 0; i < ww * hh; i++) {
      const v = stretch ? Math.max(0, Math.min(255, (lumS[i] - p3) * 255 / (p97 - p3))) : lumS[i];
      lumN[i] = v;
      if (ws.bg[i] <= 0.5) fgN.push(v);
    }
    const globalThr = computeOtsu(fgN.length ? fgN : lumN);

    const winR = Math.max(5, Math.floor(Math.min(ww, hh) * 0.08));
    const mean = boxBlurGray(lumN, ww, hh, winR);
    const sq = new Float32Array(ww * hh);
    for (let i = 0; i < sq.length; i++) sq[i] = lumN[i] * lumN[i];
    const mean2 = boxBlurGray(sq, ww, hh, winR);

    const g1 = gaussianBlurGray(lumN, ww, hh, 0.7);
    const g2 = gaussianBlurGray(lumN, ww, hh, 2.2);

    const adaptMix = (opts.stencilAdaptive ?? 65) / 100;
    const bias = opts.stencilBias ?? 0;
    const edgeStr = (opts.stencilEdge ?? 40) / 100;
    const dogCut = edgeStr > 0 ? -(14 - edgeStr * 10) : -999;

    const dark2x = new Float32Array(ww * hh);
    for (let i = 0; i < ww * hh; i++) {
      if (ws.bg[i] > 0.5) { dark2x[i] = 0; continue; }
      const variance = Math.max(0, mean2[i] - mean[i] * mean[i]);
      const std = Math.sqrt(variance);
      const localThr = mean[i] * (1 + 0.22 * (std / 128 - 1));
      const thr = (1 - adaptMix) * globalThr + adaptMix * localThr + bias;
      const isDark = (lumN[i] < thr) || (g1[i] - g2[i] < dogCut);
      dark2x[i] = isDark ? 1 : 0;
    }

    const inv = !!opts.invert;
    const grid = [];
    for (let r = 0; r < rows; r++) {
      const row = new Array(cols);
      for (let c = 0; c < cols; c++) {
        const y0 = r * 2, x0 = c * 2;
        const avg = (
          dark2x[y0 * ww + x0] +
          dark2x[y0 * ww + x0 + 1] +
          dark2x[(y0 + 1) * ww + x0] +
          dark2x[(y0 + 1) * ww + x0 + 1]
        ) / 4;
        const isDark = avg >= 0.50;
        row[c] = (inv ? !isDark : isDark) ? 1 : 0;
      }
      grid.push(row);
    }

    return {
      grid,
      rawPalette: [
        { rgb: [246, 242, 234], isBg: true },
        { rgb: [26, 22, 18], isBg: false }
      ]
    };
  }

  /* ---------------------------------------------------------
     Main entry point
  --------------------------------------------------------- */
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function generatePattern(source, opts) {
    const cols = opts.width;
    const crop = opts.crop;
    const aspect = opts.stitchAspect || 1.0;
    const rows = opts.lockAspect
      ? Math.max(12, Math.min(180, Math.round((crop.h / crop.w) * cols / aspect)))
      : Math.max(12, Math.min(180, opts.height));

    let res;
    if (opts.mode === 'tonal') res = processTonal(source, crop, cols, rows, opts);
    else if (opts.mode === 'color') res = processColor(source, crop, cols, rows, opts);
    else if (opts.mode === 'graphic') res = processGraphic(source, crop, cols, rows, opts);
    else res = processStencil(source, crop, cols, rows, opts);

    let grid = res.grid;
    if (opts.despeckle) {
      grid = despeckle(grid, rows, cols);
    }

    // Count & drop unused colors
    const counts = new Array(res.rawPalette.length).fill(0);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) counts[grid[r][c]]++;
    }
    const kept = [];
    const remap = new Array(res.rawPalette.length).fill(0);
    // Keep bg first if present, then sort rest by stitch count desc
    const order = res.rawPalette.map((p, i) => ({ p, i, count: counts[i] }))
      .filter((x) => x.count > 0)
      .sort((a, b) => {
        if (a.p.isBg !== b.p.isBg) return a.p.isBg ? -1 : 1;
        return b.count - a.count;
      });
    order.forEach((item, ni) => {
      remap[item.i] = ni;
      const [r, g, b] = item.p.rgb;
      kept.push({
        r: clamp255(r), g: clamp255(g), b: clamp255(b),
        hex: rgbToHexClean(r, g, b),
        letter: LETTERS[ni] || String(ni + 1),
        count: item.count,
        isBg: !!item.p.isBg
      });
    });
    const finalGrid = grid.map((row) => row.map((v) => remap[v] || 0));

    return { width: cols, height: rows, grid: finalGrid, palette: kept };
  }

  /* ---------------------------------------------------------
     Built-in crisp SVG-drawn test samples
  --------------------------------------------------------- */
  function createSampleCanvas(kind) {
    const size = 280;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');

    if (kind === 'crest') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);
      // Clean geometric shield crest
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(46, 22);
      ctx.lineTo(234, 22);
      ctx.lineTo(248, 52);
      ctx.quadraticCurveTo(212, 108, 236, 178);
      ctx.quadraticCurveTo(222, 232, 140, 260);
      ctx.quadraticCurveTo(58, 232, 44, 178);
      ctx.quadraticCurveTo(68, 108, 32, 52);
      ctx.closePath();
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.clip();

      ctx.fillStyle = '#0F7A3A';
      ctx.beginPath();
      ctx.moveTo(0, 60); ctx.lineTo(185, 280); ctx.lineTo(0, 280); ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#C91D26';
      ctx.beginPath();
      ctx.moveTo(64, 0); ctx.lineTo(106, 0); ctx.lineTo(256, 260); ctx.lineTo(214, 260); ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(188, 92, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#141414';
      ctx.font = 'bold 46px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('W', 188, 95);
      ctx.restore();

      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(46, 22);
      ctx.lineTo(234, 22);
      ctx.lineTo(248, 52);
      ctx.quadraticCurveTo(212, 108, 236, 178);
      ctx.quadraticCurveTo(222, 232, 140, 260);
      ctx.quadraticCurveTo(58, 232, 44, 178);
      ctx.quadraticCurveTo(68, 108, 32, 52);
      ctx.closePath();
      ctx.stroke();
    } else if (kind === 'botanical') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#234632';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(140, 250);
      ctx.quadraticCurveTo(136, 150, 144, 42);
      ctx.stroke();

      const leafPairs = [
        [140, 206, -1, 56, 24, -0.45],
        [140, 206,  1, 56, 24,  0.45],
        [140, 158, -1, 66, 26, -0.38],
        [140, 158,  1, 66, 26,  0.38],
        [141, 108, -1, 54, 22, -0.34],
        [141, 108,  1, 54, 22,  0.34]
      ];
      leafPairs.forEach(([x, y, dir, rx, ry, ang], i) => {
        ctx.save();
        ctx.translate(x + dir * (rx * 0.72), y - 16);
        ctx.rotate(ang);
        ctx.fillStyle = i % 2 === 0 ? '#2E6647' : '#4E8A65';
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.78, ry * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      ctx.fillStyle = '#2E6647';
      ctx.beginPath();
      ctx.ellipse(144, 52, 22, 34, 0.04, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Shaded cat portrait with transparent/white background for tonal portrait demo
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);
      // Ears
      ctx.fillStyle = '#6B5646';
      ctx.beginPath();
      ctx.moveTo(64, 130); ctx.lineTo(72, 36); ctx.lineTo(128, 92); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(216, 130); ctx.lineTo(208, 36); ctx.lineTo(152, 92); ctx.closePath(); ctx.fill();
      // Inner ears
      ctx.fillStyle = '#D9B8A6';
      ctx.beginPath();
      ctx.moveTo(78, 114); ctx.lineTo(82, 58); ctx.lineTo(116, 94); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(202, 114); ctx.lineTo(198, 58); ctx.lineTo(164, 94); ctx.closePath(); ctx.fill();
      // Head shading
      const hg = ctx.createRadialGradient(140, 146, 16, 140, 152, 98);
      hg.addColorStop(0, '#E8DACB');
      hg.addColorStop(0.65, '#B29276');
      hg.addColorStop(1, '#5B4638');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.ellipse(140, 158, 86, 80, 0, 0, Math.PI * 2);
      ctx.fill();
      // Forehead stripes
      ctx.fillStyle = '#3B2C22';
      [-26, 0, 26].forEach((dx) => {
        ctx.beginPath();
        ctx.ellipse(140 + dx, 102, 6, 18, dx * 0.008, 0, Math.PI * 2);
        ctx.fill();
      });
      // Cheeks / muzzle
      ctx.fillStyle = '#F2EAE0';
      ctx.beginPath();
      ctx.ellipse(140, 186, 38, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      // Eyes
      [104, 176].forEach((ex) => {
        ctx.fillStyle = '#2B211B';
        ctx.beginPath();
        ctx.ellipse(ex, 146, 16, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#C9B37A';
        ctx.beginPath();
        ctx.arc(ex, 146, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#14100E';
        ctx.beginPath();
        ctx.ellipse(ex, 146, 5, 9.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - 4, 141, 3.2, 0, Math.PI * 2);
        ctx.fill();
      });
      // Nose
      ctx.fillStyle = '#3A2824';
      ctx.beginPath();
      ctx.moveTo(126, 173); ctx.lineTo(154, 173); ctx.lineTo(140, 188); ctx.closePath(); ctx.fill();
      // Mouth
      ctx.strokeStyle = '#2A1E19';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(140, 187); ctx.lineTo(140, 198);
      ctx.moveTo(122, 200); ctx.quadraticCurveTo(132, 208, 140, 197);
      ctx.quadraticCurveTo(148, 208, 158, 200);
      ctx.stroke();
    }
    return c;
  }

  global.PatternProcessor = {
    TONE_PRESETS,
    clamp255,
    hexToRgb,
    rgbToHex: rgbToHexClean,
    rgbToLab,
    labDistSq,
    analyzeBackground,
    floodFillErase,
    generatePattern,
    createSampleCanvas
  };
})(window);
