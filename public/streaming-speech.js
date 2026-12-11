// Consume one TTS response. Keep the same bytes for replay/fallback; never request TTS twice.
globalThis.XiaoxingStreamingSpeech = {
  async receive(response, { onSource, onStop = () => {}, isCurrent = () => true, register = () => {} } = {}) {
    const chunks = [];
    let size = 0, media, buffer, url, playback, disposed = false, streaming = false;
    let releaseWait = () => {};
    const dispose = () => {
      disposed = true;
      releaseWait();
      if (url) { onStop(url); URL.revokeObjectURL(url); url = ''; }
    };
    register(dispose);
    const waitEvent = (target, name, timeout = 2000) => new Promise((resolve, reject) => {
      let timer;
      const cleanup = () => { clearTimeout(timer); target.removeEventListener(name, ok); target.removeEventListener('error', fail); releaseWait = () => {}; };
      const ok = () => { cleanup(); resolve(); };
      const fail = () => { cleanup(); reject(new Error('流式音频缓冲不可用')); };
      releaseWait = fail;
      target.addEventListener(name, ok, { once: true });
      target.addEventListener('error', fail, { once: true });
      timer = setTimeout(fail, timeout);
    });
    try {
      if (onSource && response.body?.getReader && globalThis.MediaSource?.isTypeSupported('audio/mpeg')) {
        try {
          media = new MediaSource();
          url = URL.createObjectURL(media);
          const opened = waitEvent(media, 'sourceopen');
          // Attach immediately so sourceopen can fire; don't await play before appending bytes.
          playback = Promise.resolve().then(() => onSource(url)).then(() => true, () => false);
          await opened;
          if (disposed || !isCurrent()) throw new Error('已取消');
          buffer = media.addSourceBuffer('audio/mpeg');
          streaming = true;
        } catch { dispose(); streaming = false; }
      }
      const reader = response.body?.getReader();
      if (!reader) {
        const blob = await response.blob();
        return { blob, streaming: false };
      }
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          chunks.push(value); size += value.byteLength;
          if (streaming && !disposed && isCurrent()) {
            try {
              const appended = waitEvent(buffer, 'updateend');
              try { buffer.appendBuffer(value); } catch { releaseWait(); }
              await appended;
            } catch { dispose(); streaming = false; }
          }
        }
      } finally { reader.releaseLock(); }
      if (size < 1000) throw new Error('TTS 返回的音频太小，可能没有成功生成声音');
      if (streaming && !disposed && isCurrent()) {
        try { media.endOfStream(); } catch { dispose(); streaming = false; }
      }
      // Browser decode/autoplay failure falls back to the complete audio, using the same request.
      if (streaming) streaming = !disposed && isCurrent() && await playback;
      return { blob: new Blob(chunks, { type: 'audio/mpeg' }), streaming };
    } catch (error) { dispose(); throw error; }
  },
};
