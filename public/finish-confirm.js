// One shared confirmation for all formal conditions. No experiment state lives here.
(() => {
  let pending = null;
  window.XiaoxingFinishConfirm = {
    ask(canConfirm = () => '', copy = null) {
      if (pending) return pending;
      pending = new Promise(resolve => {
        const previousFocus = document.activeElement;
        const dialog = document.createElement('dialog');
        dialog.className = 'finish-dialog';
        dialog.setAttribute('aria-labelledby', 'finish-confirm-title');
        dialog.setAttribute('aria-describedby', 'finish-confirm-description finish-confirm-warning');
        dialog.innerHTML = `<button class="finish-dialog__close" type="button" aria-label="取消结束并关闭弹窗">×</button>
<h2 id="finish-confirm-title">确定要结束今天的互动吗？</h2>
<div id="finish-confirm-description"><p>您和孩子还有想讨论的问题吗？</p><p>如果还有，可以继续交流；如果已经讨论完了，就可以结束今天的活动啦！</p></div>
<p id="finish-confirm-warning"><strong>确认结束后，将进入下一环节，无法返回继续讨论。</strong></p>
<p class="finish-dialog__status" role="status"></p>
<div class="finish-dialog__actions"><button type="button" data-action="continue" autofocus>继续讨论</button><button type="button" data-action="confirm">确认结束</button></div>`;
        if (copy) {
          dialog.querySelector('#finish-confirm-title').textContent = copy.title;
          dialog.querySelector('#finish-confirm-description').textContent = copy.body;
          dialog.querySelector('#finish-confirm-warning strong').textContent = copy.warning;
          dialog.querySelector('[data-action=continue]').textContent = copy.cancel;
          dialog.querySelector('[data-action=confirm]').textContent = copy.confirm;
          dialog.querySelector('.finish-dialog__close').setAttribute('aria-label', '取消重新开始并关闭弹窗');
        }
        document.body.append(dialog);
        const confirm = dialog.querySelector('[data-action=confirm]');
        const cancel = dialog.querySelector('[data-action=continue]');
        const status = dialog.querySelector('[role=status]');
        let settled = false, timer, backdrop = null;
        const inertBefore = new Map();
        const update = () => {
          const reason = canConfirm() || '';
          confirm.disabled = Boolean(reason); status.textContent = reason;
          return !reason;
        };
        const settle = answer => {
          if (settled) return;
          settled = true; clearInterval(timer);
          if (dialog.open && typeof dialog.close === 'function') dialog.close();
          dialog.remove(); backdrop?.remove();
          for (const [element, inert] of inertBefore) element.inert = inert;
          pending = null; previousFocus?.focus?.(); resolve(answer);
        };
        cancel.onclick = () => settle(false);
        dialog.querySelector('.finish-dialog__close').onclick = () => settle(false);
        dialog.addEventListener('cancel', event => { event.preventDefault(); settle(false); });
        dialog.addEventListener('close', () => settle(false));
        confirm.onclick = () => { if (update()) { confirm.disabled = true; settle(true); } };
        update(); timer = setInterval(update, 150);
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else {
          backdrop = document.createElement('div'); backdrop.className = 'finish-dialog-backdrop'; document.body.append(backdrop);
          for (const element of document.body.children) if (element !== dialog && element !== backdrop) { inertBefore.set(element, element.inert); element.inert = true; }
          dialog.setAttribute('open', ''); dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
          dialog.addEventListener('keydown', event => {
            if (event.key === 'Escape') { event.preventDefault(); settle(false); }
            if (event.key === 'Tab') {
              const buttons = [...dialog.querySelectorAll('button')].filter(button => !button.disabled);
              const index = buttons.indexOf(document.activeElement);
              event.preventDefault(); buttons[(index + (event.shiftKey ? buttons.length - 1 : 1)) % buttons.length].focus();
            }
          });
        }
        cancel.focus();
      });
      return pending;
    }
  };
})();
