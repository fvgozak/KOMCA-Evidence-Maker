import {engineRequest,makeHeadlessRows,validCap,HEADLESS_KEY,nativeEngine} from './headless-client.js';
import {hostOS,installCommand} from './install-command.js';
import {evidenceEntries,captureSources} from './common.js';
import {appleURL,lookupApple} from './apple.js';
import {eligibilityReason,eligible,collectRow,browserOps,StopCapture} from './auto.js';
import {ACTIVE,INDEX,PREFIX,get,put,getRow,putRow,listRows,capKey,parseInput,trackURL,extractDeezer,lookupGroover,grooverURL,lookupPermissions,LOOKUP_HOSTS,directTrack,needsTrackLookup,spotifyResult,fetchJSON,sleep,csv} from './batch.js';
import {safeName,status,download,imageBytes,labels} from './common.js';
import {makePDF} from './pdf.js';import {makeZip,utf8} from './binary.js';
const $=s=>document.getElementById(s);let autoRunning=false,autoStopping=false,running=false,stopping=false,exporting=false,reviewCode='',reviewSeq=0,reviewTrigger=null,lastDeezer=0,lastGroover=0,renderSeq=0;const say=(s,e=false)=>status($('status'),s,e);const kinds=['release','credits'];const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};const button=(s,fn,disabled=false)=>{const x=el('button',s);x.disabled=disabled;x.onclick=()=>Promise.resolve().then(fn).catch(e=>say(e.message,true));return x;};
const collected=r=>!!(r.release&&r.credits);
function inFilter(r){const q=$('filter').value.toLowerCase(),mode=$('captureFilter').value;return [r.code,r.title,r.artist,r.album].join(' ').toLowerCase().includes(q)&&(mode==='missing'?!collected(r):mode==='done'?collected(r):true);}
function summary(r){return [r.code,r.title,r.artist,r.album,r.releaseDate,r.lookup,r.match,r.track,r.release?'yes':'',r.credits?'yes':'',r.approved?'yes':'',[r.error,r.captureError].filter(Boolean).join(' / '),(r.sources||[]).join('; '),r.poweredBy||'',r.appleTrack||'',r.appleMatch||''];}const headers=['ISRC','title','artist','album','releaseDate','lookup','match','spotify_url','release_capture','credits_capture','reviewed','error','sources','attribution','apple_music_url','apple_match'];
async function render(){const seq=++renderSeq;const rows=await listRows();if(seq!==renderSeq)return;const busy=running||exporting||autoRunning;for(const id of ['import','lookup','next','export','reset','csv','appleLookup'])$(id).disabled=busy; $('stop').disabled=!running||stopping; $('autoAll').disabled=busy; $('autoStop').disabled=!autoRunning||autoStopping; const stats=[['전체',rows.length],['메타데이터 조회 성공',rows.filter(r=>r.lookup==='found').length],['Spotify 정확 매칭',rows.filter(r=>r.match==='exact').length],['수집 완료',rows.filter(collected).length],['미수집',rows.filter(r=>!collected(r)).length]];$('stats').replaceChildren(...stats.map(([k,n])=>el('span',`${k} ${n}`)));const q=$('filter').value.toLowerCase();const body=$('rows');body.replaceChildren();for(const r of rows.filter(inFilter)){const tr=el('tr'),a=el('td'),b=el('td'),c=el('td'),d=el('td');a.append(el('strong',r.title||'(곡명 미확인)'),el('p',r.code,'muted'),el('p',[r.artist,r.album,r.releaseDate].filter(Boolean).join(' · '),'muted'));b.append(el('p',({found:'조회 완료',pending:'미조회',missing:'조회 결과 없음',error:'조회 실패'})[r.lookup]||r.lookup),el('p',({exact:'Spotify ISRC 정확 매칭',manual:'사용자 확인 링크',unverified:'링크 미검증'})[r.match]||r.match,'muted'));if(r.error)b.append(el('p',r.error,'error'));if(r.captureError)c.append(el('p',r.captureError,'error'));if(r.sources?.length)b.append(el('p',r.sources.join(' / '),'muted'),el('p',r.poweredBy,'muted'));if(directTrack(r)){const link=el('a','Spotify 트랙');link.href=directTrack(r);link.target='_blank';link.rel='noreferrer';b.append(link);}if(r.appleTrack){const link=el('a','Apple Music 곡');link.href=r.appleTrack;link.target='_blank';link.rel='noreferrer';b.append(el('p',r.appleMatch==='exact'?'Apple ISRC 정확 매칭':r.appleMatch==='manual'?'Apple 사용자 확인 링크':'Apple 링크 미검증 · 직접 확인 필요','muted'),link);}if(r.appleError)b.append(el('p',r.appleError,'error'));c.append(el('p',`${r.release?'✓':'○'} 공표  ${r.credits?'✓':'○'} 크레딧`),el('p',collected(r)?'수집 완료':'자료 누락','muted'));const autoBtn=el('button','자동 캡처');const reason=eligibilityReason(r,$('autoArtist').value,platformChoice());autoBtn.disabled=busy||collected(r);autoBtn.title=reason||'이 곡 자동 캡처 시작';autoBtn.onclick=()=>startAuto(r.code);d.append(autoBtn,button('미리보기',()=>review(r.code),!r.release&&!r.credits));const more=el('details');more.append(el('summary','기타 작업'),el('p',reason||'자동 캡처 가능','muted'),button(directTrack(r)?'Spotify 직접 열기':'트랙 주소 조회 후 열기',()=>openRow(r.code),busy),button('링크 설정',()=>editLink(r.code),busy),button('Groover 확인',()=>openGroover(r.code),busy),button('Apple 링크 설정',()=>editApple(r.code),busy),button('Apple Music 열기',()=>openApple(r.code),busy));d.append(more);tr.append(a,b,c,d);body.append(tr);}if(!rows.length){const tr=el('tr'),td=el('td','ISRC 목록을 추가하세요.','muted');td.colSpan=4;tr.append(td);body.append(tr);}}
async function add(){const f=$('file').files[0];let s=$('codes').value;if(f){if(f.size>5*1024*1024)throw Error('CSV 최대 5MB');const bytes=await f.arrayBuffer();try{s+='\n'+new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{s+='\n'+new TextDecoder('euc-kr').decode(bytes);}}// parse independently so CSV headers remain valid
const input=[...parseInput($('codes').value),...(f?parseInput(s.slice($('codes').value.length+1)):[])];if(!input.length)throw Error('유효한 ISRC가 없습니다.');const idx=await get(INDEX)||[],set=new Set(idx);let n=0,updated=0;for(const r of input){if(set.has(r.code)){const old=await getRow(r.code);if(old){let changed=false;for(const k of ['title','artist'])if(r[k]&&!old[k]){old[k]=r[k];changed=true;}if(r.appleTrack&&!old.appleTrack){old.appleTrack=r.appleTrack;old.appleMatch='unverified';changed=true;}if(r.track&&!old.track&&!old.release&&!old.credits){old.track=r.track;old.match='unverified';changed=true;}if(changed){await putRow(old);updated++;}}continue;}await putRow(r);idx.push(r.code);set.add(r.code);n++;}await put(INDEX,idx);$('codes').value='';$('file').value='';say(`${n}곡 추가, ${updated}곡 정보 보완, ${input.length-n-updated}건 중복 제외`);await render();}
async function lookup(code=null){
 if(running||exporting||autoRunning)return;running=true;stopping=false;
 let token=$('token').value.trim().replace(/^Bearer\s+/i,'');const market=$('market').value.trim().toUpperCase();const deezer=$('deezer').checked;let deezerBlocked=false,grooverBlocked=false;
 await render();try{
 const perms=await refreshLookupPermissions();if(!perms.groover&&!((token&&perms.spotify)||(deezer&&perms.deezer))){say('조회 사이트 권한이 없습니다. 조회 권한 허용 버튼을 누르세요.',true);return;}
 const rows=(await listRows()).filter(r=>(!code||r.code===code)&&needsTrackLookup(r));
 for(let i=0;i<rows.length&&!stopping;i++){
  const r=await getRow(rows[i].code);if(!r)continue;say(`${i+1}/${rows.length} · ${r.code} 조회 중`);
  const errors=[];let found=r.lookup==='found',attempted=false,failed=false;
  const fill=(x,source)=>{for(const k of ['title','artist','album','releaseDate','durationMs'])if(x[k])r[k]=x[k];r.sources=[source];r.poweredBy='';r.lookup='found';found=true;};
  const match=(matches,source)=>{const x=matches.find(m=>m.track===r.track)||matches[0];r.track=x.track;r.match='exact';fill(x,source);if(matches.length>1)errors.push('동일 ISRC 복수 발매: 화면 확인 필요');};
  if((r.match!=='exact'||!directTrack(r))&&!grooverBlocked){attempted=true;try{
   await sleep(Math.max(0,2500-(Date.now()-lastGroover)));if(stopping)break;lastGroover=Date.now();
   const matches=await lookupGroover(r.code);if(matches.length)match(matches,'Groover ISRC 검색 (Spotify)');else errors.push('Groover 정확 매칭 없음');
  }catch(e){failed=true;errors.push('Groover '+e.message);if(e.code==='HOST_PERMISSION'||e.code==='NETWORK'||[401,403,429,503].includes(e.status)){grooverBlocked=true;errors.push('Groover 일시 중단: 접근 제한 또는 서비스 오류. 나중에 재조회하세요.');}}}
  if(!stopping&&token&&(r.match!=='exact'||!directTrack(r))){attempted=true;try{const qs=new URLSearchParams({q:'isrc:'+r.code,type:'track',limit:'10'});if(/^[A-Z]{2}$/.test(market))qs.set('market',market);const matches=spotifyResult(await fetchJSON('https://api.spotify.com/v1/search?'+qs,{headers:{Authorization:'Bearer '+token}}),r.code);if(matches.length)match(matches,'Spotify Web API');else errors.push('Spotify 정확 매칭 없음');}catch(e){failed=true;errors.push('Spotify '+e.message);if(e.code==='HOST_PERMISSION'||e.code==='NETWORK'||[401,403,429].includes(e.status)){token='';errors.push('이번 조회에서 Spotify API 중단');}}}
  if(!found&&deezer&&!deezerBlocked&&!stopping){attempted=true;try{await sleep(Math.max(0,2200-(Date.now()-lastDeezer)));if(stopping)break;lastDeezer=Date.now();const x=extractDeezer(await fetchJSON('https://api.deezer.com/track/isrc:'+r.code),r.code);if(x)fill(x,'Deezer ISRC (실험)');else errors.push('Deezer 조회 결과 없음');}catch(e){failed=true;errors.push('Deezer '+e.message);if(e.code==='HOST_PERMISSION'||e.code==='NETWORK'||[401,403,429].includes(e.status)){deezerBlocked=true;errors.push('이번 조회에서 Deezer 중단');}}}
  if(!found){r.lookup=attempted?(failed?'error':'missing'):'pending';if(!attempted)errors.push('자동 조회원 중단: 다음 일괄 조회에서 재시도');}
  r.error=errors.join(' / ');await putRow(r);await render();
  if(grooverBlocked&&!token&&(!deezer||deezerBlocked)){say('Groover 조회가 일시 중단되었습니다. 저장된 결과는 유지됩니다.');return;}
 }
 say(stopping?'조회 중지. 저장된 결과는 유지됩니다.':'조회 종료. 미확인 곡은 다시 조회하거나 링크를 직접 설정하세요.');
 }finally{running=false;stopping=false;await render();}
}
async function openGroover(code){const r=await getRow(code);if(!r)throw Error('곡 없음');await put(ACTIVE,code);await chrome.tabs.create({url:grooverURL(code)});say(`${r.title||code} · Groover의 해당 ISRC JSON을 직접 확인하세요.`);}
async function openRow(code){let r=await getRow(code);if(!r)throw Error('곡을 찾을 수 없습니다.');if(!directTrack(r)&&needsTrackLookup(r)){await lookup(code);r=await getRow(code);}const url=directTrack(r);if(!url)throw Error('정확한 Spotify 트랙 주소를 확보하지 못했습니다. '+(r?.error||'일괄 조회 또는 링크 설정을 이용하세요.')+' (검색 페이지로 이동하지 않습니다.)');await put(ACTIVE,code);const tab=await chrome.tabs.create({url:'about:blank'});await chrome.tabs.update(tab.id,{muted:true,url});say(`${r.title||code} · Spotify 트랙 직접 열기 완료. 확장 아이콘을 누르세요.`);}
async function editLink(code){const r=await getRow(code);const v=prompt('Spotify 트랙 공유 링크를 입력하세요. (수동 확인)',r.track||'');if(v===null)return;const url=trackURL(v);if(!url)throw Error('유효한 open.spotify.com/track/ 링크가 아닙니다.');if(r.track!==url&&(r.release||r.credits)){if(!confirm('링크 변경 시 기존 캡처를 삭제합니다. 계속할까요?'))return;await chrome.storage.local.remove(kinds.map(k=>capKey(code,k)));r.release=false;r.credits=false;r.approved=false;}if(r.track!==url||r.match==='unverified'){r.track=url;r.match='manual';await putRow(r);}await render();}
async function review(code){const seq=++reviewSeq;if($('review').hidden)reviewTrigger=document.activeElement;const r=await getRow(code);if(!r)return;const caps=await Promise.all(kinds.map(k=>get(capKey(code,k))));const list=(await listRows()).filter(x=>inFilter(x)&&(x.release||x.credits));if(seq!==reviewSeq)return;reviewCode=code;const i=list.findIndex(x=>x.code===code);$('reviewPosition').textContent=`${i+1} / ${list.length}`;$('prevReview').disabled=i<=0;$('nextReview').disabled=i<0||i>=list.length-1;$('reviewTitle').textContent=`증빙 미리보기 · ${r.title||code} (${code})`;$('preview').replaceChildren();for(let i=0;i<2;i++){const c=caps[i],panel=el('div');panel.append(el('h3',i===0?'공표 화면':'작곡자 크레딧'));if(c){const img=el('img');img.src=c.png;panel.append(img,el('p',(c.platform==='apple'||c.url?.startsWith('https://music.apple.com/')?'Apple Music':'Spotify')+' · '+c.url+' · '+c.at,'muted'));if(i===0){if(c.fullDateVisible===false&&!c.extra?.length)panel.append(el('p','원본 공표 화면에 전체 발매일이 없을 수 있음 · 제출 전 확인','muted'));for(const x of c.extra||[]){const additional=el('img');additional.src=x.png;panel.append(el('h3','추가 발매일 원본'),additional,el('p',x.url+' · '+x.at,'muted'));}}}else panel.append(el('p','미캡처','muted'));$('preview').append(panel);}$('review').hidden=false;$('preview').parentElement?.scrollTo?.(0,0);$('closeReview').focus();}
function closeReview(){reviewSeq++;reviewCode='';$('review').hidden=true;reviewTrigger?.focus?.({preventScroll:true});reviewTrigger=null;}
async function moveReview(delta){if($('review').hidden)return;const list=(await listRows()).filter(x=>inFilter(x)&&(x.release||x.credits));const i=list.findIndex(x=>x.code===reviewCode);if(i>=0&&list[i+delta])await review(list[i+delta].code);}
async function exportAll(){if(exporting||running||autoRunning)return;exporting=true;await render();try{const rows=await listRows(),done=rows.filter(r=>collected(r)&&inFilter(r));if(!done.length)throw Error('현재 필터에 수집 완료곡이 없습니다.');const files=[],all=[],exported=[],failed=[];let total=0;for(const r of done){say(`${exported.length+1}/${done.length} PDF 생성 중 · ${r.title||r.code}`);try{const caps=await Promise.all(kinds.map(k=>get(capKey(r.code,k))));if(!caps.every(Boolean))throw Error('캡처 파일 누락');const entries=evidenceEntries(r.code,caps);total+=entries.reduce((n,e)=>n+e.png.length,0);if(total>180*1024*1024)throw Error('메모리 보호: 원본 합계 180MB 초과. 목록 CSV 및 개별 증빙을 보존하고 작은 목록으로 나누세요.');const pdf=await makePDF(entries),folder=safeName(r.title||r.code)+'_'+r.code+'/';files.push({name:folder+'01_evidence.pdf',data:pdf},...entries.map((e,i)=>({name:folder+(i===0?'02_release.png':i===1?'03_credits.png':`05_release_date_${i-1}.png`),data:e.png})),{name:folder+'04_sources.json',data:utf8(JSON.stringify({record:r,captures:captureSources(caps),notice:'Catalog lookup is reference only. Screenshots are original captures; manual review is optional. Capture completion does not mean KOMCA approval.'},null,2))});all.push(...entries);exported.push(r);}catch(e){failed.push({...r,error:e.message});}}if(!exported.length)throw Error('내보낼 수 있는 증빙이 없습니다: '+failed[0]?.error);files.push({name:'00_combined_evidence.pdf',data:await makePDF(all)},{name:'01_all_records.csv',data:utf8(csv([headers,...rows.map(summary)]))},{name:'02_incomplete.csv',data:utf8(csv([headers,...rows.filter(r=>!collected(r)).concat(failed).map(summary)]))},{name:'03_exported.csv',data:utf8(csv([headers,...exported.map(summary)]))},{name:'README.txt',data:utf8('Original Spotify / Apple Music screenshots. Manual review is optional; collection does not mean KOMCA approval. No audio or official KOMCA forms included. Catalog lookup is reference only.\n')});download(makeZip(files),'KOMCA_Batch_'+new Date().toISOString().slice(0,10)+'.zip','application/zip');say(`${exported.length}곡 ZIP 생성 완료, 이번 묶음 실패 ${done.length-exported.length}곡`);}finally{exporting=false;await render();}}
const run=fn=>()=>Promise.resolve().then(fn).catch(e=>say(e.message,true));$('import').onclick=run(add);$('lookup').onclick=run(lookup);$('stop').onclick=()=>{stopping=true;$('stop').disabled=true;say('현재 요청 종료 후 중지합니다.');};$('next').onclick=run(async()=>{const pending=(await listRows()).filter(r=>!collected(r));const r=pending.find(r=>directTrack(r))||pending.find(needsTrackLookup)||pending[0];if(!r)throw Error('미캡처 곡이 없습니다.');await openRow(r.code);});$('filter').oninput=()=>render();$('captureFilter').onchange=()=>render();$('prevReview').onclick=run(()=>moveReview(-1));$('nextReview').onclick=run(()=>moveReview(1));$('closeReview').onclick=closeReview;document.addEventListener?.('keydown',e=>{if($('review').hidden)return;if(e.key==='Escape'){e.preventDefault();closeReview();}else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();moveReview(e.key==='ArrowLeft'?-1:1).catch(x=>say(x.message,true));}});$('export').onclick=run(exportAll);$('csv').onclick=run(async()=>download(utf8(csv([headers,...(await listRows()).map(summary)])),'KOMCA_records.csv','text/csv'));$('reset').onclick=run(async()=>{if(!confirm('모든 v0.2 목록 및 캡처를 삭제할까요? v0.1 데이터는 유지됩니다.'))return;const all=await chrome.storage.local.get(null);await chrome.storage.local.remove(Object.keys(all).filter(k=>k===INDEX||k===ACTIVE||k.startsWith(PREFIX)));closeReview();await render();say('삭제 완료');});chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&!running&&!exporting&&!autoRunning&&Object.keys(changes).some(k=>k===INDEX||k.startsWith(PREFIX)))render().catch(e=>say(e.message,true));});render().catch(e=>say(e.message,true));

// Optional broad capture permission is needed by Chrome captureVisibleTab; never use it on other sites.
const autoMessage=(text,error=false)=>{status($('autoStatus'),text,error);status($('autoLive'),text,error);$('autoLiveBox').hidden=false;const log=$('autoLog');log.textContent=(log.textContent+'\n'+new Date().toLocaleTimeString()+' · '+text).trim().split('\n').slice(-60).join('\n');};
async function startAuto(code){
 if(autoRunning||running||exporting||engineConnecting){autoMessage('다른 작업이 실행 중입니다.',true);return;}
 autoMessage('자동 캡처 버튼 클릭 · 시작 조건 확인 중');
 if(!$('autoConsent').checked){autoMessage('자동 접근 확인란을 체크한 뒤 다시 눌러주세요.',true);$('autoConsent').scrollIntoView({block:'center'});$('autoConsent').focus();return;}
 const artist=$('autoArtist').value.trim(),platform=platformChoice();
 if(!artist){autoMessage('대상 아티스트명을 입력하세요.',true);$('autoArtist').focus();return;}
 autoRunning=true;autoStopping=false;$('autoAll').disabled=true;$('autoStop').disabled=false;
 if($('engineMode').value==='headless'){try{await startHeadless(code,artist,platform);}catch(e){autoMessage(e.message,true);autoRunning=false;await render();}return;}
 const scope={origins:['<all_urls>']};
 try{
  autoMessage('Chrome 캡처 권한 확인 중 · 권한 팝업이 뜨면 허용하세요.');
  // Invoke request directly inside the click handler, before the first await.
  const had=chrome.permissions.contains(scope);
  const request=chrome.permissions.request(scope);
  await runAuto(code,artist,scope,had,request,platform);
 }catch(e){autoMessage('자동 캡처 시작/실행 실패: '+(e?.message||String(e)),true);}
 finally{autoRunning=false;autoStopping=false;$('autoAll').disabled=false;$('autoStop').disabled=true;await render().catch(e=>autoMessage('화면 갱신 실패: '+e.message,true));}
}
async function runAuto(code,artist,scope,had,request,platform){
 const service=platform==='apple'?'Apple Music':'Spotify';const target=r=>platform==='apple'?appleURL(r.appleTrack):directTrack(r);
 let previous=true,granted=false,winId=null,tabId=null,completed=0,failed=0,stoppedReason='';
 try{[previous,granted]=await Promise.all([had,request]);if(!granted)throw Error('캡처 권한이 필요합니다. 수동 캡처는 계속 사용할 수 있습니다.');
 autoMessage('캡처 권한 확인 완료 · 대상 곡 확인 중');const all=(await listRows()).filter(r=>!code||r.code===code);const rows=all.filter(r=>eligible(r,artist,platform));if(!rows.length){const why=[...new Set(all.map(r=>eligibilityReason(r,artist,platform)))];throw Error('자동 캡처 대상 없음: '+(why.join(' / ')||'목록이 비어 있습니다.'));}if(autoStopping)throw Error('사용자 중지');
 closeReview();await render();
 autoMessage(`대상 ${rows.length}곡 · ${service} 전용 창 열기 중`);const win=await chrome.windows.create({url:'about:blank',focused:true,type:'normal',state:'maximized'});winId=win.id;tabId=win.tabs?.[0]?.id??(await chrome.tabs.query({windowId:winId,active:true}))[0]?.id;if(tabId==null)throw Error('수집 탭을 열 수 없습니다.');await chrome.tabs.update(tabId,{muted:true});autoMessage(service+' 창 열기 완료 · 재생 방지 초기화 중');await sleep(250);
 const captureClock={last:-Infinity};
 for(let i=0;i<rows.length;i++){if(autoStopping){stoppedReason='사용자 중지';break;}const r=await getRow(rows[i].code);if(!eligible(r,artist,platform))continue;
 const prefix=`${i+1}/${rows.length} · ${r.title||r.code}`;const progress=s=>autoMessage(`${prefix} · ${s}\n완료 ${completed} / 실패 ${failed}`);
 const save=async(kind,cap)=>{const fresh=await getRow(r.code);if(!fresh||target(fresh)!==target(r)||(platform==='apple'?!['exact','manual'].includes(fresh.appleMatch):fresh.match!=='exact')||fresh[kind])throw new StopCapture('기존 데이터가 변경되어 중지했습니다.');fresh[kind]=true;fresh.approved=false;fresh.captureError='';await chrome.storage.local.set({[capKey(r.code,kind)]:cap,[PREFIX+r.code]:fresh});};
 const ops=browserOps({windowId:winId,tabId,stopped:()=>autoStopping,save,progress,platform,captureClock});
 try{progress('수집 시작');await collectRow(r,ops,platform);completed++;}catch(e){const fresh=await getRow(r.code);if(fresh){fresh.captureError=e.message;await putRow(fresh);}if(e instanceof StopCapture){stoppedReason=e.message;progress('전체 중지: '+e.message);break;}failed++;progress('확인 필요: '+e.message);}if((i+1)%5===0||i+1===rows.length)await render();if(i+1<rows.length)await sleep(500);
 }
 autoMessage(`자동 수집 ${stoppedReason?'중지: '+stoppedReason:'종료'} · 두 화면 수집 완료 ${completed}곡 / 실패 ${failed}곡. 저장된 원본은 유지됩니다. 별도 확인 없이 내보낼 수 있습니다.`,!!stoppedReason);
 }finally{
 // Close only the dedicated window if it still contains exactly the expected Spotify tab and is focused.
 if(winId!=null&&completed>0&&!failed&&!stoppedReason){try{const w=await chrome.windows.get(winId,{populate:true});if(w.focused&&w.tabs?.length===1&&w.tabs[0].id===tabId&&w.tabs[0].url?.startsWith(platform==='apple'?'https://music.apple.com/':'https://open.spotify.com/'))await chrome.windows.remove(winId);}catch{}}
 if(granted&&!previous){try{await chrome.permissions.remove(scope);}catch{}}autoRunning=false;autoStopping=false;await render();
 }
}
$('autoAll').onclick=()=>startAuto();$('autoDismiss').onclick=()=>{$('autoLiveBox').hidden=true;};$('autoStop').onclick=()=>{if(headlessJob&&headlessPolling){stopHeadless().catch(e=>autoMessage(e.message,true));return;}autoStopping=true;$('autoStop').disabled=true;autoMessage('현재 화면 확인 후 중지합니다.');};$('autoArtist').oninput=()=>render();

const testCode='QT6E82549921';
async function refreshLookupPermissions(){const perms=await lookupPermissions();$('lookupPermissions').textContent=Object.entries(perms).map(([key,ok])=>`${key}: ${ok?'허용':'미허용'}`).join(' · ');return perms;}
$('grantLookup').onclick=async()=>{try{const origins=[LOOKUP_HOSTS.groover];if($('deezer').checked)origins.push(LOOKUP_HOSTS.deezer);if($('token').value.trim())origins.push(LOOKUP_HOSTS.spotify);const granted=await chrome.permissions.request({origins});await refreshLookupPermissions();$('lookupDiag').textContent=granted?'조회 권한 요청 완료. 연결 진단 또는 일괄 조회를 실행하세요.':'권한 요청 거부됨. Chrome 확장 프로그램 상세 → 사이트 액세스에서 해당 사이트를 허용하세요.';}catch(e){$('lookupDiag').textContent='권한 요청 실패: '+e.message;}};
$('diagnoseLookup').onclick=async()=>{const b=$('diagnoseLookup');if(running||autoRunning||exporting||b.disabled)return;b.disabled=true;try{const perms=await refreshLookupPermissions();$('lookupDiag').textContent='Groover 권한: '+(perms.groover?'허용':'미허용')+'\n테스트 ISRC: '+testCode+'\n'+grooverURL(testCode)+'\n조회 중…';const matches=await lookupGroover(testCode);$('lookupDiag').textContent+='\n'+(matches.length?'정확 매칭 '+matches.length+'건 · '+matches[0].title+'\n'+matches[0].track:'응답 수신 성공, 정확 매칭 없음');}catch(e){$('lookupDiag').textContent+='\n실패: '+e.message;}finally{b.disabled=false;}};
$('openTestJSON').onclick=()=>chrome.tabs.create({url:grooverURL(testCode)}).catch(e=>{$('lookupDiag').textContent=e.message;});
refreshLookupPermissions().catch(e=>{$('lookupPermissions').textContent='권한 상태 확인 실패: '+e.message;});

function platformChoice(){return $('capturePlatform').value==='apple'?'apple':'spotify';}
async function editApple(code){const r=await getRow(code);if(!r)throw Error('곡 없음');const v=prompt('Apple Music 곡 공유 링크 (album/...?...i=곡ID 또는 song/.../곡ID)',r.appleTrack||'');if(v===null)return;const url=appleURL(v);if(!url)throw Error('Apple Music 곡 공유 링크가 필요합니다. 앨범 링크만으로는 곡을 식별할 수 없습니다.');if(!confirm('이 링크의 곡이 '+(r.title||r.code)+' ('+r.code+')와 동일한 녹음임을 직접 확인했나요?'))return;const old=r.appleTrack;r.appleTrack=url;if(old!==url||r.appleMatch!=='exact')r.appleMatch='manual';r.appleError='';await putRow(r);await render();}
async function openApple(code){const r=await getRow(code);if(!r)throw Error('곡 없음');const url=appleURL(r.appleTrack);if(!url)throw Error('Apple 링크 설정 또는 Apple ISRC 조회를 먼저 실행하세요.');await put(ACTIVE,code);const tab=await chrome.tabs.create({url:'about:blank'});await chrome.tabs.update(tab.id,{muted:true,url});say('Apple Music 곡 열기 완료 · 확장 아이콘에서 공표/크레딧을 캡처하세요.');}
$('capturePlatform').onchange=()=>render();
$('appleLookup').onclick=run(async()=>{if(running||exporting||autoRunning)return;const token=$('appleToken').value.trim().replace(/^Bearer\s+/i,'');const market=$('appleMarket').value.trim();if(!token)throw Error('Apple Music 개발자 토큰이 필요합니다. 토큰이 없으면 Apple 링크 설정을 사용하세요.');running=true;stopping=false;$('appleLookup').disabled=true;await render();try{const rows=(await listRows()).filter(r=>r.appleMatch!=='exact');let count=0;for(const r of rows){if(stopping)break;try{say('Apple Music ISRC 조회 · '+r.code);const matches=await lookupApple(r.code,token,market);const urls=[...new Set(matches.map(x=>x.appleTrack))];if(urls.length!==1)throw Error(urls.length?'정확 매칭 다수 · 직접 링크 선택 필요':'정확 매칭 없음');const x=matches[0];if(r.appleTrack&&r.appleTrack!==x.appleTrack&&r.appleMatch==='manual')throw Error('기존 수동 링크와 다름 · 직접 확인 필요');r.appleTrack=x.appleTrack;r.appleMatch='exact';r.appleComposer=x.appleComposer;for(const k of ['title','artist','album','releaseDate','durationMs'])if(!r[k]&&x[k])r[k]=x[k];r.appleError='';count++;}catch(e){r.appleError=e.message;await putRow(r);if([401,403,429,503].includes(e.status))break;continue;}await putRow(r);await render();await sleep(1500);}say('Apple Music 조회 종료 · 정확 매칭 '+count+'곡');}finally{running=false;stopping=false;$('appleLookup').disabled=false;await render();}});

// Headless jobs run independently in the local Python process. The extension imports
// individual captures without replacing any already-saved manual or automatic evidence.
let headlessJob='',headlessPolling=false,headlessTimer=null,headlessToken='',headlessLast='';
const engineStatus=s=>{$('engineStatus').textContent=s;};
const req=(path,body)=>engineRequest(headlessToken,path,body);
async function session(){return (await chrome.storage.local.get(HEADLESS_KEY))[HEADLESS_KEY]||{};}
async function rememberSession(){await chrome.storage.local.set({[HEADLESS_KEY]:{job:headlessJob}});}
let engineConnecting=false;
function nativeSetup(show){$('nativeSetup').hidden=!show;if(show){const os=hostOS();const id=chrome.runtime.id;const version=chrome.runtime.getManifest().version;$('nativePlatform').textContent=os==='windows'?'Windows · PowerShell에서 실행':os==='macos'?'macOS · 터미널에서 실행':'지원 운영체제를 확인할 수 없습니다. Windows 또는 macOS에서 Chrome을 사용하세요.';$('nativeCommand').textContent=installCommand(os,version,id);$('copyNativeCommand').disabled=os==='unsupported';}}
async function acquireEngine(action){
 try{const result=await nativeEngine(action);nativeSetup(false);if(!result.ready)return null;headlessToken=result.token;return result.health;}
 catch(e){if(e.nativeSetup)nativeSetup(true);engineStatus(e.message);throw e;}
}
async function connectHeadless(action='start'){
 if(headlessPolling||engineConnecting||autoRunning)return;
 engineConnecting=true;$('engineConnect').disabled=true;$('engineResume').disabled=true;
 try{if(action==='start')engineStatus('로컬 엔진 자동 시작 중…');const previous=await session();const health=await acquireEngine(action);if(!health){engineStatus('자동 캡처를 누르면 엔진이 시작됩니다.');return;}
 if(autoRunning)return;headlessJob=health.active||previous.job||'';await rememberSession();engineStatus('엔진 연결 완료 · '+health.version);if(headlessJob)await pollHeadless();}
 finally{engineConnecting=false;$('engineConnect').disabled=false;$('engineResume').disabled=false;}
}
async function startHeadless(code,artist,platform){
 const previous=await session();engineStatus('로컬 엔진 자동 시작 중…');autoMessage('로컬 엔진 자동 연결 및 실행 중…');
 const health=await acquireEngine('start');if(autoStopping)throw Error('사용자 중지');if(health.active){headlessJob=health.active;await rememberSession();await pollHeadless();return;}
 // Recover previous results before creating a new job, even if the management tab was closed.
 if(previous.job){headlessJob=previous.job;await syncHeadless(await req('/jobs/'+headlessJob));}
 const all=(await listRows()).filter(r=>!code||r.code===code),rows=all.filter(r=>eligible(r,artist,platform));
 if(!rows.length)throw Error('자동 캡처 대상 없음: '+[...new Set(all.map(r=>eligibilityReason(r,artist,platform)))].join(' / '));
 const target=r=>platform==='apple'?appleURL(r.appleTrack):directTrack(r);
 if(autoStopping)throw Error('사용자 중지');const job=await req('/jobs',{platform,rows:makeHeadlessRows(rows,platform,target)});headlessJob=job.id;await rememberSession();headlessLast='';await pollHeadless();
}
async function syncHeadless(job){
 const target=r=>job.platform==='apple'?appleURL(r.appleTrack):directTrack(r);
 for(const item of job.rows){
  let r=await getRow(item.code);if(!r||target(r)!==item.url)continue;
  for(const kind of item.kinds){if(r[kind])continue;const cap=await req('/jobs/'+job.id+'/caps/'+item.code+'/'+kind);if(!validCap(cap,job.platform))throw Error('엔진 PNG 형식 오류: '+item.code);r=await getRow(item.code);if(!r||target(r)!==item.url||r[kind])continue;r={...r,[kind]:true,approved:false,captureError:''};await chrome.storage.local.set({[capKey(r.code,kind)]:cap,[PREFIX+r.code]:r});}
  r=await getRow(item.code);if(!r||target(r)!==item.url)continue;
  const msg=item.state==='failed'?item.message:(r.release&&r.credits?'':r.captureError||'');if(msg!==r.captureError){r.captureError=msg;await putRow(r);}
 }
}
async function pollHeadless(){
 if(headlessPolling)return;headlessPolling=true;autoRunning=true;autoStopping=false;
 try{const job=await req('/jobs/'+headlessJob);await syncHeadless(job);
  const done=job.rows.filter(r=>r.state==='done').length,failed=job.rows.filter(r=>r.state==='failed').length,current=job.rows.find(r=>r.state==='running');
  const msg=`Headless · ${done}/${job.rows.length} 완료 · 실패 ${failed} · ${current?current.title+' · '+current.message:job.message}`;
  engineStatus(msg);if(msg!==headlessLast){autoMessage(msg,job.state==='failed'||job.state==='paused');headlessLast=msg;}
  if(['queued','running'].includes(job.state)){await render();headlessTimer=setTimeout(()=>{headlessPolling=false;pollHeadless();},1500);return;}
 }catch(e){engineStatus(e.message);autoMessage(e.message,true);}
 headlessPolling=false;autoRunning=false;autoStopping=false;await render();
}
async function stopHeadless(){if(!headlessJob)throw Error('연결된 작업 없음');await req('/jobs/'+headlessJob+'/stop',{});engineStatus('중지 요청 · 현재 단계 종료 후 반영');}
$('engineConnect').onclick=run(()=>connectHeadless());
$('copyNativeCommand').onclick=run(async()=>{await navigator.clipboard.writeText($('nativeCommand').textContent);engineStatus('설치 명령 복사 완료');});
$('engineResume').onclick=run(async()=>{if(headlessPolling||engineConnecting||autoRunning||running||exporting)throw Error('다른 작업 실행 중');if(!$('autoConsent').checked)throw Error('자동 접근 확인란을 체크하세요.');await connectHeadless();if(headlessPolling)return;if(!headlessJob)throw Error('저장 작업 없음');await req('/jobs/'+headlessJob+'/resume',{});await pollHeadless();});
// Only reconnect to an existing process on page load. Start is user initiated.
(async()=>{try{const old=await session();if(old.token)await chrome.storage.local.set({[HEADLESS_KEY]:{job:old.job||''}});if(chrome.runtime?.sendNativeMessage)await connectHeadless('status');}catch(e){engineStatus(e.message);}})();
