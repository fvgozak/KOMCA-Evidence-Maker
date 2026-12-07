#!/usr/bin/env python3
"""Local-only Playwright collector. No login automation or access-control bypass."""
import base64
import datetime as dt
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('KOMCA_DATA_DIR', str(Path.home()/'.komca-evidence')))
PORT = 18765
TERMINAL = {'done','failed','paused','stopped'}
CODE = re.compile(r'^[A-Z]{2}[A-Z0-9]{3}\d{7}$')
SP = re.compile(r'^/(?:intl-[a-z-]+/)?(track|album)/([A-Za-z0-9]{22})/?$')
AP = re.compile(r'^/[a-z]{2}/(album|song)/(?:[^/]+/)?(\d+)/?$',re.I)

class Halt(Exception): pass
class Cancel(Halt): pass

def canonical(url, platform, album=False):
    try:
        u=urlsplit(url)
        if u.scheme!='https' or u.username or u.password or u.port is not None: return ''
        if platform=='spotify' and u.hostname=='open.spotify.com':
            m=SP.fullmatch(u.path)
            if m and (album or m[1]=='track'): return 'https://open.spotify.com/'+m[1]+'/'+m[2]
        if platform=='apple' and u.hostname=='music.apple.com':
            m=AP.fullmatch(u.path)
            if m:
                song=m[2] if m[1]=='song' else parse_qs(u.query).get('i',[''])[0]
                if song.isdigit(): return 'apple:'+song
    except (ValueError,TypeError,AttributeError): pass
    return ''

def stamp(): return dt.datetime.now(dt.timezone.utc).isoformat()
def encode(x): return json.dumps(x,ensure_ascii=False,separators=(',',':'))

def validate(rows,platform):
    if platform not in ('spotify','apple') or not isinstance(rows,list) or not 1<=len(rows)<=1000: raise ValueError('플랫폼 또는 곡 수 오류 (최대 1,000곡)')
    out=[]; seen=set()
    for r in rows:
        if not isinstance(r,dict): raise ValueError('곡 형식 오류')
        code=r.get('code',''); url=r.get('url','')
        if not isinstance(code,str) or not CODE.fullmatch(code) or code in seen or not isinstance(url,str) or not canonical(url,platform): raise ValueError('ISRC 중복 또는 직접 곡 URL 오류')
        seen.add(code)
        clean={k:str(r.get(k) or '')[:500] for k in ('title','artist','album','releaseDate')}
        if not clean['title'] or not clean['artist']: raise ValueError('곡명/아티스트 누락')
        kinds=[k for k in ('release','credits') if k in (r.get('kinds') or [])]
        if not kinds: raise ValueError('캡처 대상 없음')
        out.append(dict(clean,code=code,url=url,kinds=kinds))
    return out

class Store:
    def __init__(self,path):
        self.path=path
        with self.db() as c:
            c.executescript('''CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, platform TEXT, state TEXT, message TEXT, created TEXT);
            CREATE TABLE IF NOT EXISTS rows(job TEXT, seq INTEGER, code TEXT, spec TEXT, state TEXT, message TEXT, PRIMARY KEY(job,code));
            CREATE TABLE IF NOT EXISTS caps(job TEXT, code TEXT, kind TEXT, data TEXT, PRIMARY KEY(job,code,kind));''')
            c.execute("UPDATE jobs SET state='paused',message='엔진 재시작 · 이어서 수집 가능' WHERE state IN ('queued','running')")
            c.execute("UPDATE rows SET state='pending' WHERE state='running'")
    def db(self):
        c=sqlite3.connect(self.path,timeout=15); c.row_factory=sqlite3.Row; return c
    def create(self,platform,rows):
        job=uuid.uuid4().hex
        with self.db() as c:
            c.execute('INSERT INTO jobs VALUES(?,?,?,?,?)',(job,platform,'queued','대기',stamp()))
            c.executemany('INSERT INTO rows VALUES(?,?,?,?,?,?)',[(job,i,r['code'],encode(r),'pending','') for i,r in enumerate(rows)])
        return job
    def job(self,job):
        with self.db() as c:
            j=c.execute('SELECT * FROM jobs WHERE id=?',(job,)).fetchone()
            if j is None: raise KeyError('작업 없음')
            rows=[]
            for r in c.execute('SELECT code,spec,state,message FROM rows WHERE job=? ORDER BY seq',(job,)):
                spec=json.loads(r['spec']); kinds=[x[0] for x in c.execute('SELECT kind FROM caps WHERE job=? AND code=?',(job,r['code']))]
                rows.append(dict(code=r['code'],url=spec['url'],title=spec['title'],state=r['state'],message=r['message'],kinds=kinds))
            return dict(j,rows=rows)
    def state(self,job,state,message):
        with self.db() as c: c.execute('UPDATE jobs SET state=?,message=? WHERE id=?',(state,message,job))
    def row(self,job,code,state,message):
        with self.db() as c: c.execute('UPDATE rows SET state=?,message=? WHERE job=? AND code=?',(state,message,job,code))
    def specs(self,job):
        with self.db() as c: return [json.loads(x[0]) for x in c.execute("SELECT spec FROM rows WHERE job=? AND state!='done' ORDER BY seq",(job,))]
    def save(self,job,code,kind,cap):
        with self.db() as c: c.execute('INSERT OR IGNORE INTO caps VALUES(?,?,?,?)',(job,code,kind,encode(cap)))
    def cap(self,job,code,kind):
        with self.db() as c:
            x=c.execute('SELECT data FROM caps WHERE job=? AND code=? AND kind=?',(job,code,kind)).fetchone()
            if not x: raise KeyError('캡처 없음')
            return json.loads(x[0])
    def has(self,job,code,kind):
        with self.db() as c: return c.execute('SELECT 1 FROM caps WHERE job=? AND code=? AND kind=?',(job,code,kind)).fetchone() is not None

class Collector:
    def __init__(self,page,platform,stop,progress,album_cache):
        self.page=page; self.platform=platform; self.stop=stop; self.progress=progress; self.cache=album_cache
        self.js=(ROOT/('apple-page.js' if platform=='apple' else 'auto-page.js')).read_text().replace('export function','function',1)
        name='applePageStep' if platform=='apple' else 'pageStep'
        self.script='([action, expected]) => { '+self.js+'; return '+name+'(action, expected); }'
        self.current=''
    def check(self):
        if self.stop.is_set(): raise Cancel('사용자 중지 · 저장된 원본 유지')
    def verify(self):
        self.check()
        if canonical(self.page.url,self.platform,True)!=self.current: raise Halt('예상 외 주소 이동 · 로그인/접근 제한 확인 필요')
    def nav(self,url):
        self.check(); self.current=canonical(url,self.platform,True)
        if not self.current: raise ValueError('허용되지 않은 수집 주소')
        self.progress('페이지 로딩')
        try: res=self.page.goto(url,wait_until='domcontentloaded',timeout=35000)
        except Exception as ex:
            if 'ERR_BLOCKED_BY_' in str(ex): raise Halt('브라우저 정책에 의해 접근 차단 · 수집 중지') from ex
            raise
        self.verify()
        if res and res.status in (401,403,429,503): raise Halt(f'서비스 HTTP {res.status} · 접근 제한/서비스 상태 확인 필요')
        if res and res.status>=400: raise RuntimeError(f'HTTP {res.status}')
    def probe(self,action,e):
        self.verify(); p=self.page.evaluate(self.script,[action,e]); self.verify()
        if p.get('blocked'): raise Halt(p.get('reason','접근 제한'))
        return p
    def wait(self,action,e,seconds=10,allow_album=False):
        self.progress(action); end=time.monotonic()+seconds
        while True:
            self.check(); p=self.probe(action,e)
            if p.get('ok') or (allow_album and p.get('album')): return p
            if time.monotonic()>=end: raise RuntimeError(action+': '+p.get('reason','시간 초과'))
            self.stop.wait(.25)
    def snap(self,action,e):
        self.verify(); before=self.probe(action,e)
        if not before.get('ok'): raise RuntimeError(before.get('reason','화면 준비 실패'))
        self.stop.wait(.15); self.verify()
        png=self.page.screenshot(type='png',timeout=12000); self.verify()
        if not self.probe(action,e).get('ok'): raise RuntimeError('캡처 중 화면 변경')
        cap=dict(png='data:image/png;base64,'+base64.b64encode(png).decode(),url=self.page.url,at=stamp(),title=self.page.title(),platform=self.platform,method='playwright-headless',screen=action)
        if 'fullDate' in before: cap['fullDateVisible']=before['fullDate']
        return cap
    def collect(self,r,missing,save):
        e=dict(title=r['title'],artist=r['artist'],album=r['album'],releaseDate=r['releaseDate'],track=r['url'])
        errors=[]; self.nav(e['track']); self.wait('track',e,15)
        if 'release' in missing:
            try:
                if self.platform=='spotify':
                    try: p=self.wait('publication',e,4,True)
                    except RuntimeError: p={}
                    if p.get('ok'): cap=self.snap('publication',e)
                    elif p.get('album'):
                        e['albumURL']=p['album']; key=(canonical(p['album'],'spotify',True),e['releaseDate'])
                        if key in self.cache: cap=self.cache[key]
                        else:
                            self.nav(p['album']); self.wait('album',e,10); cap=self.snap('album',e)
                            if cap.get('fullDateVisible') is False:
                                try:
                                    if self.probe('album-date-seek',e).get('ok'):
                                        self.wait('album-date',e,3); cap['extra']=[self.snap('album-date',e)]
                                except Halt:
                                    save('release',cap); raise
                                except Exception: pass
                            self.cache[key]=cap
                    else:
                        self.wait('track-publication',e,4); cap=self.snap('track-publication',e)
                else:
                    try: self.wait('publication',e,4); cap=self.snap('publication',e)
                    except RuntimeError:
                        self.wait('track-publication',e,4); cap=self.snap('track-publication',e)
                save('release',cap)
            except Halt: raise
            except Exception as ex: errors.append('공표: '+str(ex))
        if 'credits' in missing:
            try:
                if canonical(self.page.url,self.platform,True)!=canonical(e['track'],self.platform): self.nav(e['track']); self.wait('track',e,15)
                self.wait('open-menu',e,8); self.wait('open-credits',e,8); self.wait('credits',e,10)
                save('credits',self.snap('credits',e))
            except Halt: raise
            except Exception as ex: errors.append('크레딧: '+str(ex))
        if errors: raise RuntimeError(' / '.join(errors))

# Restrict playback only in the isolated headless browser. Do not alter evidence text or UI.
PAUSE_JS="""(() => {const pause=e=>{if(e&&typeof e.pause==='function'){try{e.autoplay=false;e.removeAttribute('autoplay');if(!e.paused)e.pause()}catch{}}}; document.addEventListener('play',e=>pause(e.target),true);document.addEventListener('playing',e=>pause(e.target),true);})()"""

class Engine:
    def __init__(self,store): self.store=store; self.lock=threading.RLock(); self.active=None; self.stop=threading.Event()
    def start(self,job):
        with self.lock:
            if self.active: raise ValueError('다른 작업 실행 중: '+self.active)
            if self.store.job(job)['state'] not in ('queued','paused','stopped','failed','done'): raise ValueError('실행 불가 상태')
            self.stop=threading.Event(); self.active=job; self.store.state(job,'running','브라우저 준비')
            threading.Thread(target=self.run,args=(job,self.stop),daemon=True).start()
    def create(self,platform,rows):
        with self.lock:
            if self.active: raise ValueError('다른 작업 실행 중: '+self.active)
            job=self.store.create(platform,rows)
            self.start(job); return job
    def cancel(self,job):
        with self.lock:
            if self.active!=job: raise ValueError('실행 중인 작업이 아님')
            self.stop.set()
    def run(self,job,stop):
        s=self.store; current=None
        try:
            from playwright.sync_api import sync_playwright
            platform=s.job(job)['platform']; cache={}
            with sync_playwright() as p:
                opts={'headless':True,'args':['--mute-audio']}
                if os.environ.get('KOMCA_CHROMIUM'): opts['executable_path']=os.environ['KOMCA_CHROMIUM']
                browser=p.chromium.launch(**opts)
                ctx=browser.new_context(viewport={'width':1600,'height':1000},device_scale_factor=1,locale='en-US',service_workers='block')
                ctx.add_init_script(PAUSE_JS)
                ctx.route('**/*',lambda route: route.abort() if route.request.resource_type=='media' else route.continue_())
                page=ctx.new_page()
                for r in s.specs(job):
                    if stop.is_set(): raise Cancel('사용자 중지')
                    code=r['code']; current=code
                    missing=[k for k in r['kinds'] if not s.has(job,code,k)]
                    if not missing: s.row(job,code,'done','수집 완료'); continue
                    def progress(msg): s.row(job,code,'running',msg)
                    def save(k,cap): s.save(job,code,k,cap)
                    try:
                        Collector(page,platform,stop,progress,cache).collect(r,missing,save)
                        s.row(job,code,'done','수집 완료')
                    except Halt: raise
                    except Exception as ex:
                        s.row(job,code,'failed',str(ex)[:1000]);
                        if page.is_closed(): page=ctx.new_page()
                    current=None; stop.wait(.5)
                ctx.close(); browser.close()
            s.state(job,'done','작업 종료 · 실패곡은 이어서 수집으로 재시도 가능')
        except Halt as ex:
            if current: s.row(job,current,'pending',str(ex))
            s.state(job,'stopped' if isinstance(ex,Cancel) else 'paused',str(ex))
        except Exception as ex:
            if current: s.row(job,current,'pending',str(ex)[:1000])
            s.state(job,'failed',str(ex)[:1000])
        finally:
            with self.lock: self.active=None

def serve():
    DATA.mkdir(mode=0o700,parents=True,exist_ok=True)
    token_file=DATA/'engine-token.txt'
    if not token_file.exists():
        fd=os.open(token_file,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'w') as f: f.write(secrets.token_urlsafe(32))
    token=token_file.read_text().strip(); store=Store(DATA/'queue.sqlite3'); engine=Engine(store)
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def origin_ok(self):
            o=self.headers.get('Origin',''); return not o or re.fullmatch(r'chrome-extension://[a-p]{32}',o) is not None
        def response(self,code,data):
            b=encode(data).encode(); self.send_response(code); self.send_header('Content-Type','application/json; charset=utf-8'); self.send_header('Content-Length',str(len(b))); self.send_header('Cache-Control','no-store')
            if self.origin_ok() and self.headers.get('Origin'): self.send_header('Access-Control-Allow-Origin',self.headers['Origin']); self.send_header('Vary','Origin')
            self.end_headers(); self.wfile.write(b)
        def do_OPTIONS(self):
            if not self.origin_ok(): return self.response(403,{'error':'Origin denied'})
            self.send_response(204)
            if self.headers.get('Origin'): self.send_header('Access-Control-Allow-Origin',self.headers['Origin'])
            self.send_header('Access-Control-Allow-Headers','Authorization, Content-Type'); self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS'); self.end_headers()
        def do_GET(self): self.handle_api(False)
        def do_POST(self): self.handle_api(True)
        def handle_api(self,post):
            if self.headers.get('Host')!=f'127.0.0.1:{PORT}' or not self.origin_ok() or not secrets.compare_digest(self.headers.get('Authorization',''),'Bearer '+token): return self.response(403,{'error':'로컬 엔진 토큰 또는 출처 오류'})
            path=urlsplit(self.path).path.strip('/').split('/')
            try:
                if post:
                    n=int(self.headers.get('Content-Length','0')); 
                    if not 0<=n<=2_000_000: raise ValueError('요청 크기 제한')
                    body=json.loads(self.rfile.read(n) or b'{}')
                if path==['health'] and not post: result={'ok':True,'version':'0.6.3','active':engine.active}
                elif path==['jobs'] and post: result={'id':engine.create(body['platform'],validate(body['rows'],body['platform']))}
                elif len(path)>=2 and path[0]=='jobs' and re.fullmatch('[a-f0-9]{32}',path[1]):
                    job=path[1]
                    if len(path)==2 and not post: result=store.job(job)
                    elif len(path)==3 and post and path[2] in ('stop','resume'):
                        (engine.cancel if path[2]=='stop' else engine.start)(job); result={'ok':True}
                    elif len(path)==5 and path[2]=='caps' and not post and CODE.fullmatch(path[3]) and path[4] in ('release','credits'): result=store.cap(job,path[3],path[4])
                    else: raise KeyError('경로 없음')
                else: raise KeyError('경로 없음')
                self.response(200,result)
            except KeyError as e: self.response(404,{'error':str(e)})
            except (ValueError,TypeError) as e: self.response(400,{'error':str(e)})
            except Exception as e: self.response(500,{'error':str(e)[:1000]})
    # Bind loopback only. No public server, no remote connections.
    http=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    print(f'KOMCA Headless Engine · http://127.0.0.1:{PORT}\n데이터: {DATA}',flush=True)
    try: http.serve_forever()
    except KeyboardInterrupt: pass
    finally: http.server_close()

if __name__=='__main__':
    # Prevent a second process from resetting the live queue before its port bind fails.
    import fcntl
    DATA.mkdir(mode=0o700,parents=True,exist_ok=True)
    with (DATA/'engine.lock').open('a') as lock:
        try: fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: raise SystemExit('이미 로컬 엔진이 실행 중입니다. 기존 터미널을 사용하세요.')
        serve()
