import test from 'node:test';import assert from 'node:assert/strict';
import '../public/speech-coordinator.js';
class Media extends EventTarget {
 constructor(){super();this.paused=true;this.ended=false;this.calls=0;this.currentTime=0;}
 pause(){this.paused=true;}
 load(){this.currentTime=0;}
 async play(){this.calls++;this.paused=false;}
 emit(name){this.dispatchEvent(new Event(name));}
}
const tick=()=>new Promise(setImmediate);
function setup(){const audio=new Media(),video=new Media(),messages=[];const coordinator=new globalThis.XiaoxingSpeechCoordinator(audio,video,(...args)=>messages.push(args));return {audio,video,messages,coordinator};}
test('语音实际启动才显示文字，视频播放时等待，暂停后只播放一次',async()=>{
 const {audio,video,coordinator}=setup();let shown=0;video.paused=false;
 await coordinator.play('reply1',{show:()=>shown++});assert.equal(audio.calls,0);assert.equal(shown,0);
 video.paused=true;video.emit('pause');await tick();assert.equal(audio.calls,1);assert.equal(shown,1);
 video.emit('play');video.paused=false;assert.equal(audio.paused,true);
 video.paused=true;video.emit('pause');await tick();assert.equal(shown,1);assert.equal(audio.calls,2);
 audio.emit('ended');video.emit('ended');await tick();assert.equal(audio.calls,2);
});
test('切换或取消后旧任务不会因视频结束突然播放',async()=>{
 const {audio,video,coordinator}=setup();video.paused=false;let shown=0;
 await coordinator.play('old',{show:()=>shown++});coordinator.cancel();video.paused=true;video.emit('ended');await tick();assert.equal(audio.calls,0);assert.equal(shown,1);
 await coordinator.play('new');assert.equal(audio.src,'new');assert.equal(audio.calls,1);
});
test('自动播放被阻止时仍显示文字且允许后续手动重试',async()=>{
 const {audio,coordinator}=setup();let shown=0;audio.play=async()=>{throw Error('NotAllowedError');};
 await coordinator.play('reply',{show:()=>shown++});assert.equal(shown,1);
 audio.play=Media.prototype.play;await coordinator.resume();assert.equal(audio.calls,1);assert.equal(shown,1);
});

test('播放启动尚未完成时视频开始，语音仍不得出声或提前展示',async()=>{
 const {audio,video,coordinator}=setup();let resolve,shown=0;
 audio.play=()=>new Promise(r=>{resolve=r;});
 const pending=coordinator.play('reply',{show:()=>shown++});
 video.paused=false;video.emit('play');resolve();await pending;
 assert.equal(audio.paused,true);assert.equal(shown,0);
 audio.play=Media.prototype.play;video.paused=true;video.emit('pause');await tick();assert.equal(shown,1);
});
