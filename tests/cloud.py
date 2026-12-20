"""Exercise the real cloud client against an isolated SDK boundary."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
sdk = """
export function createClient(){
 const user={id:'owner',email:'test@example.invalid'};
 const listing={id:'ad',owner_id:'owner',city:'Frederick',state:'MD',category:'Education & Tutoring',service_type:'Tutor',title:'Test lessons',description:'Lesson information',created_at:new Date().toISOString(),hl_reviews:{status:'approved'}};
 window.calls=[];let profile=null;
 const settings={enabled:false,provider:'openrouter',model:'openrouter/free',per_minute:3,per_day:20,platform_day:50,platform_month:1500,input_chars:4000,output_tokens:2000};
 return {auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user}}})},
 from(table){
 if(table==='hl_profiles')return {select(){return this},eq(){return this},maybeSingle:async()=>({data:profile}),
 insert(v){profile=v;return this},update(v){profile=v;return this},single:async()=>window.failSave?{error:{message:"failed"}}:{data:profile}};

 const data=table==='hl_listings'?[listing]:table==='hl_admins'?{user_id:user.id}:[];
 return {select(){return this},eq(){return this},gt(){return this},order(){return this},
 limit:async()=>({data}),maybeSingle:async()=>({data}),then(resolve){resolve({data})}}
 },
 functions:{async invoke(name,{body}){
 window.calls.push({name,body});
 if(body.action==='edit'){listing.description=body.data.desc;listing.hl_reviews=null;return {data:{saved:true}}}
 if(body.action==='settings')Object.assign(settings,body.settings);
 return {data:{settings,estimatedUSD:0,total:0,today:0,month:0,active_month:0,failed:0,blocked:0,tokens:0,generated:0,translations:0}}
 }}}
}
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=os.getenv('CHROME'))
    page=browser.new_page()
    page.set_default_timeout(4000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.route('https://**/*',lambda r:r.fulfill(body=sdk,content_type='text/javascript',headers={'Access-Control-Allow-Origin':'*'}) if 'supabase-js' in r.request.url else r.abort())
    page.goto(Path('index.html').resolve().as_uri())
    page.get_by_text('Test lessons',exact=True).wait_for()
    page.click('#accountNav')
    assert page.inner_text('#authTitle')=='My HabeshaLoop account'
    for name in ['Admin','Updated']:
        page.fill('#profileName',name)
        page.click('#profileForm button')
        page.wait_for_selector('#accountDialog',state='hidden')
        page.click('#accountNav')
        assert page.input_value('#profileName')==name
    page.evaluate('window.failSave=true')
    page.fill('#profileName','Keep this name')
    page.click('#profileForm button')
    page.get_by_text('Try again',exact=True).wait_for()
    assert page.is_visible('#accountDialog') and page.input_value('#profileName')=='Keep this name'
    page.evaluate('window.failSave=false')
    page.click('#profileForm button')
    page.wait_for_selector('#accountDialog',state='hidden')
    print('Profile save, automatic close, reopen, error and retry passed')
    page.keyboard.press('Escape')
    page.select_option('#categorySelect' ,'Education & Tutoring')
    page.select_option('#serviceFilter','Tutor')
    page.get_by_text('View details',exact=True).first.click()
    page.click('#editListing')
    page.fill('#description','New lesson details')
    assert not page.evaluate('calls.length')
    page.click('#publishButton')
    page.wait_for_function('calls.length===1')
    data=page.evaluate('calls[0].body')
    assert data['action']=='edit' and data['data']['id']=='ad' and data['data']['city']=='Frederick'
    page.get_by_text('Awaiting review',exact=False).first.wait_for()
    page.click('#adminNav')
    page.click('#aiManage')
    page.locator('#hlAI input[type=checkbox]').check()
    page.get_by_text('Save settings',exact=True).click()
    page.get_by_text('Settings saved.',exact=True).wait_for()
    assert page.evaluate('calls.at(-1).body.settings.enabled')
    assert not errors,errors
    print('Cloud owner edit, moderation reset and admin settings UI passed')
    browser.close()
