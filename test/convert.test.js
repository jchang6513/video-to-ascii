import test from 'node:test';
import assert from 'node:assert/strict';
import { Converter, CHARSETS, cleanCharset, gridSize, EDGE_CHARS } from '../js/convert.js';
import { Packer, unpack } from '../js/codec.js';
import { buildHtml } from '../js/export.js';

const make = (opt = {}) => new Converter({ cols: 20, rows: 12, edges: false, ...opt });
const image = (c, fn) => {
  const W = c.sampleWidth, H = c.sampleHeight, a = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = fn(x / W, y / H, x, y), o = (y * W + x) * 4;
    a.set(Array.isArray(v) ? [...v, 255] : [v, v, v, 255], o);
  }
  return a;
};

test('左暗右亮會由疏到密', () => {
  const c = make(), g = c.process(image(c, (x) => x * 255)).glyph.slice(0, 20);
  assert.equal(g[0], 0);
  assert.equal(g[19], CHARSETS.standard.length - 1);
  for (let i = 1; i < 20; i++) assert.ok(g[i] >= g[i - 1]);
});
test('白底時疏密相反', () => {
  const c = make({ light: true }), g = c.process(image(c, (x) => x * 255)).glyph;
  assert.ok(g[0] > g[19]);
});
test('低對比畫面會自動拉開', () => {
  const c = make(), g = c.process(image(c, (x) => 100 + x * 50)).glyph.slice(0, 20);
  assert.ok(g[19] - g[0] >= 8);
});
for (const [name, ch, fn] of [
  ['垂直', '|', (x, y, i) => i > 20],
  ['水平', '-', (x, y, i, j) => j > 18],
  ['右上斜', '/', (x, y, i, j) => i + j > 38],
  ['右下斜', '\\', (x, y, i, j) => i - j > 2],
]) {
  test(`${name}邊緣用 ${ch}`, () => {
    const c = make({ edges: true }), g = c.process(image(c, (...a) => (fn(...a) ? 255 : 0))).glyph;
    const n = Object.fromEntries([...EDGE_CHARS].map((k) => [k, 0]));
    for (const v of g) if (v >= c.levels) n[c.chars[v]]++;
    const total = Object.values(n).reduce((a, b) => a + b);
    assert.ok(n[ch] >= 6 && n[ch] / total > 0.8, JSON.stringify(n));
  });
}
test('輕微雜訊不會讓字元閃爍', () => {
  const c = make();
  const a = c.process(image(c, (x) => x * 255)).glyph;
  const b = c.process(image(c, (x, y, i, j) => x * 255 + ((i * 7 + j * 3) % 5) - 2)).glyph;
  assert.deepEqual(a, b);
});
test('顏色保留色相', () => {
  const c = make(), [r, g, b] = c.process(image(c, () => [120, 20, 20])).color;
  assert.ok(r > 180 && g < 60 && b < 60);
});
test('自訂字元只留 ASCII、去重複', () => {
  assert.equal(cleanCharset(' .愛.oO@'), ' .oO@');
  assert.equal(cleanCharset('愛'), CHARSETS.standard);
});
test('直式影片的列數正確', () => assert.deepEqual(gridSize(1080, 1920, 60), { cols: 60, rows: 64 }));
test('壓縮後可完整還原', async () => {
  const c = make({ color: true }), frames = [];
  for (let f = 0; f < 5; f++) frames.push(c.process(image(c, (x, y) => [x * 255, (y * 255 + f * 40) % 255, f * 50])));
  const p = new Packer(5, 240, c.cc * c.cr * 3);
  frames.forEach((f) => p.add(f.glyph, f.color));
  assert.deepEqual(await unpack(await p.base64(), { cols: 20, rows: 12, cc: c.cc, cr: c.cr, color: true, frames: 5 }), frames);
});
test('檔名與自訂字元不會破壞下載檔的 HTML', () => {
  const html = buildHtml({ title: '<img onerror=x>', meta: { chars: '</script>' }, base64: 'AA' });
  assert.ok(!html.includes('<img') && html.match(/<\/script>/g).length === 2);
});
