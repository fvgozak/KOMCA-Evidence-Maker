import {directTrack,sleep} from './batch.js';
import {pageStep} from './auto-page.js';
import {appleURL,preventPlayback} from './apple.js';
import {applePageStep} from './apple-page.js';
export function eligibilityReason(row,artist,platform='spotify'){
 const n=s=>String(s||'').normalize('NFKC').trim().toLowerCase();
 if(!row)return '곡 정보 없음';
 if(row.release&&row.credits)return '이미 수집 완료';
 if(platform==='apple'&&(!appleURL(row.appleTrack)||!['exact','manual'].includes(row.appleMatch)))return 'Apple Music 곡 공유 링크 또는 ISRC 정확 조회 필요';
 if(platform!=='apple'&&(row.match!=='exact'||!directTrack(row)))return 'ISRC 정확 매칭 및 직접 트랙 주소 필요 · 일괄 조회를 먼저 실행하세요';
 if(!row.title||!row.artist)return '곡명 또는 아티스트 정보 누락';
 if(!n(artist))return '대상 아티스트명 입력 필요';
 if(n(row.artist)!==n(artist))return `아티스트 불일치: 조회 ${row.artist} / 설정 ${artist}`;
 return '';
}
export function eligible(row,artist,platform){return !eligibilityReason(row,artist,platform);}
export class StopCapture extends Error{}
export async function collectRow(row, ops, platform='spotify'){
 const expected={title:row.title,artist:row.artist,album:row.album||'',releaseDate:row.releaseDate||'',track:platform==='apple'?appleURL(row.appleTrack):directTrack(row)};
 if(!expected.track)throw Error('정확한 트랙 링크 없음');
 await ops.navigate(expected.track);await ops.wait('track',expected);
 const errors=[];
 if(!row.release){
  try{const p=ops.publicationReady?await ops.publicationReady(expected):await ops.probe('publication',expected);
   if(p.ok)await ops.capture('release','publication',expected);
   else if(p.album){expected.albumURL=p.album;await ops.navigate(p.album);await ops.wait('album',expected);await ops.capture('release','album',expected);}
   else if(platform==='spotify'){await ops.wait('track-publication',expected,5000);await ops.capture('release','track-publication',expected);}
   else {await ops.wait('publication',expected,5000);await ops.capture('release','publication',expected);}
  }catch(e){if(e instanceof StopCapture)throw e;errors.push('공표: '+e.message);}
 }
 if(!row.credits){
  try{if(await ops.url()!==expected.track){await ops.navigate(expected.track);await ops.wait('track',expected);}
   await ops.wait('open-menu',expected,8000);await ops.wait('open-credits',expected,8000);await ops.wait('credits',expected);await ops.capture('credits','credits',expected);
  }catch(e){if(e instanceof StopCapture)throw e;errors.push('크레딧: '+e.message);}
 }
 if(errors.length)throw Error(errors.join(' / '));
}
export function browserOps({windowId,tabId,stopped,save,progress,api=chrome,timing={},captureClock={last:-Infinity},platform='spotify'}){
 const delay=timing.sleep||sleep, now=timing.now||Date.now;
 const config={focus:300000,load:45000,step:22000,poll:250,settle:250,paint:180,captureGap:550,...timing};
 let pausedTotal=0,pauseEpoch=0,current='',stage='수집 준비';
 const activeNow=()=>now()-pausedTotal;
 const mark=s=>{stage=s;progress(s);};
 const stopCheck=()=>{if(stopped())throw new StopCapture('사용자 중지');};
 const read=async()=>{stopCheck();try{const [win,tabs]=await Promise.all([api.windows.get(windowId),api.tabs.query({windowId,active:true})]);return {win,tabs};}catch{throw new StopCapture('수집 창이 닫혔거나 접근할 수 없습니다.');}};
 const ensure=async()=>{
  let {win,tabs}=await read();
  if(win.focused&&tabs.length===1&&tabs[0].id===tabId)return tabs[0];
  // Do not bring windows to the foreground or capture another tab. Resume only after the user returns.
  const start=now();pauseEpoch++;progress('일시정지 · 원래 수집 창/탭으로 돌아오면 자동 재개 (최대 5분)');
  try{while(now()-start<config.focus){stopCheck();await delay(config.poll);({win,tabs}=await read());if(win.focused&&tabs.length===1&&tabs[0].id===tabId){progress('수집 재개 · '+stage);return tabs[0];}}throw new StopCapture('수집 창 복귀 대기 시간 초과 · 미완료곡 자동 캡처로 재개하세요.');}finally{pausedTotal+=now()-start;}
 };
 const canon=s=>{if(platform==='apple')return appleURL(s)||'';try{const u=new URL(s);return u.origin==='https://open.spotify.com'?u.origin+u.pathname.replace(/^\/intl-[a-z-]+\//,'/').replace(/\/$/,''):'';}catch{return '';}};
 const verify=async()=>{const t=await ensure();if(canon(t.url)!==current)throw new StopCapture('수집 페이지가 변경되어 중지했습니다. 원래 트랙에서 재시도하세요.');return t;};
 const probe=async(action,expected)=>{await verify();let result;try{[result]=await api.scripting.executeScript({target:{tabId},func:platform==='apple'?applePageStep:pageStep,args:[action,expected]});}catch(e){await verify();return {ok:false,reason:'수집 화면 접근 대기: '+e.message};}await verify();if(!result?.result)return {ok:false,reason:'화면 확인 결과 없음'};if(result.result.blocked)throw new StopCapture(result.result.reason);return result.result;};
 const names={track:'곡명·아티스트 표시 대기',publication:'공표 정보 확인',album:'앨범 표지 캡처 준비','album-date':'발매일 추가 화면','track-publication':'트랙 공표 화면 준비', 'open-menu':'곡 메뉴 열기', 'open-credits':'크레딧 메뉴 찾기',credits:'크레딧 창 열림 확인'};
 const wait=async(action,expected,timeout=config.step)=>{const name=names[action]||action;mark(name);const end=activeNow()+timeout;let p,last='',tick=-1;do{p=await probe(action,expected);if(p.ok)return p;const remaining=Math.max(0,Math.ceil((end-activeNow())/1000)),bucket=Math.floor(remaining/5);if(p.reason!==last||bucket!==tick){last=p.reason;tick=bucket;mark(`${name} · ${last||'확인 대기'} · 남은 ${remaining}초`);}await delay(config.poll);}while(activeNow()<end);throw Error(`${name}: ${p?.reason||'화면 로딩 실패'} · 단계 시간 초과 · 다음 곡 진행`);};
 const publicationReady=async expected=>{mark(names.publication);const end=activeNow()+8000;let p;do{p=await probe('publication',expected);if(p.ok||p.album)return p;await delay(config.poll);}while(activeNow()<end);return p;};
 const navigate=async url=>{
  if(platform==='apple'?!appleURL(url):!/^https:\/\/open\.spotify\.com\/(?:track|album)\/[A-Za-z0-9]{22}$/.test(url))throw Error('허용되지 않은 주소');
  const old=await ensure(),previous=canon(old.url);current=url;mark('수집 페이지 로딩 · 최대 45초');await api.tabs.update(tabId,{url,muted:true});
  const end=activeNow()+config.load;let last;do{last=await ensure();const at=canon(last.url);if(at===current&&last.status==='complete'){await verify();try{await api.scripting.executeScript({target:{tabId},func:preventPlayback,args:[]});}catch(e){throw Error('재생 방지 초기화 실패: '+e.message);}await delay(config.settle);await verify();return;}
   // A previous URL can still be displayed while Chrome commits the new navigation.
   if(last.status==='complete'&&at&&at!==current&&at!==previous)throw new StopCapture('예상과 다른 수집 페이지 · 직접 확인 필요');
   if(last.status==='complete'&&last.url&&!at&&last.url!=='about:blank')throw new StopCapture('대상 외 페이지 또는 로그인/인증 이동 · 직접 확인 필요');
   await delay(config.poll);
  }while(activeNow()<end);
  // A timeout on the requested page is a row-level failure; do not halt the entire queue.
  if(canon(last?.url)===current)throw Error('수집 페이지 로딩 시간 초과 · 이 곡만 재시도 필요');
  throw new StopCapture('페이지 이동 미확인 · 원래 수집 탭 확인 필요');
 };
 const capture=async(kind,action,expected)=>{mark(kind==='release'?'공표 화면 캡처':'작곡자 크레딧 캡처');await delay(config.paint);
  for(let attempt=0;attempt<2;attempt++){
   const gap=config.captureGap-(now()-captureClock.last);if(gap>0)await delay(gap);
   const before=await probe(action,expected);if(!before.ok)throw Error(before.reason);const t=await verify(),epoch=pauseEpoch;
   captureClock.last=now();const png=await api.tabs.captureVisibleTab(windowId,{format:'png'});await verify();const after=await probe(action,expected);
   if(epoch!==pauseEpoch){mark('창 전환 중 캡처 폐기 · 원래 화면 재확인');continue;}
   if(!after.ok)throw Error('캡처 도중 화면 변경: '+after.reason);if(!png?.startsWith('data:image/png;base64,'))throw Error('PNG 캡처 실패');const cap={png,url:current,at:new Date().toISOString(),title:t.title||'',platform,method:'automatic',screen:action};
   if(typeof before.fullDate==='boolean')cap.fullDateVisible=before.fullDate;
   // Optional second ORIGINAL screenshot: the release date may be below the long track list.
   if(action==='album'&&before.fullDate===false){
    try{const seek=await probe('album-date-seek',expected);if(seek.ok){mark('앨범 하단 발매일 추가 캡처');await wait('album-date',expected,2000);const extraGap=config.captureGap-(now()-captureClock.last);if(extraGap>0)await delay(extraGap);await delay(config.paint);const prior=await probe('album-date',expected);if(prior.ok){await verify();const extraEpoch=pauseEpoch;captureClock.last=now();const extra=await api.tabs.captureVisibleTab(windowId,{format:'png'});await verify();const final=await probe('album-date',expected);if(extraEpoch===pauseEpoch&&final.ok&&extra?.startsWith('data:image/png;base64,'))cap.extra=[{png:extra,url:current,at:new Date().toISOString(),platform,screen:'album-date'}];}}}catch(e){if(e instanceof StopCapture){await save(kind,cap);throw e;}mark('추가 발매일 화면 생략 · 앨범 원본 유지');}
   }
   await save(kind,cap);return;
  }throw Error('창 전환으로 캡처 재시도 필요');
 };
 return {url:async()=>canon((await verify()).url),probe,wait,publicationReady,navigate,capture};
}
