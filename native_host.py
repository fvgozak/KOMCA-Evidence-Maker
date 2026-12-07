#!/usr/bin/env python3
"""Fixed-purpose Chrome Native Messaging bridge: status or start local collector only."""
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import time
import urllib.request
from process_lock import acquire

DATA = Path(os.environ.get('KOMCA_DATA_DIR', str(Path.home()/'.komca-evidence')))
ROOT = Path((DATA/'native-root.txt').read_text(encoding='utf-8').strip()) if getattr(sys,'frozen',False) else Path(__file__).resolve().parent
BASE = 'http://127.0.0.1:18765'
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def health():
    try:
        token = (DATA/'engine-token.txt').read_text().strip()
        if not re.fullmatch(r'[A-Za-z0-9_-]{20,128}', token):
            return None
        req = urllib.request.Request(BASE+'/health', headers={'Authorization':'Bearer '+token})
        with OPENER.open(req, timeout=1) as response:
            result = json.loads(response.read(65536))
        if isinstance(result,dict) and result.get('ok') is True and isinstance(result.get('version'), str):
            return {'ok':True, 'ready':True, 'token':token, 'health':result}
    except (OSError, ValueError, urllib.error.URLError):
        pass
    return None


def handle(message):
    if not isinstance(message, dict) or set(message) != {'action'} or message['action'] not in ('status','start'):
        raise ValueError('지원하지 않는 연결 요청')
    existing = health()
    if existing: return existing
    if message['action'] == 'status': return {'ok':True,'ready':False}
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Serialize simultaneous requests from multiple tabs. Nonblocking timeout.
    with (DATA/'native-start.lock').open('a+b') as lock:
        if not acquire(lock,18): raise RuntimeError('엔진 시작 요청이 진행 중입니다. 다시 연결하세요.')
        existing = health()
        if existing: return existing
        log_path = DATA/'engine.log'
        fd = os.open(log_path, os.O_WRONLY|os.O_CREAT|os.O_APPEND, 0o600)
        if hasattr(os,'fchmod'): os.fchmod(fd,0o600)
        # Child is detached from Chrome's host process group and all pipes.
        with os.fdopen(fd,'ab') as log:
            python = ROOT/'.venv-headless'/'Scripts'/'python.exe' if os.name=='nt' else Path(sys.executable)
            flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP if os.name=='nt' else 0
            proc = subprocess.Popen([str(python), str(ROOT/'headless_engine.py')],
                cwd=str(ROOT), stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                start_new_session=os.name!='nt', creationflags=flags, close_fds=True)
        # A previous manually started engine may be starting at the same time.
        for _ in range(60):
            existing = health()
            if existing: return existing
            if proc.poll() is not None:
                time.sleep(.3)
                existing = health()
                if existing: return existing
                raise RuntimeError('엔진 실행 실패 · '+str(log_path)+' 확인')
            time.sleep(.2)
        raise RuntimeError('엔진 준비 시간 초과 · '+str(log_path)+' 확인')


def read_message(stream):
    raw = stream.read(4)
    if len(raw)!=4: raise ValueError('Native Messaging 헤더 오류')
    n, = struct.unpack('=I',raw)
    if not 1<=n<=4096: raise ValueError('Native Messaging 요청 크기 오류')
    payload = stream.read(n)
    if len(payload)!=n: raise ValueError('Native Messaging 본문 오류')
    return json.loads(payload)


def main():
    try:
        if os.name=='nt':
            import msvcrt
            msvcrt.setmode(sys.stdin.fileno(),os.O_BINARY)
            msvcrt.setmode(sys.stdout.fileno(),os.O_BINARY)
        expected = (DATA/'native-origin.txt').read_text().strip()
        if not re.fullmatch(r'chrome-extension://[a-p]{32}/',expected) or len(sys.argv)<2 or sys.argv[1].rstrip('/')+'/'!=expected:
            raise ValueError('등록된 확장 프로그램만 연결할 수 있습니다.')
        response = handle(read_message(sys.stdin.buffer))
    except Exception as e:
        response={'ok':False,'error':str(e)[:500]}
    payload=json.dumps(response,ensure_ascii=False).encode('utf-8')
    sys.stdout.buffer.write(struct.pack('=I',len(payload))+payload)
    sys.stdout.buffer.flush()

if __name__=='__main__': main()
