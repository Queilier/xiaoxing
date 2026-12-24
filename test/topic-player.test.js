import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code=fs.readFileSync(new URL('../public/topic-player.js',import.meta.url),'utf8');
class Node extends EventTarget {
 constructor(){super();this.dataset={};this.style={setProperty(){}};this.hidden=true;this.children=[];this.currentTime=0;this.duration=20;this.paused=true;this.ended=false;this.played={length:0};}
 setAttribute(){} removeAttribute(name){delete this[name];} appendChild(n){this.children.push(n);} after(){} replaceChildren(){this.children=[];} pause(){this.paused=true;} load(){} play(){this.paused=false;return Promise.resolve();}
}
function setup({mode='polyv',pendingSDK=false,fetch:fetchMock}={}) {
 const players=[],scripts=[],intervals=[];let now=0;
 const factory=options=>{
  const handlers={};const player={options,t:0,duration:20,handlers,destroyed:false,
   on(name,fn){handlers[name]=fn;},emit(name){handlers[name]?.();},destroy(){this.destroyed=true;},
   j2s_getCurrentTime(){return this.t;},j2s_getDuration(){return this.duration;},
   j2s_resumeVideo(){this.emit('s2j_onVideoPlay');},j2s_pauseVideo(){this.emit('s2j_onVideoPause');},j2s_seekVideo(t){this.t=t;this.emit('s2j_onVideoSeek');}
  };players.push(player);return player;
 };
 const window={addEventListener(){},...(pendingSDK?{}:{polyvPlayer:factory})};
 const context=vm.createContext({window,location:{search:mode?'?videoPlayer='+mode:''},URLSearchParams,EventTarget,Event,AbortController,fetch:fetchMock,Date,performance:{now:()=>now},document:{createElement:()=>new Node(),head:{appendChild:s=>scripts.push(s)}},setTimeout:()=>1,clearTimeout(){},setInterval:fn=>{intervals.push(fn);return intervals.length;},clearInterval(){}});
 vm.runInContext(code,context);
 const native=new Node(),media=window.XiaoxingTopicPlayer.get(native);
 const select=async (src='/videos/戳不破的泡泡.mp4')=>{media.src=src;media.hidden=false;await media.load();};
 return {window,native,media,players,scripts,select,intervals,advance(ms){now+=ms;},factory};
}
test('普通入口保留原生MP4播放器，不加载SDK',()=>{
 const p=setup({mode:''});assert.equal(p.media,p.native);assert.equal(p.scripts.length,0);
});
test('两个VID共用适配层，使用官方控制，切换销毁旧实例并忽略迟到和重复结束事件',async()=>{
 const p=setup();await p.select();const first=p.players[0];
 assert.equal(first.options.vid,'b98e26f7ab51ef0af938cfcfac4977c1_b');
 assert.equal(first.options.autoplay,false);assert.equal(first.options.loop,false);assert.equal(first.options.width,'100%');
 first.emit('s2j_onPlayerInitOver');let ended=0,plays=0;
 p.media.addEventListener('ended',()=>ended++);p.media.addEventListener('play',()=>plays++);
 await p.media.play();assert.equal(plays,1);assert.equal(p.media.paused,false);
 p.media.pause();assert.equal(p.media.paused,true);
 await p.select('/videos/烟雾瀑布.mp4');assert.equal(first.destroyed,true);
 first.emit('s2j_onPlayOver');assert.equal(ended,0);
 const second=p.players[1];assert.equal(second.options.vid,'b98e26f7ab536160ddee5b5b99aafe57_b');
 second.emit('s2j_onPlayerInitOver');second.emit('s2j_onVideoPlay');second.emit('s2j_onPlayOver');second.emit('s2j_onPlayOver');assert.equal(ended,1);
 assert.equal(p.players.length,2); // No automatic next topic.
});
test('并发初始化只加载一次SDK，快速切换在SDK到达前不会创建旧实例',async()=>{
 const p=setup({pendingSDK:true});p.media.src='/videos/戳不破的泡泡.mp4';const first=p.media.load();
 p.media.src='/videos/烟雾瀑布.mp4';const second=p.media.load();
 assert.equal(p.scripts.length,1);p.window.polyvPlayer=p.factory;p.scripts[0].onload();await Promise.all([first,second]);
 assert.equal(p.players.length,1);assert.equal(p.players[0].options.vid,'b98e26f7ab536160ddee5b5b99aafe57_b');
});
test('通过官方时间接口累计真实播放范围，拖到末尾不能算完整观看',async()=>{
 const p=setup();await p.select();const player=p.players[0];player.emit('s2j_onPlayerInitOver');await p.media.play();
 for(let t=1;t<=5;t++){p.advance(1000);player.t=t;p.media.sample();}
 assert.equal(p.media.played.end(0),5);
 player.j2s_seekVideo(19);p.media.sample();p.advance(1000);player.t=20;player.emit('s2j_onPlayOver');
 assert.equal(p.media.played.length,2);assert.equal(p.media.played.end(0),5);assert.equal(p.media.played.start(1),19);
});
test('连续完整播放可完成覆盖，包括移动端整数进度的末尾小数',async()=>{
 const p=setup();await p.select();const player=p.players[0];player.duration=20.7;player.emit('s2j_onPlayerInitOver');await p.media.play();
 for(let t=1;t<=20;t++){p.advance(1000);player.t=t;p.media.sample();}
 p.advance(700);player.emit('s2j_onPlayOver');assert.equal(p.media.played.length,1);assert.equal(p.media.played.start(0),0);assert.equal(p.media.played.end(0),20.7);
});
test('SDK错误销毁实例，提供原始MP4回退并继续转发原生播放事件',async()=>{
 const p=setup();await p.select();p.players[0].emit('serverError');assert.equal(p.media.help.hidden,false);assert.equal(p.players[0].destroyed,true);
 p.media.fallback();assert.equal(p.native.src,'/videos/戳不破的泡泡.mp4');assert.equal(p.native.hidden,false);
 let ended=0;p.media.addEventListener('ended',()=>ended++);p.native.dispatchEvent(new Event('ended'));assert.equal(ended,1);
});
test('POLYV播放/暂停/结束沿用TTS协调器，视频播放时不启动语音',async()=>{
 const p=setup();await p.select();const player=p.players[0];player.emit('s2j_onPlayerInitOver');
 vm.runInContext(fs.readFileSync(new URL('../public/speech-coordinator.js',import.meta.url),'utf8'), vm.createContext({globalThis:p.window,queueMicrotask,setTimeout,clearTimeout,performance}));
 class Audio extends EventTarget {constructor(){super();this.starts=0;this.stops=0;}pause(){this.stops++;}load(){}async play(){this.starts++;}}
 const audio=new Audio(), coordinator=new p.window.XiaoxingSpeechCoordinator(audio,p.media,()=>{});
 await p.media.play();await coordinator.play('test.mp3');assert.equal(audio.starts,0);
 p.media.pause();await new Promise(setImmediate);assert.equal(audio.starts,1);
 await p.media.play();assert.ok(audio.stops>0);
 player.emit('s2j_onPlayOver');await new Promise(setImmediate);assert.equal(audio.starts,2);
});

test('Aliyun loads a signed native URL for both topics without autoplay or POLYV SDK',async()=>{
 const requests=[];
 const p=setup({mode:'aliyun',fetch:async url=>{requests.push(url);return {ok:true,json:async()=>({url:'https://example.com/'+url.split('=')[1]+'.mp4',expiresAt:Date.now()+3600000})};}});
 await p.select();assert.equal(p.native.src,'https://example.com/bubble.mp4');assert.equal(p.native.paused,true);assert.equal(p.scripts.length,0);
 let ended=0;p.media.addEventListener('ended',()=>ended++);p.native.dispatchEvent(new Event('ended'));assert.equal(ended,1);
 await p.media.play();assert.equal(p.native.paused,false);p.media.pause();
 await p.select('/videos/烟雾瀑布.mp4');assert.equal(p.native.src,'https://example.com/smoke.mp4');assert.equal(p.native.paused,true);assert.equal(requests.length,2);
 const ranges={length:1,start:()=>0,end:()=>20};p.native.played=ranges;assert.equal(p.media.played,ranges);
});
test('Aliyun rapid switching ignores stale URLs; hiding the player cancels pending selection',async()=>{
 const jobs=[];const p=setup({mode:'aliyun',fetch:()=>new Promise(r=>jobs.push(r))});
 const result=url=>({ok:true,json:async()=>({url,expiresAt:Date.now()+3600000})});
 const first=p.select(),second=p.select('/videos/烟雾瀑布.mp4');
 jobs[1](result('https://example.com/smoke.mp4'));await second;jobs[0](result('https://example.com/bubble.mp4'));await first;
 assert.equal(p.native.src,'https://example.com/smoke.mp4');
 const third=p.select();p.media.hidden=true;jobs[2](result('https://example.com/bubble.mp4'));await third;assert.equal(p.media.hidden,true);assert.equal(p.native.src,undefined);
});
test('Aliyun errors provide explicit original MP4 fallback, replay refreshes expired addresses',async()=>{
 let fail=true,calls=0;
 const p=setup({mode:'aliyun',fetch:async()=>{calls++;if(fail)throw new Error('network');return {ok:true,json:async()=>({url:'https://example.com/new.mp4',expiresAt:Date.now()+3600000})};}});
 await p.select();assert.equal(p.media.error.code,4);assert.equal(p.media.help.hidden,false);
 p.media.fallback();assert.equal(p.native.src,'/videos/戳不破的泡泡.mp4');await p.media.play();assert.equal(p.native.paused,false);
 fail=false;await p.select();p.media.expiresAt=1;await assert.rejects(p.media.play());await new Promise(setImmediate);
 assert.equal(calls,3);assert.equal(p.native.paused,true);assert.equal(p.native.src,'https://example.com/new.mp4');
});
