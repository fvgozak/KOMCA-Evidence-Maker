import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./manager.html',import.meta.url),'utf8');
class E {constructor(){this.value='';this.textContent='';this.children=[];this.classList={toggle(){}};this.checked=false;this.hidden=false;}append(...a){this.children.push(...a);}replaceChildren(...a){this.children=a;}scrollIntoView(){}focus(){this.focused=true;}}
const elements=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new E()]));elements.autoArtist.value='Hemio';
globalThis.document={getElementById:id=>elements[id],createElement:()=>new E()};
const code='QT6E82549921',track='https://open.spotify.com/track/20cLeOEAUdfc9ZL5AFXOBp',row={code,title:'Moonlit Walk',artist:'Hemio',track,match:'exact',lookup:'found'};
let store={'batch2-index':[code],['batch2:'+code]:row},requests=0,opens=0,mode='deny',removed=0;
globalThis.chrome={storage:{local:{get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(k=>[k,store[k]])),set:async x=>Object.assign(store,x)},onChanged:{addListener(){}}},permissions:{contains:async()=>false,request:()=>{requests++;if(mode==='throw')throw Error('permission exception');return Promise.resolve(mode!=='deny');},remove:async()=>{removed++;}},windows:{create:async opts=>{opens++;assert.equal(opts.url,'about:blank');throw Error('window creation test failure');}}};
await import('./manager.js');await new Promise(r=>setTimeout(r,0));
// Row click must respond even if ineligible or unchecked; not just main button.
const rowButton=()=>elements.rows.children[0].children[3].children[0];
await rowButton().onclick();assert.match(elements.autoLive.textContent,/확인란/);assert.equal(requests,0);assert.equal(elements.autoLiveBox.hidden,false);console.log('PASS: row click gives visible consent feedback');
elements.autoConsent.checked=true;
await elements.autoAll.onclick();assert.match(elements.autoLive.textContent,/권한이 필요/);assert.equal(elements.autoAll.disabled,false);assert.equal(requests,1);console.log('PASS: denied permission unlocks controls');
mode='throw';await elements.autoAll.onclick();assert.match(elements.autoLive.textContent,/permission exception/);assert.equal(elements.autoAll.disabled,false);console.log('PASS: synchronous Chrome permission error unlocks controls');
mode='grant';store['batch2:'+code]={...row,match:'manual'};await elements.autoAll.onclick();assert.match(elements.autoLive.textContent,/정확 매칭/);assert.equal(opens,0);assert.equal(removed,1);console.log('PASS: unavailable exact link explained, permission returned');
store['batch2:'+code]=row;await elements.autoAll.onclick();assert.equal(opens,1);assert.match(elements.autoLive.textContent,/window creation test failure/);assert.equal(elements.autoAll.disabled,false);assert.match(elements.autoLog.textContent,/Spotify 전용 창 열기 중/);assert.equal(removed,2);console.log('PASS: direct Spotify window request, visible failure, cleanup, retry');
// Exercise the real manager -> browserOps -> collectRow -> storage path with mocked Chrome.
let captures=0,closed=0;
let tab={id:42,url:'about:blank',status:'complete',title:'Moonlit Walk'};
chrome.windows.create=async opts=>{opens++;assert.equal(opts.url,'about:blank');return {id:7,tabs:[tab]};};
chrome.windows.get=async()=>({focused:true,tabs:[tab]});chrome.windows.remove=async()=>{closed++;};
chrome.tabs={query:async()=>[tab],update:async(id,opts)=>{assert.equal(id,42);tab={...tab,...opts};return tab;},captureVisibleTab:async id=>{assert.equal(id,7);captures++;return 'data:image/png;base64,AA==';}};
chrome.scripting={executeScript:async opts=>{assert.equal(opts.target.tabId,42);return [{result:{ok:true}}];}};
await elements.autoAll.onclick();assert.equal(captures,2);assert.equal(tab.muted,true);assert.equal(tab.url,track);assert.equal(store['batch2:'+code].release,true);assert.equal(store['batch2:'+code].credits,true);assert.equal(store['batch2:'+code].approved,false);assert.equal(closed,1);assert.match(elements.autoLive.textContent,/수집 완료 1곡/);assert.equal(elements.autoAll.disabled,false);console.log('PASS: click to direct Spotify window, two mock captures, storage, completion');
