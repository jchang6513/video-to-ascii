// 影像 → 字元。純運算，不碰 DOM，可在 Node 測試。

export const ASPECT = 5 / 3;       // 一格字元的高寬比（等寬字型的字寬約 0.6em）
export const SUB_X = 2, SUB_Y = 3; // 每格取 2×3 個取樣點，接近正方形，邊緣方向才準
export const EDGE_CHARS = '|/-\\';
export const CHARSETS = {
  standard: ' .:-=+*#%@',
  detailed: " .'`^,:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  simple: ' .oO@',
  digits: ' 1732459608',
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** 自訂字元：只留可列印的 ASCII，去掉重複；不足兩個就用標準組。 */
export function cleanCharset(text) {
  const s = [...new Set(text.replace(/[^\x20-\x7e]/g, ''))].join('');
  return s.length >= 2 ? s : CHARSETS.standard;
}

export function gridSize(width, height, cols) {
  return { cols, rows: Math.max(1, Math.round((cols * height) / width / ASPECT)) };
}

export class Converter {
  constructor({ cols, rows, charset = CHARSETS.standard, contrast = 1, brightness = 0, edges = true, light = false, color = true }) {
    Object.assign(this, { cols, rows, contrast, brightness, edges, light, color });
    this.levels = charset.length;
    this.chars = charset + (edges ? EDGE_CHARS : '');
    this.cc = Math.ceil(cols / 2); // 顏色用一半解析度，肉眼幾乎看不出差別
    this.cr = Math.ceil(rows / 2);
    this.prev = null;
    this.prevColor = null;
    this.lo = this.hi = null;
  }

  get sampleWidth() { return this.cols * SUB_X; }
  get sampleHeight() { return this.rows * SUB_Y; }

  /** rgba：sampleWidth × sampleHeight 的像素。回傳 { glyph, color }。 */
  process(rgba) {
    const { cols, rows } = this, W = this.sampleWidth, H = this.sampleHeight;
    const lum = new Float32Array(W * H);
    const hist = new Uint32Array(256);
    for (let i = 0; i < lum.length; i++) {
      const v = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
      lum[i] = v;
      hist[v | 0]++;
    }
    this.#autoLevels(hist, lum.length);
    const span = Math.max(40, this.hi - this.lo);
    const mid = (this.lo + this.hi) / 2;

    const glyph = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let sum = 0, xx = 0, yy = 0, xy = 0;
        for (let sy = 0; sy < SUB_Y; sy++) {
          for (let sx = 0; sx < SUB_X; sx++) {
            const x = c * SUB_X + sx, y = r * SUB_Y + sy, i = y * W + x;
            sum += lum[i];
            if (!this.edges) continue;
            const l = x ? -1 : 0, R = x < W - 1 ? 1 : 0, u = y ? -W : 0, d = y < H - 1 ? W : 0;
            const gx = lum[i + u + R] + 2 * lum[i + R] + lum[i + d + R] - lum[i + u + l] - 2 * lum[i + l] - lum[i + d + l];
            const gy = lum[i + d + l] + 2 * lum[i + d] + lum[i + d + R] - lum[i + u + l] - 2 * lum[i + u] - lum[i + u + R];
            xx += gx * gx; yy += gy * gy; xy += gx * gy;
          }
        }
        const n = SUB_X * SUB_Y, i = r * cols + c, was = this.prev ? this.prev[i] : -1;
        let v = (sum / n - mid) / span;
        v = clamp(v * this.contrast + 0.5 + this.brightness, 0, 1);
        if (this.light) v = 1 - v;

        if (this.edges) {
          const k = this.#edge(xx, yy, xy, n, span, was >= this.levels);
          if (k >= 0) { glyph[i] = this.levels + k; continue; }
        }
        // 變化不到一階就沿用上一格，減少閃爍，也讓檔案變小
        const x = v * (this.levels - 1);
        glyph[i] = was >= 0 && was < this.levels && Math.abs(x - was) < 0.65 ? was : Math.round(x);
      }
    }
    this.prev = glyph;
    return { glyph, color: this.color ? this.#colors(rgba) : null };
  }

  // 取最暗 2% 與最亮 2% 當作黑白兩端；跟著畫面緩慢變動，切換場景時立刻跟上
  #autoLevels(hist, total) {
    const find = (from, step) => {
      let n = 0, i = from;
      for (; i >= 0 && i < 256; i += step) { n += hist[i]; if (n > total * 0.02) break; }
      return i;
    };
    const lo = find(0, 1), hi = find(255, -1);
    const follow = (old, now) => (old === null || Math.abs(now - old) > 60 ? now : old + (now - old) * 0.15);
    this.lo = follow(this.lo, lo);
    this.hi = follow(this.hi, hi);
  }

  /** 夠明顯且方向一致的邊緣，回傳 EDGE_CHARS 的索引；否則 -1。 */
  #edge(xx, yy, xy, n, span, was) {
    const strength = Math.sqrt((xx + yy) / n) / (4 * span);
    if (strength < (was ? 0.3 : 0.4) / Math.max(0.6, this.contrast)) return -1;
    const coherence = Math.hypot(xx - yy, 2 * xy) / (xx + yy + 1e-6);
    if (coherence < 0.6) return -1;
    const a = 0.5 * Math.atan2(2 * xy, xx - yy); // 亮度變化的方向，邊緣與它垂直
    return ((Math.round(a / (Math.PI / 4)) % 4) + 4) % 4;
  }

  #colors(rgba) {
    const { cc, cr } = this, W = this.sampleWidth, H = this.sampleHeight;
    const out = new Uint8Array(cc * cr * 3), old = this.prevColor;
    for (let r = 0; r < cr; r++) {
      for (let c = 0; c < cc; c++) {
        let R = 0, G = 0, B = 0, n = 0;
        for (let y = r * 2 * SUB_Y; y < Math.min(H, (r + 1) * 2 * SUB_Y); y++) {
          for (let x = c * 2 * SUB_X; x < Math.min(W, (c + 1) * 2 * SUB_X); x++) {
            const i = (y * W + x) * 4;
            R += rgba[i]; G += rgba[i + 1]; B += rgba[i + 2]; n++;
          }
        }
        R /= n; G /= n; B /= n;
        if (this.light) {
          // 白底：統一成中等亮度並加強彩度，暗部才不會全變黑字，亮部也看得見
          const avg = (R + G + B) / 3;
          R = Math.max(0, avg + (R - avg) * 1.5); G = Math.max(0, avg + (G - avg) * 1.5); B = Math.max(0, avg + (B - avg) * 1.5);
          const k = (165 / Math.max(R, G, B, 24)) ** 0.85; R *= k; G *= k; B *= k;
        } else {
          // 深底：明暗已由字元疏密表現，顏色本身提亮
          const k = (255 / Math.max(R, G, B, 24)) ** 0.75; R *= k; G *= k; B *= k;
        }
        const o = (r * cc + c) * 3, rgb = [R, G, B];
        const same = old && rgb.every((v, j) => Math.abs(v - old[o + j]) < 14);
        for (let j = 0; j < 3; j++) out[o + j] = same ? old[o + j] : Math.min(255, rgb[j]) & 0xf8;
      }
    }
    this.prevColor = out;
    return out;
  }
}
