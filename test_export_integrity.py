"""39-report export regression, five sequential ZIPs; no external network."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64, functools, json, os, re, zipfile
root=Path(__file__).resolve().parent
png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf7sAAAAASUVORK5CYII='
# Browser-generated fixture below replaces the tiny PNG so the PDF decoder sees a valid RGB image.
profile=dict(name='Test',composer='Test',member='123',phone='010-0000-0000',email='test@example.com',birth='1990-01-01',producer='개인 Test',category='순수',singleOriginal=True,artistEn='Hemio')
codes=[f'QT6E825{i:05d}' for i in range(1,40)]; store={'batch2-index':codes,'komca-report-profile-v1':profile}
@functools.lru_cache(None)
def module(name):
    src=(root/name).read_text();src=re.sub(r"(from\s+['\"])\./([^'\"]+)(['\"])",lambda m:m[1]+module(m[2])+m[3],src)
    if name=='report-form.js':src=src.replace("new URL('./komca-form.png',import.meta.url)",json.dumps('data:image/png;base64,'+base64.b64encode((root/'komca-form.png').read_bytes()).decode()))
    return 'data:text/javascript;base64,'+base64.b64encode(src.encode()).decode()

def check_pdf_consent(z):
    import fitz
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
    browser=p.chromium.launch(**opts)
    page=browser.new_page(accept_downloads=True,viewport={'width':1280,'height':800})
    page.goto('about:blank');errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    for i,code in enumerate(codes):
        store['batch2:'+code]=dict(code=code,title=f'Test Work {i+1}',artist='Hemio',album='Test Album',releaseDate='2025-11-14',durationMs=207779,track='https://open.spotify.com/track/20cLeOEAUdfc9ZL5AFXOBp',lookup='found',match='exact',release=False,credits=False,approved=False)
    html=(root/'report.html').read_text();html=re.sub(r'<link[^>]+href="([^"]+\.css)"[^>]*>',lambda m:'<style>'+(root/m[1]).read_text()+'</style>',html);html=re.sub(r'<script type="module"[^>]*></script>','',html);page.set_content(html)
    page.evaluate("""(s)=>{window.chrome={storage:{local:{get:async(k)=>Object.fromEntries((Array.isArray(k)?k:[k]).map(x=>[x,s[x]])),set:async(o)=>Object.assign(s,o),remove:async(k)=>delete s[k]},onChanged:{addListener(){}}}}}""",store)
    page.evaluate('(u)=>import(u)',module('report.js'));page.wait_for_selector('.song')
    page.locator('#selectNone').click();page.locator('.song input[type=checkbox]').first.check()
    page.locator('#exportReports').click();assert '필수 확인보증 동의가 필요합니다' in page.locator('#reportStatus').inner_text()
    page.locator('#batchConsent').check();page.locator('#exportReports').click();assert '신고자 서명 PNG' in page.locator('#reportStatus').inner_text()
    # Blank (valid, transparent) PNG must fail at actual output validation.
    blank=page.evaluate("""()=>{const c=document.createElement('canvas');c.width=400;c.height=120;return c.toDataURL('image/png').split(',')[1]}""")
    page.locator('#signatureFile').set_input_files({'name':'blank.png','mimeType':'image/png','buffer':base64.b64decode(blank)})
    page.wait_for_function("document.querySelector('#signatureStatus').textContent.includes('서명 선택 완료')")
    page.locator('#exportReports').click();page.wait_for_function("document.querySelector('#reportStatus').textContent.includes('PDF 실제 서명 표시 누락')")
    assert page.locator('#batchConsent').is_checked();assert page.locator('#exportReports').is_enabled()
    print('PASS: missing consent, missing signature and blank signature block export')
    sign=page.evaluate("""()=>{const c=document.createElement('canvas');c.width=400;c.height=120;const x=c.getContext('2d');x.lineWidth=6;x.strokeStyle='#111';x.beginPath();x.moveTo(10,90);x.lineTo(100,20);x.lineTo(160,95);x.lineTo(380,20);x.stroke();return c.toDataURL('image/png').split(',')[1]}""")
    page.locator('#signatureFile').set_input_files({'name':'test-sign.png','mimeType':'image/png','buffer':base64.b64decode(sign)})
    page.wait_for_function("document.querySelector('#signatureStatus').textContent.includes('서명 선택 완료')")
    # Independent negative test: form generator without a consent mark must fail the verifier.
    result=page.evaluate("""async ({u,v,p})=>{const f=await import(u);const c=document.createElement('canvas');c.width=400;c.height=120;const x=c.getContext('2d');x.fillRect(30,30,200,30);try{await f.verifiedFormPDF(p,v,false,{consent:false,signature:c});return false}catch(e){return e.message.includes('필수 동의')}}""",{'u':module('report-form.js'),'v':{'title':'Test Work','album':'Test Album'},'p':profile})
    assert result
    # Exercise the PDF-byte verifier itself with a rendered signed but unchecked PDF.
    result=page.evaluate("""async ({form,verify,pdf,blank,p})=>{
      const f=await import(form),v=await import(verify),b=await import(pdf);
      const bytes=new Uint8Array(await (await fetch(blank)).arrayBuffer());
      const im=await b.pngToRGB(bytes);const rgb=new Uint8Array(await new Response(new Blob([im.data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
      const c=document.createElement('canvas');c.width=400;c.height=120;c.getContext('2d').fillRect(30,30,200,30);
      const unsigned=await f.formPDF(p,{title:'Test',album:'Test'},false,{consent:false,signature:c});
      try{await v.verifyFormPDF(unsigned,{w:im.w,h:im.h,rgb});return false}catch(e){return e.message==='PDF 실제 동의 체크 누락'}
    }""",{'form':module('report-form.js'),'verify':module('report-verify.js'),'pdf':module('pdf.js'),'blank':'data:image/png;base64,'+base64.b64encode((root/'komca-form.png').read_bytes()).decode(),'p':profile})
    assert result
    print('PASS: actual unchecked PDF bytes rejected even with signature present')
    total=0
    for start in range(0,39,8):
        page.locator('#selectNone').click()
        for i in range(start,min(start+8,39)):page.locator('.song input[type=checkbox]').nth(i).check()
        with page.expect_download(timeout=90000) as dl:page.locator('#exportReports').click()
        with zipfile.ZipFile(dl.value.path()) as z:
            assert z.testzip() is None
            forms=[n for n in z.namelist() if n.endswith('/01_저작물신고서_초안.pdf')]
            assert len(forms)==min(8,39-start)
            assert z.read('00_신고목록.csv').decode().count('동의·서명 표시 확인')==len(forms)
            check_pdf_consent(z)
            import fitz
            for n in forms:
                with fitz.open(stream=z.read(n),filetype='pdf') as doc:
                    pg=doc[0];sx=pg.rect.width/893;sy=pg.rect.height/1262
                    pix=pg.get_pixmap(matrix=fitz.Matrix(3,3),clip=fitz.Rect(330*sx,1183*sy,410*sx,1199*sy),colorspace=fitz.csGRAY,alpha=False)
                    assert sum(v<100 for v in pix.samples)>15,n
            total+=len(forms)
        assert page.locator('#batchConsent').is_checked();assert page.locator('#signaturePreview').is_visible()
        print(f'PASS: batch {start//8+1}, {total}/39 independently rendered PDFs, consent/signature intact')
    assert total==39
    page.locator('#batchConsent').uncheck();page.locator('#exportReports').click();assert '필수 확인보증 동의가 필요합니다' in page.locator('#reportStatus').inner_text()
    assert not errors,errors
    print('PASS: 39/39 forms, five consecutive exports, no consent reset, no silent incomplete export')
    browser.close()
