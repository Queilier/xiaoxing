// Shared native/POLYV media facade. Only documented POLYV APIs are used.
(() => {
  const videos = {
    '戳不破的泡泡': { vid: 'b98e26f7ab51ef0af938cfcfac4977c1_b', src: '/videos/戳不破的泡泡.mp4', ratio: 458 / 720 },
    '烟雾瀑布': { vid: 'b98e26f7ab536160ddee5b5b99aafe57_b', src: '/videos/烟雾瀑布.mp4', ratio: 458 / 720 },
  };
  let sdkPromise;
  function loadSDK() {
    if (window.polyvPlayer) return Promise.resolve();
    if (!sdkPromise) sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://player.polyv.net/resp/vod-player/latest/player.js';
      script.async = true;
      const timer = setTimeout(() => reject(new Error('POLYV SDK timeout')), 20000);
      script.onload = () => { clearTimeout(timer); window.polyvPlayer ? resolve() : reject(new Error('POLYV SDK unavailable')); };
      script.onerror = () => { clearTimeout(timer); reject(new Error('POLYV SDK load failed')); };
      document.head.appendChild(script);
    });
    return sdkPromise;
  }
  class TopicPlayer extends EventTarget {
    constructor(native) {
      super(); this.native = native; this.dataset = native.dataset;
      this.version = 0; this.instance = null; this.ready = false; this.useNative = false;
      this.source = ''; this._paused = true; this._ended = false; this._error = null;
      this.position = 0; this.length = NaN; this.ranges = []; this.previous = null;
      this.shell = document.createElement('div'); this.shell.className = 'polyv-frame'; this.shell.hidden = true;
      native.after(this.shell);
      this.help = document.createElement('button'); this.help.type = 'button'; this.help.className = 'video-fallback';
      this.help.textContent = '改用原始 MP4 视频'; this.help.hidden = true;
      this.help.onclick = () => this.fallback(); this.shell.after(this.help);
      for (const type of ['play','pause','ended','timeupdate','error','loadedmetadata','loadeddata','waiting','playing','seeking']) {
        native.addEventListener(type, () => { if (this.useNative) this.emit(type); });
      }
      window.addEventListener('pagehide', () => this.dispose());
    }
    emit(type) { this.dispatchEvent(new Event(type)); this['on' + type]?.(new Event(type)); }
    get src() { return this.source; }
    set src(value) { this.source = value; }
    get hidden() { return this.useNative ? this.native.hidden : this.shell.hidden; }
    set hidden(value) { this.shell.hidden = this.useNative || value; this.native.hidden = !this.useNative || value; if (value) this.help.hidden = true; }
    get paused() { return this.useNative ? this.native.paused : this._paused; }
    get ended() { return this.useNative ? this.native.ended : this._ended; }
    get error() { return this.useNative ? this.native.error : this._error; }
    get currentTime() { return this.useNative ? this.native.currentTime : this.position; }
    set currentTime(value) {
      if (this.useNative) { this.native.currentTime = value; return; }
      this.previous = null; this.position = value;
      if (this.ready) this.instance.j2s_seekVideo(value);
    }
    get duration() { return this.useNative ? this.native.duration : this.length; }
    get played() {
      if (this.useNative) return this.native.played;
      const ranges = this.ranges.slice();
      return { length: ranges.length, start: i => ranges[i][0], end: i => ranges[i][1] };
    }
    sample() {
      if (!this.ready || this.useNative) return;
      const t = Number(this.instance.j2s_getCurrentTime());
      const duration = Number(this.instance.j2s_getDuration());
      const now = performance.now();
      if (duration > 0) this.length = duration;
      if (!Number.isFinite(t) || t < 0) return;
      if (!this._paused && this.previous) {
        const delta = t - this.previous.t;
        // Exclude discontinuities: seeking must never count as watching.
        if (delta > 0 && delta <= (now - this.previous.now) / 1000 + 1.1) {
          this.ranges.push([this.previous.t, t]);
          this.ranges.sort((a,b) => a[0]-b[0]);
          this.ranges = this.ranges.reduce((out, range) => {
            const last = out.at(-1);
            if (last && range[0] <= last[1] + .05) last[1] = Math.max(last[1], range[1]);
            else out.push([...range]);
            return out;
          }, []);
        }
      }
      this.position = t; this.previous = {t, now}; this.emit('timeupdate');
    }
    retire() {
      ++this.version; clearInterval(this.poll); clearTimeout(this.initTimer);
      this.ready = false; const instance = this.instance; this.instance = null;
      if (instance) { try { instance.destroy(); } catch {} }
      this.shell.replaceChildren(); this.previous = null;
    }
    dispose() { this.native.pause(); this.retire(); }
    async load() {
      if (this.useNative) { this.native.src = this.source; this.native.load(); return; }
      this.retire(); const version = this.version;
      this._paused = true; this._ended = false; this._error = null;
      this.position = 0; this.length = NaN; this.ranges = [];
      this.help.hidden = true;
      const config = Object.values(videos).find(item => item.src === this.source);
      if (!config) return;
      this.shell.style.setProperty('--video-ratio', config.ratio);
      this.shell.textContent = '正在加载科学视频…';
      try {
        await loadSDK(); if (version !== this.version) return;
        this.shell.replaceChildren();
        const mount = document.createElement('div'); mount.className = 'polyv-mount'; this.shell.appendChild(mount);
        const player = window.polyvPlayer({ wrap: mount, vid: config.vid, width: '100%', height: '100%', autoplay: false, loop: false,
          ban_history_time: 'on', ban_ad: true, teaser_show: 0, tail_show: 0, is_interaction: 'off', speed: false, cover_display: 'scaleAspectFit' });
        this.instance = player;
        const on = (name, fn) => player.on(name, (...args) => { if (version === this.version && player === this.instance) fn(...args); });
        this.initTimer = setTimeout(() => { if (version === this.version && !this.ready) this.fail(); }, 30000);
        on('s2j_onPlayerInitOver', () => {
          clearTimeout(this.initTimer); this.ready = true; this.sample(); this.emit('loadedmetadata');
          this.poll = setInterval(() => this.sample(), 250);
        });
        on('s2j_onVideoPlay', () => { if (!this.ready) return; const wasPaused = this._paused; this._paused = false; this._ended = false; this.sample(); if (wasPaused) this.emit('play'); this.emit('playing'); });
        on('s2j_onVideoPause', () => { this.sample(); this._paused = true; this.previous = null; this.emit('pause'); });
        on('s2j_onVideoSeek', () => { this.previous = null; this.emit('seeking'); });
        on('s2j_onPlayOver', () => {
          if (this._ended) return;
          const tail = this.previous;
          this.sample();
          const last = this.ranges.at(-1);
          // Mobile progress is rounded to seconds; only close the natural final
          // fraction when a continuous played range already reaches the tail.
          if (tail && !this._paused && last && this.length - last[1] <= 1.1 &&
              this.length - tail.t <= (performance.now() - tail.now) / 1000 + 1.1) last[1] = this.length;
          this._paused = true; this._ended = true; this.previous = null; this.emit('ended');
        });
        on('s2j_onPlayerError', () => this.fail());
        on('serverError', () => this.fail());
      } catch { if (version === this.version) this.fail(); }
    }
    fail() {
      this.retire(); this._paused = true; this._error = {code: 4};
      this.shell.textContent = '保利威视频暂时无法加载，请检查网络或改用原始视频。'; this.help.hidden = false; this.emit('error');
    }
    async play() {
      if (this.useNative) return this.native.play();
      if (this._error) { void this.load(); throw new Error('播放器正在重新加载，请点击视频播放按钮。'); }
      if (!this.ready) throw new Error('请等待播放器加载后点击视频播放按钮。');
      this.instance.j2s_resumeVideo();
    }
    pause() {
      if (this.useNative) { this.native.pause(); return; }
      if (this.ready) this.instance.j2s_pauseVideo();
    }
    fallback() {
      this.retire(); this.useNative = true; this.shell.hidden = true; this.help.hidden = true;
      this.native.src = this.source; this.native.hidden = false; this.native.load();
    }
  }
  // Aliyun supplies a short-lived MP4 URL; the browser still uses native media
  // controls/events, including played ranges and the existing TTS coordinator.
  class AliyunPlayer extends EventTarget {
    constructor(native) {
      super(); this.native = native; this.dataset = native.dataset;
      this.source = ''; this.version = 0; this.pending = false; this.apiError = null;
      this.expiresAt = 0; this.local = false;
      this.status = document.createElement('p'); this.status.className = 'video-caption';
      this.status.setAttribute('role', 'status'); this.status.hidden = true;
      this.help = document.createElement('button'); this.help.type = 'button';
      this.help.className = 'video-fallback'; this.help.textContent = '改用原始 MP4 视频'; this.help.hidden = true;
      native.after(this.status); this.status.after(this.help);
      this.help.onclick = () => this.fallback();
      for (const type of ['play', 'pause', 'ended', 'timeupdate', 'error', 'loadedmetadata', 'loadeddata', 'waiting', 'playing', 'seeking']) {
        native.addEventListener(type, () => {
          if (this.pending || this.hidden) return;
          if (type === 'error') { this.status.textContent = '视频暂时无法播放，可点击重播重试，或改用原始视频。'; this.status.hidden = false; this.help.hidden = false; }
          this.emit(type);
        });
      }
      window.addEventListener('pagehide', () => { this.cancel(); native.pause(); });
    }
    emit(type) { this.dispatchEvent(new Event(type)); this['on' + type]?.(new Event(type)); }
    get src() { return this.source; }
    set src(value) { this.source = value; }
    get hidden() { return this.native.hidden; }
    set hidden(value) { this.native.hidden = value; if (value) { this.cancel(); this.status.hidden = true; this.help.hidden = true; } }
    get paused() { return this.native.paused; }
    get ended() { return this.native.ended; }
    get error() { return this.apiError || this.native.error; }
    get currentTime() { return this.native.currentTime; }
    set currentTime(value) { if (!this.pending) this.native.currentTime = value; }
    get duration() { return this.native.duration; }
    get played() { return this.native.played; }
    cancel() { ++this.version; this.controller?.abort(); this.pending = false; }
    async load() {
      this.cancel(); const version = this.version;
      this.native.pause(); this.native.removeAttribute('src'); this.native.load();
      this.local = false; this.apiError = null; this.expiresAt = 0;
      const topic = this.source === videos['戳不破的泡泡'].src ? 'bubble' : this.source === videos['烟雾瀑布'].src ? 'smoke' : null;
      if (!topic) return;
      this.pending = true; this.help.hidden = true;
      this.status.textContent = '正在加载科学视频…'; this.status.hidden = false;
      const controller = new AbortController(); this.controller = controller;
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch('/api/video-playback?topic=' + topic, { signal: controller.signal, cache: 'no-store' });
        const result = await response.json();
        if (version !== this.version) return;
        if (!response.ok || typeof result.url !== 'string' || !result.url.startsWith('https://') || !(result.expiresAt > Date.now())) throw new Error('Playback unavailable');
        this.pending = false; this.expiresAt = result.expiresAt;
        this.native.src = result.url; this.native.load(); this.status.hidden = true;
        // Selecting a topic never starts playback. The participant presses play.
      } catch {
        if (version !== this.version) return;
        this.pending = false; this.apiError = { code: 4 };
        this.status.textContent = '阿里云视频暂时无法加载，请点击重播重试，或改用原始视频。';
        this.status.hidden = false; this.help.hidden = false; this.emit('error');
      } finally { clearTimeout(timer); }
    }
    async play() {
      if (this.pending) throw new Error('请等待加载完成后点击播放。');
      if (!this.local && (this.error || this.expiresAt <= Date.now())) {
        void this.load(); throw new Error('正在刷新视频地址，请加载完成后点击播放。');
      }
      return this.native.play();
    }
    pause() { this.native.pause(); }
    fallback() {
      this.cancel(); this.local = true; this.apiError = null;
      this.status.hidden = true; this.help.hidden = true;
      this.native.src = this.source; this.native.hidden = false; this.native.load();
    }
  }
  const instances = new WeakMap();
  window.XiaoxingTopicPlayer = {
    get(native) {
      const mode = new URLSearchParams(location.search).get('videoPlayer');
      if (!['polyv', 'aliyun'].includes(mode)) return native;
      if (!instances.has(native)) instances.set(native, mode === 'aliyun' ? new AliyunPlayer(native) : new TopicPlayer(native));
      return instances.get(native);
    },
  };
})();
