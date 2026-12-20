import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('    let resetConfirmation = null;'),html.indexOf('    async function resetChat()'));
function setup(answer=true){
 let asks=0,resets=0,stops=0,guard,copy;
 const controls={startChatBtn:{disabled:false},resetChatBtn:{disabled:false}};
 const context=vm.createContext({window:{parent:{},XiaoxingFinishConfirm:{ask:async(g,c)=>{asks++;guard=g;copy=c;return typeof answer==='function'?answer(g):answer;}},XiaoxingFormalLifecycle:{stopPlayback:()=>stops++}},
 document:{getElementById:id=>controls[id]},isHoldingToTalk:false,isRecognitionRunning:false,isSending:false,pendingAudioLoads:0,
 resetChat:async()=>resets++});vm.runInContext(code,context);
 return {context,controls,get asks(){return asks;},get resets(){return resets;},get stops(){return stops;},get guard(){return guard;},get copy(){return copy;}};
}
test('取消重新开始不调用重置、不暂停、不改变输入状态',async()=>{const p=setup(false);assert.equal(await p.context.requestResetChat(),false);assert.equal(p.resets,0);assert.equal(p.stops,0);assert.equal(p.context.isSending,false);assert.equal(p.controls.startChatBtn.disabled,false);});
test('确认重新开始只执行原重置一次，并在过程中锁住开始和发送',async()=>{
 let done;const gate=new Promise(r=>done=r),p=setup(()=>gate);
 p.context.resetChat=async()=>{assert.equal(p.controls.startChatBtn.disabled,true);assert.equal(p.controls.resetChatBtn.disabled,true);assert.equal(p.context.isSending,true);};
 const a=p.context.requestResetChat(),b=p.context.requestResetChat();assert.equal(a,b);done(true);assert.equal(await a,true);assert.equal(p.asks,1);assert.equal(p.stops,1);assert.equal(p.controls.resetChatBtn.disabled,false);assert.equal(p.context.isSending,false);
 assert.equal(p.copy.title,'确定要重新开始吗？');assert.equal(p.copy.cancel,'继续当前互动');
});
test('录音、识别、AI与音频下载中提供阻止确认的原因，待完成可确认',async()=>{
 const p=setup(false);await p.context.requestResetChat();
 for(const field of ['isHoldingToTalk','isRecognitionRunning','isSending','pendingAudioLoads']){p.context[field]=field==='pendingAudioLoads'?1:true;assert.ok(p.guard());p.context[field]=field==='pendingAudioLoads'?0:false;}
 assert.equal(p.guard(),'');
});
test('重置失败也恢复按钮且允许重试',async()=>{const p=setup();p.context.resetChat=async()=>{throw Error('failed');};await assert.rejects(p.context.requestResetChat(),/failed/);assert.equal(p.controls.resetChatBtn.disabled,false);p.context.resetChat=async()=>{};assert.equal(await p.context.requestResetChat(),true);});
