// The local engine receives only selected catalog metadata and returns original PNGs.
const BASE='http://127.0.0.1:18765';
export const HEADLESS_KEY='komca-headless-session-v1';
export async function engineRequest(token,path,body){
 if(!token?.trim())throw Error('로컬 엔진이 연결되지 않았습니다. 엔진 시작 버튼을 누르세요.');
 let r;try{r=await fetch(BASE+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token.trim(),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(25000),cache:'no-store'});}catch(e){throw Error('로컬 엔진 연결 실패 · 엔진 시작 버튼으로 다시 연결: '+e.message);}
 const data=await r.json();if(!r.ok)throw Error(data.error||'엔진 HTTP '+r.status);return data;
}
export function makeHeadlessRows(rows,platform,target){return rows.map(r=>({code:r.code,url:target(r),title:r.title,artist:r.artist,album:r.album||'',releaseDate:r.releaseDate||'',kinds:['release','credits'].filter(k=>!r[k])}));}
export function validCap(cap,platform){return !!cap&&cap.platform===platform&&cap.method==='playwright-headless'&&typeof cap.png==='string'&&cap.png.startsWith('data:image/png;base64,iVBORw0KGgo')&&typeof cap.url==='string'&&typeof cap.at==='string';}

export const NATIVE_HOST='com.komca.evidence_engine';
export async function nativeEngine(action){
 if(!['start','status'].includes(action))throw Error('잘못된 엔진 연결 요청');
 if(!globalThis.chrome?.runtime?.sendNativeMessage)throw Error('Chrome Native Messaging 연결 모듈을 사용할 수 없습니다.');
 let r;
 try{r=await chrome.runtime.sendNativeMessage(NATIVE_HOST,{action});}
 catch(e){const err=new Error('로컬 연결 모듈 오류: '+e.message);err.nativeSetup=true;throw err;}
 if(!r?.ok)throw Error(r?.error||'로컬 연결 응답 오류');
 if(r.ready&&(!r.token||!r.health?.ok))throw Error('로컬 엔진 인증 응답 오류');
 if(action==='start'&&!r.ready)throw Error('로컬 엔진이 준비되지 않았습니다.');
 return r;
}
