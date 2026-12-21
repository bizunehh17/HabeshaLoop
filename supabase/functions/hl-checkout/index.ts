import {adminClient,appId,catalogue,checked,client,type Package,reconcile,signingSecret,verifyPrice} from "../_shared/billing.ts";
const site="https://habeshaloop.com";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const messages:Record<string,string>={
  disabled:"Checkout is temporarily unavailable. Your listing is saved.",
  owner:"This listing is unavailable for this account or payment mode.",
  approval:"Wait for moderator approval before paying.",
  active:"This placement is already active. You can renew after expiry.",
  inactive:"Publish your approved listing before buying a promotion.",
  review:"A payment is under review. Contact support before paying again.",
};
// One read-only price check per warm worker per five minutes. A failed check
// keeps checkout closed, including when the release switch is enabled.
let nextCheck=0, readiness:Promise<boolean>;
function pricesReady() {
  if (Date.now()>=nextCheck) {
    nextCheck=Date.now()+300000;
    readiness=(async()=>{
      const stripe=client(true);
      await Promise.all((Object.keys(catalogue) as Package[]).map(pkg=>verifyPrice(stripe,pkg,true)));
      return signingSecret(true).startsWith("whsec_") && signingSecret(true)!==signingSecret(false);
    })().catch(()=>false);
  }
  return readiness;
}
Deno.serve(async req=>{
  const origin=req.headers.get("origin")||"";
  if (![site,"https://www.habeshaloop.com"].includes(origin)) return new Response("Origin not permitted",{status:403});
  const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
  const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{headers,status});
  if (req.method==="OPTIONS") return new Response(null,{headers});
  if (req.method!=="POST") return respond({error:"Method not allowed"},405);
  try {
    const body=await req.json().catch(()=>null);
    if (!body || typeof body!=="object" || Array.isArray(body)) return respond({error:"Invalid request"},400);
    const db=adminClient();
    const liveEnabled=async()=>checked(await db.from("hl_billing_control").select("enabled").single()).enabled===true;
    if (body.action==="availability") {
      const ready=await pricesReady();
      return respond({enabled:ready && await liveEnabled(),ready});
    }
    const token=req.headers.get("authorization")?.match(/^Bearer ([^ ]+)$/i)?.[1];
    if (!token) return respond({error:"Sign in required"},401);
    const {data:{user},error}=await db.auth.getUser(token);
    if (error || !user || !user.email_confirmed_at) return respond({error:"Confirm your email and sign in."},401);
    if (body.action==="verify_production_prices") {
      if (!checked(await db.from("hl_admins").select("user_id").eq("user_id",user.id).maybeSingle()))
        return respond({error:"Moderator access required"},403);
      const stripe=client(true);
      for (const pkg of Object.keys(catalogue) as Package[]) await verifyPrice(stripe,pkg,true);
      return respond({passed:signingSecret(true).startsWith("whsec_")});
    }
    const {listing_id,package:pkg,mode}=body;
    const live=mode==="live";
    if (!["live","test"].includes(mode) || (body.livemode!==undefined && body.livemode!==live) ||
      typeof listing_id!=="string" || !uuid.test(listing_id) || typeof pkg!=="string" || !Object.hasOwn(catalogue,pkg))
      return respond({error:"Invalid checkout request"},400);
    if (live && (!await liveEnabled() || !await pricesReady())) return respond({error:messages.disabled},503);
    const listing=checked(await db.from("hl_listings").select("id,owner_id,sandbox_only")
      .eq("id",listing_id).eq("owner_id",user.id).maybeSingle());
    if (!listing || listing.sandbox_only===live) return respond({error:messages.owner},403);
    if (!signingSecret(live).startsWith("whsec_")) throw Error("configuration");
    const stripe=client(live);
    const price=await verifyPrice(stripe,pkg as Package,live);
    const args={p_listing:listing_id,p_owner:user.id,p_package:pkg,p_live:live};
    for (let i=0;i<2;i++) {
      const slot=checked(await db.rpc("hl_reserve_checkout",args));
      if (slot.error) return respond({error:messages[slot.error]||"Checkout unavailable"},409);
      if (!uuid.test(slot.attempt) || slot.livemode!==live) throw Error("slot");
      const metadata={app:appId(live),listing_id,user_id:user.id,package:pkg};
      const session=slot.checkout_id ? await stripe.checkout.sessions.retrieve(slot.checkout_id) :
        await stripe.checkout.sessions.create({
          mode:"payment",line_items:[{price,quantity:1}],metadata,
          client_reference_id:slot.attempt,
          success_url:site+"/?checkout=return",cancel_url:site+"/?checkout=cancelled",
          expires_at:Math.floor(Date.parse(slot.started_at)/1000)+3600,
          integration_identifier:"habeshaloop-placement-wkvjmqhp",
        },{idempotencyKey:"hl-placement-"+slot.attempt});
      if (session.livemode!==live || session.client_reference_id!==slot.attempt ||
          session.metadata?.user_id!==user.id || session.metadata?.listing_id!==listing_id ||
          session.metadata?.package!==pkg || session.metadata?.app!==metadata.app ||
          session.currency!=="usd" || session.amount_total!==catalogue[pkg as Package].amount)
        throw Error("mismatch");
      if (!slot.checkout_id && !checked(await db.rpc("hl_bind_checkout",{
          p_attempt:slot.attempt,p_checkout:session.id,p_owner:user.id}))) throw Error("binding");
      if (session.status==="expired") {
        await reconcile(stripe,db,session,live,"expired_"+session.id,"checkout.session.expired",Math.floor(Date.now()/1000));
        continue;
      }
      if (session.status!=="open" || session.payment_status!=="unpaid" || !session.url)
        return respond({error:"Stripe is confirming your payment. Check Payment history before trying again."},409);
      if (new URL(session.url).origin!=="https://checkout.stripe.com") throw Error("url");
      return respond({url:session.url});
    }
    return respond({error:"Checkout expired. Please try again."},409);
  } catch (e) {
    const code=e instanceof Error && ["configuration","price","database","slot","mismatch","binding","url"].includes(e.message)
      ? e.message : "provider";
    console.error("billing checkout unavailable",code);
    return respond({error:"Checkout unavailable. Your listing is saved. Please try again."},503);
  }
});
