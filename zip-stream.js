// Streaming STORE ZIP64. No whole-archive buffer, and no per-file size cutoff.
const enc=new TextEncoder();
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function header(n,fields){const a=new Uint8Array(n),d=new DataView(a.buffer);for(const [p,size,value] of fields){if(size===2)d.setUint16(p,value,true);else if(size===4)d.setUint32(p,value,true);else d.setBigUint64(p,BigInt(value),true);}return a;}
const MAX=0xffffffff;
const extra=(size,offset)=>offset===undefined?header(20,[[0,2,1],[2,2,16],[4,8,size],[12,8,size]]):header(28,[[0,2,1],[2,2,24],[4,8,size],[12,8,size],[20,8,offset]]);
export class StreamingZip {
 constructor(sink){this.sink=sink;this.pos=0n;this.central=[];this.finished=false;}
 async write(a){await this.sink.write(a);this.pos+=BigInt(a.byteLength);}
 async add(path,input){
  if(this.finished)throw Error('ZIP 이미 종료됨');
  const name=enc.encode(path),size=BigInt(input instanceof Uint8Array?input.byteLength:input.size),start=this.pos;
  if(name.length>65535||!name.length)throw Error('ZIP 파일명 길이 오류');
  const x=extra(size),flags=0x808;
  await this.write(header(30,[[0,4,0x04034b50],[4,2,45],[6,2,flags],[12,2,0x21],[18,4,MAX],[22,4,MAX],[26,2,name.length],[28,2,x.length]]));await this.write(name);await this.write(x);
  let crc=0xffffffff,actual=0n;
  const consume=async a=>{for(let i=0;i<a.length;i++)crc=table[(crc^a[i])&255]^(crc>>>8);actual+=BigInt(a.length);await this.write(a);};
  if(input instanceof Uint8Array){await consume(input);}else{const reader=input.stream().getReader();try{while(true){const {done,value}=await reader.read();if(done)break;await consume(value);}}finally{reader.releaseLock();}}
  if(actual!==size)throw Error('첨부 파일 크기가 변경되었습니다: '+path);
  crc=(crc^0xffffffff)>>>0;await this.write(header(24,[[0,4,0x08074b50],[4,4,crc],[8,8,size],[16,8,size]]));
  const y=extra(size,start);this.central.push([header(46,[[0,4,0x02014b50],[4,2,45],[6,2,45],[8,2,flags],[14,2,0x21],[16,4,crc],[20,4,MAX],[24,4,MAX],[28,2,name.length],[30,2,y.length],[42,4,MAX]]),name,y]);
 }
 async close(){if(this.finished)throw Error('ZIP 이미 종료됨');const start=this.pos;for(const parts of this.central)for(const part of parts)await this.write(part);const length=this.pos-start,end=this.pos,count=BigInt(this.central.length);
 await this.write(header(56,[[0,4,0x06064b50],[4,8,44],[12,2,45],[14,2,45],[24,8,count],[32,8,count],[40,8,length],[48,8,start]]));
 await this.write(header(20,[[0,4,0x07064b50],[8,8,end],[16,4,1]]));
 await this.write(header(22,[[0,4,0x06054b50],[8,2,65535],[10,2,65535],[12,4,MAX],[16,4,MAX]]));await this.sink.close();this.finished=true;}
 async abort(){if(!this.finished){this.finished=true;await this.sink.abort?.();}}
}
// Open picker while user activation is still valid. Small/unsupported contexts use
// the existing download mechanism; large Chrome exports always stream to disk.
export async function openReportZip(name,{large=false,win=window}={}){
 if(typeof win.showSaveFilePicker==='function'&&large){
  const handle=await win.showSaveFilePicker({suggestedName:name,types:[{description:'ZIP archive',accept:{'application/zip':['.zip']}}]});
  return {zip:new StreamingZip(await handle.createWritable()),mode:'disk'};
 }
 // For browsers without a picker, fail clearly instead of retaining sensitive
 // report files indefinitely in origin-private storage.
 if(large)throw Error('이 브라우저는 대용량 디스크 저장을 지원하지 않습니다. 최신 Chrome에서 다시 실행하세요.');
 const chunks=[];return {zip:new StreamingZip({write:async a=>{chunks.push(a);},close:async()=>{const url=URL.createObjectURL(new Blob(chunks,{type:'application/zip'}));chunks.length=0;const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);},abort:async()=>{chunks.length=0;}}),mode:'download'};
}
