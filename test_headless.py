import base64
import json
from urllib.parse import urlsplit
import os
from pathlib import Path
import tempfile
import threading
import unittest
from headless_engine import Store, Collector, Halt, Cancel, canonical, validate, PAUSE_JS

TRACK1='https://open.spotify.com/track/5ewcEWJdHa2luXbU3U0fii'
TRACK2='https://open.spotify.com/track/4GJhuzDEzzmru3oQZp64Ur'
ALBUM='https://open.spotify.com/album/0123456789abcdefghijkl'
APPLE='https://music.apple.com/us/album/example/12345?i=67890'

def row(code,url,title): return dict(code=code,url=url,title=title,artist='Hemio',album='Long Album',releaseDate='2025-03-24',kinds=['release','credits'])

class TestQueue(unittest.TestCase):
    def test_persistence(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'q.sqlite3'; s=Store(p)
            rows=validate([row('QZHNC2564333',TRACK1,'Broken Metronome')],'spotify'); job=s.create('spotify',rows)
            s.state(job,'running','x');s.row(job,rows[0]['code'],'running','x');s.save(job,rows[0]['code'],'release',{'png':'original'});s.save(job,rows[0]['code'],'release',{'png':'overwrite'})
            s2=Store(p); self.assertEqual(s2.job(job)['state'],'paused');self.assertEqual(s2.job(job)['rows'][0]['state'],'pending');self.assertEqual(s2.cap(job,rows[0]['code'],'release')['png'],'original');self.assertEqual(len(s2.specs(job)),1)
            s2.row(job,rows[0]['code'],'done','x');self.assertEqual(s2.specs(job),[])
    def test_url_safety(self):
        self.assertEqual(canonical(TRACK1,'spotify'),TRACK1);self.assertEqual(canonical(ALBUM,'spotify'),'');self.assertEqual(canonical(APPLE,'apple'),'apple:67890')
        for url in ('https://evil.example/track/5ewcEWJdHa2luXbU3U0fii','http://open.spotify.com/track/5ewcEWJdHa2luXbU3U0fii','https://open.spotify.com.evil.example/track/5ewcEWJdHa2luXbU3U0fii','https://open.spotify.com/search/test'):
            with self.assertRaises(ValueError): validate([row('QZHNC2564333',url,'X')],'spotify')
        with self.assertRaises(ValueError): validate([row('QZHNC2564333',TRACK1,'X')]*2,'spotify')

class TestBrowser(unittest.TestCase):
    def test_actual_headless_fixture(self):
        from playwright.sync_api import sync_playwright
        def fixture(title,apple=False):
            header=f'<h1>{title}</h1><p>Hemio</p>'
            menu=f'''<button aria-label="More options for {title}" onclick="document.getElementById('menu').hidden=false">...</button><div id="menu" role="dialog" hidden><button role="menuitem" onclick="this.parentNode.hidden=true;document.getElementById('credits').hidden=false">Show credits</button></div>'''
            if apple: header+=f'<p>March 24, 2025</p><div role="row"><a href="{APPLE}">{title}</a>{menu}</div>'
            else: header+=f'<a href="{ALBUM}">Long Album</a><button aria-label="Play {title}" onclick="document.body.dataset.played=1">Play</button>'+menu
            return '<html><main>'+header+'</main><div id="credits" role="dialog" aria-label="Credits" hidden><h2>Credits</h2><p>Unrecognized name, no composer role</p></div><div role="dialog" aria-label="Additional options">Additional options</div></html>'
        album='<main><h1>Long Album</h1><p>Hemio</p>'+''.join(f'<p style="height:110px">Track {i}</p>' for i in range(18))+'<p>March 24, 2025</p></main>'
        calls=[]
        with sync_playwright() as p:
            options={'headless':True,'args':['--mute-audio']}
            if os.environ.get('KOMCA_CHROMIUM'): options['executable_path']=os.environ['KOMCA_CHROMIUM']
            b=p.chromium.launch(**options); ctx=b.new_context(viewport={'width':1600,'height':1000});ctx.add_init_script(PAUSE_JS)
            # Local DOM fixtures only; no network navigation is attempted. The wrapper
            # substitutes the fixture's URL for location in the page-step function.
            class FixturePage:
                def __init__(self,raw): self.raw=raw; self.url='about:blank'
                def goto(self,url,**kwargs):
                    calls.append(url); self.url=url
                    if url==TRACK1: html=fixture('Play Origami')
                    elif url==TRACK2: html=fixture('Child on a Bicycle')
                    elif url==ALBUM: html=album
                    elif url==APPLE: html=fixture('Play Origami',True)
                    else: raise AssertionError(url)
                    self.raw.set_content(html);self.raw.evaluate('window.scrollTo(0,0)')
                def evaluate(self,script,*args):
                    if script.startswith('([action, expected])'):
                        u=urlsplit(self.url);script=script.replace('location.href',json.dumps(self.url)).replace('location.origin',json.dumps(u.scheme+'://'+u.netloc))
                    return self.raw.evaluate(script,*args)
                def screenshot(self,**kwargs): return self.raw.screenshot(**kwargs)
                def title(self): return self.raw.title()
            page=FixturePage(ctx.new_page());stop=threading.Event();cache={}; saved=[]
            for code,url,title in [('QZHNC2564333',TRACK1,'Play Origami'),('QZHNC2564327',TRACK2,'Child on a Bicycle')]:
                caps={}; Collector(page,'spotify',stop,lambda _:None,cache).collect(row(code,url,title),['release','credits'],lambda k,c:caps.update({k:c}));saved.append(caps)
                self.assertFalse(page.evaluate('!!document.body.dataset.played'))
                for cap in caps.values(): self.assertTrue(base64.b64decode(cap['png'].split(',')[1]).startswith(b'\x89PNG\r\n\x1a\n'))
                self.assertEqual(caps['credits']['url'],url);self.assertEqual(len(caps['release']['extra']),1)
            self.assertEqual(calls.count(ALBUM),1);self.assertEqual(saved[0]['release'],saved[1]['release'])
            caps={};Collector(page,'apple',stop,lambda _:None,{}).collect(row('QZHNC2564333',APPLE,'Play Origami'),['release','credits'],lambda k,c:caps.update({k:c}));self.assertEqual(set(caps),{'release','credits'})
            stop.set();self.assertRaises(Cancel,Collector(page,'apple',stop,lambda _:None,{}).collect,row('QZHNC2564333',APPLE,'Play Origami'),['credits'],lambda k,c:None)
            ctx.close();b.close()

if __name__=='__main__': unittest.main(verbosity=2)
