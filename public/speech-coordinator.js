// One foreground reply at a time. Videos always take priority over speech.
globalThis.XiaoxingSpeechCoordinator = class {
  constructor(audio, video, status, onMetric = () => {}) {
    this.audio = audio; this.video = video; this.status = status; this.metric = onMetric; this.version = 0; this.job = null;
    video?.addEventListener('play', () => {
      if (this.job) { audio.pause(); this.status('视频播放中，小星的回答会在视频暂停或结束后继续。', false); }
    });
    for (const name of ['pause','ended']) video?.addEventListener(name, () => queueMicrotask(() => { void this.resume(); }));
    audio.addEventListener('ended', () => { if (this.job) { this.job = null; this.status('小星说完啦，可以继续交流。', false); } });
    audio.addEventListener('error', () => { if (this.job) { this.job.show?.(); this.job = null; this.status('声音播放失败，可以点“再听一次”重试。', false); } });
  }
  cancel() { this.version++; this.audio.pause(); if (this.job && !this.job.shown) this.job.show?.(); this.job = null; }
  async play(url, options = {}) {
    const previous = this.job;
    const show = options.show || (this.audio.src === url && previous && !previous.shown ? previous.show : undefined);
    this.audio.pause(); this.job = { ...options, show, version: this.version, shown: false, starting: false };
    this.audio.src = url; this.audio.load();
    await this.resume();
  }
  async resume() {
    const job = this.job;
    if (!job || job.starting || (this.video && !this.video.paused && !this.video.ended)) {
      if (job && this.video && !this.video.paused) this.status('视频播放中，小星的回答已准备好，暂停或看完后播放。', false);
      return;
    }
    job.starting = true;
    let timer;
    try {
      const begin = performance.now();
      await Promise.race([this.audio.play(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('play timeout')), 10000); })]);
      if (this.job !== job || job.version !== this.version) return;
      if (this.video && !this.video.paused && !this.video.ended) { this.audio.pause(); return; }
      if (!job.shown) { job.show?.(); job.shown = true; }
      this.metric('tts_browser_start', { milliseconds: performance.now() - begin });
      this.status('小星正在说话…', false);
    } catch (error) {
      if (this.job === job) { this.audio.pause(); if (!job.shown) job.show?.(); job.shown = true; this.status('回答已准备好，请点“再听一次小星的话”播放声音。', false); }
    } finally { clearTimeout(timer); job.starting = false; }
  }
};
