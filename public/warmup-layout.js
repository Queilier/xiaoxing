// Presentation only: no changes to conversation, audio, or experiment data.
(() => {
  const note = document.getElementById('warmup-condition-note');
  if (!note) return;
  let condition;
  try { condition = window.parent.XiaoxingRecording?.condition(); } catch {}
  const notes = {
    '1': '家长可以先示范一次，再让孩子尝试；家长和小朋友都可以与小星互动。',
    '2': '主要由小朋友自己尝试；家长可以提供必要的按钮操作帮助，让孩子自己与小星交流。'
  };
  if (notes[condition]) { note.textContent = notes[condition]; note.hidden = false; }
})();
