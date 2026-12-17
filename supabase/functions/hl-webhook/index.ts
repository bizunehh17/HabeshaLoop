import Stripe from "npm:stripe@23.2.0";
import {createClient} from "npm:@supabase/supabase-js@2.89.0";
Deno.serve(async req=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const key=Deno.env.get("HL_STRIPE_TEST_KEY")||"",secret=Deno.env.get("HL_STRIPE_WEBHOOK_SECRET")||"",price=Deno.env.get("HL_STRIPE_TEST_PRICE")||"";
 if(!/^rk_test_|^sk_test_/.test(key)||!secret||!price)return new Response("Sandbox webhook disabled",{status:503});
 const stripe=new Stripe(key,{apiVersion:"2026-11-18.endive"});
 let event:Stripe.Event;
 try{event=await stripe.webhooks.constructEventAsync(await req.text(),req.headers.get("stripe-signature")||"",secret,undefined,Stripe.createSubtleCryptoProvider())}catch{return new Response("Invalid signature",{status:400})}
 if(event.livemode)return new Response("Live events disabled",{status:400});
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 try{
 if(event.type==="checkout.session.completed"||event.type==="checkout.session.async_payment_succeeded"){
 const s=event.data.object as Stripe.Checkout.Session;
 if(s.mode!=="payment"||s.payment_status!=="paid"||s.metadata?.app!=="habeshaloop-test-v1")return new Response("Ignored");
 const line=await stripe.checkout.sessions.listLineItems(s.id,{limit:5});
 if(line.data.length!==1||line.data[0].price?.id!==price||line.data[0].quantity!==1)return new Response("Unexpected product",{status:400});
 const {listing_id,user_id}=s.metadata;
 const {data:l,error:le}=await db.from("hl_listings").select("id,owner_id,hl_reviews!inner(status)").eq("id",listing_id).eq("owner_id",user_id).eq("hl_reviews.status","approved").maybeSingle();
 if(le)return new Response("Database unavailable",{status:500});
 if(!l)return new Response("Listing unavailable; manual review required",{status:409});
 const expires=new Date(event.created*1000+7*24*60*60*1000).toISOString();
 const {error}=await db.from("hl_promotions").insert({checkout_id:s.id,listing_id,owner_id:user_id,expires_at:expires});
 if(error&&error.code!=="23505")throw error;
 }
 // Failed asynchronous payments do not create entitlements. A refund/dispute
 // workflow and automatic revocations must be added before live activation.
 return new Response("Received");
 }catch{return new Response("Retry later",{status:500})}
});
