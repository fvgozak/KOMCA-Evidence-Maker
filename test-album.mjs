import assert from 'node:assert/strict';
import {pageStep} from './auto-page.js';
import {collectRow,browserOps} from './auto.js';
import {evidenceEntries,captureSources} from './common.js';
const track='https://open.spotify.com/track/5ewcEWJdHa2luXbU3U0fii',album='https://open.spotify.com/album/0123456789abcdefghijkl';
const row={track,title:'Broken Metronome',artist:'Hemio',album:'To Those I Love: The Time We Shared',releaseDate:'2025-03-24',code:'QZHNC2564333',credits:true};
const expected={...row,albumURL:album};
let scroll=0;
class N{
 constructor(tag,text='',attrs={},children=[],y=0){Object.assign(this,{tag,innerText:text,textContent:text,attrs,children,y,clicks:0});for(const c of children)c.parent=this;}
 getAttribute(k){return this.attrs[k]??null;}
 get href(){return this.attrs.href;}
 getBoundingClientRect(){return {width:300,height:30,top:this.y-scroll,bottom:this.y-scroll+30,left:0,right:300};}
 getClientRects(){return [this.getBoundingClientRect()];}
 contains(n){return n===this||this.children.some(c=>c.contains(n));}
 matches(s){const m=s.trim().match(/^([\w-]+)?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/);return !!m&&(!m[1]||this.tag===m[1])&&(!m[2]||(m[3]===undefined?this.getAttribute(m[2])!==null:this.getAttribute(m[2])===m[3]));}
 querySelectorAll(q){const found=[];const walk=e=>{for(const c of e.children){if(q.split(',').some(s=>c.matches(s)))found.push(c);walk(c);}};walk(this);return found;}
 querySelector(q){return this.querySelectorAll(q)[0]||null;}
 closest(q){for(let e=this;e;e=e.parent)if(q.split(',').some(s=>e.matches(s)))return e;return null;}
 scrollIntoView(){scroll=this.y-200;}
 click(){this.clicks++;}
}
globalThis.innerHeight=900;globalThis.innerWidth=1400;globalThis.getComputedStyle=()=>({visibility:'visible',display:'block'});
const heading=new N('h1',row.album),footer=new N('p','March 24, 2025',{},[],2500),rows=Array.from({length:18},(_,i)=>new N('div','',{'data-testid':'tracklist-row'},[new N('a',i===17?row.title:'Other '+i,{href:i===17?track:'#'},[],150+i*120)],150+i*120));
const main=new N('main','',{},[heading,new N('span','Hemio'),...rows,footer]);globalThis.document=new N('document','',{},[main]);globalThis.location=new URL(album);
assert.equal(pageStep('album',expected).ok,true);assert.equal(pageStep('album',expected).fullDate,false);assert.equal(pageStep('album-date-seek',expected).ok,true);assert.ok(scroll>0);assert.equal(pageStep('album-date',expected).ok,true);assert.equal(pageStep('album',expected).ok,false);assert.equal(pageStep('album',expected).ok,true);assert.equal(pageStep('album',{...expected,albumURL:track}).ok,false);
main.children=main.children.filter(e=>e!==footer);assert.equal(pageStep('album',expected).ok,true);assert.equal(pageStep('album-date-seek',expected).ok,false);console.log('PASS: 18-track album, offscreen target and date, separate date scroll, missing date does not block, wrong album rejected');
scroll=0;globalThis.location=new URL(track);const more=new N('button','',{'aria-label':'More options for Play Origami'}),play=new N('button','',{'aria-label':'Play Play Origami'}),other=new N('button','',{'aria-label':'More options for Another Track'});const trackMain=new N('main','',{},[new N('h1','Play Origami'),new N('span','Hemio'),more,play,other]);globalThis.document=new N('document','',{},[trackMain]);assert.equal(pageStep('open-menu',{...expected,title:'Play Origami'}).ok,true);assert.equal(more.clicks,1);assert.equal(play.clicks,0);assert.equal(other.clicks,0);assert.equal(pageStep('track-publication',{...expected,title:'Play Origami'}).ok,true);console.log('PASS: Play in title is not a play control; only correct more button clicked; direct track fallback');
let t=0,tab={id:1,url:'about:blank',status:'complete'},saved=[],nav=[],times=[];const png='data:image/png;base64,AA==';const api={windows:{get:async()=>({focused:true})},tabs:{query:async()=>[tab],update:async(_,o)=>{nav.push(o.url);tab.url=o.url;},captureVisibleTab:async()=>{times.push(t);return png;}},scripting:{executeScript:async({args})=>[{result:args[0]==='publication'?{ok:false,album}:args[0]==='album'?{ok:true,fullDate:false}:{ok:true}}]}};
const ops=browserOps({windowId:1,tabId:1,stopped:()=>false,save:async(k,c)=>saved.push([k,c]),progress:()=>{},api,timing:{now:()=>t,sleep:async ms=>t+=ms}});
await collectRow(row,ops);assert.deepEqual(nav,[track,album]);assert.equal(saved.length,1);assert.equal(saved[0][0],'release');assert.equal(saved[0][1].extra.length,1);assert.ok(times[1]-times[0]>=550);const caps=[saved[0][1],{png,url:track,at:'test'}];assert.equal(evidenceEntries(row.code,caps).length,3);assert.equal(captureSources(caps)[0].extra[0].png,undefined);console.log('PASS: existing credits preserved, two original album captures, extra PDF entry and source metadata, rate limit preserved');
