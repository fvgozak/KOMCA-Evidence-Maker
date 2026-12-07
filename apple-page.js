// Serialized Chrome script. No imported variables.
export function applePageStep(action,expected){
 const n=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
 const visible=e=>{if(!e||!e.getClientRects().length)return false;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return s.visibility!=='hidden'&&s.display!=='none'&&r.width>0&&r.height>0&&r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth;};
 const all=(s,q)=>[...s.querySelectorAll(q)].filter(visible),txt=e=>n(e?.innerText||e?.textContent),label=e=>n(e.getAttribute('aria-label')||e.getAttribute('title')||e.innerText);
 const has=(s,v)=>!!n(v)&&all(s,'h1,h2,h3,h4,span,p,a,div,li,[role="heading"]').some(e=>txt(e)===n(v));
 const id=s=>{try{const u=new URL(s,location.origin);return u.origin==='https://music.apple.com'?(u.searchParams.get('i')||(/\/song\//.test(u.pathname)?u.pathname.split('/').filter(Boolean).pop():'')):'';}catch{return '';}};
 if(id(location.href)!==id(expected.track)||!id(expected.track))return {ok:false,reason:'Apple Music 곡 주소 불일치'};
 if(all(document,'[role="alert"],h1,h2').some(e=>/access denied|too many requests|captcha|verify you are human|접근이 거부|요청이 너무/.test(txt(e))))return {blocked:true,reason:'Apple Music 접근 제한 또는 인증 확인 필요'};
 const main=document.querySelector('main,[role="main"]')||document.body;
 const dialogs=all(document,'[role="dialog"],dialog,[role="alertdialog"]');
 const creditLabel=/^(?:show credits|view credits|song credits|track credits|credits|크레딧 보기|곡 크레딧|크레딧|제작진)$/;
 const dialog=all(document,'[role="dialog"],dialog,[role="alertdialog"],[data-testid="credits-dialog"],[data-testid="song-credits"],[data-testid="credits-modal"]').find(e=>{const marker=e.getAttribute("data-testid")||"";return !!txt(e)&&(/^(?:credits-dialog|song-credits|credits-modal)$/.test(marker)||creditLabel.test(n(e.getAttribute("aria-label")))||all(e,'h1,h2,h3,h4,[role="heading"]').some(x=>creditLabel.test(txt(x)))||creditLabel.test(n((e.innerText||"").split("\n")[0])));});
 const otherDialogs=dialogs.filter(e=>e!==dialog&&(!dialog||(!e.contains(dialog)&&!dialog.contains(e))));
 const gateLabels=e=>[n(e.getAttribute('aria-label')),n(e.getAttribute('title')),n((e.innerText||'').split('\n')[0]),...all(e,'h1,h2,h3,h4,[role="heading"]').map(txt)];
 const loginGate=/^(?:log in|login|sign in|sign up|create an account|sign in to continue|sign in to apple music|sign in with your apple account|로그인|로그인하기|회원가입|계속하려면 로그인)(?:[.!?])?$/;
 if(otherDialogs.some(e=>gateLabels(e).some(v=>loginGate.test(v))))return {blocked:true,reason:'Apple Music 로그인 요구 화면 · 직접 확인 필요'};
 // Generic dialog roles are not evidence of an access restriction.

 const rows=all(main,'[role="row"],li,.songs-list-row,[data-testid="song-row"],.song-row');
 const hits=rows.filter(e=>has(e,expected.title));const exact=hits.filter(e=>all(e,'a[href]').some(a=>id(a.href)===id(expected.track)));const candidates=exact.length?exact:hits;
 const narrow=candidates.filter(e=>!candidates.some(f=>e!==f&&e.contains(f)));const row=narrow.length===1?narrow[0]:null;
 const titleOK=has(main,expected.title),artistOK=has(main,expected.artist),ready=titleOK&&artistOK;
 if(action==='track')return {ok:ready,reason:'Apple Music 곡명/아티스트 표시 대기'};
 if(action==='track-publication')return {ok:ready&&!dialog,fullDate:false,reason:'Apple Music 공표 화면 대기'};
 if(action==='publication'){
  const [y,m,d]=String(expected.releaseDate||'').split('-');if(!y||!m||!d)return {ok:false,reason:'전체 발매일 정보 없음'};
  const dt=new Date(Date.UTC(+y,+m-1,+d));const variants=[`${y}-${m}-${d}`,`${y}년 ${+m}월 ${+d}일`,`${y}. ${+m}. ${+d}.`];for(const l of ['en-US','en-GB','ko-KR'])for(const month of ['long','short','numeric'])variants.push(new Intl.DateTimeFormat(l,{year:'numeric',month,day:'numeric',timeZone:'UTC'}).format(dt));
  const date=all(main,'time,p,span,div').filter(e=>txt(e).length<150).some(e=>variants.some(v=>txt(e).includes(n(v))));return {ok:ready&&date&&!dialog,reason:'곡명·아티스트·발매일이 한 화면에 확인되지 않음 (수동 캡처 가능)'};
 }
 const menuWords=/^(?:show credits|view credits|view song credits|show song credits|song credits|credits|크레딧 보기|곡 크레딧 보기|크레딧 표시|크레딧|제작진 보기|곡 정보 보기)$/;
 const menuItems=()=>{const opts=all(document,'[role="menuitem"], [role="menu"] button, [data-testid="context-menu"] button, [data-testid="context-menu"] li').filter(e=>menuWords.test(txt(e))||menuWords.test(label(e)));return opts.filter(e=>!opts.some(f=>e!==f&&e.contains(f)));};
 if(action==='open-menu'){
  if(dialog||menuItems().length===1)return {ok:true};if(!ready)return {ok:false,reason:'곡 확인 대기'};
  // Only the exact matching song row, never album play or a generic player control.
  if(!row)return {ok:false,reason:'Apple Music 대상 곡 행이 모호함'};
  const buttons=all(row,'button,[role="button"]').filter(e=>/^(?:more|more options|more actions|more for .+|more options for .+|더 보기|더보기|추가 옵션|기타 옵션)$/.test(label(e)));
  if(buttons.length!==1)return {ok:false,reason:'Apple Music 곡별 더보기 버튼 미확인'};buttons[0].click();return {ok:true};
 }
 if(action==='open-credits'){
  if(dialog)return {ok:true};const leaf=menuItems();if(leaf.length!==1)return {ok:false,reason:'Apple Music 크레딧 메뉴 '+(leaf.length?'여러 개':'없음')};leaf[0].click();return {ok:true};
 }
 if(action==='credits'){
  return {ok:!!dialog,reason:'크레딧 창이 아직 열리지 않음'};
 }


 return {ok:false,reason:'알 수 없는 Apple Music 단계'};
}
