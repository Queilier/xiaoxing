import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../public/activity-toolbar.js',import.meta.url),'utf8');
class Element {
 constructor(){this.children=[];this.attrs={};this.style={setProperty(){}};this.classList={add(){}};}
 append(...nodes){for(const node of nodes){node.remove();node.parent=this;this.children.push(node);}}
 prepend(node){node.remove();node.parent=this;this.children.unshift(node);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(v=>v!==this);this.parent=null;}
 setAttribute(key,value){this.attrs[key]=value;}
 getBoundingClientRect(){return {height:100};}
}
function find(root,id){if(root.id===id)return root;for(const c of root.children){const value=find(c,id);if(value)return value;}return null;}
for(const condition of ['1','2','3'])test(`Condition ${condition} 移动同一个结束按钮，保留禁用状态、事件与状态提示`,()=>{
 const page=new Element(),oldArea=new Element(),button=new Element(),hint=new Element();
 hint.id='finishHint';let clicked=0;button.onclick=()=>clicked++;button.disabled=condition==='3';oldArea.append(button,hint);page.append(oldArea);
 const context=vm.createContext({document:{querySelector:()=>page,createElement:()=>new Element(),getElementById:id=>find(page,id)}});
 vm.runInContext(source,context);context.XiaoxingActivityToolbar.mount(condition,button,hint);
 const toolbar=page.children[0];assert.equal(toolbar.id,'activity-toolbar');assert.equal(oldArea.children.length,0);
 assert.equal(toolbar.children[1].children[0],button);assert.equal(button.disabled,condition==='3');button.onclick();assert.equal(clicked,1);
 assert.equal(toolbar.children[1].children[1].textContent,'两个视频都看完并讨论结束后，再点击这里。');
 assert.equal(toolbar.children[1].children[2],hint);assert.match(button.attrs['aria-describedby'],/finishHint/);
 if(condition==='2')assert.match(toolbar.children[0].textContent,/不要代替孩子提问或回答/);
 if(condition==='3')assert.match(toolbar.children[0].textContent,/不要使用 AI、搜索引擎/);
});
