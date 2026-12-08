// Shared warmup guidance for both AI conditions; presentation only.
(() => {
  const note = document.getElementById('warmup-condition-note');
  if (!note) return;
  note.textContent = '家长可以先向小星提一个问题，给小朋友示范一下；然后请小朋友也试着和小星说说话，熟悉如何操作。';
  note.hidden = false;
})();
