// Node 24. Test the deployed TypeScript logic without credentials or network.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {stripTypeScriptTypes}=require("node:module");
const fs=require("node:fs");
const read=p=>fs.readFileSync(p,"utf8");
const src=read("supabase/functions/_shared/billing.ts").replace(/^import .*$/gm,"").replace(/^export /gm,"");
const {catalogue,assertOrder,inspectPayment,verifyPrice}=new Function(stripTypeScriptTypes(src)+
  "\nreturn {catalogue,assertOrder,inspectPayment,verifyPrice}")();
const ledger={checkout_id:"test-id",livemode:false,owner_id:"owner",listing_id:"ad",amount_cents:500,status:"pending"};
const s={id:"test-id",mode:"payment",status:"complete",payment_status:"paid",payment_intent:"pi",
  currency:"usd",amount_total:500,livemode:false,metadata:{app:"habeshaloop-test-v2",package:"standard",user_id:"owner",listing_id:"ad"}};
const lines={data:[{quantity:1,price:{id:catalogue.standard.test}}]};
function api({charge={},intent={},disputes=[]}={}){
  return {paymentIntents:{retrieve:async()=>({id:"pi",status:"succeeded",amount:500,amount_received:500,currency:"usd",
   livemode:false,latest_charge:{created:1700000000,paid:true,captured:true,amount:500,currency:"usd",livemode:false,
    amount_refunded:0,payment_intent:"pi",...charge},...intent})},disputes:{list:async()=>({data:disputes})}};
}
test("complete paid checkout requires exact price, mode, amount, owner and listing",()=>{
  const check=(session=s,items=lines)=>assertOrder(session,items,ledger,"standard",false);
  check();
  for(const patch of [{mode:"subscription"},{id:"different"},{livemode:true},{currency:"eur"},{amount_total:0},
    ...["user_id","listing_id","package","app"].map(k=>({metadata:{...s.metadata,[k]:"other"}}))])
    assert.throws(()=>check({...s,...patch}),/order/);
  for(const items of [{data:[]},{data:lines.data,has_more:true},{data:[{quantity:2,price:lines.data[0].price}]},
    {data:[{quantity:1,price:{id:catalogue.standard.live}}]}])assert.throws(()=>check(s,items),/order/);
});
test("sandbox and live catalogues are disjoint and one-time only",async()=>{
  for(const pkg of Object.keys(catalogue)){
    const {test,live,amount}=catalogue[pkg];assert.notEqual(test,live);
    const prices={retrieve:async id=>({id,active:true,livemode:false,currency:"usd",unit_amount:amount,type:"one_time"})};
    assert.equal(await verifyPrice({prices},pkg,false),test);
    await assert.rejects(verifyPrice({prices},pkg,true));
  }
});
test("delayed methods wait for settlement and support success, expiry and failure",async()=>{
  const unpaid={...s,payment_status:"unpaid",payment_intent:null};
  assert.equal((await inspectPayment(api(),unpaid,ledger,"checkout.session.completed")).status,"pending");
  assert.equal((await inspectPayment(api(),unpaid,ledger,"checkout.session.async_payment_failed")).status,"failed");
  assert.equal((await inspectPayment(api(),{...unpaid,status:"expired"},ledger,"checkout.session.expired")).status,"expired");
  assert.equal((await inspectPayment(api(),s,ledger,"checkout.session.async_payment_succeeded")).status,"paid");
});
test("uncaptured, wrong account mode, changed intent and amount mismatch cannot fulfill",async()=>{
  for(const patch of [{intent:{amount_received:499}},{intent:{livemode:true}},{intent:{id:"another"}},
    {charge:{captured:false}},{charge:{payment_intent:"other"}},{charge:{paid:false}},{charge:{currency:"cad"}}])
    await assert.rejects(inspectPayment(api(patch),s,ledger,"checkout.session.completed"));
});
test("refunds and disputes re-read authoritative state",async()=>{
  for(const [patch,expected] of [[{charge:{amount_refunded:100}},"partial_refund_review"],[{charge:{amount_refunded:500}},"refunded"],
    [{disputes:[{status:"needs_response"}]},"disputed"],[{disputes:[{status:"lost"}]},"dispute_lost"],
    [{disputes:[{status:"won"}]},"paid"]])assert.equal((await inspectPayment(api(patch),s,ledger,"charge.refunded")).status,expected);
});
test("no live/secret keys in the browser and scripts parse",()=>{
  for(const file of ["cloud.js","cloud-config.js","index.html"]){
    const code=read(file);
    assert(!/(?:[rs]k_(?:test|live)_|whsec_|SERVICE_ROLE_KEY)/.test(code));
    if(file==="index.html")for(const script of code.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(script[1]);
  }
});
