#!/usr/bin/env python3
"""Local-only audio conversion and email preparation. Never sends mail."""
import argparse, csv, io, re, shutil, subprocess, sys, tempfile, zipfile
from email.message import EmailMessage
from email.policy import SMTP
from pathlib import Path, PurePosixPath

AUDIO={'.wav','.flac','.m4a','.mp3'}
ALLOWED=AUDIO|{'.pdf'}
TO='offline1@komca.or.kr'

def output_dir(p):
    p=Path(p).expanduser(); p.mkdir(parents=True,exist_ok=False); return p

def mp3(src,dst):
    if src.suffix.lower()=='.mp3': shutil.copyfile(src,dst); return
    ff=shutil.which('ffmpeg')
    if not ff: raise RuntimeError('FFmpeg 없음: brew install ffmpeg 실행 후 재시도')
    subprocess.run([ff,'-nostdin','-hide_banner','-loglevel','error','-n','-i',str(src),'-map','0:a:0','-vn','-c:a','libmp3lame','-b:a','192k',str(dst)],check=True,timeout=600)
    if not dst.stat().st_size: raise RuntimeError('MP3 파일 비어 있음')

def convert_folder(src,out):
    src=Path(src).expanduser().resolve(); out=Path(out).expanduser().resolve()
    if not src.is_dir() or out==src or src in out.parents: raise ValueError('입력 폴더와 별도의 출력 폴더가 필요합니다.')
    output_dir(out); errors=[]; count=0
    for f in sorted(src.rglob('*')):
        if not f.is_file() or f.is_symlink() or f.suffix.lower() not in ALLOWED: continue
        d=out/f.relative_to(src); d=d.with_suffix('.mp3') if f.suffix.lower() in AUDIO else d
        d.parent.mkdir(parents=True,exist_ok=True)
        if d.exists(): errors.append(f'{f}: 출력명 중복 (덮어쓰지 않음)'); continue
        try:
            if f.suffix.lower() in AUDIO: mp3(f,d)
            else: shutil.copyfile(f,d)
            count+=1; print('OK',d.relative_to(out))
        except Exception as e:
            d.unlink(missing_ok=True); errors.append(f'{f}: {e}')
    (out/'변환_결과.txt').write_text(f'완료 {count}개 / 실패 {len(errors)}개\n'+'\n'.join(errors),encoding='utf-8')
    return count,errors

def make_message(groups,n,total):
    m=EmailMessage(policy=SMTP); m['To']=TO; m['Subject']=f'저작물 신고서 및 증빙자료 제출 ({n}/{total})';m['X-Unsent']='1'
    m.set_content('안녕하세요.\n\n다음 저작물의 신고서 및 증빙자료를 첨부합니다. 검토 부탁드립니다.\n\n'+'\n'.join(f'- {title} ({code})' for code,title,_ in groups)+'\n\n감사합니다.\n')
    for _,_,attachments in groups:
        for name,data in attachments:
            mt,sub=('audio','mpeg') if name.lower().endswith('.mp3') else ('application','pdf')
            m.add_attachment(data,maintype=mt,subtype=sub,filename=name)
    return m.as_bytes()

def split_groups(groups,limit):
    parts=[]; current=[]; oversized=[]
    for group in groups:
        # Conservative maximum header width for numbering; count actual MIME bytes incl. base64.
        if len(make_message([group],999999,999999))>limit: oversized.append(group); continue
        if current and len(make_message(current+[group],999999,999999))>limit: parts.append(current);current=[]
        current.append(group)
    if current: parts.append(current)
    return parts,oversized

def prepare(zip_path,out,limit):
    out=output_dir(out); skipped=[]; groups=[]
    with zipfile.ZipFile(zip_path) as z, tempfile.TemporaryDirectory() as tmp:
        names=z.namelist(); index=list(csv.DictReader(io.StringIO(z.read('00_신고목록.csv').decode('utf-8-sig'))))
        if not index or not {'ISRC','저작물명','자료 상태','확인보증','서명'}<=set(index[0]): raise ValueError('v0.5.0 신고자료 ZIP 형식이 아닙니다.')
        for row in index:
            code=row['ISRC']; title=row['저작물명']
            if not re.fullmatch(r'[A-Z]{2}[A-Z0-9]{3}[0-9]{7}',code): skipped.append(f'{code}: ISRC 형식 오류');continue
            if row['자료 상태']!='자료 준비' or row['확인보증']!='사용자 동의 표시' or row['서명']!='PNG 삽입': skipped.append(f'{code} {title}: 자료 보완/동의/서명 확인 필요');continue
            roots={n.split('/')[0] for n in names if '/' in n and n.split('/')[0].endswith('_'+code)}
            if len(roots)!=1: skipped.append(f'{code}: 곡 폴더 확인 필요');continue
            root=roots.pop()+'/'
            try:
                attachments=[]
                for base,tag in [('01_저작물신고서_초안.pdf','신고서'),('02_공표_크레딧.pdf','공표_크레딧')]:
                    data=z.read(root+base)
                    if not data.startswith(b'%PDF-'):raise ValueError('PDF 형식 오류')
                    attachments.append((f'{code}_{tag}.pdf',data))
                media=[n for n in names if n.startswith(root+'첨부/') and not n.endswith('/') and PurePosixPath(n).suffix.lower() in ALLOWED]
                if not media: raise ValueError('음원/악보 누락')
                for i,n in enumerate(media,1):
                    suffix=PurePosixPath(n).suffix.lower(); info=z.getinfo(n)
                    if suffix=='.pdf':
                        data=z.read(n)
                        if not data.startswith(b'%PDF-'):raise ValueError('악보 PDF 형식 오류')
                        attachments.append((f'{code}_{i:02d}_악보.pdf',data))
                    elif suffix=='.mp3': attachments.append((f'{code}_{i:02d}_음원.mp3',z.read(n)))
                    else:
                        with tempfile.TemporaryDirectory(dir=tmp) as sub:
                            src=Path(sub)/('source'+suffix);dest=Path(sub)/'converted.mp3'
                            with z.open(n) as raw, src.open('wb') as target: shutil.copyfileobj(raw,target,1024*1024)
                            mp3(src,dest)
                            attachments.append((f'{code}_{i:02d}_음원.mp3',dest.read_bytes()))
                groups.append((code,title,attachments)); print('준비',code,title)
            except Exception as e:skipped.append(f'{code} {title}: {e}')
    parts,oversized=split_groups(groups,limit)
    skipped.extend(f'{code} {title}: 한 곡만으로도 메일 제한 초과 (별도 제출 필요)' for code,title,_ in oversized)
    for i,part in enumerate(parts,1):
        folder=out/f'메일_{i:03d}';folder.mkdir(); ad=folder/'첨부파일';ad.mkdir()
        eml=make_message(part,i,len(parts));assert len(eml)<=limit
        (folder/'메일초안.eml').write_bytes(eml)
        (folder/'메일제목_본문.txt').write_text(f'수신: {TO}\n제목: 저작물 신고서 및 증빙자료 제출 ({i}/{len(parts)})\n\n안녕하세요.\n\n다음 저작물의 신고서 및 증빙자료를 첨부합니다. 검토 부탁드립니다.\n\n'+'\n'.join(f'- {title} ({code})' for code,title,_ in part)+'\n\n감사합니다.\n',encoding='utf-8')
        for _,_,attachments in part:
            for name,data in attachments:(ad/name).write_bytes(data)
        print(f'메일 {i}/{len(parts)}: {len(part)}곡, MIME {len(eml)/1e6:.2f} MB')
    (out/'제출전_확인.txt').write_text(f'메일 {len(parts)}개 / 준비 {sum(map(len,parts))}곡 / 제외 {len(skipped)}곡\n미발송 상태. 실제 PDF, 크레딧, 첨부파일 확인 후 직접 발송하세요.\n제외 목록:\n'+'\n'.join(skipped),encoding='utf-8')
    return parts,skipped

def main():
    p=argparse.ArgumentParser(description=__doc__); sub=p.add_subparsers(dest='mode',required=True)
    for mode in ('convert','mail'):
        q=sub.add_parser(mode);q.add_argument('source',type=Path);q.add_argument('--out',type=Path)
        if mode=='mail':q.add_argument('--max-mb',type=float,default=20,help='메일 전체 MIME 용량, decimal MB')
    a=p.parse_args(); source=a.source.expanduser(); out=a.out or source.with_name(source.stem+('_MP3' if a.mode=='convert' else '_메일준비'))
    if a.mode=='convert': result,errors=convert_folder(source,out)
    else:
        if not 1<=a.max_mb<=100: p.error('--max-mb 1~100 범위')
        result,errors=prepare(source,out,int(a.max_mb*1e6))
    print('출력:',out,'/ 확인 필요:',len(errors));return 0 if not errors else 2
if __name__=='__main__':
    try:sys.exit(main())
    except Exception as e:print('오류:',e,file=sys.stderr);sys.exit(1)
