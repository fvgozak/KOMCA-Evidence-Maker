import {fileMatches,allowedFile} from './report-model.js';
// Never fuzzy-match or silently choose between ambiguous recordings.
export const normalizedTitle=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
const codePattern=/(?:^|[^a-z0-9])[a-z]{2}[- ]?[a-z0-9]{3}[- ]?\d{2}[- ]?\d{5}(?:$|[^a-z0-9])/i;
const stem=s=>s.replace(/\.[^.]+$/,'').replace(/^\s*\d{1,3}\s*[-_. ]+\s*/,'');
export function matchAttachments(r,v,files,rows=[]){
 const candidates=files.filter(f=>allowedFile(f.name));
 const explicit=candidates.filter(f=>fileMatches(f.name,r.code));
 const title=normalizedTitle(v.title||r.title);
 const shared=title&&rows.some(x=>x.code!==r.code&&normalizedTitle(x.title)===title);
 const named=(!title||shared)?[]:candidates.filter(f=>!codePattern.test(f.name)&&normalizedTitle(stem(f.name))===title);
 const result=[],ambiguous=[];
 for(const kind of ['audio','score']){
  const group=a=>a.filter(f=>(/\.pdf$/i.test(f.name)?'score':'audio')===kind);
  const direct=group(explicit), choices=direct.length?direct:group(named);
  if(choices.length===1)result.push(choices[0]);
  else if(choices.length>1)ambiguous.push(...choices);
 }
 return {files:result,ambiguous,shared};
}
