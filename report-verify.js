// Validate the embedded lossless RGB image in OUR generated one-page form PDF.
// This is an export integrity check, not a copyright/credit review.
const decoder=new TextDecoder('latin1');
export async function readFormImage(pdf){
 const src=decoder.decode(pdf);
 if(!src.startsWith('%PDF-1.4\n')||!src.endsWith('%%EOF\n'))throw Error('신고서 PDF 구조 오류');
 const matches=[...src.matchAll(/(?:^|\n)\d+ 0 obj\n<< \/Type \/XObject \/Subtype \/Image \/Width (\d+) \/Height (\d+) \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)];
 if(matches.length!==1||!src.includes('/Count 1 /Kids')||!src.includes('/Im0 Do Q'))throw Error('신고서 PDF 이미지 구조 오류');
 const m=matches[0],w=Number(m[1]),h=Number(m[2]),n=Number(m[3]),start=m.index+m[0].length;
 if(w<1||h<1||w*h>20e6||n<1||start+n>pdf.length||src.slice(start+n,start+n+10)!=='\nendstream')throw Error('신고서 PDF 이미지 크기 오류');
 const rgb=new Uint8Array(await new Response(new Blob([pdf.subarray(start,start+n)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
 if(rgb.length!==w*h*3)throw Error('신고서 PDF 이미지 손상');
 return {w,h,rgb};
}
export function regionInk(image,base,rect){
 if(image.w!==base.w||image.h!==base.h)throw Error('신고서 양식 이미지 크기 불일치');
 const {w,h,rgb}=image;const [x0,y0,x1,y1]=rect;let count=0;
 for(let y=Math.ceil(y0*h/1262);y<Math.floor(y1*h/1262);y++)for(let x=Math.ceil(x0*w/893);x<Math.floor(x1*w/893);x++){
  const k=(y*w+x)*3;const b=(base.rgb[k]+base.rgb[k+1]+base.rgb[k+2])/3;const a=(rgb[k]+rgb[k+1]+rgb[k+2])/3;
  if(b>180&&b-a>45&&a<200)count++;
 }
 return count;
}
export async function verifyFormPDF(pdf,base){
 const im=await readFormImage(pdf);
 // Inside agreement box, away from the preprinted border; refuse box unchanged.
 if(regionInk(im,base,[737,1063,744,1069])<5)throw Error('PDF 실제 동의 체크 누락');
 if(regionInk(im,base,[796,1062,804,1069])>=5)throw Error('PDF 거부란에 예상하지 못한 표시');
 if(regionInk(im,base,[326,1180,414,1203])<8)throw Error('PDF 실제 서명 표시 누락 (빈 이미지 또는 너무 흐린 서명)');
 return true;
}
