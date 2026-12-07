import csv,io,zipfile,tempfile,wave,struct
from pathlib import Path
from email import policy
from email.parser import BytesParser
from prepare_mail import prepare,convert_folder,make_message,split_groups
with tempfile.TemporaryDirectory() as tmp:
 p=Path(tmp); source=p/'source';source.mkdir(); wav=source/'Moonlit Walk.wav'
 with wave.open(str(wav),'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(44100);w.writeframes(struct.pack('<h',0)*44100)
 count,err=convert_folder(source,p/'converted');assert count==1 and not err and (p/'converted/Moonlit Walk.mp3').stat().st_size>0
 z=p/'draft.zip'; f=io.StringIO();c=csv.writer(f);c.writerow(['ISRC','저작물명','자료 상태','확인보증','서명']);codes=['QT6E82549921','QZTAT2690557','QZTBE2602072']
 with zipfile.ZipFile(z,'w') as zz:
  for i,code in enumerate(codes):
   c.writerow([code,'Test '+str(i),'자료 준비','사용자 동의 표시' if i<2 else '공란','PNG 삽입']);root='Test_'+code+'/'
   for n in ['01_저작물신고서_초안.pdf','02_공표_크레딧.pdf']:zz.writestr(root+n,b'%PDF-1.4\nfixture only\n%%EOF')
   zz.write(wav,root+'첨부/Test.wav')
  zz.writestr('00_신고목록.csv',f.getvalue().encode('utf-8-sig'))
 parts,skips=prepare(z,p/'mail',45000);assert len(parts)==2 and len(skips)==1
 for file in (p/'mail').glob('*/메일초안.eml'):
  assert file.stat().st_size<=45000; m=BytesParser(policy=policy.default).parsebytes(file.read_bytes());assert m['To']=='offline1@komca.or.kr'; assert len(list(m.iter_attachments()))==3;assert any(a.get_content_type()=='audio/mpeg' for a in m.iter_attachments())
 assert len(list((p/'mail').glob('*/첨부파일/*.mp3')))==2
 print('PASS: actual FFmpeg conversion, MIME attachments, per-song split, unsigned exclusion and size limit')
