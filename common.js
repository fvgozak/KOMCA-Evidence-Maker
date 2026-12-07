export const KEY='evidence-v1';
export const slots=['release','credits'];
export const labels={release:'Release / publication',credits:'Songwriter credits'};
export function spotifyURL(input){try{const u=new URL(input);if(u.protocol!=='https:'||u.hostname!=='open.spotify.com')return null;return u.origin+u.pathname;}catch{return null;}}
export async function read(){return (await chrome.storage.local.get(KEY))[KEY]||{};}
export async function write(v){await chrome.storage.local.set({[KEY]:v});}
export function safeName(s){return (s||'Spotify_evidence').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/^\.+|[. ]+$/g,'').slice(0,100)||'Spotify_evidence';}
export function status(el,msg,err=false){el.textContent=msg;el.classList.toggle('error',err);}
export function download(bytes,name,type){const url=URL.createObjectURL(new Blob([bytes],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
export function imageBytes(data){const [head,b64]=data.split(',');if(head!=='data:image/png;base64'||!b64)throw Error('PNG 캡처 데이터 오류');return Uint8Array.from(atob(b64),c=>c.charCodeAt(0));}

export function evidenceEntries(code,caps){const base=caps.flatMap((c,i)=>c?[{kind:slots[i],label:`${code} | ${labels[slots[i]]}`,url:c.url,at:c.at,png:imageBytes(c.png)}]:[]);return base.concat((caps[0]?.extra||[]).map(c=>({kind:'extra',label:`${code} | Album release date (additional original)`,url:c.url,at:c.at,png:imageBytes(c.png)})));}
export function captureSources(caps){return caps.map(cap=>{if(!cap)return null;const {png,extra,...c}=cap;return ({...c,...(extra?.length?{extra:extra.map(({png,...x})=>x)}:{})});});}
