const $ = id => document.getElementById(id);
const STORAGE_KEY = 'xiaoxing-warmup-v1';
const welcome = '你好呀，我是小星！家长和小朋友可以随便问个问题，试试怎样和我说话。';
let history = [], stage = 'family', busy = false, held = false, recorder = null, stream = null;
let audioURL = '', replyToReplay = '', requestController = null, leaving = false;
let waitingBubble = null, pendingReveal = null, taskGeneration = 0;
let startedAt = new Date().toISOString(), endedAt = null, pageEvents = [], errors = [];
const audio = new Audio();
audio.setAttribute('playsinline', 'true');
function save() {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ history: history.map(item => ({ ...item, phase: 'warmup' })), stage, startedAt, endedAt, pageEvents, errors })); } catch {}
}
function recordEvent(type, data = {}) { pageEvents.push({ t: new Date().toISOString(), type, data }); save(); }
function recordError(source, error) { errors.push({ t: new Date().toISOString(), source, message: error.message || String(error) }); save(); }
function message(role, text, speaker, target = null) {
  const bubble = target || document.createElement('div');
  bubble.className = 'message ' + (role === 'user' ? 'user' : 'assistant');
  bubble.removeAttribute('role'); bubble.replaceChildren();
  if (role === 'user') { const label = document.createElement('span'); label.className = 'speaker'; label.textContent = '家长 / 小朋友'; bubble.append(label); }
  if (role === 'assistant' && window.XiaoxingReplyFormat) { bubble.innerHTML = window.XiaoxingReplyFormat.render(text); bubble.classList.add('markdown-reply'); }
  else bubble.append(document.createTextNode(text));
  if (!target) $('chat').append(bubble);
  $('chat').scrollTop = $('chat').scrollHeight;
  return bubble;
}
function showWaitingReply() {
  if (waitingBubble) return waitingBubble;
  waitingBubble = message('assistant', '小星正在准备回答…');
  waitingBubble.classList.add('reply-waiting'); waitingBubble.setAttribute('role', 'status');
  return waitingBubble;
}
function clearWaitingReply() { waitingBubble?.remove(); waitingBubble = null; }
function updateReminder() {
  let awaitingAnswer = false, completed = 0;
  for (const item of history) {
    if (item.role === 'user') awaitingAnswer = true;
    else if (item.role === 'assistant' && item.source !== 'greeting' && awaitingAnswer) { completed++; awaitingAnswer = false; }
  }
  $('readyReminder').hidden = completed < 2;
  $('practiceHint').hidden = completed >= 2;
}
function setBusy(value) { busy = value; for (const id of ['send', 'hold', 'replay', 'formalStart']) $(id).disabled = value && !(id === 'hold' && held); }
async function request(url, options) {
  const controller = new AbortController(); requestController = controller;
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || '请求失败，请重试。'); }
    // 在读取完整响应期间保持超时，避免卡在下载音频。
    return url === '/api/tts' ? await response.blob() : await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('等待超时了，请再试一次。');
    throw error;
  } finally { clearTimeout(timer); if (requestController === controller) requestController = null; }
}
function clearAudio() { audio.pause(); audio.removeAttribute('src'); if (audioURL) URL.revokeObjectURL(audioURL); audioURL = ''; }
async function playReply(text, onStart = () => {}) {
  replyToReplay = text; $('replay').hidden = false;
  if (!audioURL) {
    if (!waitingBubble) $('status').textContent = '正在准备语音…';
    const blob = await request('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (leaving) return;
    if (blob.size < 1000) throw new Error('语音没有生成成功，请点“再听一次”重试。');
    audioURL = URL.createObjectURL(blob); audio.src = audioURL;
  }
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('播放等待超时')), 10000);
      audio.play().then(resolve, reject).finally(() => clearTimeout(timer));
    });
    if (leaving) return;
    onStart();
    recordEvent('audio_play');
    $('status').textContent = '小星正在说话…';
  }
  catch (error) { if (leaving) return; audio.pause(); onStart(); recordError('audio_play', error); $('status').textContent = '声音播放失败，可以点“再听一次”重试。'; }
}
audio.addEventListener('ended', () => { if (leaving) return; $('status').textContent = '小星说完啦。'; });
audio.addEventListener('error', () => { if (leaving || !audioURL) return; pendingReveal?.(); recordError('audio_play', new Error('音频播放失败'));  $('status').textContent = '声音播放失败，可以点“再听一次”重试。'; });
async function ask(text, via = 'text') {
  if (busy || leaving || !text.trim()) return;
  const task = ++taskGeneration;
  setBusy(true); clearAudio(); replyToReplay = ''; $('replay').hidden = true;
  const question = text.trim(), speaker = stage, prior = history.slice();
  recordEvent('question_submit', { speaker, via });
  message('user', question, speaker); history.push({ role: 'user', text: question, speaker, via, at: new Date().toISOString() }); save(); $('question').value = '';
  const bubble = showWaitingReply(); $('status').textContent = '';
  try {
    const data = await request('/api/warmup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, history: prior }) });
    if (leaving || task !== taskGeneration) return;
    if (!data.reply) throw new Error('小星暂时没有回复，请再试一次。');
    history.push({ role: 'assistant', text: data.reply, at: new Date().toISOString() }); save();
    let displayed = false;
    const reveal = () => {
      if (displayed || leaving || task !== taskGeneration) return;
      message('assistant', data.reply, undefined, bubble); displayed = true;
      if (waitingBubble === bubble) waitingBubble = null;
      pendingReveal = null;
    };
    pendingReveal = reveal;
    try { await playReply(data.reply, reveal); }
    catch (error) { if (!leaving && task === taskGeneration) { reveal(); recordError('tts', error); $('status').textContent = '语音暂时失败，可以点“再听一次”重试。'; } }
  } catch (error) {
    if (leaving || task !== taskGeneration) return;
    clearWaitingReply(); recordError('chat', error);
    $('question').value = question;
    $('status').textContent = '这次没有成功：' + error.message + ' 可以再点发送。';
  } finally {
    if (!leaving && task === taskGeneration) { setBusy(false); updateReminder(); }
  }
}
$('questionForm').addEventListener('submit', event => { event.preventDefault(); if (!held) ask($('question').value); });
$('replay').onclick = async () => { if (busy || !replyToReplay) return; recordEvent('audio_replay'); setBusy(true); try { await playReply(replyToReplay); } catch (error) { recordError('tts_replay', error); $('status').textContent = error.message; } finally { setBusy(false); } };
function stopTracks() { stream?.getTracks().forEach(track => track.stop()); stream = null; }
async function beginRecording(event) {
  if (event.type === 'pointerdown' && event.button !== 0) return;
  event.preventDefault(); if (busy || held) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { $('status').textContent = '这个浏览器暂不支持录音，可以先练习打字发送。'; return; }
  held = true; setBusy(true); audio.pause(); $('hold').classList.add('recording'); $('hold').textContent = '松开发送'; $('status').textContent = '正在准备麦克风…';
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    if (!held || leaving) { stopTracks(); if (leaving) return; setBusy(false); $('status').textContent = '麦克风已准备好，再按住按钮说话吧。'; return; }
    const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(type => MediaRecorder.isTypeSupported(type));
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const activeRecorder = recorder;
    activeRecorder.onerror = () => {
      if (leaving) return;
      recordError('recording', new Error('录音失败'));
      held = false; stopTracks(); setBusy(false);
      $('hold').classList.remove('recording'); $('hold').textContent = '按住说话';
      $('status').textContent = '录音没有成功，请再试一次，或先练习打字发送。';
    };
    const chunks = []; activeRecorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    activeRecorder.onstop = async () => {
      stopTracks(); const blob = new Blob(chunks, { type: activeRecorder.mimeType }); recorder = null;
      if (leaving) return;
      recordEvent('recording_stop', { bytes: blob.size, mimeType: blob.type });
      if (blob.size < 1000) { setBusy(false); $('status').textContent = '这次太短啦，按住按钮说完一句话再松开吧。'; return; }
      setBusy(true); $('status').textContent = '正在听你说了什么…';
      let text;
      try {
        const data = await request('/api/transcribe?mode=warmup', { method: 'POST', headers: { 'Content-Type': blob.type.split(';')[0] }, body: blob });
        text = data.text?.trim(); if (!text) throw new Error('没有听清，可以再试一次或打字。');
        if (leaving) return;
        recordEvent('transcription_complete', { text });
      } catch (error) { if (!leaving) { recordError('transcription', error); $('status').textContent = error.message; } }
      finally { if (!leaving) setBusy(false); }
      if (text && !leaving) ask(text, 'voice');
    };
    recorder.start(); recordEvent('recording_start', { speaker: stage }); $('status').textContent = '正在听，说完后松开按钮就可以啦。';
  } catch (error) { if (leaving) return; recordError('microphone', error); held = false; setBusy(false); stopTracks(); $('hold').classList.remove('recording'); $('hold').textContent = '按住说话'; $('status').textContent = '没有开启麦克风。请允许录音，或先用打字练习。'; }
}
function finishRecording(event) {
  if (event) event.preventDefault(); if (!held) return; held = false;
  $('hold').classList.remove('recording'); $('hold').textContent = '按住说话';
  if (recorder?.state === 'recording') { setBusy(true); recorder.stop(); }
}
$('hold').addEventListener('pointerdown', beginRecording);
$('hold').addEventListener('contextmenu', event => event.preventDefault());
window.addEventListener('pointerup', event => { if (held) finishRecording(event); });
window.addEventListener('pointercancel', event => { if (held) finishRecording(event); });
$('hold').addEventListener('keydown', event => { if ([' ', 'Enter'].includes(event.key) && !event.repeat) beginRecording(event); });
$('hold').addEventListener('keyup', event => { if ([' ', 'Enter'].includes(event.key)) finishRecording(event); });
window.addEventListener('blur', () => { if (held) finishRecording(); });
$('formalStart').onclick = () => {
  if (busy || held || recorder?.state === 'recording') { $('status').textContent = '请等本次回复和语音完成后，再正式开始。'; return; }
  if (leaving) return;
  // 将热身数据交接给正式页保存，AI 的正式对话上下文仍独立。
  endedAt = new Date().toISOString(); recordEvent('formal_start');
  leaving = true; taskGeneration++; requestController?.abort(); held = false; stopTracks(); clearAudio(); clearWaitingReply(); pendingReveal = null;
  try { sessionStorage.setItem('xiaoxing-warmup-handoff', 'true'); } catch {}
  if (window.XiaoxingRecording) {
    Promise.resolve().then(() => window.XiaoxingRecording.openActivity()).catch(error => { leaving = false; endedAt = null; try { sessionStorage.removeItem('xiaoxing-warmup-handoff'); } catch {} recordError('handoff', error); $('status').textContent = '阶段记录保存失败，请重试：' + error.message; });
  }
  else window.location.assign('/activity');
};
function leavePage() {
  leaving = true; taskGeneration++; held = false; requestController?.abort();
  if (recorder?.state === 'recording') recorder.stop();
  stopTracks(); clearAudio(); clearWaitingReply(); pendingReveal = null;
}
window.addEventListener('beforeunload', leavePage);
window.addEventListener('pagehide', leavePage);
// Visual viewport follows the on-screen keyboard where the browser exposes it.
function fitViewport() { if (window.visualViewport) document.documentElement.style.setProperty('--warmup-viewport', window.visualViewport.height + 'px'); }
window.visualViewport?.addEventListener('resize', fitViewport); fitViewport();
try { const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY)); if (Array.isArray(saved?.history)) { history = saved.history; stage = 'family'; startedAt = saved.startedAt || startedAt; endedAt = saved.endedAt || null; pageEvents = saved.pageEvents || []; errors = saved.errors || []; } } catch {}
if (!history.some(item => item.source === 'greeting')) history.unshift({ role: 'assistant', text: welcome, at: startedAt, source: 'greeting' });
for (const item of history) if (['user', 'assistant'].includes(item.role) && typeof item.text === 'string') message(item.role, item.text, item.speaker);
updateReminder();
recordEvent('page_load');
