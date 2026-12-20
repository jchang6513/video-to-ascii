import { Converter, CHARSETS, cleanCharset, gridSize, ASPECT } from './convert.js';
import { createScreen } from './player.js';
import { Packer } from './codec.js';
import { buildHtml } from './export.js';
import { DemoSource, VideoSource } from './source.js';

const $ = (id) => document.getElementById(id);
const MAX_SECONDS = 30;
const form = $('settings');
const sampler = document.createElement('canvas');
const pen = sampler.getContext('2d', { willReadFrequently: true });

let source = new DemoSource();
let live = null;      // 即時預覽用的 { conv, screen }
let job = null;       // 轉換中的工作，可取消
let result = null;    // 轉換完成的 { url, size }
let opening = 0;

// ── 設定 ──

function settings() {
  const f = new FormData(form);
  const set = f.get('charset');
  return {
    ...gridSize(source.width, source.height, Number(f.get('cols'))),
    charset: set === 'custom' ? cleanCharset(f.get('custom')) : CHARSETS[set],
    contrast: Number(f.get('contrast')),
    brightness: Number(f.get('brightness')),
    edges: f.has('edges'),
    light: f.get('bg') === 'light',
    color: f.get('color') === 'full',
    ink: f.get('color') === 'tint' ? f.get('ink') : f.get('bg') === 'light' ? '#000000' : '#ffffff',
    fps: Number(f.get('fps')),
  };
}

const range = () => {
  const start = Number($('start').value);
  return { start, length: Math.min(Number($('length').value), source.duration - start) };
};

const secs = (s) => `${s.toFixed(1)} 秒`;
function labels() {
  const s = settings(), r = range();
  $('v-cols').textContent = `${s.cols} × ${s.rows} 字`;
  $('v-contrast').textContent = `${Math.round(s.contrast * 100)}%`;
  $('v-brightness').textContent = `${s.brightness > 0 ? '+' : ''}${Math.round(s.brightness * 100)}`;
  $('v-start').textContent = secs(r.start);
  $('v-length').textContent = secs(r.length);
  $('f-ink').hidden = form.elements.color.value !== 'tint';
  $('f-custom').hidden = $('charset').value !== 'custom';
}

function setupClip() {
  const d = source.duration;
  $('start').max = Math.max(0, d - 0.5).toFixed(1);
  $('start').value = 0;
  $('length').max = Math.min(MAX_SECONDS, d).toFixed(1);
  $('length').value = Math.min(10, d).toFixed(1);
}

// ── 即時預覽 ──

const metaOf = (conv, s) => ({
  cols: s.cols, rows: s.rows, chars: conv.chars, cc: conv.cc, cr: conv.cr,
  aspect: ASPECT, ink: s.ink, light: s.light, color: s.color, fps: s.fps,
});

function rebuild() {
  dropResult();
  live?.screen.destroy();
  const s = settings(), conv = new Converter(s);
  $('stage').dataset.light = s.light;
  live = { conv, fps: s.fps, screen: createScreen($('screen'), metaOf(conv, s)) };
  const r = range();
  source.setRange(r.start, r.start + r.length);
  labels();
}

function grab(conv) {
  const w = conv.sampleWidth, h = conv.sampleHeight;
  if (sampler.width !== w || sampler.height !== h) { sampler.width = w; sampler.height = h; }
  pen.imageSmoothingQuality = 'high';
  source.draw(pen, w, h);
  return conv.process(pen.getImageData(0, 0, w, h).data);
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (job || result || !live || !source.ready || now - last < 1000 / live.fps - 2) return;
  last = now;
  const f = grab(live.conv);
  live.screen.draw(f.glyph, f.color);
}

// ── 選影片 ──

async function open(file) {
  if (!file || job) return;
  const id = ++opening;
  say('讀取影片中…');
  try {
    const old = source;
    if (!old.demo) old.close();
    const next = await VideoSource.open($('video'), file);
    if (id !== opening) return;
    source = next;
    $('hint').textContent = `${file.name}（${next.width} × ${next.height}，${secs(next.duration)}）`;
    $('pick-label').textContent = '換一段影片';
    say('');
  } catch {
    if (id !== opening) return;
    source = new DemoSource();
    $('hint').textContent = '目前是範例動畫';
    say('這個瀏覽器讀不了這段影片。請改用 MP4（H.264）格式，或換 Safari 開啟 iPhone 拍的影片。', true);
  }
  setupClip();
  rebuild();
  source.play();
}

// ── 轉換 ──

function say(text, bad = false) {
  $('status').textContent = text;
  $('status').dataset.bad = bad;
}

function dropResult() {
  if (!result) return;
  URL.revokeObjectURL(result.url);
  result = null;
  $('final').hidden = true;
  $('final').removeAttribute('src');
  $('screen').hidden = false;
  $('download').hidden = true;
  $('convert').hidden = false;
  say('');
  source.play();
}

const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);

async function convert() {
  if (job) { job.cancelled = true; return; }
  if (!('CompressionStream' in window)) return say('瀏覽器版本太舊，請更新後再試。', true);
  const me = (job = { cancelled: false });
  const s = settings(), r = range(), conv = new Converter(s);
  const frames = Math.max(1, Math.round(r.length * s.fps));
  form.inert = true;
  $('file').disabled = true;
  $('convert').textContent = '取消';
  $('progress').hidden = false;
  source.pause();
  try {
    const meta = { ...metaOf(conv, s), frames };
    const pack = new Packer(frames, s.cols * s.rows, s.color ? conv.cc * conv.cr * 3 : 0);
    for (let i = 0; i < frames; i++) {
      await source.seek(r.start + (i + 0.5) / s.fps);
      if (me.cancelled) break;
      const f = grab(conv);
      pack.add(f.glyph, f.color);
      live.screen.draw(f.glyph, f.color);
      $('progress').value = (i + 1) / frames;
      say(`轉換中 ${i + 1} / ${frames} 格`);
      if (source.demo && i % 4 === 0) await new Promise((ok) => { setTimeout(ok); });
    }
    if (me.cancelled) {
      say('已取消');
    } else {
      const html = buildHtml({ title: `${source.name} ASCII`, meta, base64: await pack.base64() });
      const blob = new Blob([html], { type: 'text/html' });
      result = { url: URL.createObjectURL(blob), size: blob.size };
      $('download').href = result.url;
      $('download').download = `${source.name}-ascii.html`;
      $('download').textContent = `下載 HTML（${size(blob.size)}）`;
      $('download').hidden = false;
      $('convert').hidden = true;
      $('final').src = result.url;
      $('final').hidden = false;
      $('screen').hidden = true;
      say(blob.size > 2e7 ? '完成。檔案偏大，縮短片段或減少字數會小很多。' : '完成，上面播放的就是下載檔的內容。改設定可以重新轉換。');
    }
  } catch {
    say('讀取影片畫面時出錯，請再試一次或換一段影片。', true);
  } finally {
    job = null;
    form.inert = false;
    $('file').disabled = false;
    $('convert').textContent = '轉換成 HTML';
    $('progress').hidden = true;
    $('progress').value = 0;
    source.release();
    if (!result) source.play();
  }
}

// ── 事件 ──

form.addEventListener('submit', (e) => e.preventDefault());
let timer;
form.addEventListener('input', (e) => {
  labels();
  clearTimeout(timer);
  timer = setTimeout(rebuild, e.target.type === 'range' ? 60 : 0);
});
$('convert').onclick = () => { clearTimeout(timer); convert(); };
$('file').onchange = (e) => { open(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', (e) => { e.preventDefault(); $('stage').dataset.drop = true; });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) delete $('stage').dataset.drop; });
addEventListener('drop', (e) => {
  e.preventDefault();
  delete $('stage').dataset.drop;
  open(e.dataTransfer.files[0]);
});

form.reset();
setupClip();
rebuild();
requestAnimationFrame(loop);
