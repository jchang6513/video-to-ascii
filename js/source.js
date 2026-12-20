// 畫面來源：使用者的影片，或內建的範例動畫。兩者介面相同。

export class DemoSource {
  width = 640; height = 400; duration = 6; name = '範例'; demo = true;
  #t0 = performance.now();

  play() {}
  pause() {}
  setRange() {}
  async seek(t) { this.t = t; }
  release() { this.t = undefined; }
  get ready() { return true; }

  draw(g, w, h) {
    const t = this.t ?? ((performance.now() - this.#t0) / 1000) % this.duration;
    const a = (t / this.duration) * Math.PI * 2;
    g.save();
    g.scale(w / 640, h / 400);
    const sky = g.createLinearGradient(0, 0, 0, 400);
    sky.addColorStop(0, '#05070f'); sky.addColorStop(0.72, '#1c2f58'); sky.addColorStop(0.73, '#274a3c'); sky.addColorStop(1, '#0a1512');
    g.fillStyle = sky;
    g.fillRect(0, 0, 640, 400);
    const ball = (x, y, r, c0, c1) => {
      g.fillStyle = 'rgba(0,0,0,.55)';
      g.beginPath(); g.ellipse(x, 345, r * (0.6 + y / 700), r * 0.16, 0, 0, 7); g.fill();
      const s = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r * 1.05);
      s.addColorStop(0, '#fff'); s.addColorStop(0.3, c0); s.addColorStop(1, c1);
      g.fillStyle = s;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    };
    const hop = (p) => Math.abs(Math.sin(a * 1.5 + p));
    ball(130 + 20 * Math.sin(a), 290 - 130 * hop(0.4), 52, '#ff9a3d', '#4a1204');
    ball(330 + 30 * Math.cos(a), 255 - 120 * hop(1.6), 88, '#ff5f7c', '#3c0618');
    ball(535 - 20 * Math.sin(a), 292 - 170 * hop(2.5), 46, '#54d0e8', '#05303c');
    g.restore();
  }
}

const once = (el, ok, ms = 15000) => new Promise((resolve, reject) => {
  const done = (fn, v) => () => { clearTimeout(timer); el.removeEventListener(ok, yes); el.removeEventListener('error', no); fn(v); };
  const yes = done(resolve), no = done(reject, new Error('decode'));
  const timer = setTimeout(done(reject, new Error('timeout')), ms);
  el.addEventListener(ok, yes);
  el.addEventListener('error', no);
});

export class VideoSource {
  demo = false;

  static async open(video, file) {
    const s = new VideoSource();
    s.video = video;
    s.name = file.name.replace(/\.[^.]+$/, '');
    s.url = URL.createObjectURL(file);
    try {
      const loaded = once(video, 'loadeddata');
      video.src = s.url;
      video.load();
      video.play().catch(() => {}); // iOS 要先播放才肯載入畫面；影片是靜音的，不需要手勢
      await loaded;
      if (!video.videoWidth) throw new Error('decode');
      if (!Number.isFinite(video.duration)) {
        // 瀏覽器錄製的影片常沒有寫長度，跳到很後面就會算出來
        const changed = once(video, 'durationchange');
        video.currentTime = 1e7;
        await changed;
      }
    } catch (e) {
      URL.revokeObjectURL(s.url);
      throw e;
    }
    s.width = video.videoWidth;
    s.height = video.videoHeight;
    s.duration = video.duration;
    s.setRange(0, s.duration);
    video.ontimeupdate = () => s.#loop();
    video.onended = () => { if (!s.busy) { video.currentTime = s.start; s.play(); } };
    return s;
  }

  setRange(start, end) { this.start = start; this.end = end; this.#loop(); }
  #loop() {
    if (this.busy || this.video.seeking) return;
    if (this.video.currentTime > this.end || this.video.currentTime < this.start - 0.3) this.video.currentTime = this.start;
  }
  get ready() { return this.video.readyState >= 2; }
  play() { this.busy = false; this.video.play().catch(() => {}); }
  pause() { this.video.pause(); }

  async seek(t) {
    this.busy = true;
    const v = this.video;
    const target = Math.min(t, Math.max(0, this.duration - 0.01));
    if (Math.abs(v.currentTime - target) < 1e-4 && !v.seeking) return;
    const seeked = once(v, 'seeked');
    // seeked 之後畫面不一定已經換好，支援的瀏覽器再等新畫面送達
    const shown = v.requestVideoFrameCallback
      ? new Promise((r) => { v.requestVideoFrameCallback(r); }) : Promise.resolve();
    v.currentTime = target;
    await seeked;
    await Promise.race([shown, new Promise((r) => { setTimeout(r, 80); })]);
  }

  release() { this.busy = false; }
  draw(g, w, h) { g.drawImage(this.video, 0, 0, w, h); }
  close() {
    this.video.ontimeupdate = this.video.onended = null;
    this.video.pause();
    URL.revokeObjectURL(this.url);
  }
}
