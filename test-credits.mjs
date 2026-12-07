import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pageStep} from './auto-page.js';
import {applePageStep} from './apple-page.js';
// Small DOM fixture: test the serialized scripts, not mocked return values.
class Node {
 constructor(tag,text='',attrs={},children=[]){this.tag=tag;this.innerText=text;this.textContent=text;this.attrs=attrs;this.children=children;this.clicks=0;}
 getAttribute(k){return this.attrs[k]??null;}
 getClientRects(){return [this.getBoundingClientRect()];}
 getBoundingClientRect(){return {width:300,height:200,top:0,left:0,right:300,bottom:200};}
 contains(n){return this===n||this.children.some(c=>c.contains(n));}
 querySelectorAll(q){const matches=(e,s)=>{s=s.trim();const m=s.match(/^([\w-]+)?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/);return !!m&&(!m[1]||e.tag===m[1])&&(!m[2]||(m[3]===undefined?e.getAttribute(m[2])!==null:e.getAttribute(m[2])===m[3]));};const out=[];const walk=e=>{for(const c of e.children){if(q.split(',').some(s=>matches(c,s)))out.push(c);walk(c);}};walk(this);return out;}
 querySelector(q){return this.querySelectorAll(q)[0]||null;}
 click(){this.clicks++;}
}
globalThis.innerHeight=900;globalThis.innerWidth=1400;globalThis.getComputedStyle=()=>({visibility:'visible',display:'block'});
for(const [name,step,url,marker] of [['Spotify',pageStep,'https://open.spotify.com/track/20cLeOEAUdfc9ZL5AFXOBp','track-credits'],['Apple Music',applePageStep,'https://music.apple.com/us/album/example/12345?i=67890','song-credits']]){
 const expected={track:url,title:'Example',artist:'Hemio',composer:'Not the same name'};
 globalThis.location=new URL(url);
 const main=new Node('main','Example Hemio',{},[new Node('h1','Example'),new Node('span','Hemio')]);
 const setup=(text,attrs={'role':'dialog','aria-label':'Credits'},children=[])=>{const panel=new Node('div',text,attrs,children);globalThis.document=new Node('document','',{},[main,panel]);document.body=main;return panel;};
 for(const text of ['Credits\nUnknown','Credits\nPerformed by\nSomeone else','Credits\nWritten by\nDifferent name','크레딧\n정보 없음','Credits']){setup(text);assert.equal(step('credits',expected).ok,true,name+': '+text);assert.equal(step('open-menu',expected).ok,true);assert.equal(step('open-credits',expected).ok,true);}
 setup('No recognized role',{'data-testid':marker});assert.equal(step('credits',expected).ok,true);
 setup('Credits\nOther content',{'role':'dialog'},[new Node('h2','Credits'),new Node('div','Other content',{'role':'dialog'})]);assert.equal(step('credits',expected).ok,true);
 setup('Sign in',{'role':'dialog'});assert.equal(step('credits',expected).blocked,true);
 // Unknown popup does not terminate the entire job, even if credits are not ready.
 setup('Something else',{'role':'dialog'});assert.equal(!!step('credits',expected).ok,false);assert.equal(!!step('credits',expected).blocked,false);
 const credits=setup('Credits');document.children.push(new Node('div','Additional options',{'role':'dialog'}));assert.equal(step('credits',expected).ok,true);assert.equal(!!step('credits',expected).blocked,false);
 document.children.push(new Node('div','Sign in',{'role':'dialog'}));assert.equal(step('credits',expected).blocked,true);
 globalThis.document=new Node('document','',{},[main,new Node('h2','Access denied')]);document.body=main;assert.equal(step('credits',expected).blocked,true);
 console.log('PASS: '+name+' generic dialogs do not halt; explicit login/access restrictions still halt');
 globalThis.document=new Node('document','',{},[main]);document.body=main;assert.equal(!!step('credits',expected).ok,false);
 setup('Credits');globalThis.location=new URL(name==='Spotify'?'https://open.spotify.com/track/0123456789abcdefghijkl':'https://music.apple.com/us/song/example/123');assert.equal(!!step('credits',expected).ok,false);
 console.log('PASS: '+name+' credits UI only; no name, title or role validation; no generic page capture');
}
assert.ok(!readFileSync(new URL('./manager.html',import.meta.url),'utf8').includes('id="autoComposer"'));
assert.ok(!readFileSync(new URL('./auto.js',import.meta.url),'utf8').includes('composer'));
console.log('PASS: automatic composer input and forwarding removed');
