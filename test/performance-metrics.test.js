import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source = fs.readFileSync(new URL('../public/performance-metrics.js', import.meta.url), 'utf8');
test('性能导出只允许数值与两个主题标签，不收集身份、正文、音频或完整URL', () => {
 const context = vm.createContext({window:{}, performance:{now:()=>42}, document:{getElementById:()=>null,documentElement:{}}, MutationObserver:class {observe(){}}});
 vm.runInContext(source,context);
 const api=context.window.XiaoxingPerformance;
 api.record('tts_audio_received',{milliseconds:123,downloadMs:20,serverTiming:'tts;dur=70',family_id:'private',text:'private',audio:'private',url:'private'});
 api.record('unknown',{milliseconds:1});
 const output=JSON.parse(api.export());
 assert.deepEqual(output.events,[{type:'tts_audio_received',elapsedMs:42,milliseconds:123,downloadMs:20,serverMs:70}]);
 for(let i=0;i<350;i++)api.record('video_metadata',{topic:'bubble',milliseconds:i});
 assert.equal(JSON.parse(api.export()).events.length,300);
 assert.equal(api.export().includes('private'),false);
});
