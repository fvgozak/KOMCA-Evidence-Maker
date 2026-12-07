import {appleURL} from './apple.js';
export const PREFIX='batch2:', ACTIVE='batch2-active', INDEX='batch2-index';
export function normalize(s){const v=String(s??'').toUpperCase().replace(/[\s-]/g,'');return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(v)?v:null;}
export function parseCSV(s){const rows=[];let row=[],v='',quoted=false; s=s.replace(/^\uFEFF/,'');for(let i=0;i<s.length;i++){const c=s[i];if(c==='"'){if(quoted&&s[i+1]==='"'){v+='"';i++;}else quoted=!quoted;}else if(!quoted&&[',','\t',';','\n','\r'].includes(c)){row.push(v);v='';if(c==='\r'||c==='\n'){if(c==='\r'&&s[i+1]==='\n')i++;rows.push(row);row=[];}}else v+=c;}if(v||row.length){row.push(v);rows.push(row);}return rows;}
export function trackURL(s){try{const u=new URL(String(s).trim());const m=u.pathname.match(/^\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{22})\/?$/);return u.origin==='https://open.spotify.com'&&m?'https://open.spotify.com/track/'+m[1]:null;}catch{return null;}}
export function parseInput(s){const map=new Map();const rows=parseCSV(s);const header=rows[0]?.map(v=>v.trim().toLowerCase())||[];const title=header.findIndex(v=>['title','track title','track_name','track name','곡명','제목'].includes(v));const artist=header.findIndex(v=>['artist','artist name','아티스트'].includes(v));const isrc=header.findIndex(v=>v==='isrc'||v==='isrc code');const url=header.findIndex(v=>['spotify','spotify url','spotify_url','track url','spotify track url'].includes(v));const apple=header.findIndex(v=>['apple_url','apple music url','apple_music_url'].includes(v));for(const row of rows){const fields=isrc>=0?[row[isrc]||'']:row;for(const field of fields){const matches=String(field).match(/(?<![A-Za-z0-9])[A-Za-z]{2}[ -]*[A-Za-z0-9]{3}[ -]*\d{2}[ -]*\d{5}(?![A-Za-z0-9])/g)||[];for(const m of matches){const code=normalize(m);if(!code)continue;const rec={code,title:row[title]||'',artist:row[artist]||'',track:trackURL(row[url])||'',match:'unverified',lookup:'pending'};const a=appleURL(row[apple]);if(a){rec.appleTrack=a;rec.appleMatch='unverified';}const old=map.get(code);if(!old)map.set(code,rec);}}}return [...map.values()];}
export function extractWbbt(json,code){if(!json?.ok)throw Error('WBBT 조회 실패');const all=json.data?.results??(json.data?.result?[json.data.result]:[]);if(!Array.isArray(all))throw Error('WBBT 응답 구조 변경');const exact=all.filter(x=>Array.isArray(x.isrcs)&&x.isrcs.some(v=>normalize(v)===code)&&x.isrcMatch!=='approximate');return {results:exact.map(x=>({title:String(x.title??''),artist:String(x.artist??''),album:String(x.album??''),releaseDate:String(x.releaseDate??''),label:String(x.label??'')})),sources:Array.isArray(json.sources)?json.sources.map(s=>String(s.name||'')+' '+String(s.attribution||'')).filter(Boolean):[],poweredBy:String(json.poweredBy||'Powered by WBBT Records (https://wbbt.net/tools/api)')};}
export function spotifyResult(json,code){const items=json?.tracks?.items;if(!Array.isArray(items))throw Error('Spotify 응답 구조 변경');return items.filter(x=>normalize(x.external_ids?.isrc)===code&&trackURL(x.external_urls?.spotify)).map(x=>({track:trackURL(x.external_urls.spotify),title:x.name||'',artist:(x.artists||[]).map(a=>a.name).join(', '),album:x.album?.name||'',releaseDate:x.album?.release_date||'',...(Number.isFinite(x.duration_ms)&&x.duration_ms>0?{durationMs:x.duration_ms}:{})}));}
export function csv(rows){return '\uFEFF'+rows.map(row=>row.map(v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n');}
export async function get(key){return (await chrome.storage.local.get(key))[key];}
export async function put(key,val){await chrome.storage.local.set({[key]:val});}
export async function getRow(code){return get(PREFIX+code);}
export async function putRow(row){return put(PREFIX+row.code,row);}
export async function listRows(){const codes=await get(INDEX)||[];if(!codes.length)return [];const records=await chrome.storage.local.get(codes.map(c=>PREFIX+c));return codes.map(c=>records[PREFIX+c]).filter(Boolean);}
export function capKey(code,kind){return PREFIX+code+':'+kind;}
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export const LOOKUP_HOSTS={groover:'https://groover.co/*',deezer:'https://api.deezer.com/*',spotify:'https://api.spotify.com/*'};
export async function fetchJSON(url,options={}){
 const origin=new URL(url).origin, pattern=origin+'/*';
 if(!Object.values(LOOKUP_HOSTS).includes(pattern))throw Error('허용되지 않은 조회 주소');
 if(!await chrome.permissions.contains({origins:[pattern]})){const e=Error('사이트 접근 권한 없음 ('+origin+') · 조회 권한 허용 버튼을 누르세요.');e.code='HOST_PERMISSION';throw e;}
 let r;try{r=await fetch(url,{...options,signal:AbortSignal.timeout(18000)});}catch(cause){const e=Error(cause.name==='TimeoutError'||cause.name==='AbortError'?'요청 시간 초과 (18초)':'권한 확인됨 · 네트워크 요청 실패 ('+cause.message+') · 연결 진단을 실행하세요.');e.code='NETWORK';throw e;}
 if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;e.retryAfter=r.headers.get('Retry-After');throw e;}
 try{return await r.json();}catch{const e=Error('HTTP '+r.status+' · JSON 응답이 아님 (리디렉션/로그인/서비스 오류 확인)');e.code='NOT_JSON';throw e;}
}
export async function lookupPermissions(api=chrome){const entries=await Promise.all(Object.entries(LOOKUP_HOSTS).map(async ([key,pattern])=>[key,await api.permissions.contains({origins:[pattern]})]));return Object.fromEntries(entries);}


export function extractDeezer(json,code){if(json?.error){if(Number(json.error.code)===800)return null;throw Error('Deezer 오류 '+String(json.error.code??'')+' '+String(json.error.message??''));}if(!json||typeof json!=='object'||!json.id||!json.title)throw Error('Deezer 응답 구조 미확인');if(normalize(json.isrc)!==code)throw Error('Deezer ISRC 불일치 또는 누락');return {title:String(json.title),artist:String(json.artist?.name||''),album:String(json.album?.title||''),releaseDate:String(json.release_date||'')};}
export function spotifySearchURL(row){return 'https://open.spotify.com/search/'+encodeURIComponent(row.title?[row.title,row.artist||'Hemio'].join(' '):'isrc:'+row.code);}

export function grooverURL(code){const c=normalize(code);if(!c)throw Error('유효하지 않은 ISRC');return 'https://groover.co/core/distantapi/spotify/search/?'+new URLSearchParams({q:'isrc:'+c,limit:'10',offset:'0',full:'true',type:'track'});}
export function extractGroover(json,code){const c=normalize(code);if(!c||!Array.isArray(json?.results))throw Error('Groover 응답 구조 변경');const byTrack=new Map();for(const x of json.results){if(normalize(x?.isrc)!==c)continue;const track=trackURL(x.external_url);if(!track|| (x.id&&track.split('/').pop()!==x.id))continue;byTrack.set(track,{track,title:String(x.name??''),artist:String(x.artist_name??''),album:String(x.album_name??''),releaseDate:String(x.release_date??''),...(Number.isFinite(x.duration_ms)&&x.duration_ms>0?{durationMs:x.duration_ms}:{})});}return [...byTrack.values()];}
export async function lookupGroover(code,request=fetchJSON){return extractGroover(await request(grooverURL(code),{credentials:'omit'}),code);}

// Never navigate to a text search page when collecting evidence.
export function directTrack(row){return trackURL(row?.track);}
export function needsTrackLookup(row){return !!row&&!row.approved&&!row.release&&!row.credits&&(row.lookup!=='found'||row.match!=='exact'||!directTrack(row));}
