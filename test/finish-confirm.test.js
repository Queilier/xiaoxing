import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const controller=fs.readFileSync(new URL('../public/cloud-recording-client.js',import.meta.url),'utf8');
const start=controller.indexOf('  let finishConfirmation = null;');
const end=controller.indexOf('  async function restore()',start);
function page(condition,{confirm=true,busy=false,pending=0}={}) {
 const records=[],events=[],paused=[],saved={condition,chatHistory:[{role:'user',text:'已有记录'}]};
 const activity={location:{pathname:condition==='3'?'/parent-child.html':'/activity'},experimentData:saved,
  XiaoxingFormalLifecycle:{finishBlockedReason:()=>busy?'busy':'',stopPlayback:()=>paused.push('pause')}};
 const ui={};for(const name of ['stop','panel','input','start'])ui[name]={disabled:false,hidden:false};
 const frame={contentWindow:activity,style:{}};
 let askCount=0,answer=confirm;
 const context=vm.createContext({...ui,window:{XiaoxingFinishConfirm:{ask:async guard=>{askCount++;if(guard())return false;return typeof answer==='function'?answer():answer;}}},
 document:{getElementById:()=>frame},active:true,finishing:false,finishRequested:false,guided:true,pending,writes:Promise.resolve(),
 current:{document:{},ready:false},structuredClone,record:async event=>records.push(event),snapshotMessages:()=>events.push('snapshot'),
 flush:async()=>events.push('upload'),say:()=>{},setTimeout:fn=>{context.pending=0;queueMicrotask(fn);},
 });
 vm.runInContext(controller.slice(start,end),context);
 return {context,records,events,paused,saved,frame,answer(value){answer=value;},get asks(){return askCount;}};
}
for(const condition of ['1','2','3']) {
 test(`Condition ${condition} 取消只关闭确认，不暂停、不保存、不跳转`,async()=>{
  const p=page(condition,{confirm:false});let before=0;
  assert.equal(await p.context.requestFinish(()=>before++),false);
  assert.equal(before,0);assert.equal(p.context.active,true);assert.equal(p.frame.style.display,undefined);
  assert.equal(p.paused.length,0);assert.equal(p.records.length,0);assert.equal(p.events.length,0);
  assert.equal(p.saved.chatHistory[0].text,'已有记录');
 });
 test(`Condition ${condition} 确认后复用原结束流程，重复点击只提交一次`,async()=>{
  const p=page(condition,{pending:1});let resolve;const gate=new Promise(r=>resolve=r);p.answer(()=>gate);let before=0;
  const first=p.context.requestFinish(()=>before++),second=p.context.requestFinish(()=>before++);
  assert.equal(first,second);resolve(true);assert.equal(await first,true);
  assert.equal(p.asks,1);assert.equal(before,1);assert.equal(p.paused.length,1);
  assert.equal(p.records.filter(e=>e.kind==='session_end').length,1);
  assert.deepEqual(p.events,['snapshot','upload']);assert.equal(p.context.current.ready,true);
  assert.equal(p.context.current.document.experimentData.chatHistory[0].text,'已有记录');
  assert.equal(await p.context.requestFinish(),false);
 });
}
test('处理语音或AI回复时不能确认结束，不更改正在进行的工作',async()=>{
 const p=page('1',{busy:true});assert.equal(await p.context.requestFinish(),false);assert.equal(p.paused.length,0);assert.equal(p.context.active,true);
});
test('结束前回调失败时可重试，不重复调用保存流程',async()=>{
 const p=page('3');assert.equal(await p.context.requestFinish(()=>{throw new Error('failed');}),false);
 assert.equal(p.records.length,0);assert.equal(await p.context.requestFinish(),true);
});
test('正式页结束安全状态覆盖录音、识别、AI生成和音频下载',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const code=html.slice(html.indexOf('    window.XiaoxingFormalLifecycle ='),html.indexOf('    async function resetChat()'));
 const context=vm.createContext({window:{},isHoldingToTalk:false,isRecognitionRunning:false,isSending:false,pendingAudioLoads:0});vm.runInContext(code,context);
 for(const field of ['isHoldingToTalk','isRecognitionRunning','isSending','pendingAudioLoads']){
  context[field]=field==='pendingAudioLoads'?1:true;assert.ok(context.window.XiaoxingFormalLifecycle.finishBlockedReason());context[field]=field==='pendingAudioLoads'?0:false;
 }
 assert.equal(context.window.XiaoxingFormalLifecycle.finishBlockedReason(),'');
});
test('Condition 3仍需两个完整视频；取消确认不暂停视频、不写完成记录',async()=>{
 const code=fs.readFileSync(new URL('../public/parent-child.js',import.meta.url),'utf8');
 const fragment=code.slice(code.indexOf('  finish.onclick = async () => {'),code.lastIndexOf('})();'));
 let calls=0,pauses=0,logs=0,updates=0,confirmed=false;
 const context=vm.createContext({finish:{disabled:false},window:{experimentData:{completedTopics:['a']}},topics:['a','b'],video:{pause(){pauses++;}},log:async()=>logs++,updateFinish:()=>updates++,host:{finish:async callback=>{calls++;if(confirmed){await callback();return true;}return false;}}});
 vm.runInContext(fragment,context);
 await context.finish.onclick();assert.equal(calls,0);
 context.window.experimentData.completedTopics.push('b');await context.finish.onclick();
 assert.equal(calls,1);assert.equal(pauses,0);assert.equal(logs,0);assert.equal(context.finish.disabled,false);assert.equal(updates,1);
 confirmed=true;await context.finish.onclick();assert.equal(pauses,1);assert.equal(logs,1);assert.equal(context.finish.disabled,true);
});
