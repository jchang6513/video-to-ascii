// 把所有畫面存成「和上一格的差」，再用瀏覽器內建的 gzip 壓縮。

export class Packer {
  constructor(frames, glyphSize, colorSize) {
    this.data = new Uint8Array(frames * (glyphSize + colorSize));
    Object.assign(this, { frames, glyphSize, colorSize, n: 0 });
    this.prevG = new Uint8Array(glyphSize);
    this.prevC = new Uint8Array(colorSize);
  }

  add(glyph, color) {
    const og = this.n * this.glyphSize, oc = this.frames * this.glyphSize + this.n * this.colorSize;
    for (let i = 0; i < this.glyphSize; i++) this.data[og + i] = glyph[i] - this.prevG[i];
    for (let i = 0; i < this.colorSize; i++) this.data[oc + i] = color[i] - this.prevC[i];
    this.prevG = glyph;
    if (color) this.prevC = color;
    this.n++;
  }

  async base64() {
    const stream = new Blob([this.data]).stream().pipeThrough(new CompressionStream('gzip'));
    return toBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
  }
}

export function toBase64(bytes) {
  const parts = [];
  // 每段是 3 的倍數，接起來才不會出現多餘的 =
  for (let i = 0; i < bytes.length; i += 24576) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
  return parts.join('');
}

/** 還原成每格的 { glyph, color }，供測試驗證。 */
export async function unpack(base64, { cols, rows, cc, cr, color, frames }) {
  const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const gs = cols * rows, cs = color ? cc * cr * 3 : 0, out = [];
  for (let f = 0; f < frames; f++) {
    const p = out[f - 1];
    out.push({
      glyph: data.slice(f * gs, (f + 1) * gs).map((v, i) => v + (p ? p.glyph[i] : 0)),
      color: data.slice(frames * gs + f * cs, frames * gs + (f + 1) * cs).map((v, i) => v + (p ? p.color[i] : 0)),
    });
  }
  return out;
}
