import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { ALIYUN_VIDEOS, createPlaybackResolver, installAliyunVod } from '../aliyun-vod.js';
const initial = 1800000000000;
function fixture() {
  let time = initial, calls = [];
  const client = { async getPlayInfo(request) {
    calls.push(request);
    return { body: { videoBase: { status: 'Normal' }, playInfoList: { playInfo: [
      { format: 'mp4', encrypt: 0, playURL: `https://example.oss-cn-shanghai.aliyuncs.com/${request.videoId}.mp4?Expires=${time / 1000 + 3600}` },
    ] } } };
  } };
  return { client, calls, now: () => time, advance: ms => { time += ms; } };
}
test('Aliyun resolver allowlists both IDs, requests HTTPS-compatible OSS MP4 and deduplicates/cache refreshes', async () => {
  const f = fixture(), resolve = createPlaybackResolver(f);
  const [a,b] = await Promise.all([resolve('bubble'), resolve('bubble')]);
  assert.deepEqual(a,b); assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].videoId,ALIYUN_VIDEOS.bubble);
  assert.equal(f.calls[0].outputType,'oss'); assert.equal(f.calls[0].formats,'mp4');
  assert.equal(f.calls[0].authTimeout,3600);
  await resolve('smoke'); assert.equal(f.calls[1].videoId,ALIYUN_VIDEOS.smoke);
  f.advance(3541000); await resolve('bubble'); assert.equal(f.calls.length,3);
  await assert.rejects(resolve('arbitrary-video-id'),{status:400});
  await assert.rejects(resolve('__proto__'),{status:400});
});
test('Aliyun missing credentials and failed upstream requests are recoverable, not cached',async()=>{
  await assert.rejects(createPlaybackResolver({env:{}})('bubble'),{status:503});
  let calls=0;
  const resolve=createPlaybackResolver({client:{async getPlayInfo(){calls++;throw new Error('private SDK details');}}});
  await assert.rejects(resolve('bubble'));await assert.rejects(resolve('bubble'));assert.equal(calls,2);
});
test('Aliyun rejects encrypted, non-OSS, expired and unavailable videos',async()=>{
  for(const stream of [
    {format:'mp4',encrypt:1,playURL:'https://example.com/a.mp4'},
    {format:'mp4',playURL:'http://example.com/a.mp4'},
    {format:'mp4',playURL:'https://example.com/a.mp4?Expires=1'},
  ]){
    const resolve=createPlaybackResolver({now:()=>initial,client:{async getPlayInfo(){return {body:{playInfoList:{playInfo:[stream]}}};}}});
    await assert.rejects(resolve('bubble'));
  }
});
test('Aliyun endpoint returns no-store signed URL and hides SDK/credential error details',async()=>{
  const app=express();let fail=false;
  installAliyunVod(app,async topic=>{if(fail)throw new Error('SECRET');return {url:'https://example.com/'+topic,expiresAt:initial};});
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  try{
    const url=`http://127.0.0.1:${server.address().port}/api/video-playback?topic=bubble`;
    const response=await fetch(url);assert.equal(response.headers.get('cache-control'),'no-store');assert.match(response.headers.get('server-timing'),/^vod;dur=/);
    assert.equal((await response.json()).url,'https://example.com/bubble');
    fail=true;const error=await fetch(url);assert.equal(error.status,502);assert.doesNotMatch(await error.text(),/SECRET/);
  }finally{await new Promise(r=>server.close(r));}
});

test('Aliyun OSS HTTP responses are upgraded to HTTPS without changing the signed path/query',async()=>{
 const resolve=createPlaybackResolver({now:()=>initial,client:{async getPlayInfo(){return {body:{playInfoList:{playInfo:[{format:'mp4',encrypt:0,playURL:`http://bucket.oss-cn-shanghai.aliyuncs.com/a.mp4?Expires=${initial/1000+3600}&Signature=example`}]}}};}}});
 const value=await resolve('bubble');assert.equal(value.url,`https://bucket.oss-cn-shanghai.aliyuncs.com/a.mp4?Expires=${initial/1000+3600}&Signature=example`);
});

test('Aliyun credentials path accepts cn-shanghai and numbered regions before creating the SDK client',async()=>{
 for(const region of ['cn-shanghai','ap-southeast-1']){
  const f=fixture();let config;
  const resolve=createPlaybackResolver({env:{ALIYUN_ACCESS_KEY_ID:'test-id',ALIYUN_ACCESS_KEY_SECRET:'test-secret',ALIYUN_VOD_REGION_ID:region},now:f.now,createClient:value=>{config=value;return f.client;}});
  await resolve('bubble');
  assert.equal(config.regionId,region);assert.equal(config.endpoint,`vod.${region}.aliyuncs.com`);assert.equal(f.calls.length,1);
 }
});
test('Aliyun credentials path defaults to cn-shanghai and rejects malformed region endpoints',async()=>{
 const f=fixture();let config;
 const env={ALIYUN_ACCESS_KEY_ID:'test-id',ALIYUN_ACCESS_KEY_SECRET:'test-secret'};
 await createPlaybackResolver({env,now:f.now,createClient:value=>{config=value;return f.client;}})('smoke');
 assert.equal(config.regionId,'cn-shanghai');
 await assert.rejects(createPlaybackResolver({env:{...env,ALIYUN_VOD_REGION_ID:'cn-shanghai.invalid/path'},createClient:()=>{assert.fail('invalid region must not create a client');}})('bubble'),/Invalid VOD region/);
});
