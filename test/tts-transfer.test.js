import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { transferSpeech } from '../tts-transfer.js';
async function serve(t, synthesize) {
 const server=http.createServer(async(req,res)=>{
  try {await transferSpeech(res,'合成测试',synthesize);res.addTrailers({'Server-Timing':'tts;dur=20'});res.end();}
  catch {if(res.headersSent)res.destroy();else{res.writeHead(502,{'Content-Type':'application/json'});res.end('{"error":"failed"}');}}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.closeAllConnections();server.close();});
 return `http://127.0.0.1:${server.address().port}`;
}
test('首个音频片段在完整合成结束前开始传输，完整响应保持原始字节',async t=>{
 let complete;const gate=new Promise(resolve=>complete=resolve);
 const first=Buffer.alloc(1100,1),second=Buffer.alloc(1100,2);
 const url=await serve(t,async(text,{onChunk})=>{onChunk(first);await gate;onChunk(second);return Buffer.concat([first,second]);});
 const response=await fetch(url);assert.equal(response.headers.get('Content-Type'),'audio/mpeg');assert.match(response.headers.get('Server-Timing'),/tts_first_audio/);
 const reader=response.body.getReader();const initial=await reader.read();assert.equal(initial.done,false);assert.deepEqual(Buffer.from(initial.value),first);
 complete();const chunks=[Buffer.from(initial.value)];for(;;){const next=await reader.read();if(next.done)break;chunks.push(Buffer.from(next.value));}
 assert.deepEqual(Buffer.concat(chunks),Buffer.concat([first,second]));
});
test('合成中途失败中断响应，完整音频读取失败，不把残缺音频视为成功',async t=>{
 let fail;const gate=new Promise(resolve=>fail=resolve);
 const url=await serve(t,async(text,{onChunk})=>{onChunk(Buffer.alloc(1100,1));await gate;throw new Error('upstream failed');});
 const response=await fetch(url);const blob=response.blob();fail();await assert.rejects(blob);
});
test('首片段之前失败仍返回JSON错误，不伪装成音频',async t=>{
 const url=await serve(t,async()=>{throw new Error('unavailable');});const response=await fetch(url);
 assert.equal(response.status,502);assert.equal(response.headers.get('Content-Type'),'application/json');
});
