// Private browser-to-PostgreSQL test. The browser makes no external requests.
// The local transport replaces Supabase Auth and PostgREST. Event SQL, UI,
// reservation logic, wallet and QR encoder/decoder all run without mocks.
const fs=require("node:fs");
const {spawnSync}=require("node:child_process");
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const jsQR=require("jsqr");
const cluster=process.env.HL_TEST_CLUSTER;
assert(cluster && cluster===process.env.PGHOST && fs.existsSync(cluster+"/pgdata/PG_VERSION"),"Local fixture only");
const owner="10000000-0000-4000-8000-000000000001";
// Use a separate attendee from the four clients in the concurrent booking test.
const buyer="10000000-0000-4000-8000-000000000006";
const eventID="20000000-0000-4000-8000-000000000002";
function db(statement,user="",request={}){
 const setup=user?"set test.actor=:'actor'; set role authenticated;\n":"";
 const res=spawnSync("psql",["-XqAt","-h",cluster,"-d","postgres","-v","ON_ERROR_STOP=1",
   "-v","eid="+eventID,"-v","actor="+user,"-v","data="+JSON.stringify(request)],
   {input:setup+statement+"\n",encoding:"utf8"});
 if(res.status!==0)throw Error(res.stderr.split("\n")[0]);
 const value=res.stdout.trim();
 return value?JSON.parse(value):null;
}
db("insert into auth.users(id) values ((:'data'::jsonb->>'id')::uuid);","",{id:buyer});
db("grant usage on schema auth to authenticated;\n"+
   "alter table hl_listings alter id set default :'eid', alter owner_id set default auth.uid(), add column created_at timestamptz default now();\n"+
   "grant insert(title,city,state,description,price,category) on hl_listings to authenticated;\n"+
   "grant select on hl_listings,hl_reviews to authenticated;\n"+
   "alter table hl_listings enable row level security;\n"+
   "create policy submit on hl_listings for insert to authenticated with check(owner_id=auth.uid());\n"+
   "create policy see on hl_listings for select to authenticated using(owner_id=auth.uid() or hl_private.hl_is_visible(id));");
const queryRows="select coalesce(jsonb_agg(to_jsonb(l)||jsonb_build_object('hl_reviews',to_jsonb(r))),'[]'::jsonb) "+
 "from hl_listings l left join hl_reviews r on l.id=r.listing_id where l.id=:'eid';";
const submit="insert into hl_listings(title,category,state,city,price,description,event_info) "+
 "select v->>'title',v->>'category',v->>'state',v->>'city',v->>'price',v->>'description',v->'event_info' from (select :'data'::jsonb v) incoming;";
const rpc="select public.hl_event_action(v->>'p_action', (v->>'p_listing')::uuid, v->'p_value') from (select :'data'::jsonb v) incoming;";
// Use the same temporary cluster and the production decision fields. The moderator
// and owner use separate browser contexts. No live tokens or real users are involved.
const moderator="10000000-0000-4000-8000-000000000005";
const legacyID="20000000-0000-4000-8000-000000000003";
db("alter table hl_reviews add column reviewed_at timestamptz not null default now();\n"+
   "create table hl_admins(user_id uuid primary key); insert into hl_admins values ((:'data'::jsonb->>'uid')::uuid);\n"+
   "grant select on hl_admins to authenticated; alter table hl_reviews enable row level security;\n"+
   "create policy read_reviews on hl_reviews for select to authenticated using(true);\n"+
   "create policy admin_read on hl_listings for select to authenticated using(exists(select from hl_admins where user_id=auth.uid()));\n"+
   "create policy write_reviews on hl_reviews for insert to authenticated with check(exists(select from hl_admins where user_id=auth.uid()));\n"+
   "create policy update_reviews on hl_reviews for update to authenticated using(exists(select from hl_admins where user_id=auth.uid()));\n"+
   "grant insert(listing_id,status,verified), update(status,verified,reviewed_at) on hl_reviews to authenticated;\n"+
   "insert into hl_listings(id,owner_id,title,category,city,state,price,description,legacy_listing) values "+
   "((:'data'::jsonb->>'legacy')::uuid,(:'data'::jsonb->>'owner')::uuid,'Existing public ad','Community','Frederick','MD','','Existing ad',true);\n"+
   "insert into hl_reviews(listing_id,status,verified) values ((:'data'::jsonb->>'legacy')::uuid,'approved',true);",
   "",{uid:moderator,legacy:legacyID,owner});
const modRows=queryRows.replace("where l.id=:'eid'","where l.id in (:'eid','"+legacyID+"')");
let writes=0;
function submitDecision(actor,{isInsert,values,conditions}){
 const args={...values,conditions:Object.fromEntries(conditions)};
 const assigned="select :'data'::jsonb as d";
 const create="insert into hl_reviews(listing_id,status,verified,event_revision) "+
   "select (d->>'listing_id')::uuid,d->>'status',(d->>'verified')::boolean,(d->>'event_revision')::uuid from ("+assigned+") incoming ";
 const update="update hl_reviews set status=d->>'status',verified=(d->>'verified')::boolean,reviewed_at=(d->>'reviewed_at')::timestamptz,"+
   "event_revision=(d->>'event_revision')::uuid from ("+assigned+") incoming "+
   "where listing_id=(d->'conditions'->>'listing_id')::uuid and reviewed_at=(d->'conditions'->>'reviewed_at')::timestamptz "+
   "and status=d->'conditions'->>'status' and verified=(d->'conditions'->>'verified')::boolean ";
 const saved=db("with result as ("+(isInsert?create:update)+"returning hl_reviews.*) select to_jsonb(result) from result;",actor,args);
 if(saved)writes++;
 return saved;
}

const failures=[];
async function client(browser,user,width){
 const page=await browser.newPage({viewport:{width,height:910}});
 page.setDefaultTimeout(9000);
 await page.exposeFunction("fixture",async(method,payload)=>{
   try{
     if(method==="rows")return {data:db(user===moderator?modRows:queryRows,user)};
     if(method==="review")return {data:submitDecision(user,payload)};
     if(method==="isAdmin")return {data:db("select coalesce(jsonb_agg(user_id),'[]'::jsonb) from hl_admins where user_id=auth.uid();",user).map(user_id=>({user_id}))};
     if(method==="insert"&&user===owner)return {data:db(submit,user,payload)};
     if(method==="hl_event_action")return {data:db(rpc,user,payload)};
     throw Error("Unexpected method");
   }catch(err){
     if(method!=="hl_event_action")failures.push(err.message);
     return {error:{code:"P0001",message:err.message}};
   }
 });
 await page.addInitScript(id=>{window.actor=id;window.checkoutAttempts=0},user);
 page.on("pageerror",e=>failures.push(e.message));
 page.on("dialog",async d=>{if(d.type()==="alert"&&!d.message().startsWith("Submitted for review"))failures.push(d.message());await d.accept()});
 await page.route("**/*",route=>{
   const u=new URL(route.request().url());
   const reply=(body,contentType="text/javascript")=>route.fulfill({status:200,contentType,headers:{"Access-Control-Allow-Origin":"*"},body});
   if(u.host==="fixture.local"&&u.pathname==="/")return reply(fs.readFileSync("index.html","utf8"),"text/html");
   if(u.host==="fixture.local"&&u.pathname==="/cloud.js")return reply(fs.readFileSync("cloud.js","utf8"));
   if(u.host==="fixture.local"&&u.pathname==="/cloud-config.js")return reply('window.HL_CONFIG={url:"https://fixture.local",key:"offline"};');
   if(u.pathname==="/auth/v1/settings")return reply("{}","application/json");
   if(u.host==="cdn.jsdelivr.net"&&u.pathname.includes("/qrcode-generator@1.4.4/"))return reply(fs.readFileSync(require.resolve("qrcode-generator"),"utf8")+"\nexport default qrcode;");
   if(u.host==="cdn.jsdelivr.net"&&u.pathname.includes("supabase-js"))return reply("export "+createClient.toString());
   return route.abort();
 });
 await page.goto("https://fixture.local/?events=1");
 await page.waitForFunction(()=>window.HLUser&&!document.querySelector("#postMode").hidden);
 return page;
}
// Supabase client shape, restricted to named operations on this local fixture.
function createClient(){
 const user={id:window.actor,email:"offline@example.invalid"};
 return {
   auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user}}})},
   functions:{invoke:async(name,{body})=>{
     if(body.action!=="availability"){window.checkoutAttempts++;throw Error("No payments in this fixture")}
     return {data:{enabled:false}};
   }},
   rpc:async(name,params)=>name==="hl_event_action"?window.fixture(name,params):{data:[]},
   from(table){
     const filters=[];let values,isInsert=false;
     const load=async()=>{
       if(table==="hl_admins")return window.fixture("isAdmin");
       if(table!=="hl_listings")return {data:[]};
       const result=await window.fixture("rows");
       if(result.error)throw Error(result.error.message);
       return {data:result.data.filter(x=>filters.every(([k,v])=>x[k]===v))};
     };
     const q={abortSignal(signal){if(!signal||signal.aborted)throw Error("Missing request deadline");return q},select(){return q},order(){return q},gt(){return q},limit(){return q},neq(){return q},
       eq(k,v){filters.push([k,v]);return q},
       insert(data){
         if(table==="hl_reviews"){values=data;isInsert=true;return q}
         if(table!=="hl_listings")throw Error("Unexpected table");return window.fixture("insert",data)
       },
       update(data){if(table!=="hl_reviews")throw Error("Unexpected table");values=data;return q},
       async maybeSingle(){
         if(table==="hl_reviews"){
           const fault=window.nextResult;window.nextResult=null;
           if(fault==="denied")return {error:{code:"42501",message:"Access denied"}};
           if(fault==="empty")return {data:null};
           return window.fixture("review",{isInsert,values,conditions:filters});
         }
         return {data:(await load()).data[0]||null}
       },
       then(yes,no){return load().then(yes,no)}};
     return q;
   }
 };
}
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const time=minutes=>new Date(Date.now()+minutes*60000).toISOString().slice(0,16);
async function decode(page){
 const canvas=page.locator("#ticketBody canvas");
 await canvas.waitFor({state:"visible"});
 const px=await canvas.evaluate(c=>({n:c.width,p:Array.from(c.getContext("2d").getImageData(0,0,c.width,c.height).data)}));
 const code=jsQR(new Uint8ClampedArray(px.p),px.n,px.n)?.data;
 assert.match(code,/^[0-9A-F]{20}$/);
 assert((await page.locator("#ticketBody code").innerText()).replaceAll(" ","")===code);
 return code;
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]});
 try{
   const ad=await client(browser,owner,1366);
   await ad.locator("#postEvent").click();
   for(const [id,value] of Object.entries({title:"Private concert",eventHost:"Club",eventVenue:"Hall",location:"Frederick",description:"Isolated event",eventCapacity:"1"}))await ad.locator("#"+id).fill(value);
   for(const [id,value] of Object.entries({eventType:"Music",eventZone:"UTC",postState:"MD",publishMode:"public"}))await ad.locator("#"+id).selectOption(value);
   await ad.locator("#eventStartTime").fill(time(60));await ad.locator("#eventEndTime").fill(time(180));
   await ad.locator("#publishButton").click();await ad.locator("#postDialog").waitFor({state:"hidden"});
   assert.equal(db(queryRows,owner)[0].price,"Free");
   assert.equal(db(queryRows,buyer).length,0);
   assert(await ad.locator("#adminNav").isHidden());
   await ad.locator("#accountNav").click();await button(ad,"Drafts & pending").click();
   await ad.getByText("Waiting for review",{exact:true}).waitFor({state:"visible"});
   const mod=await client(browser,moderator,390),other=await client(browser,moderator,1366);
   const card=(page,title)=>page.locator("#moderationList .modrow").filter({has:page.getByRole("heading",{name:title,exact:true})});
   const concert=card(mod,"Private concert"),existing=card(mod,"Existing public ad");
   const old=card(other,"Private concert");
   for(const page of [mod,other]){
     await page.locator("#adminNav").click();
     await button(page,"Approve for checkout").waitFor({state:"visible"});
     assert(await page.locator("#adminDialog").evaluate(el=>el.scrollWidth<=el.clientWidth+2));
   }
   await existing.getByText("Approved · Published",{exact:true}).waitFor({state:"visible"});
   assert.equal(await existing.getByRole("button",{name:/Approve/}).count(),0);
   assert.match(await existing.innerText(),/Verified business/);
   assert.equal(await existing.getByRole("link").getAttribute("href"),"/?listing="+legacyID);
   await button(existing,"Unpublish Existing public ad").click();await button(existing,"Cancel").click();
   assert.equal(writes,0);
   const approve=button(concert,"Approve for checkout");
   assert(await approve.evaluate(b=>{b.click();b.click();return b.disabled}));
   await concert.getByText(/The owner can now pay/).waitFor({state:"visible"});
   assert.equal(writes,1);
   assert.equal(await approve.count(),0);
   await button(old,"Approve for checkout").click();
   await old.getByText(/This listing changed/).waitFor({state:"visible"});
   assert.equal(writes,1);
   assert.equal(db(queryRows,buyer).length,0);
   await ad.evaluate(()=>window.dispatchEvent(new Event("focus")));
   await button(ad,"Open My listings").click();
   await button(ad,"Pay $5 and publish").waitFor({state:"visible"});
   await ad.keyboard.press("Escape");
   await mod.locator("#moderationFilter").selectOption("payment");
   assert(await existing.isHidden());
   await mod.locator("#moderationFilter").selectOption("all");
   await button(existing,"Unpublish Existing public ad").click();
   await button(existing,"Confirm unpublish").click();
   await existing.getByText(/Unpublished. Visitors/).waitFor({state:"visible"});
   assert.equal(writes,2);
   assert.equal(db("select hl_private.hl_is_visible('"+legacyID+"')::text;"),false);
   await mod.evaluate(()=>{window.nextResult="denied"});
   await button(existing,"Approve and publish").click();
   await existing.getByText(/couldn’t confirm your change/).waitFor({state:"visible"});
   assert.equal(writes,2);
   await mod.evaluate(()=>{window.nextResult="empty"});
   await button(existing,"Approve and publish").click();
   await existing.getByText(/could not be confirmed/).waitFor({state:"visible"});
   assert.equal(writes,2);
   await button(existing,"Approve and publish").click();
   await existing.getByText(/This listing is now public/).waitFor({state:"visible"});
   assert.equal(writes,3);
   assert.equal(db("select hl_private.hl_is_visible('"+legacyID+"')::text;"),true);
   assert.equal(await mod.evaluate(()=>window.checkoutAttempts),0);
   await other.close();await mod.close();
   console.log("PASS moderation, published status, duplicate click, stale review, owner refresh, payment gate, cancellation, unpublish, denied and empty writes, republish");

   assert.equal(db(queryRows,buyer).length,0);
   // Simulate the verified placement term entirely inside the temporary cluster.
   db("update hl_listings set visible_from=now(),visible_until=now()+interval '720 hours' where id=:'eid';");
   const guest=await client(browser,buyer,390);
   await button(guest,"Free tickets").click();
   await button(guest,"Reserve a free ticket").click();
   const first=await decode(guest);
   assert.equal(db("select count(*) from hl_private.hl_event_tickets where listing_id=:'eid';"),1);
   await button(guest,"Cancel ticket").click();
   await guest.getByText("No free tickets yet.").waitFor({state:"visible"});
   await guest.keyboard.press("Escape");
   await button(guest,"Reserve a free ticket").click();
   const current=await decode(guest);assert(current!==first);
   db("update hl_listings set visible_from=now()-interval '721 hours', visible_until=now()-interval '1 hour' where id=:'eid';");
   assert.equal(db(queryRows,buyer).length,0);
   await guest.reload();await guest.waitForFunction(()=>window.HLUser);
   await guest.locator("#myTickets").click();assert((await decode(guest))===current);
   await ad.locator("#accountNav").click();await button(ad,"My listings").click();
   await button(ad,"Ticket counts & check-in").click();
   async function admit(code,expected){
     await ad.locator("#checkCode").fill(code);await button(ad,"Check in").click();
     await ad.locator("#ticketFeedback").filter({hasText:expected}).waitFor({state:"visible"});
   }
   await admit(first,/Invalid, cancelled/);
   await admit(current,/Admit one/);
   await admit(current,/already checked-in/);
   await guest.keyboard.press("Escape");await guest.locator("#myTickets").click();
   await guest.locator("#ticketBody").getByText(/Checked in/).waitFor({state:"visible"});
   assert.equal(await guest.locator("#ticketBody code").count(),0);
   assert.equal(await guest.evaluate(()=>window.checkoutAttempts),0);
   assert.equal(await ad.evaluate(()=>window.checkoutAttempts),0);
   assert.deepEqual(failures,[]);
   console.log("PASS private browser + PostgreSQL, submit, moderation, placement gate, QR, cancellation, rebooking, ad expiry, check-in and replay protection");
 }finally{await browser.close()}
})().catch(err=>{console.error(err.stack,failures);process.exitCode=1});
