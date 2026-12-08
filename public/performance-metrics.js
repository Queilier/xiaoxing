// Bounded, memory-only diagnostic export. Never copy request bodies, IDs or speech.
(() => {
  const events = [];
  const allowed = new Set(['chat_request_started', 'chat_response_ready', 'tts_audio_received', 'tts_browser_start', 'transcription_received', 'video_metadata', 'video_loadeddata', 'video_first_frame', 'video_buffer', 'video_summary', 'video_resource', 'capture_overhead']);
  const numeric = ['milliseconds', 'headersMs', 'downloadMs', 'serverMs', 'gptMs', 'overheadMs', 'beforeRequestMs', 'afterHeadersMs', 'count', 'bufferMs', 'duration', 'bytes', 'ttfbMs', 'transferMs'];
  const record = (type, data = {}) => {
    if (!allowed.has(type)) return;
    const item = { type, elapsedMs: Math.round(performance.now()) };
    for (const key of numeric) if (Number.isFinite(data[key])) item[key] = Math.round(data[key] * 10) / 10;
    if (['bubble', 'smoke'].includes(data.topic)) item.topic = data.topic;
    // Server-Timing is reduced to numeric fields, never exported verbatim.
    for (const [name, key] of [['chat','serverMs'],['tts','serverMs'],['tts_first_audio','firstAudioMs'],['transcribe','serverMs'],['gpt','gptMs']]) {
      const match = String(data.serverTiming || '').match(new RegExp(`(?:^|,)\\s*${name};dur=([\\d.]+)`));
      if (match) item[key] = Number(match[1]);
    }
    events.push(item); if (events.length > 300) events.shift();
  };
  window.XiaoxingPerformance = { record, export: () => JSON.stringify({ version: 1, events }, null, 2) };
  const topicOf = source => source.includes('戳不破的泡泡') ? 'bubble' : source.includes('烟雾瀑布') ? 'smoke' : null;
  function attach(video) {
    if (video.dataset.performanceAttached) return;
    video.dataset.performanceAttached = 'true';
    let started = 0, topic = null, waiting = null, count = 0, bufferMs = 0, token = 0, played = false;
    const stopBuffer = () => {
      if (waiting === null) return;
      const milliseconds = performance.now() - waiting; bufferMs += milliseconds; waiting = null;
      record('video_buffer', { topic, milliseconds });
    };
    video.addEventListener('loadstart', () => {
      token++; started = performance.now(); topic = topicOf(decodeURI(video.currentSrc || video.src));
      waiting = null; count = 0; bufferMs = 0; played = false;
      const current = token;
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => {
        if (current === token) record('video_first_frame', { topic, milliseconds: performance.now() - started });
      });
    });
    for (const [name,type] of [['loadedmetadata','video_metadata'],['loadeddata','video_loadeddata']]) video.addEventListener(name, () => record(type, {topic, milliseconds: performance.now() - started}));
    video.addEventListener('waiting', () => { if (played && !video.seeking && waiting === null) { count++; waiting = performance.now(); } });
    video.addEventListener('playing', () => { played = true; stopBuffer(); });
    video.addEventListener('pause', stopBuffer);
    video.addEventListener('seeking', stopBuffer);
    video.addEventListener('ended', () => { stopBuffer(); record('video_summary', {topic, count, bufferMs, duration: video.duration}); });
  }
  const scan = () => { const video = document.getElementById('topicVideo'); if (video) attach(video); };
  scan(); new MutationObserver(scan).observe(document.documentElement, {childList: true, subtree: true});
  if (window.PerformanceObserver) {
    try { new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        const topic = topicOf(decodeURI(entry.name));
        if (topic && entry.initiatorType === 'video') record('video_resource', {topic, ttfbMs: entry.responseStart - entry.startTime, transferMs: entry.responseEnd - entry.responseStart, milliseconds: entry.duration, bytes: entry.transferSize});
      }
    }).observe({type:'resource', buffered:true}); } catch {}
  }
})();
