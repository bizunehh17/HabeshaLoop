import Stripe from "npm:stripe@23.2.0";
import {createClient} from "npm:@supabase/supabase-js@2.89.0";
export const env = (name: string) => (Deno.env.get(name) || "").trim();
export const adminClient = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"),
  {auth:{persistSession:false, autoRefreshToken:false}});
export const catalogue = {
  standard:{amount:500,days:30,test:"price_1UovC1D0AvFuJsuTY83BwY3D",live:"price_1UovELDAnQdHEDjIO9qckCZ2"},
  featured:{amount:499,days:7,test:"price_1Uop4cD0AvFuJsuTtvU4YAVc",live:"price_1UoqxxDAnQdHEDjIxUzImBWG"},
  premium:{amount:999,days:30,test:"price_1Uop4dD0AvFuJsuTCB1YelHN",live:"price_1UoqxzDAnQdHEDjIgCRFMJwk"},
} as const;
export type Package = keyof typeof catalogue;
export const appId = (live:boolean) => live ? "habeshaloop-live-v2" : "habeshaloop-test-v2";
export const signingSecret = (live:boolean) => env(live?"HL_STRIPE_LIVE_WEBHOOK_SECRET":"HL_STRIPE_WEBHOOK_SECRET");
export function client(live:boolean) {
  const key = env(live?"HL_STRIPE_LIVE_KEY":"HL_STRIPE_TEST_KEY");
  if (!(live?/^(sk|rk)_live_/:/^(sk|rk)_test_/).test(key)) throw Error("configuration");
  return new Stripe(key,{apiVersion:"2026-11-18.endive",maxNetworkRetries:2,timeout:10000});
}
export async function verifiedEvent(raw:string, signature:string) {
  for (const live of [false,true]) {
    try {
      const secret = signingSecret(live);
      if (!secret.startsWith("whsec_")) continue;
      const event = await client(live).webhooks.constructEventAsync(raw,signature,secret,300,
        Stripe.createSubtleCryptoProvider());
      if (event.livemode===live && Math.abs(Date.now()/1000 - Number(signature.match(/(?:^|,)t=(\d+)/)?.[1]))<=300)
        return event;
    } catch { /* Try the other isolated destination. Never log payloads or secrets. */ }
  }
}
export async function verifyPrice(stripe:Stripe, pkg:Package, live:boolean) {
  const spec = catalogue[pkg], id = live?spec.live:spec.test;
  const price = await stripe.prices.retrieve(id);
  if (price.id!==id || price.livemode!==live || !price.active || price.type!=="one_time" ||
      price.currency!=="usd" || price.unit_amount!==spec.amount) throw Error("price");
  return id;
}
export function checked<T>(r:{data:T,error:unknown}):T {
  if (r.error) throw Error("database");
  return r.data;
}
export function assertOrder(session:any,lines:any,row:any,pkg:Package,live:boolean) {
  const expected=catalogue[pkg], price=live?expected.live:expected.test;
  if (session.id!==row.checkout_id || session.livemode!==live || row.livemode!==live ||
      session.mode!=="payment" || session.currency!=="usd" || session.amount_total!==expected.amount ||
      row.amount_cents!==expected.amount || lines.has_more || lines.data.length!==1 ||
      lines.data[0].quantity!==1 || lines.data[0].price?.id!==price ||
      session.metadata?.app!==appId(live) || session.metadata.package!==pkg ||
      session.metadata.listing_id!==row.listing_id || session.metadata.user_id!==row.owner_id)
    throw Error("order");
}
export async function inspectPayment(stripe:Stripe,s:Stripe.Checkout.Session,row:any,type:string) {
  const pi=typeof s.payment_intent==="string"?s.payment_intent:s.payment_intent?.id;
  if (row.payment_intent_id && row.payment_intent_id!==pi) throw Error("intent");
  let status=row.status, paid=row.paid_at, expires=row.expires_at;
  if (s.status==="expired" && !paid) status="expired";
  if (type==="checkout.session.async_payment_failed" && !paid) status="failed";
  if (s.payment_status==="paid" && !pi) throw Error("intent");
  if (pi) {
    const p=await stripe.paymentIntents.retrieve(pi,{expand:["latest_charge"]});
    if (p.id!==pi || p.livemode!==s.livemode || p.currency!=="usd" || p.amount!==row.amount_cents)
      throw Error("intent");
    if (s.payment_status==="paid") {
      const ch=typeof p.latest_charge==="object"?p.latest_charge:null;
      if (s.status!=="complete" || p.status!=="succeeded" || p.amount_received!==row.amount_cents ||
          !ch || !ch.paid || !ch.captured || ch.livemode!==s.livemode || ch.currency!=="usd" ||
          ch.amount!==row.amount_cents || ch.payment_intent!==pi) throw Error("charge");
      paid=paid||new Date(ch.created*1000).toISOString();
      status="paid";
      const disputes=await stripe.disputes.list({charge:ch.id,limit:100});
      if (disputes.has_more) throw Error("review");
      if (disputes.data.some(d=>d.status==="lost")) status="dispute_lost";
      else if (disputes.data.some(d=>!["won","warning_closed"].includes(d.status))) status="disputed";
      if (ch.amount_refunded>0) status=ch.amount_refunded>=row.amount_cents?"refunded":"partial_refund_review";
      if (row.package) expires=new Date(Date.parse(paid)+catalogue[row.package as Package].days*86400000).toISOString();
    }
  }
  return {status,paid,expires,pi:pi||null};
}
export async function reconcile(stripe:Stripe,db:ReturnType<typeof adminClient>,s:Stripe.Checkout.Session,
  live:boolean,eventId:string,type:string,created:number,retries=3):Promise<string> {
  if (s.metadata?.app!==appId(live) || s.livemode!==live) return "unrelated";
  const pkg=s.metadata.package as Package;
  if (!Object.hasOwn(catalogue,pkg)) return "unrelated";
  const standard=pkg==="standard";
  const table=standard?"hl_listing_payments":"hl_payment_ledger";
  const events=standard?"hl_listing_payment_events":"hl_payment_events";
  if (checked(await db.from(events).select("event_id").eq("event_id",eventId).maybeSingle())) return "duplicate";
  const row=checked(await db.from(table).select("*").eq("checkout_id",s.id).eq("livemode",live).maybeSingle());
  if (!row || (!standard && row.package!==pkg)) throw Error("ledger");
  const lines=await stripe.checkout.sessions.listLineItems(s.id,{limit:2});
  assertOrder(s,lines,row,pkg,live);
  const payment=await inspectPayment(stripe,s,row,type);
  const args={p_event:eventId,p_checkout:s.id,p_live:live,p_expected:row.updated_at,p_status:payment.status,
    p_paid:payment.paid,p_intent:payment.pi};
  const result=standard ? await db.rpc("hl_apply_listing_event",args) :
    await db.rpc("hl_apply_payment_event",{...args,p_type:type,p_created:new Date(created*1000).toISOString(),
      p_expires:payment.expires});
  if (result.error?.message?.startsWith("Concurrent") && retries>0) {
    // A related Stripe event committed during verification. Re-read both sources.
    const fresh=await stripe.checkout.sessions.retrieve(s.id);
    return reconcile(stripe,db,fresh,live,eventId,type,created,retries-1);
  }
  return checked(result);
}
