// This function is serialized by chrome.scripting. It must not depend on imports.
export function pageStep(action, expected) {
 const norm=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
 const visible=e=>{if(!e||!e.getClientRects().length)return false;const s=getComputedStyle(e),r=e.getBoundingClientRect();return s.visibility!=='hidden'&&s.display!=='none'&&r.width>0&&r.height>0&&r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth;};
 const all=(scope,sel)=>Array.from(scope.querySelectorAll(sel)).filter(visible);
 const txt=e=>norm(e?.innerText||e?.textContent||'');
 const textVisible=(scope,s)=>!!norm(s)&&all(scope,'h1,h2,h3,a,span,p,div,[role="heading"]').some(e=>txt(e)===norm(s));
 const main=document.querySelector('main,[role="main"], [data-testid="main-view-container"]');
 const h=main&&all(main,'h1,[role="heading"][aria-level="1"]').find(e=>txt(e)===norm(expected.title));
 const label=e=>norm([e.getAttribute('aria-label'),e.getAttribute('title'),e.innerText].filter(Boolean).join(' '));
 const playControl=e=>[e.getAttribute('aria-label'),e.getAttribute('title'),e.innerText].some(v=>/^(?:(?:play|pause|shuffle|resume|repeat)(?:\s|$)|재생|일시정지|셔플|반복)/.test(norm(v)))||/play|pause|shuffle/i.test(e.getAttribute('data-testid')||'');
 const canon=p=>{try{const u=new URL(p,location.origin);return u.origin==='https://open.spotify.com'?u.pathname.replace(/^\/intl-[a-z-]+\//,'/').replace(/\/$/,''):'';}catch{return '';}};
 const trackOK=canon(location.href)===canon(expected.track);
 const creditLabel=/^(?:show credits|view credits|song credits|track credits|credits|크레딧 보기|곡 크레딧|크레딧|제작진)$/;
 const dialog=all(document,'[role="dialog"],dialog,[data-testid="credits-dialog"],[data-testid="track-credits"],[data-testid="credits-modal"]').find(e=>{const marker=e.getAttribute("data-testid")||"";return !!txt(e)&&(/^(?:credits-dialog|track-credits|credits-modal)$/.test(marker)||creditLabel.test(norm(e.getAttribute("aria-label")))||all(e,'h1,h2,h3,h4,[role="heading"]').some(x=>creditLabel.test(txt(x)))||creditLabel.test(norm((e.innerText||"").split("\n")[0])));});
 const otherDialogs=all(document,'[role="dialog"],dialog,[role="alertdialog"]').filter(e=>e!==dialog&&(!dialog||(!e.contains(dialog)&&!dialog.contains(e))));
 const alert=all(document,'[role="alert"],[role="alertdialog"],h1,h2').some(e=>/access denied|too many requests|unusual activity|captcha|verify you are human|접근이 거부|요청이 너무|로봇이 아닙니다/.test(txt(e)));
 if(alert)return {blocked:true,reason:'접근 제한 또는 인증 확인 필요'};
 // Only explicit authentication gates stop the batch. Ordinary menus can also be role=dialog.
 const gateLabels=e=>[norm(e.getAttribute('aria-label')),norm(e.getAttribute('title')),norm((e.innerText||'').split('\n')[0]),...all(e,'h1,h2,h3,h4,[role="heading"]').map(txt)];
 const loginGate=/^(?:log in|login|sign in|sign up|create an account|log in to continue|sign in to continue|log in to spotify|sign in to spotify|로그인|로그인하기|회원가입|계속하려면 로그인)(?:[.!?])?$/;
 if(otherDialogs.some(e=>gateLabels(e).some(v=>loginGate.test(v))))return {blocked:true,reason:'Spotify 로그인 요구 화면 · 직접 확인 필요'};
 // Do not hide, dismiss, or classify unrelated popups as access gates. The normal
 // stage timeout handles missing UI and skips the individual track.

 if(!main)return {ok:false,reason:'Spotify 본문 로딩 중'};
 const artistOK=textVisible(main,expected.artist);
 const trackReady=trackOK&&!!h&&artistOK;
 const dateNode=(scope,onScreen=true)=>{const date=String(expected.releaseDate||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;const [y,m,d]=date.split('-');const dt=new Date(Date.UTC(+y,+m-1,+d));const variants=[date,`${y}. ${+m}. ${+d}.`,`${y}년 ${+m}월 ${+d}일`,`${y}/${+m}/${+d}`,`${m}/${d}/${y}`];for(const locale of ['en-US','en-GB','ko-KR'])for(const month of ['long','short','numeric'])variants.push(new Intl.DateTimeFormat(locale,{year:'numeric',month,day:'numeric',timeZone:'UTC'}).format(dt));const matches=e=>{const l=txt(e);return l&&l.length<100&&variants.some(v=>l.includes(norm(v)));};const nodes=Array.from(scope.querySelectorAll('time,span,p,div')).filter(e=>{if(onScreen)return visible(e);const st=getComputedStyle(e),r=e.getBoundingClientRect();return e.getClientRects().length&&st.visibility!=='hidden'&&st.display!=='none'&&r.width>0&&r.height>0;}).filter(matches);return nodes.find(e=>!nodes.some(f=>e!==f&&e.contains(f)))||null;};
 const dateOK=scope=>!!dateNode(scope);
 if(action==='track')return {ok:trackReady,reason:'곡명/아티스트 표시 대기 또는 불일치'};
 if(action==='publication'){
   if(!trackReady||dialog)return {ok:false,reason:'곡 정보 미확인 또는 크레딧 창이 열려 있음'};
   if(dateOK(main))return {ok:true,source:'track'};
   const candidates=all(main,'a[href]').filter(e=>/^\/album\/[A-Za-z0-9]{22}$/.test(canon(e.href))&&txt(e)===norm(expected.album));
   const urls=[...new Set(candidates.map(e=>'https://open.spotify.com'+canon(e.href)))];
   return {ok:false,album:urls.length===1?urls[0]:null,reason:'트랙 화면에서 전체 발매일 확인 불가'};
 }
 if(action==='track-publication')return {ok:trackReady&&!dialog,reason:'트랙 공표 화면 로딩 중',fullDate:dateOK(main)};
 if(action==='album'||action==='album-date-seek'||action==='album-date'){
   if(canon(location.href)!==canon(expected.albumURL))return {ok:false,reason:'앨범 주소 불일치'};
   const headings=Array.from(main.querySelectorAll('h1,[role="heading"][aria-level="1"]')).filter(e=>txt(e)===norm(expected.album));
   const heading=headings.find(visible);
   if(action==='album'){
    if(!heading&&!dialog)headings[0]?.scrollIntoView?.({block:'start',behavior:'instant'});
    return {ok:!!heading&&!dialog,fullDate:dateOK(main),reason:'앨범 표지/제목 화면 로딩 중'};
   }
   if(dialog||!headings.length)return {ok:false,reason:'앨범 화면 미확인'};
   if(action==='album-date-seek'){
    const date=dateNode(main,false);
    if(!date)return {ok:false,reason:'별도 발매일 표시 없음 · 앨범 원본 유지'};
    date.scrollIntoView?.({block:'center',behavior:'instant'});
    return {ok:true};
   }
   return {ok:dateOK(main),reason:'발매일 추가 화면 대기'};
 }
 const menuWords=/^(?:show credits|view credits|view song credits|show song credits|song credits|credits|크레딧 보기|곡 크레딧 보기|크레딧 표시|크레딧|제작진 보기|곡 정보 보기)$/;
 const menuItems=()=>{const opts=all(document,'[role="menuitem"], [role="menu"] button, [data-testid="context-menu"] button, [data-testid="context-menu"] li').filter(e=>menuWords.test(txt(e))||menuWords.test(label(e)));return opts.filter(e=>!opts.some(f=>e!==f&&e.contains(f)));};
 if(action==='open-menu'){
   if(trackOK&&(dialog||menuItems().length===1))return {ok:true,already:true};
   if(!trackReady)return {ok:false,reason:'트랙 정보 미확인'};
   const more=e=>{const t=e.getAttribute('data-testid')||'';return !playControl(e)&&([e.getAttribute('aria-label'),e.getAttribute('title'),e.innerText].some(v=>/^(?:more(?: options| actions)?|더 보기|더보기|추가 옵션|기타 옵션|옵션 더 보기|더 많은 옵션|더 많은 작업)(?:\s|$)/.test(norm(v)))||['more-button','context-menu-button'].includes(t));};
   const rowSel='[data-testid="tracklist-row"],[role="row"]';
   const buttons=all(main,'button,[role="button"]');
   const candidates=buttons.filter(e=>more(e)&&!e.closest(rowSel+',footer'));
   const exact=candidates.filter(e=>label(e).includes(norm(expected.title)));
   const rows=all(main,rowSel).filter(e=>all(e,'a[href]').some(a=>canon(a.href)===canon(expected.track)));
   const rowButtons=[...new Set(rows.flatMap(e=>all(e,'button,[role="button"]').filter(more)))];
   const hero=candidates.filter(e=>e.closest('[data-testid="action-bar"],[data-testid="action-bar-row"]'));
   // Direct track row or an explicitly named track menu is safer than a generic album/player button.
   const choice=exact.length===1?exact[0]:rowButtons.length===1?rowButtons[0]:hero.length===1?hero[0]:candidates.length===1?candidates[0]:null;
   if(!choice)return {ok:false,reason:'대상 트랙 더보기 버튼 미확인 (모호한 버튼은 클릭하지 않음)'};
   choice.click();return {ok:true};
 }
 if(action==='open-credits'){
   if(dialog&&trackOK)return {ok:true};
   if(!trackReady)return {ok:false,reason:'트랙 정보 미확인'};
   const leaf=menuItems().filter(e=>!playControl(e));
   if(leaf.length!==1)return {ok:false,reason:'크레딧 메뉴 '+(leaf.length?'여러 개':'없음')};leaf[0].click();return {ok:true};
 }
 if(action==='credits'){
  return {ok:trackOK&&!!dialog,reason:'크레딧 창이 아직 열리지 않음'};
 }


 return {ok:false,reason:'알 수 없는 단계'};
}
