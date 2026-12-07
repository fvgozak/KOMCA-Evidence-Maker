import assert from 'node:assert/strict';
import {browserOps,collectRow,StopCapture} from './auto.js';
const track='https://open.spotify.com/track/20cLeOEAUdfc9ZL5AFXOBp';
const track2='https://open.spotify.com/track/0123456789abcdefghijkl';
const row={track,title:'Moonlit Walk',artist:'Hemio',match:'exact',code:'QT6E82549921'};
function fixture(){let time=0,tab={id:1,url:track,status:'complete'},focus=true,active=1,stop=false,hook=()=>{},onCapture=()=>{},onProbe=()=>({ok:true}),loading=false;const logs=[],saved=[],nav=[];let probes=0,captures=0;
 const api={windows:{get:async()=>({focused:focus})},tabs:{query:async()=>[{...tab,id:active}],update:async(_,o)=>{nav.push(o.url);tab={...tab,url:o.url,status:loading?'loading':'complete'};},captureVisibleTab:async()=>{captures++;onCapture();return 'data:image/png;base64,AA==';}},scripting:{executeScript:async({args})=>{probes++;return [{result:onProbe(args[0])}];}}};
 const make=()=>browserOps({windowId:1,tabId:1,stopped:()=>stop,save:async(k,c)=>saved.push([k,c]),progress:s=>logs.push(s),api,timing:{now:()=>time,sleep:async ms=>{time+=ms;hook(time);},focus:2000,load:1000,step:1000,poll:100,settle:10}});
 return {make,logs,saved,nav,get probes(){return probes},get captures(){return captures},set focus(v){focus=v},set active(v){active=v},set hook(v){hook=v},set stop(v){stop=v},set onCapture(v){onCapture=v},set onProbe(v){onProbe=v},set loading(v){loading=v},set url(v){tab.url=v}};
}
let f=fixture();f.focus=false;f.hook=t=>{if(t>=300)f.focus=true;};await collectRow(row,f.make());assert.equal(f.saved.length,2);assert.ok(f.logs.some(x=>x.includes('일시정지')));assert.ok(f.logs.some(x=>x.includes('재개')));console.log('PASS: focus loss pauses and resumes without losing either screenshot');
f=fixture();f.active=2;f.hook=t=>{if(t>=300)f.active=1;};await collectRow(row,f.make());assert.equal(f.saved.length,2);console.log('PASS: other active tab is never captured, original tab resumes');
f=fixture();f.focus=false;await assert.rejects(collectRow(row,f.make()),StopCapture);assert.equal(f.probes,0);assert.equal(f.captures,0);console.log('PASS: focus timeout safely stops without accessing another screen');
f=fixture();f.focus=false;f.hook=t=>{if(t>=300)f.stop=true;};await assert.rejects(collectRow(row,f.make()),/사용자 중지/);assert.equal(f.captures,0);console.log('PASS: user stop during focus pause');
f=fixture();f.loading=true;const first=f.make();await assert.rejects(collectRow(row,first),e=>!(e instanceof StopCapture)&&/이 곡만/.test(e.message));f.loading=false;await collectRow({...row,track:track2},f.make());assert.equal(f.saved.length,2);assert.deepEqual(f.nav,[track,track2]);console.log('PASS: loading timeout is row-local and next track succeeds');
f=fixture();f.onProbe=()=>({blocked:true,reason:'접근 제한'});await assert.rejects(collectRow(row,f.make()),StopCapture);assert.equal(f.captures,0);console.log('PASS: access restriction remains a hard stop');
f=fixture();f.onCapture=()=>{if(f.captures===1){f.focus=false;f.hook=()=>{f.focus=true;};}};await collectRow(row,f.make());assert.equal(f.captures,3);assert.equal(f.saved.length,2);console.log('PASS: screenshot discarded if focus changes during capture');
f=fixture();let pub=0;f.onProbe=a=>a==='publication'?{ok:++pub>=3,reason:'waiting'}:{ok:true};await collectRow(row,f.make());assert.equal(f.saved.length,2);console.log('PASS: late publication metadata can load before fallback');
