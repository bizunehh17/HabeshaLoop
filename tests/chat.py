"""Exercise the real cloud client against an isolated SDK boundary."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
sdk = """
export function createClient(){
 const user={id:'owner',email:'test@example.invalid'};
 const listing={id:'ad',owner_id:'seller',city:'Frederick',state:'MD',category:'Education & Tutoring',service_type:'Tutor',title:'Test lessons',description:'Lesson information',created_at:new Date().toISOString(),hl_reviews:{status:'approved'}};
 window.calls=[];let profile=null;
 const settings={enabled:false,provider:'openrouter',model:'openrouter/free',per_minute:3,per_day:20,platform_day:50,platform_month:1500,input_chars:4000,output_tokens:2000};
 return {auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user}}})},
 from(table){
 if(table==='hl_conversations')return {select(){return this},eq(){return this},maybeSingle:async()=>({data:{id:'thread'}})};
 if(table==='hl_messages')return {select(){return this},eq(){return this},order(){return this},limit:async()=>({data:[]}),insert:async v=>{calls.push(v);return {data:null}}};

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
    assert page.get_by_label('Share Test lessons on WhatsApp').count()==1
    page.get_by_role('button',name='Chat with advertiser about Test lessons').click()
    page.wait_for_selector('#messageText')
    assert page.inner_text('#chatTitle')=='Test lessons'
    assert not page.is_visible('#detailDialog')
    page.fill('#messageText','Test message')
    page.click('#messageForm button')
    assert page.evaluate('calls[0].conversation_id')=='thread'
    page.keyboard.press('Escape')
    page.fill('#query','Mulushewa')
    page.get_by_role('button',name='Contact Mulushewa Grill and Bar').click()
    assert page.get_attribute('#businessCall','href')=='tel:+12405312785'
    assert not page.is_visible('#detailDialog')
    page.keyboard.press('Escape')
    assert page.evaluate("""directory.every(x=>{
      const item=card(x),button=item.querySelector('button[aria-label^="Contact "]');
      if(!button||item.querySelector('a[href*="wa.me"],button[aria-label*="Chat"]'))return false;
      button.click();
      const call=document.getElementById("businessCall");
      const valid=x.phone?(!call.hidden&&call.href==="tel:+1"+x.phone.replace(/[^0-9]/g,"")):
       (call.hidden&&!call.hasAttribute("href")&&!document.getElementById("businessWebsite").hidden);
      document.getElementById("businessContact").close();
      return valid
    })""")
    assert not errors,errors
    print('Poster WhatsApp and chat, all directory contact actions passed')
    browser.close()
