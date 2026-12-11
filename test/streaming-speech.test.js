import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code = fs.readFileSync(new URL('../public/streaming-speech.js',import.meta.url),'utf8');
function setup({supported=true, broken=false}={}) {
 const events=[];
 class Source extends EventTarget {
  static isTypeSupported(){return supported;}
  constructor(){super();this.readyState='open';}
  addSourceBuffer(){
   const buffer=new EventTarget();buffer.appendBuffer=bytes=>{
    if(broken)throw Error('decode');
    events.push(['append',bytes.length]);queueMicrotask(()=>buffer.dispatchEvent(new Event('updateend')));
   };return buffer;
  }
  endOfStream(){events.push(['end']);}
 }
 let source;
 const ctx=vm.createContext({MediaSource:Source,Blob,setTimeout,clearTimeout,URL:{createObjectURL(media){source=media;return 'blob:stream';},revokeObjectURL(){events.push(['dispose']);}}});
 vm.runInContext(code,ctx);
 return {receive:ctx.XiaoxingStreamingSpeech.receive,events,onSource:()=>{events.push(['play']);queueMicrotask(()=>source.dispatchEvent(new Event('sourceopen')));}};
}
function response(){let control;const r=new Response(new ReadableStream({start(c){control=c;}}));return {r,control};}
const tick=()=>new Promise(setImmediate);
test('流式播放在响应结束之前启动，所有字节保留用于重播，无重复请求',async()=>{
 const p=setup(),{r,control}=response();let completed=false;
 const result=p.receive(r,{onSource:p.onSource}).then(v=>{completed=true;return v;});
 control.enqueue(new Uint8Array(1200));await tick();
 assert.equal(completed,false);assert.ok(p.events.some(e=>e[0]==='play'));assert.ok(p.events.some(e=>e[0]==='append'));
 control.enqueue(new Uint8Array(500));control.close();const out=await result;
 assert.equal(out.streaming,true);assert.equal(out.blob.size,1700);assert.deepEqual(p.events.at(-1),['end']);
});
test('不支持MP3 MSE的浏览器直接返回完整音频',async()=>{
 const p=setup({supported:false});const out=await p.receive(new Response(new Uint8Array(1500)),{onSource:p.onSource});
 assert.equal(out.streaming,false);assert.equal(out.blob.size,1500);assert.equal(p.events.length,0);
});
test('解码不支持时回退同一次请求的完整音频',async()=>{
 const p=setup({broken:true});const out=await p.receive(new Response(new Uint8Array(1500)),{onSource:p.onSource});
 assert.equal(out.streaming,false);assert.equal(out.blob.size,1500);assert.ok(p.events.some(e=>e[0]==='dispose'));
});
test('取消后停止追加和播放，仍接收完整字节以完成原有保存',async()=>{
 const p=setup(),{r,control}=response();let dispose,current=true;
 const pending=p.receive(r,{onSource:p.onSource,register:fn=>dispose=fn,isCurrent:()=>current});
 control.enqueue(new Uint8Array(1200));await tick();current=false;dispose();const count=p.events.length;
 control.enqueue(new Uint8Array(500));control.close();const out=await pending;
 assert.equal(out.streaming,false);assert.equal(out.blob.size,1700);assert.equal(p.events.length,count);
});
test('网络中断停止流式音频并抛错，不将截断内容当作成功音频',async()=>{
 const p=setup(),{r,control}=response();let stopped=0;
 const pending=p.receive(r,{onSource:p.onSource,onStop:()=>stopped++});
 control.enqueue(new Uint8Array(1200));await tick();control.error(Error('interrupted'));
 await assert.rejects(pending,/interrupted/);assert.equal(stopped,1);
});
test('记录包装立即交付音频响应，完成记录仍计入pending并等待完整字节',async()=>{
 const controller=fs.readFileSync(new URL('../public/cloud-recording-client.js',import.meta.url),'utf8');
 const code=controller.slice(controller.indexOf('  async function captureFetch('),controller.indexOf('  window.fetch = captureFetch;'));
 const {r,control}=response(),records=[];
 const context=vm.createContext({URL,location:{href:'http://localhost/',pathname:'/activity'},active:true,pending:0,
 crypto:{randomUUID:()=> 'synthetic-request'},performance,record:async v=>records.push(v),nativeFetch:async()=>r,
 document:{getElementById:()=>null}});
 vm.runInContext(code,context);
 // Use an audio content type, as the actual TTS endpoint does.
 r.headers.set('Content-Type','audio/mpeg');
 const returned=await context.captureFetch('/api/tts?transfer=progressive',{body:'{}'});
 assert.equal(returned,r);assert.equal(context.pending,1);assert.equal(records.some(v=>v.kind==='ai_audio_generated'),false);
 control.enqueue(new Uint8Array(1500));control.close();await returned.arrayBuffer();
 for(let i=0;i<10&&context.pending;i++)await tick();
 assert.equal(context.pending,0);assert.equal(records.filter(v=>v.kind==='ai_audio_generated').length,1);
});
