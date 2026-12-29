// Read-only production smoke check. No account, draft creation, reservation or checkout.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const site="https://habeshaloop.com/";
const db="qagxvvxcbezyekmsvnep.supabase.co";
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]});
 try{
   for(const width of [390,1366]){
     const page=await browser.newPage({viewport:{width,height:900}});
     page.setDefaultTimeout(17000);
     const errors=[];
     page.on("pageerror",error=>errors.push(error.name));
     let directoryOK=false;
     page.on("response",r=>{if(r.url().includes("/rest/v1/rpc/hl_hub")&&r.request().method()==="POST"&&r.ok())directoryOK=true});
     await page.route("**/*",route=>{
       const r=route.request(),u=new URL(r.url());
       if(u.hostname===db&&u.pathname==="/rest/v1/rpc/hl_hub"&&r.method()==="POST"&&r.postDataJSON()?.op==="browse")return route.continue();
       if(!["GET","HEAD","OPTIONS"].includes(r.method()))return route.abort();
       if(!["habeshaloop.com","www.habeshaloop.com","cdn.jsdelivr.net",db,"raw.githubusercontent.com"].includes(u.hostname))return route.abort();
       return route.continue();
     });
     let deployed=false;
     for(let retry=0;retry<12&&!deployed;retry++){
       const response=await page.goto(site,{waitUntil:"domcontentloaded",timeout:30000});
       if(response.ok()&&await page.locator("#hubStart").isVisible()&&
          await page.locator("#moderationFilter").count()===1)deployed=true;
       else await page.waitForTimeout(8000);
     }
     assert(deployed,"The updated marketplace has not arrived yet.");
     await page.waitForFunction(()=>window.HLCloud);
     for(let i=0;i<40&&!directoryOK;i++)await page.waitForTimeout(250);
     assert(directoryOK,"Business directory RPC unavailable");
     await page.locator("#hubStart").click();
     await page.locator("#accountDialog").waitFor({state:"visible"});await page.keyboard.press("Escape");
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
     console.log("PASS live business hub, profile privacy and responsive homepage",width);
     const status=page.waitForResponse(r=>{
       const u=new URL(r.url());
       return u.hostname===db&&r.request().method()==="GET"&&u.pathname==="/rest/v1/hl_listings"&&u.searchParams.get("category")==="eq.Events";
     },{timeout:30000});
     await page.locator("#eventsNav").click();
     assert.equal((await status).status(),200,"Public event query");
     await page.locator("#eventCount").filter({hasText:/^\d+ events?$/}).waitFor({state:"visible"});
     assert(await page.locator("#eventsPage").isVisible());
     assert.equal(await page.locator("#moderationFilter option").count(),7);
     assert(await page.locator("#adminNav").isHidden());
     assert(await page.locator("#adminDialog").isHidden());
     assert.equal(await page.locator("#moderationList").innerText(),"");
     assert(await page.evaluate(()=>typeof document.getElementById("moderationRefresh").onclick==="function"));
     console.log("PASS live",width,"px, moderation update loaded and private for guests");
     assert(await page.locator("#home").isHidden());
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
     await page.locator("#myTickets").click();
     assert(await page.locator("#accountDialog").isVisible());
     await page.keyboard.press("Escape");
     await page.locator("#postEvent").click();
     await page.locator("#eventFields").waitFor({state:"visible"});
     assert.equal(await page.locator("#postCat").inputValue(),"Events");
     assert.equal(await page.locator("#publishMode").inputValue(),"local");
     await page.locator("#eventMode").selectOption("external");
     assert(await page.locator("#eventURL").isVisible());
     assert(await page.locator("#eventCapacity").isHidden());
     assert.deepEqual(errors,[]);
     console.log("PASS live",width,"px, public events response, guest gate, draft defaults and external ticket controls");
     await page.close();
   }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,600));process.exitCode=1});
