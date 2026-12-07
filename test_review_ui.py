"""Local mocked-catalog UI smoke test; no music service requests."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64, functools, json, os, re, zipfile
root=Path(__file__).resolve().parent
png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf7sAAAAASUVORK5CYII='
# Browser-generated fixture below replaces the tiny PNG so the PDF decoder sees a valid RGB image.
profile=dict(name='Test',composer='Test',member='123',phone='010-0000-0000',email='test@example.com',birth='1990-01-01',producer='개인 Test',category='순수',singleOriginal=True,artistEn='Hemio')
codes=['QT6E82549921','QT6E82549922','QT6E82549923']; store={'batch2-index':codes,'komca-report-profile-v1':profile}
@functools.lru_cache(None)
def module(name):
    src=(root/name).read_text();src=re.sub(r"(from\s+['\"])\./([^'\"]+)(['\"])",lambda m:m[1]+module(m[2])+m[3],src)
    if name=='report-form.js':src=src.replace("new URL('./komca-form.png',import.meta.url)",json.dumps('data:image/png;base64,'+base64.b64encode((root/'komca-form.png').read_bytes()).decode()))
    return 'data:text/javascript;base64,'+base64.b64encode(src.encode()).decode()

def check_pdf_consent(z):
    try:
        import fitz
    except ImportError:
        return
    for n in z.namelist():
        if not n.endswith('/01_저작물신고서_초안.pdf'): continue
        with fitz.open(stream=z.read(n),filetype='pdf') as doc:
            pg=doc[0]
            # Center of the check mark inside the box; blank form has white pixels here.
            sx=pg.rect.width/893;sy=pg.rect.height/1262
            pix=pg.get_pixmap(matrix=fitz.Matrix(5,5),clip=fitz.Rect(739*sx,1064*sy,743*sx,1068*sy),colorspace=fitz.csGRAY,alpha=False)
            assert sum(v<100 for v in pix.samples)>len(pix.samples)*.08, n

with sync_playwright() as p:
    opts={'headless':True,'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):opts['executable_path']=os.environ['CHROMIUM_PATH']
    elif Path('/usr/bin/chromium').exists():opts['executable_path']='/usr/bin/chromium'
    b=p.chromium.launch(**opts);page=b.new_page(accept_downloads=True,viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto('about:blank')
    png=page.evaluate("""()=>{let c=document.createElement('canvas');c.width=400;c.height=200;let x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,400,200);x.fillStyle='black';x.fillText('Mock evidence only',20,30);return c.toDataURL('image/png')}""")
    for i,code in enumerate(codes):
        url='https://open.spotify.com/track/20cLeOEAUdfc9ZL5AFXOBp';store['batch2:'+code]=dict(code=code,title=f'Test Work {i+1}',artist='Hemio',album='Test Album',releaseDate='2025-11-14',durationMs=207779,track=url,lookup='found',match='exact',release=i!=2,credits=True,approved=False)
        for k in (['release','credits'] if i!=2 else ['credits']):store['batch2:'+code+':'+k]=dict(png=png,url=url,at='2026-12-03T00:00:00Z',platform='spotify')
    def load(name):
        html=(root/(name+'.html')).read_text();html=re.sub(r'<link[^>]+href="([^"]+\.css)"[^>]*>',lambda m:'<style>'+(root/m[1]).read_text()+'</style>',html);html=re.sub(r'<script type="module"[^>]*></script>','',html);page.set_content(html)
        page.evaluate('''(s)=>{window.chrome={storage:{local:{get:async(k)=>Object.fromEntries((Array.isArray(k)?k:[k]).map(x=>[x,s[x]])),set:async(o)=>Object.assign(s,o),remove:async(k)=>delete s[k]},onChanged:{addListener(){}}},permissions:{contains:async()=>true}}}''',store)
        page.evaluate('(u)=>import(u)',module(name+'.js'))
    load('manager');page.wait_for_selector('#rows tr');assert '수집 완료 2' in page.locator('#stats').inner_text();first=page.get_by_role('button',name='미리보기',exact=True).first;first.scroll_into_view_if_needed();y=page.evaluate('scrollY');first.click();page.wait_for_selector('#review');assert 'Test Work 1' in page.locator('#reviewTitle').inner_text();page.locator('#nextReview').click();assert 'Test Work 2' in page.locator('#reviewTitle').inner_text();page.keyboard.press('ArrowLeft');assert 'Test Work 1' in page.locator('#reviewTitle').inner_text();page.keyboard.press('Escape');assert page.locator('#review').is_hidden();assert abs(page.evaluate('scrollY')-y)<5;assert page.locator('#approve').count()==0
    with page.expect_download(timeout=30000) as dl:page.locator('#export').click()
    with zipfile.ZipFile(dl.value.path()) as z:assert z.testzip() is None;assert len([n for n in z.namelist() if n.endswith('/01_evidence.pdf')])==2
    print('PASS: preview overlay, next/previous, Escape, scroll preservation, unapproved evidence export')
    load('report');page.wait_for_selector('.song');page.locator('#attachments').set_input_files([{'name':code+'.mp3','mimeType':'audio/mpeg','buffer':b'test fixture'} for code in codes]);assert '2 / 3' in page.locator('#selectionStatus').inner_text();assert not page.locator('#batchConsent').is_checked()
    page.locator('#exportReports').click()
    assert '필수 확인보증 동의가 필요합니다' in page.locator('#reportStatus').inner_text()
    page.locator('#batchConsent').check()
    page.locator('#exportReports').click()
    assert '신고자 서명 PNG' in page.locator('#reportStatus').inner_text()
    sign=page.evaluate("""()=>{const c=document.createElement('canvas');c.width=400;c.height=120;const x=c.getContext('2d');x.lineWidth=6;x.strokeStyle='#111';x.beginPath();x.moveTo(10,90);x.lineTo(100,20);x.lineTo(160,95);x.lineTo(380,20);x.stroke();return c.toDataURL('image/png').split(',')[1]}""")
    page.locator('#signatureFile').set_input_files({'name':'test-sign.png','mimeType':'image/png','buffer':base64.b64decode(sign)})
    page.wait_for_function("document.querySelector('#signatureStatus').textContent.includes('서명 선택 완료')")
    with page.expect_download(timeout=30000) as dl:page.locator('#exportReports').click()
    with zipfile.ZipFile(dl.value.path()) as z:assert z.testzip() is None;assert len([n for n in z.namelist() if n.endswith('/02_공표_크레딧.pdf')])==2;assert z.read('00_신고목록.csv').decode().count('사용자 동의 표시')==2;check_pdf_consent(z)
    assert page.locator('#batchConsent').is_checked()
    page.locator('#selectAll').click()
    with page.expect_download(timeout=30000) as dl:page.locator('#exportReports').click()
    with zipfile.ZipFile(dl.value.path()) as z:
        assert z.testzip() is None;assert z.read('00_신고목록.csv').decode().count('사용자 동의 표시')==3;check_pdf_consent(z);assert any(codes[2] in n and n.endswith('04_크레딧.png') for n in z.namelist());assert not any(codes[2] in n and n.endswith('03_공표.png') for n in z.namelist());assert '공표/크레딧 자료 누락' in z.read('00_신고목록.csv').decode()
    assert page.locator('#batchConsent').is_checked()
    page.locator('#batchConsent').uncheck()
    page.locator('#exportReports').click()
    assert '필수 확인보증 동의가 필요합니다' in page.locator('#reportStatus').inner_text()
    assert not errors,errors;print('PASS: report blocks unchecked export, consent persists across both ZIPs, explicit uncheck blocks again, partial evidence preserved');b.close()
