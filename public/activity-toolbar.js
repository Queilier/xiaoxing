// Move the existing finish control; eligibility and click handlers remain owned by each page.
globalThis.XiaoxingActivityToolbar = {
  mount(condition, button, statusHint) {
    const page = document.querySelector('.page');
    if (!page || !button) return;
    document.getElementById('activity-toolbar')?.remove();
    const messages = {
      '1': '家长和小朋友都可以自由与小星交流，也可以互相讨论、分享想法。',
      '2': '主要由小朋友独立与小星交流。家长可以帮助操作设备，但请不要代替孩子提问或回答。',
      '3': '请家长和孩子自然交流、分享想法，讨论时不要使用 AI、搜索引擎或其他外部资料。',
    };
    const bar = document.createElement('section');
    bar.id = 'activity-toolbar'; bar.className = 'activity-toolbar'; bar.setAttribute('aria-label', '互动要求与结束操作');
    const note = document.createElement('p'); note.className = 'activity-toolbar-note'; note.textContent = messages[condition] || '';
    if (condition === '2') {
      const detail = document.createElement('span'); detail.className = 'activity-toolbar-detail';
      detail.textContent = '请让孩子自己思考和组织答案。'; note.append(detail);
    }
    const actions = document.createElement('div'); actions.className = 'activity-toolbar-actions';
    button.className = 'activity-finish-button'; button.type = 'button';
    const hint = document.createElement('p'); hint.id = 'activity-finish-instruction'; hint.className = 'activity-finish-instruction';
    hint.textContent = '两个视频都看完并讨论结束后，再点击这里。';
    button.setAttribute('aria-describedby', [hint.id, statusHint?.id].filter(Boolean).join(' '));
    actions.append(button, hint);
    if (statusHint) { statusHint.className = 'activity-finish-status'; actions.append(statusHint); }
    bar.append(note, actions); page.prepend(bar); page.classList.add('has-activity-toolbar');
    const measure = () => page.style.setProperty('--activity-toolbar-height', `${bar.getBoundingClientRect().height}px`);
    if (globalThis.ResizeObserver) new ResizeObserver(measure).observe(bar);
    measure();
  },
};
