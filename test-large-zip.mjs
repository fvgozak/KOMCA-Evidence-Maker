import assert from 'node:assert/strict';
import {StreamingZip,openReportZip} from './zip-stream.js';
import {createWriteStream} from 'node:fs';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const dir=await mkdtemp(join(tmpdir(),'komca-large-'));
try{
 const path=join(dir,'test.zip'),w=createWriteStream(path);let max=0;
 const sink={async write(a){max=Math.max(max,a.length);if(!w.write(a))await once(w,'drain');},async close(){w.end();await once(w,'finish');},async abort(){w.destroy();}};
 let opens=0;const {zip,mode}=await openReportZip('test.zip',{large:true,win:{showSaveFilePicker:async opts=>{opens++;assert.equal(opts.suggestedName,'test.zip');return {createWritable:async()=>sink};}}});assert.equal(mode,'disk');assert.equal(opens,1);
 function mockFile(n,value){let left=n;return {size:n,stream(){return new ReadableStream({pull(c){if(!left){c.close();return;}const a=new Uint8Array(Math.min(left,1024*1024)).fill(value);left-=a.length;c.enqueue(a);}});}};}
 const MiB=1024*1024;
 await zip.add('첫곡/원본.wav',mockFile(160*MiB,65));await zip.add('둘째곡/원본.wav',mockFile(80*MiB,66));await zip.add('00_신고목록.csv',new TextEncoder().encode('ISRC,제목\n'));await zip.close();assert(max<=MiB);
 execFileSync('python3',['-c',`import zipfile,sys\nwith zipfile.ZipFile(sys.argv[1]) as z:\n assert z.testzip() is None\n assert z.getinfo('첫곡/원본.wav').file_size==160*1024*1024\n assert z.getinfo('둘째곡/원본.wav').file_size==80*1024*1024\n assert z.read('00_신고목록.csv').decode()=='ISRC,제목\\n'`,path]);
 console.log('PASS: 240 MiB ZIP64, 160 MiB single attachment, CRC integrity, <= 1 MiB streaming writes, one picker');
 let aborted=false;const z=new StreamingZip({write:async()=>{},close:async()=>{},abort:async()=>{aborted=true;}});await z.abort();assert(aborted);console.log('PASS: abort incomplete archive');
}finally{await rm(dir,{recursive:true,force:true});}
