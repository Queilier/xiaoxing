import test from 'node:test';import assert from 'node:assert/strict';
import '../public/phase-messages.js';
import { buildFormalMessages } from '../formal-answer.js';
const helper=globalThis.XiaoxingPhaseMessages;
test('正式模型上下文拒绝显式warmup消息，保留旧版无阶段的正式历史',()=>{
 const messages=buildFormalMessages('原提示词','戳不破的泡泡','为什么？',[
  {role:'user',text:'热身秘密是小兔子',phase:'warmup'},
  {role:'assistant',text:'热身回答',phase:'warmup'},
  {role:'user',text:'正式问题',phase:'formal'},
  {role:'assistant',text:'旧版正式回答'}
 ]);
 assert.doesNotMatch(JSON.stringify(messages),/小兔子|热身回答/);
 assert.match(JSON.stringify(messages),/正式问题|旧版正式回答/);
});
test('标准化消息兼容旧字段、保持角色和原文且支持重复快照',()=>{
 const meta={family_id:'0012',condition:'ai-child',phase:'warmup'};
 const raw=[{role:'assistant',text:'**你好**',at:'2026-12-08T01:00:00Z'}];
 const warmup=helper.merge([],raw,meta);
 assert.deepEqual(warmup[0],{family_id:'0012',condition:'ai-child',phase:'warmup',topic:null,timestamp:'2026-12-08T01:00:00Z',role:'assistant',content:'**你好**'});
 assert.deepEqual(helper.merge(warmup,raw,meta),warmup);
 const all=helper.merge(warmup,[{role:'user',text:'正式提问',t:'2026-12-08T01:01:00Z',topic:'烟雾瀑布'}],{...meta,phase:'formal'});
 assert.equal(all.length,2);assert.equal(all[1].topic,'smoke');assert.equal(all[1].phase,'formal');assert.equal(raw[0].phase,undefined);
});
