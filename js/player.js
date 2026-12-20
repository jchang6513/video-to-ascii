// 預覽與下載檔共用的顯示器和播放器。
// 這兩個函式會用 toString() 原封不動放進下載的 HTML，所以不能引用函式以外的變數。

/** 在 root 裡建立畫面，回傳 { draw(glyph, color), fit(), destroy() }。 */
export function createScreen(root, { cols, rows, chars, cc, cr, aspect, ink, light, color }) {
  const FS = 12;
  root.textContent = '';
  const box = document.createElement('div');
  box.style.cssText = `position:absolute;left:50%;top:50%;isolation:isolate;background:${light ? '#fff' : '#000'}`;
  const pre = document.createElement('pre');
  pre.style.cssText = `margin:0;font:700 ${FS}px Menlo,Consolas,"Roboto Mono","DejaVu Sans Mono","Courier New",monospace;` +
    `white-space:pre;letter-spacing:0;font-variant-ligatures:none;color:${color ? (light ? '#000' : '#fff') : ink}`;
  const text = document.createTextNode('');
  pre.append(text);
  box.append(pre);
  root.append(box);

  // 彩色：在黑白文字上疊一層低解析度的顏色，文字本身仍可選取
  let paint, image;
  if (color) {
    const canvas = document.createElement('canvas');
    canvas.width = cc;
    canvas.height = cr;
    canvas.style.cssText = `position:absolute;left:0;top:0;pointer-events:none;mix-blend-mode:${light ? 'screen' : 'multiply'}`;
    box.append(canvas);
    paint = canvas.getContext('2d');
    image = paint.createImageData(cc, cr);
    image.data.fill(255);
  }

  // 各系統的等寬字型寬度不同，實際量過再決定行高，畫面才不會變形
  pre.style.width = 'max-content';
  text.data = 'M'.repeat(100);
  const cw = pre.getBoundingClientRect().width / 100 || FS * 0.6;
  const w = cw * cols, h = cw * aspect * rows;
  pre.style.lineHeight = `${cw * aspect}px`;
  pre.style.width = box.style.width = `${w}px`;
  pre.style.height = box.style.height = `${h}px`;
  if (color) {
    paint.canvas.style.width = `${(w * cc * 2) / cols}px`;
    paint.canvas.style.height = `${(h * cr * 2) / rows}px`;
    box.style.overflow = 'hidden';
  }

  const fit = () => {
    const s = Math.min(root.clientWidth / w, root.clientHeight / h);
    box.style.transform = `translate(-50%,-50%) scale(${s})`;
  };
  const ro = new ResizeObserver(fit);
  ro.observe(root);
  fit();

  return {
    draw(glyph, rgb) {
      let s = '';
      for (let r = 0, i = 0; r < rows; r++) {
        if (r) s += '\n';
        for (let c = 0; c < cols; c++, i++) s += chars[glyph[i]];
      }
      text.data = s;
      if (color && rgb) {
        for (let i = 0, j = 0; j < rgb.length; i += 4) {
          image.data[i] = rgb[j++]; image.data[i + 1] = rgb[j++]; image.data[i + 2] = rgb[j++];
        }
        paint.putImageData(image, 0, 0);
      }
    },
    fit,
    destroy() { ro.disconnect(); root.textContent = ''; },
  };
}

/** 解開壓縮資料並循環播放。 */
export async function playFile(createScreen, meta, base64) {
  const root = document.getElementById('screen');
  const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());

  const screen = createScreen(root, meta);
  const gs = meta.cols * meta.rows, cs = meta.color ? meta.cc * meta.cr * 3 : 0;
  const glyph = new Uint8Array(gs), color = new Uint8Array(cs);
  let frame = -1;
  const next = () => {
    frame = (frame + 1) % meta.frames;
    if (frame === 0) { glyph.fill(0); color.fill(0); }
    // 每格只存和上一格的差
    for (let i = 0, o = frame * gs; i < gs; i++) glyph[i] += data[o + i];
    for (let i = 0, o = meta.frames * gs + frame * cs; i < cs; i++) color[i] += data[o + i];
  };
  next();
  screen.draw(glyph, color);

  let paused = false, last = performance.now();
  const step = 1000 / meta.fps;
  const tick = (now) => {
    requestAnimationFrame(tick);
    if (paused || now - last < step) return;
    const n = Math.min(5, Math.floor((now - last) / step));
    last = n === 5 ? now : last + n * step;
    for (let i = 0; i < n; i++) next();
    screen.draw(glyph, color);
  };
  requestAnimationFrame(tick);

  const toggle = () => { paused = !paused; last = performance.now(); };
  root.addEventListener('click', () => { if (!String(getSelection())) toggle(); });
  addEventListener('keydown', (e) => { if (e.key === ' ') { e.preventDefault(); toggle(); } });
}
