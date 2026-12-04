import test from 'node:test';import assert from 'node:assert/strict';
import { markdownToPlainText as plain, renderReplyMarkdown as render } from '../reply-format.js';
import { finishFormalAnswer, QUESTION_FOLLOWUP } from '../formal-answer.js';
test('Markdown加粗斜体标题链接列表转为富文本，朗读保留实际内容',()=>{
 const input='# 泡泡\n\n**为什么不会破？**\n\n- *液膜*\n- [看看说明](https://example.com)';
 const html=render(input); assert.match(html,/<strong>为什么不会破？<\/strong>/);assert.match(html,/<em>液膜<\/em>/);assert.match(html,/<ul>/);
 const text=plain(input);assert.match(text,/泡泡/);assert.match(text,/为什么不会破？/);assert.match(text,/液膜/);assert.match(text,/看看说明/);assert.doesNotMatch(text,/\*|https:|\[|^#/);
});
test('保留数字、标点、转义星号和代码里的实际内容',()=>{
 assert.equal(plain('1. 加入 2 克糖。\n2. 再加水！'),'加入 2 克糖。\n再加水！');
 assert.equal(plain('\\*是符号，2 * 3 = 6。'),'*是符号，2 * 3 = 6。');
 assert.equal(plain('`2 * 3`'),'2 * 3');
 assert.equal(plain('**泡泡** &amp; 水。'),'泡泡 & 水。');
});
test('不能执行模型提供的HTML、脚本链接或事件属性',()=>{
 const html=render('<img src=x onerror=alert(1)>\n\n[点击](javascript:alert%281%29)');
 assert.doesNotMatch(html,/<img|<script|href="javascript:/i);assert.match(html,/&lt;img/);
});
test('先检查Markdown可见内容的结尾，问句不追加，陈述只追加一次',()=>{
 for(const input of ['**泡泡为什么不会破？**','[你觉得呢？](https://example.com)','## 你觉得呢？','- **你觉得呢？**'])assert.equal(finishFormalAnswer(input),input);
 const input='**泡泡有液膜。**';const final=finishFormalAnswer(input);
 assert.equal(final,input+'\n\n'+QUESTION_FOLLOWUP);assert.equal(finishFormalAnswer(final),final);
 assert.equal(plain(final),'泡泡有液膜。\n\n'+QUESTION_FOLLOWUP);
});
