#!/usr/bin/env python3
"""Install a per-user Google Chrome native host, bound to one extension ID."""
import json
import os
from pathlib import Path
import re
import shlex
import sys

ROOT=Path(__file__).resolve().parent
NAME='com.komca.evidence_engine'

def install(extension_id, home=None):
    if not re.fullmatch('[a-p]{32}',extension_id): raise ValueError('Chrome 확장 프로그램 ID가 올바르지 않습니다.')
    home=Path.home() if home is None else Path(home)
    data=home/'.komca-evidence'; data.mkdir(mode=0o700,parents=True,exist_ok=True)
    hosts=home/'Library/Application Support/Google/Chrome/NativeMessagingHosts'; hosts.mkdir(parents=True,exist_ok=True)
    launcher=data/'native-host.command'
    origin='chrome-extension://'+extension_id+'/'
    python=ROOT/'.venv-headless/bin/python'
    if not python.is_file(): raise ValueError('연결설치.command로 가상환경을 먼저 설치하세요.')
    # Fully qualified executable; Chrome does not inherit interactive shell PATH.
    def write_private(path, content, mode=0o600):
        temp=path.with_name(path.name+'.tmp')
        fd=os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,mode)
        try:
            with os.fdopen(fd,'w',encoding='utf-8') as f: f.write(content)
            os.replace(temp,path)
        finally:
            if temp.exists(): temp.unlink()
    write_private(launcher,'#!/bin/sh\nexec '+shlex.quote(str(python))+' '+shlex.quote(str(ROOT/'native_host.py'))+' "$@"\n',0o700)
    write_private(data/'native-origin.txt',origin+'\n')
    manifest={'name':NAME,'description':'KOMCA local collector launcher','path':str(launcher),'type':'stdio','allowed_origins':[origin]}
    write_private(hosts/(NAME+'.json'),json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    return hosts/(NAME+'.json')

if __name__=='__main__':
    if len(sys.argv)!=2: raise SystemExit('사용법: 연결설치.command <확장 프로그램 ID>')
    print('연결 등록 완료:',install(sys.argv[1]))
    print('이제 Chrome 확장 프로그램을 새로고침하세요. 터미널을 닫아도 됩니다.')
