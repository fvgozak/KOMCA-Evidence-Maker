import assert from 'node:assert/strict';import {parseInput,normalize,extractWbbt,spotifyResult,csv,trackURL,extractDeezer,spotifySearchURL} from './batch.js';import {makeZip,utf8,crc32} from './binary.js';import {writeFileSync} from 'node:fs';
const c='USABC2400001',url='https://open.spotify.com/track/0123456789abcdefghijkl';assert.equal(normalize('us-abc-24-00001'),c);assert.equal(parseInput(c+'\nUS-ABC-24-00001\nKRXYZ2600002').length,2);assert.equal(parseInput('ISRC,title,artist,spotify_url\n'+c+',"Moon, Light",Hemio,'+url)[0].title,'Moon, Light');assert.equal(parseInput('ISRC,title\nNOTVALID,USABC2400001').length,0);assert.equal(trackURL(url+'?si=x'),url);assert.equal(trackURL('https://evil.example/track/0123456789abcdefghijkl'),null);const w=extractWbbt({ok:true,data:{results:[{title:'A',isrcs:[c],isrcMatch:'exact'},{title:'B',isrcs:['KRXYZ2600002']} ]},sources:[{name:'MusicBrainz'}],poweredBy:'Powered by WBBT'},c);assert.equal(w.results.length,1);assert.equal(w.sources[0].trim(),'MusicBrainz');assert.equal(spotifyResult({tracks:{items:[{external_ids:{isrc:c},external_urls:{spotify:url}},{external_ids:{isrc:'KRXYZ2600002'},external_urls:{spotify:url}}]}},c).length,1);assert.match(csv([['=bad','a"b']]),/"'=bad","a""b"/);assert.equal(crc32(utf8('123456789')),0xcbf43926);const zip=makeZip([{name:'한글.txt',data:utf8('hello')}]);assert.equal(new DataView(zip.buffer).getUint32(0,true),0x04034b50);if(process.argv[2])writeFileSync(process.argv[2],zip);console.log('PASS: ISRC/CSV, exact WBBT and Spotify matching, URL validation, CSV safety, ZIP CRC');

assert.equal(extractDeezer({id:1,title:'Test',isrc:c,artist:{name:'Hemio'}},c).artist,'Hemio');assert.equal(extractDeezer({error:{code:800}},c),null);assert.throws(()=>extractDeezer({id:1,title:'Test',isrc:'KRXYZ2600002'},c));assert.throws(()=>extractDeezer({error:{code:4}},c));assert.equal(spotifySearchURL({code:c}),'https://open.spotify.com/search/isrc%3A'+c);assert.match(spotifySearchURL({code:c,title:'Moon Light',artist:'Hemio'}),/Moon%20Light%20Hemio$/);console.log('PASS: Deezer exact matching, missing/error separation, Spotify fallback URLs');

const {grooverURL,extractGroover,lookupGroover}=await import('./batch.js');
const code='QT6E82549921', id='20cLeOEAUdfc9ZL5AFXOBp', track='https://open.spotify.com/track/'+id;
const response={results:[{id,name:'Moonlit Walk',artist_name:'Hemio',album_name:'Moonlit Walk',release_date:'2025-11-14',duration_ms:207779,external_url:track,isrc:code}],total:1,limit:10,offset:0};
const u=new URL(grooverURL(code));assert.equal(u.origin,'https://groover.co');assert.equal(u.searchParams.get('q'),'isrc:'+code);assert.equal(u.searchParams.get('full'),'true');assert.throws(()=>grooverURL('x'));
const expected={track,title:'Moonlit Walk',artist:'Hemio',album:'Moonlit Walk',releaseDate:'2025-11-14',durationMs:207779};
assert.deepEqual(extractGroover(response,code),[expected]);assert.deepEqual(extractGroover(response,c),[]);assert.deepEqual(extractGroover({results:[]},code),[]);assert.throws(()=>extractGroover({},code));
assert.deepEqual(extractGroover({results:[response.results[0],response.results[0],{...response.results[0],id:'wrong'},{...response.results[0],external_url:'https://evil.example/track/'+id}]},code),[expected]);
assert.deepEqual(await lookupGroover(code,async(url,opts)=>{assert.equal(url,grooverURL(code));assert.equal(opts.credentials,'omit');return response;}),[expected]);
await assert.rejects(lookupGroover(code,async()=>{throw Error('HTTP 429');}),/429/);console.log('PASS: Groover actual-response fixture, exact ISRC, URL/id validation, duplicate rejection, request construction, error propagation');

const {eligible,collectRow,StopCapture,browserOps}=await import('./auto.js');
const row={...expected,code,match:'exact'};const album='https://open.spotify.com/album/0123456789abcdefghijkl';
assert.equal(eligible(row,'Hemio'),true);assert.equal(eligible(row,'Other'),false);assert.equal(eligible({...row,match:'manual'},'Hemio'),false);assert.equal(eligible({...row,release:true,credits:true},'Hemio'),false);
function fixture({trackDate=false,releaseError=false,stop=false}={}){const calls=[];let current='';return {calls,ops:{navigate:async u=>{calls.push(['navigate',u]);current=u;},url:async()=>current,wait:async a=>{calls.push(['wait',a]);if(stop)throw new StopCapture('stop');if(a==='album'&&releaseError)throw Error('date missing');},probe:async()=>trackDate?{ok:true}:{ok:false,album},capture:async (k,a)=>calls.push(['capture',k,a])}};}
let f=fixture();await collectRow(row,f.ops);assert.deepEqual(f.calls.filter(c=>c[0]==='capture'),[['capture','release','album'],['capture','credits','credits']]);assert.deepEqual(f.calls.filter(c=>c[0]==='navigate').map(c=>c[1]),[track,album,track]);
f=fixture({trackDate:true});await collectRow(row,f.ops);assert.deepEqual(f.calls.filter(c=>c[0]==='capture'),[['capture','release','publication'],['capture','credits','credits']]);
f=fixture();await collectRow({...row,release:true},f.ops);assert.deepEqual(f.calls.filter(c=>c[0]==='capture'),[['capture','credits','credits']]);
f=fixture({releaseError:true});await assert.rejects(collectRow(row,f.ops),/공표: date missing/);assert.deepEqual(f.calls.filter(c=>c[0]==='capture'),[['capture','credits','credits']]);
f=fixture({stop:true});await assert.rejects(collectRow(row,f.ops),StopCapture);assert.equal(f.calls.filter(c=>c[0]==='capture').length,0);
let injected=0;const unfocused={windows:{get:async()=>({focused:false})},tabs:{query:async()=>[{id:8,url:track}],update:async()=>{throw Error('unexpected update')}},scripting:{executeScript:async()=>{injected++;}}};const ops=browserOps({windowId:4,tabId:8,stopped:()=>false,save:()=>{},progress:()=>{},api:unfocused,timing:{focus:5,poll:1}});await assert.rejects(ops.navigate(track),StopCapture);assert.equal(injected,0);
console.log('PASS: automatic collection orchestration, album fallback, partial retry, independent capture failures, focus/stop safety, eligible artist/ISRC filtering');

const {directTrack,needsTrackLookup}=await import('./batch.js');
assert.equal(directTrack(expected),track);
assert.equal(directTrack({track:'https://open.spotify.com/search/Moonlit%20Walk'}),null);
assert.equal(directTrack({title:'Invention in G Major (The Modern Envoy)',artist:'Hemio'}),null);
assert.equal(needsTrackLookup({lookup:'found',match:'exact',track:''}),true);
assert.equal(needsTrackLookup({lookup:'found',match:'unverified',track:''}),true);
assert.equal(needsTrackLookup({...row,lookup:'found'}),false);
assert.equal(needsTrackLookup({lookup:'found',match:'unverified',release:true}),false);
const {readFileSync}=await import('node:fs');
const manager=readFileSync(new URL('./manager.js',import.meta.url),'utf8');
assert.ok(!manager.includes('spotifySearchURL'));
assert.match(manager,/await lookup\(code\);r=await getRow\(code\)/);
assert.match(manager,/chrome\.tabs\.update\(tab.id,\{muted:true,url\}\)/);
assert.match(manager,/url:'about:blank'/);assert.match(manager,/await chrome.tabs.update\(tabId,\{muted:true\}\)/);
console.log('PASS: direct external_url navigation, missing-link retry eligibility, no Spotify search fallback, capture preservation');
