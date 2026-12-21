// Offline UI regression test. All requests are fulfilled in memory.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const html=fs.readFileSync("index.html","utf8");
const mock=`
export function createClient(){
 const who={id:"test-owner",email:"fixture@example.com"};
 const date=offset=>new Date(Date.now()+offset*86400000).toISOString();
 const ad=(title,overrides={})=>({id:title,owner_id:who.id,title,description:"Private QA copy",category:"Community",
   state:"MD",city:"Frederick",created_at:date(-4),hl_reviews:{status:"approved"},legacy_listing:false,sandbox_only:false,...overrides});
 const rows=[ad("Legacy",{legacy_listing:true}),ad("Waiting",{hl_reviews:null}),ad("Declined",{hl_reviews:{status:"rejected"}}),
   ad("Eligible"),ad("Ended",{visible_from:date(-31),visible_until:date(-1)}),
   ad("Current",{visible_from:date(-1),visible_until:date(29)}),ad("Private",{sandbox_only:true}),ad("Held")];
 const db={auth:{onAuthStateChange(){},getSession:async()=>({data:{session:window.guest?null:{user:who}}})},
  from(table){
   let result=table==="hl_listings"?rows:[];
   const api={select(){return api},order(){return api},gt(){return api},eq(){return api},limit(){return api},
    maybeSingle(){return Promise.resolve({data:null})},then(yes){yes({data:result})},
    insert(data){window.sent=data;return Promise.resolve({data:null})}};
   return api;
  },
  rpc:async name=>({data:name==="hl_my_listing_history"?[
   {listing_id:"Current",status:"paid",package:"standard",amount_cents:500,created_at:date(-1),expires_at:date(29),livemode:true},
   {listing_id:"Held",status:"partial_refund_review",package:"standard",amount_cents:500,created_at:date(-2),livemode:true}
  ]:[]}),
  functions:{invoke:async (name,{body})=>{
    if(name==="hl-ai")return {data:{available:true}};
    if(body.action==="availability")return {data:{enabled:window.ready}};
    window.attempts.push(body);
    return {data:{url:"https://example.com/blocked"}};
  }}
 };
 return db;
}`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]});
 try{
 for(const width of [360,390,768,1366]){
   const page=await browser.newPage({viewport:{width,height:850}});
   const errors=[],alerts=[];
   page.setDefaultTimeout(8000);
   page.on("pageerror",e=>console.error("page",e.message));
   page.on("console",m=>{if(m.type()==="error")console.error("browser",m.text().slice(0,220))});
   page.on("pageerror",e=>errors.push(e.message));
   page.on("dialog",async d=>{alerts.push(d.message());await d.dismiss()});
   await page.route("**/*",route=>{
     const u=new URL(route.request().url());
     const reply=(body,contentType="text/javascript")=>route.fulfill({status:200,contentType,body,headers:{"Access-Control-Allow-Origin":"*"}});
     if(u.host==="fixture.local"&&u.pathname==="/")return reply(html,"text/html");
     if(u.host==="fixture.local"&&["/cloud.js","/cloud-config.js"].includes(u.pathname))return reply(fs.readFileSync("."+u.pathname,"utf8"));
     if(u.host==="cdn.jsdelivr.net")return reply(mock);
     if(u.pathname==="/auth/v1/settings")return reply("{}","application/json");
     return route.abort();
   });
   await page.addInitScript(()=>{window.attempts=[];window.ready=true;window.guest=location.search.includes('guest')});
   const el=x=>page.locator(x);
   const click=x=>el(x).click();
   const named=(text,root=page)=>root.getByRole("button",{name:text,exact:true});
   const billing=title=>el("#hlBilling .payment-box").filter({has:page.getByRole("heading",{name:title,exact:true})});
   const fits=async s=>assert(await el(s).evaluate(x=>x.scrollWidth<=x.clientWidth+2),width+" overflow "+s);
   await page.goto("https://fixture.local/?guest");
   await page.waitForFunction(()=>window.HLCloud&&!document.getElementById("postMode").hidden);
   await fits("body");
   for(const sel of ["#signupNav","#accountNav"])assert(await el(sel).isVisible());
   await named("View pricing").click();
   assert.match(await el("#pricingDialog").innerText(),/\$5 for 30 days/);
   await fits("#pricingDialog");await page.keyboard.press("Escape");
   await click("#postNav");
   await fits("#postDialog");
   assert.equal(await el("#publishButton").innerText(),"Save free draft");
   await el("#title").fill("Local private draft");await el("#postCat").selectOption("Community");
   await el("#postState").selectOption("MD");await el("#location").fill("Frederick");
   await el("#description").fill("Check free draft saving.");await click("#publishButton");
   await page.waitForFunction(()=>localStorage.getItem("habeshaloop:listings:v1")?.includes("Local private draft"));
   assert.deepEqual(await page.evaluate(()=>window.attempts),[]);
   await page.goto("https://fixture.local/");
   await page.waitForFunction(()=>window.HLCloudRows?.length===2).catch(async error=>{
     console.error(await page.evaluate(()=>[document.getElementById('cloudStatus').textContent,
       window.HLCloudRows.map(r=>r.title),!!window.HLUser,!!window.HLCloud]));
     throw error;
   });
   assert.deepEqual(await page.evaluate(()=>window.HLCloudRows.map(r=>r.title)),["Legacy","Current"]);
   await click("#accountNav");await named("My listings").click();
   await billing("Eligible").waitFor({state:"visible"});await fits("#accountDialog");
   assert.equal(await billing("Legacy").getByText(/no fee due/).count(),1);
   assert.equal(await named("Pay $5 and publish",billing("Eligible")).count(),1);
   assert.equal(await named("Renew for $5",billing("Ended")).count(),1);
   assert.match(await billing("Current").innerText(),/Featured.*4.99/);
   assert.match(await billing("Current").innerText(),/Premium.*9.99/);
   for(const title of ["Waiting","Declined","Held"])assert.equal(await billing(title).getByRole("button").count(),1);
   await named("Pay $5 and publish",billing("Eligible")).click();
   assert.deepEqual(await page.evaluate(()=>window.attempts),[{listing_id:"Eligible",package:"standard",mode:"live"}]);
   assert(alerts.includes("Invalid checkout destination."));
   await page.evaluate(()=>window.ready=false);await named("My listings").click();
   assert(await named("Pay $5 and publish",billing("Eligible")).isDisabled());
   assert(await named("Sandbox · Pay $5 and publish",billing("Private")).isEnabled());
   await named("Drafts & pending").click();await named("Edit draft").click();
   await el("#publishMode").selectOption("public");await click("#publishButton");
   await page.waitForFunction(()=>window.sent?.title==="Local private draft");
   assert.equal(await page.evaluate(()=>window.attempts.length),1);
   await click("#postNav");await click("#aiStart");await el("#hlAI").waitFor({state:"visible"});
   assert.match(await el("#hlAI").innerText(),/free AI-powered/);await page.keyboard.press("Escape");
   await page.goto("https://fixture.local/?checkout=return");
   await page.getByRole("heading",{name:"Payment history"}).waitFor({state:"visible"});
   assert.match(await el("#hlBilling").innerText(),/Partial refund under review/);
   assert.deepEqual(await page.evaluate(()=>window.attempts),[]);
   assert.deepEqual(errors,[]);
   console.log("PASS",width,"px · guest and owner UI, free drafts, review, billing, renewal, privacy, redirects and HL Assist");
   await page.close();
 }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
