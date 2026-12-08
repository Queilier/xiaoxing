// Progressive transport only. Browsers still await the complete body before playback.
export async function transferSpeech(res, text, synthesize, startedAt = Date.now()) {
  return synthesize(text, {
    onChunk(chunk) {
      if (res.destroyed) throw new Error('语音连接已关闭。');
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store, no-transform');
        res.setHeader('Server-Timing', `tts_first_audio;dur=${Date.now() - startedAt}`);
        res.setHeader('Trailer', 'Server-Timing');
        res.flushHeaders();
      }
      res.write(chunk);
    },
  });
}
