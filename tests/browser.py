"""Run against a local checkout. All cloud boundaries are isolated test fixtures."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
import json
with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, executable_path=os.getenv('CHROME'))
    for width in [375,768,1366]:
        page=browser.new_page(viewport={'width':width,'height':800})
        page.set_default_timeout(3000)
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("dialog",lambda d:d.accept())
        page.route('https://**/*',lambda r:r.abort())
        page.goto(Path('index.html').resolve().as_uri())
        page.click('#postBottom')
        page.click('#aiStart')
        assert page.is_visible('#accountDialog')
        page.evaluate("document.getElementById('accountDialog').close()")
        page.select_option('#postCat','Professional Services')
        page.select_option('#postService','Career Coaching')
        page.select_option('#postCat','Education & Tutoring')
        assert page.input_value('#postService')==''
        page.select_option('#postService','Tutor')
        page.fill('#lessonSubject','Algebra')
        page.select_option('#lessonFormat','Online')
        page.fill('#title','Algebra lessons')
        page.fill('#location','Frederick')
        page.select_option('#postState','MD')
        page.fill('#description','Algebra lessons online')
        page.click('#publishButton')
        page.select_option('#categorySelect','Education & Tutoring')
        page.select_option('#serviceFilter','Tutor')
        assert page.locator('#results .listing').count()==1
        page.get_by_text('View details',exact=True).first.click()
        page.click('#editListing')
        assert page.input_value('#postService')=='Tutor'
        assert page.input_value('#lessonSubject')=='Algebra'
        assert page.input_value('#lessonFormat')=='Online'
        page.evaluate("""window.HLCloud={user:{id:'fixture'},assistant:async b=>{if(b.action==='availability')return {available:true};throw Error('Offline')}}""")
        page.click('#aiStart')
        ai=page.locator('#hlAI')
        assert ai.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
        ai.get_by_role('button',name='Generate with AI').click()
        ai.get_by_text('Offline',exact=True).wait_for()
        assert page.input_value('#description')=='Algebra lessons online'
        page.evaluate("""void (window.HLCloud.assistant=async b=>({output:{description:b.notes}}))""")
        ai.get_by_text('Try Again',exact=True).click()
        ai.locator('section textarea').first.fill('Edited by owner')
        ai.get_by_text('Use This Description').click()
        assert page.input_value('#description')=='Edited by owner'
        assert page.is_visible('#postDialog')
        assert 'Edited by owner' not in page.evaluate('localStorage.getItem("habeshaloop:listings:v1")')
        page.click('#publishButton')
        assert len(json.loads(page.evaluate('localStorage.getItem("habeshaloop:listings:v1")')))==1
        page.click('#aiChat')
        assert ai.is_visible()
        page.keyboard.press('Escape')
        page.wait_for_function('!document.querySelector("#hlAI").open')
        page.evaluate("void (window.HLCloud.assistant=async()=>({available:false}))")
        page.click('#aiChat')
        ai.get_by_text('Use my draft',exact=True).wait_for()
        ai.locator('textarea').first.fill('Manual draft only')
        ai.get_by_text('Use my draft',exact=True).click()
        assert page.input_value('#description')=='Manual draft only'
        assert not errors,errors
        print(width,'passed')
        page.close()
    browser.close()
