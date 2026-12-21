import {adminClient,client,reconcile,verifiedEvent} from "../_shared/billing.ts";
const ok=(message:string)=>new Response(message,{status:200});
Deno.serve(async req=>{
  if (req.method!=="POST") return new Response("Method not allowed",{status:405});
  const signature=req.headers.get("stripe-signature")||"";
  const event=signature && await verifiedEvent(await req.text(),signature);
  if (!event) return new Response("Invalid signature",{status:400});
  const {type,livemode:live,id,created}=event;
  const obj=event.data.object as any;
  const stripe=client(live);
  try {
    let sessionId:string;
    if (["checkout.session.completed","checkout.session.async_payment_succeeded",
         "checkout.session.async_payment_failed","checkout.session.expired"].includes(type)) {
      sessionId=obj.id;
    } else if (["charge.refunded","charge.dispute.created","charge.dispute.closed","charge.dispute.updated",
                "refund.created","refund.updated","refund.failed"].includes(type)) {
      let pi=typeof obj.payment_intent==="string"?obj.payment_intent:obj.payment_intent?.id;
      if (!pi && obj.charge) {
        const charge=await stripe.charges.retrieve(typeof obj.charge==="string"?obj.charge:obj.charge.id);
        pi=typeof charge.payment_intent==="string"?charge.payment_intent:charge.payment_intent?.id;
      }
      if (!pi) return ok("Ignored");
      const sessions=await stripe.checkout.sessions.list({payment_intent:pi,limit:2});
      if (sessions.data.length!==1) return ok("Ignored");
      sessionId=sessions.data[0].id;
    } else return ok("Ignored");
    const session=await stripe.checkout.sessions.retrieve(sessionId);
    const result=await reconcile(stripe,adminClient(),session,live,id,type,created);
    console.info("billing event",live?"live":"sandbox",type,id,result);
    return ok("Received");
  } catch (e) {
    const reason=e instanceof Error && ["ledger","order","intent","charge","review","database"].includes(e.message)
      ? e.message : "provider";
    console.error("billing retry",id,type,reason);
    return new Response("Retry later",{status:503});
  }
});
