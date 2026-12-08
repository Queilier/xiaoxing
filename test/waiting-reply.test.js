import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
function page() {
  const nodes = [];
  const chat = { scrollTop: 0, get scrollHeight() { return nodes.length * 100; }, appendChild(node) { nodes.push(node); } };
  const status = { innerText: '', classList: { toggle() {}, remove() {} } };
  const createElement = () => ({ classList: { add() {} }, setAttribute() {}, removeAttribute() {}, remove() { const i = nodes.indexOf(this); if (i >= 0) nodes.splice(i, 1); } });
  let start, finish;
  const data = { chatHistory: [], errors: [] };
  const context = vm.createContext({
    document: { createElement, getElementById: id => id === 'chatBox' ? chat : status },
    window: { experimentData: data }, console: { error() {} },
    playTTS: async (text, options) => { start = options.onStart; await new Promise(resolve => { finish = resolve; }); },
    showTTSReplayButton() {}, saveExperimentData() {},
  });
  vm.runInContext(html.slice(html.indexOf('    function addMessage('), html.indexOf('    function sanitizeReplyText(')), context);
  vm.runInContext(html.slice(html.indexOf('    let pendingVideoEnded ='), html.indexOf('    async function startChat(')), context);
  return { context, nodes, chat, status, data, start: () => start(), finish: () => finish() };
}
test('等待气泡立即出现并滚到底部，语音开始前隐藏真实回复，开始后原位替换且不保存提示', async () => {
  const p = page();
  vm.runInContext('showWaitingReply(); speechStatus("小星正在准备回答…", true)', p.context);
  const placeholder = p.nodes[0];
  assert.equal(p.nodes.length, 1);
  assert.equal(placeholder.innerText, '小星正在准备回答…');
  assert.equal(p.chat.scrollTop, p.chat.scrollHeight);
  assert.equal(p.status.innerText, '');
  const pending = p.context.speakAssistantReply('真正的回答', undefined, true);
  assert.equal(p.nodes.length, 1);
  assert.equal(placeholder.innerText, '小星正在准备回答…');
  p.start(); p.finish(); await pending;
  assert.equal(p.nodes.length, 1);
  assert.equal(p.nodes[0], placeholder);
  assert.equal(placeholder.innerText, '真正的回答');
  assert.equal(p.data.chatHistory.length, 0);
});
test('语音失败时替换等待气泡并显示原有错误，不遗留加载提示', async () => {
  const p = page();
  p.context.playTTS = async () => { throw new Error('测试失败'); };
  await p.context.speakAssistantReply('回答', undefined, true);
  assert.equal(p.nodes.length, 1);
  assert.equal(p.nodes[0].innerText, '回答');
  assert.match(p.status.innerText, /语音生成或播放失败/);
  assert.equal(vm.runInContext('waitingReplyBubble', p.context), null);
});
test('取消期间清除等待气泡，后续等待不受旧语音回调影响', async () => {
  const p = page();
  const pending = p.context.speakAssistantReply('旧回答', undefined, true);
  p.context.cancelPendingSpeech();
  vm.runInContext('showWaitingReply()', p.context);
  const next = p.nodes.at(-1);
  p.start(); p.finish(); await pending;
  assert.equal(p.nodes.at(-1), next);
  assert.equal(next.innerText, '小星正在准备回答…');
});
