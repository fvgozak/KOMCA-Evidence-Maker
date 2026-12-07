import {makePDF,pngToRGB} from './pdf.js';
import {verifyFormPDF} from './report-verify.js';
import {today,validDate,validDuration} from './report-model.js';
import {signatureRect} from './report-sign.js';
// Coordinates correspond to the actual first page of the provided 2025.09 form,
// rendered at 1.5x (893 x 1262), then scaled to the embedded 3x image.
export function drawForm(ctx,p,v,includeEvidence=false,date=today(),auth={}){
 const X=ctx.canvas.width/893,Y=ctx.canvas.height/1262;ctx.save();ctx.scale(X,Y);ctx.fillStyle='#151515';ctx.textBaseline='middle';ctx.textAlign='center';
 function text(s,x1,y1,x2,y2,max=15){s=String(s||'').trim();if(!s)return;let size=max;const lines=s.replace(/\s+/g,' ');do{ctx.font=`${size}px system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;if(ctx.measureText(lines).width<=x2-x1-8)break;size-=.5;}while(size>=7);if(size<7)throw Error('신고서 입력 길이 초과: '+s.slice(0,35));ctx.fillText(lines,(x1+x2)/2,(y1+y2)/2);}
 function check(x,y){ctx.lineWidth=2;ctx.strokeStyle='#111';ctx.beginPath();ctx.moveTo(x-4,y);ctx.lineTo(x-1,y+4);ctx.lineTo(x+6,y-5);ctx.stroke();}
 function dateAt(s,centers,y){if(!validDate(s))return;s.split('-').forEach((part,i)=>text(part,centers[i]-16,y-10,centers[i]+16,y+10,13));}
 if(p.singleOriginal)check(229,179);
 const cats={'대중':136,'순수':216,'국악':297,'동요':377,'종교':458};if(cats[p.category])check(cats[p.category],263);
 check(129,313);if(includeEvidence)check(129,345);
 text(v.album,114,218,517,248);dateAt(v.releaseDate,[678,749,801],233);text(p.producer,614,254,847,292);
 text(v.title,141,396,435,435);text(v.subtitle,551,396,847,435);text(v.artistKo,201,441,435,463,13);text(v.artistEn,201,464,435,485,13);text(v.foreignTitle,551,441,847,486);
 if(validDuration(v.duration)){const [m,s]=v.duration.split(':');text(m,694,494,763,529,15);text(s,779,494,847,529,15);}
 text(p.composer,501,579,673,609);text(p.member,674,579,847,609);
 text(p.phone,196,1104,437,1135);text(p.email,617,1104,852,1135);text(p.birth,196,1142,437,1172);dateAt(date,[655,733,792],1157);text(p.name,218,1178,auth.signature?325:394,1206);
 if(auth.consent===true)check(740,1065);
 if(auth.signature){const img=auth.signature;ctx.drawImage(img,...signatureRect(img.width,img.height));}
 ctx.restore();
}
export async function renderForm(p,v,includeEvidence=false,auth={}){const img=await createImageBitmap(await (await fetch(new URL('./komca-form.png',import.meta.url))).blob());const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);img.close();drawForm(ctx,p,v,includeEvidence,today(),auth);const blob=await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('신고서 이미지 생성 실패')),'image/png'));return new Uint8Array(await blob.arrayBuffer());}
export async function formPDF(p,v,includeEvidence=false,auth={}){return makePDF([{png:await renderForm(p,v,includeEvidence,auth),fullPage:true}]);}

// Cache blank form RGB once per report tab; inspect actual exported PDF bytes.
let basePromise;
async function blankFormRGB(){
 if(!basePromise)basePromise=(async()=>{const response=await fetch(new URL('./komca-form.png',import.meta.url));if(!response.ok)throw Error('원본 신고서 양식을 읽을 수 없습니다.');const bytes=new Uint8Array(await response.arrayBuffer());const {w,h,data}=await pngToRGB(bytes);const rgb=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());return {w,h,rgb};})().catch(e=>{basePromise=null;throw e;});
 return basePromise;
}
export async function verifiedFormPDF(p,v,includeEvidence,auth){
 if(auth?.consent!==true||!auth.signature)throw Error('필수 동의 및 서명이 필요합니다.');
 const pdf=await formPDF(p,v,includeEvidence,auth);
 await verifyFormPDF(pdf,await blankFormRGB());
 return pdf;
}
