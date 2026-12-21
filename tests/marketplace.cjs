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
   ad("Current",{visible_from:date(-1),created_at:date(-1),visible_until:date(29)}),ad("Private",{sandbox_only:true}),ad("Held")];
 if(location.search.includes("listing=aaaaaaaa")){
   rows.find(x=>x.title==="Current").id="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
   rows.find(x=>x.title==="Private").id="aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff";
   rows.find(x=>x.title==="Ended").id="aaaaaaaa-bbbb-4ccc-8ddd-dddddddddddd";
 }
 const db={auth:{onAuthStateChange(){},getSession:async()=>({data:{session:window.guest?null:{user:who}}})},
  from(table){
   let result=table==="hl_listings"?rows:table==="hl_conversations"?[
     {listing_id:"Current",seller_id:who.id,hl_messages:[{id:"one",sender_id:"buyer"},{id:"two",sender_id:"buyer"}]},
     {listing_id:"Current",seller_id:who.id,hl_messages:[{id:"three",sender_id:who.id}]},
     {listing_id:"Current",seller_id:who.id,hl_messages:[]},
     {listing_id:"Current",seller_id:"other",hl_messages:[{id:"four",sender_id:"buyer"}]}
   ]:[];
   const api={select(){return api},order(){return api},gt(){return api},eq(key,value){result=result.filter(x=>x[key]===value);return api},limit(){return api},
    neq(key,value){if(key==="hl_messages.sender_id")result=result.map(r=>({...r,hl_messages:r.hl_messages.filter(m=>m.sender_id!==value)}));return api},
    maybeSingle(){return Promise.resolve({data:result[0]||null})},then(yes){setTimeout(()=>yes({data:result,count:result.length}),60)},
    insert(data){window.sent=data;return Promise.resolve({data:null})}};
   return api;
  },
  rpc:async name=>({data:name==="hl_my_listing_history"?[
   {listing_id:"Current",status:"paid",package:"standard",amount_cents:500,created_at:date(-1),expires_at:date(29),livemode:true},
   {listing_id:"Held",status:"partial_refund_review",package:"standard",amount_cents:500,created_at:date(-2),livemode:true},
   {listing_id:"Removed",status:"disputed",package:"standard",amount_cents:500,created_at:date(-4),livemode:false},
   {listing_id:"Removed",status:"refunded",package:"standard",amount_cents:500,created_at:date(-4),livemode:true}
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
   await page.addInitScript(()=>{Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.copied=text}}});window.attempts=[];window.ready=true;window.guest=location.search.includes('guest')});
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
   await billing("Current").getByText("1 buyer conversation",{exact:true}).waitFor({state:"visible"});
   assert.match(await billing("Legacy").innerText(),/Buyer conversations · 0/);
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
   assert.equal(await named("Share listing",billing("Current")).count(),1);
   for(const title of ["Waiting","Ended","Private","Held","Eligible","Declined"])
     assert.equal(await named("Share listing",billing(title)).count(),0);
   await named("Share listing",billing("Current")).click();
   await fits("#sharePanel");
   assert.match(await el("#captionText").inputValue(),/listing=Current/);
   await page.keyboard.press("Escape");await page.keyboard.press("Escape");
   await page.goto("https://fixture.local/?guest&listing=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee&extra=should-not-share");
   await el("#detailDialog").waitFor({state:"visible"});
   assert.equal(await el("#detailTitle").innerText(),"Current");
   await named("Share listing",el("#detailDialog")).click();
   assert(!/should-not-share|fixture.local|fixture@example|test-owner|Private QA/.test(await el("#captionText").inputValue()));
   const shared=new URL((await el("#captionText").inputValue()).split("\n").at(-1));
   assert.equal(shared.href,"https://habeshaloop.com/?listing=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");
   for(const key of ["tgShare","waShare","fbShare"]){
     const dest=new URL(await el("#"+key).getAttribute("href"));
     assert(["t.me","wa.me","www.facebook.com"].includes(dest.host));
     assert([...dest.searchParams.values()].some(x=>x.includes(shared.href)));
   }
   await el("#captionLanguage").selectOption("am");
   assert.match(await el("#captionText").inputValue(),/ዝርዝሩን/);
   await click("#copyPublicLink");assert.equal(await page.evaluate(()=>window.copied),shared.href);
   await page.keyboard.press("Escape");await page.keyboard.press("Escape");
   assert.equal(await el("#results .listing h3").first().innerText(),"Current");
   assert.equal(await el("#results .listing:has-text('Local private draft') .card-actions button[aria-label^='Share ']").count(),0);
   await el("#sort").selectOption("directory");
   assert.equal(await el("#results .listing h3").first().innerText(),"Letena Ethiopian Restaurant");
   await click("#showMoreCats");assert.equal(await el("#categoryGrid .category:visible").count(),20);
   await click("#diningLink");await fits("#diningGuide");
   assert.equal(await el(".place").count(),28);
   await el("#diningRegion").selectOption("MD");
   assert.equal(await el(".place").count(),13);
   for(let i=0;i<4;i++)await el(".pick").nth(i).click();
   assert.equal(await el('.pick[aria-pressed="true"]').count(),3);
   const picked=await el('.pick[aria-pressed="true"]').evaluateAll(bs=>bs.map(b=>b.dataset.place));
   await click("#diningShare");await click("#copyMessage");
   const url=new URL((await page.evaluate(()=>window.copied)).split("\n").at(-1));
   assert.equal(url.searchParams.get("guide"),"dmv");
   assert.deepEqual(url.searchParams.get("picks").split(","),picked);
   await page.goto("https://fixture.local/"+url.search+"&guest");
   await el("#diningGuide").waitFor({state:"visible"});
   assert.equal(await el(".place").count(),3);
   await fits("#diningGuide");await fits("body");
   await el(".place-title").first().click();await el("#detailDialog").waitFor({state:"visible"});
   await page.keyboard.press("Escape");await click("#diningShowAll");await click("#diningClear");
   assert.equal(await el(".place").count(),28);
   await el("#diningRegion").selectOption("VA");assert.equal(await el(".place").count(),10);
   await el("#diningRegion").selectOption("DC");assert.equal(await el(".place").count(),5);
   await click("#diningShare");assert.match(await el("#captionText").inputValue(),/guide=dmv&state=DC/);
   await page.keyboard.press("Escape");await click(".guide-own button");
   assert.equal(await el("#postState").inputValue(),"DC");
   assert.equal(await el("#postCat").inputValue(),"Restaurants");
   assert.equal(await el("#publishMode").inputValue(),"local");
   await page.goto("https://fixture.local/?guest&listing=r-let");
   await el("#detailDialog").waitFor({state:"visible"});
   assert.equal(await el("#detailTitle").innerText(),"Letena Ethiopian Restaurant");
   await named("Invite a business",el("#detailDialog")).click();await click("#copyPublicLink");
   const invite=new URL(await page.evaluate(()=>window.copied));
   assert.equal(invite.searchParams.get("post"),"Restaurants");
   assert.equal(invite.searchParams.get("state"),"DC");
   await page.goto("https://fixture.local/"+invite.search+"&guest");
   await el("#postDialog").waitFor({state:"visible"});
   assert.equal(await el("#postCat").inputValue(),"Restaurants");
   assert.equal(await el("#postState").inputValue(),"DC");
   assert.deepEqual(await page.evaluate(()=>window.attempts),[]);
   for(const id of ["u000-privatedraft","aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff","aaaaaaaa-bbbb-4ccc-8ddd-dddddddddddd"]){
     await page.goto("https://fixture.local/?guest&listing="+id);
     await page.getByText(/This listing is no longer available/).waitFor({state:"visible"});
     assert.equal(await el("dialog[open]").count(),0);
   }
   console.log("PASS",width,"px · delayed public ad, private links, directory, guide, picks, share destinations, Amharic and business invite");
   await page.goto("https://fixture.local/");
   await page.waitForFunction(()=>window.HLCloudRows?.length===2);
   await click("#accountNav");
   await named("Drafts & pending").click();await named("Edit draft").click();
   await el("#publishMode").selectOption("public");await click("#publishButton");
   await page.waitForFunction(()=>window.sent?.title==="Local private draft");
   assert.equal(await page.evaluate(()=>window.attempts.length),0);
   await click("#postNav");await click("#aiStart");await el("#hlAI").waitFor({state:"visible"});
   assert.match(await el("#hlAI").innerText(),/free AI-powered/);await page.keyboard.press("Escape");
   await page.goto("https://fixture.local/?checkout=return");
   await page.getByRole("heading",{name:"Payment history"}).waitFor({state:"visible"});
   assert.match(await el("#hlBilling").innerText(),/Partial refund under review/);
   assert.match(await el("#hlBilling").innerText(),/Refunded/);
   assert.doesNotMatch(await el("#hlBilling").innerText(),/Sandbox|Dispute under review/);
   assert.deepEqual(await page.evaluate(()=>window.attempts),[]);
   assert.deepEqual(errors,[]);
   console.log("PASS",width,"px · guest and owner UI, free drafts, review, billing, renewal, privacy, redirects and HL Assist");
   await page.close();
 }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
