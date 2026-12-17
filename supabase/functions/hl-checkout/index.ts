import Stripe from "npm:stripe@23.2.0";
import {createClient} from "npm:@supabase/supabase-js@2.89.0";
const allowed=Deno.env.get("HL_SITE_URL")||"";
const cors=(origin:string)=>({"Access-Control-Allow-Origin":origin===new URL(allowed).origin?origin:"null","Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"});
Deno.serve(async req=>{
 if(!allowed) return new Response("Test checkout is not configured",{status:503});
 const origin=req.headers.get("origin")||"", headers=cors(origin);
 const respond=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(origin!==new URL(allowed).origin)return respond({error:"Origin not permitted"},403);
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return respond({error:"Method not allowed"},405);
 try{
 const key=Deno.env.get("HL_STRIPE_TEST_KEY")||"",price=Deno.env.get("HL_STRIPE_TEST_PRICE")||"";
 if(!/^r[k]_test_|^sk_test_/.test(key)||!price.startsWith("price_"))return respond({error:"Sandbox checkout is disabled"},503);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,authorization=req.headers.get("authorization")||"";
 const jwt=authorization.replace(/^Bearer\s+/i,"");if(!jwt)return respond({error:"Sign in required"},401);
 const db=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
 const {data:{user},error}=await db.auth.getUser(jwt);if(error||!user)return respond({error:"Sign in required"},401);
 const {listing_id}=await req.json();
 if(typeof listing_id!=="string"||!/^[0-9a-f-]{36}$/i.test(listing_id))return respond({error:"Invalid listing"},400);
 const {data:listing,error:le}=await db.from("hl_listings").select("id,owner_id,hl_reviews!inner(status)").eq("id",listing_id).eq("owner_id",user.id).eq("hl_reviews.status","approved").maybeSingle();
 if(le||!listing)return respond({error:"Only the owner of an approved listing can promote it"},403);
 const stripe=new Stripe(key,{apiVersion:"2026-11-18.endive"});
 const session=await stripe.checkout.sessions.create({mode:"payment",line_items:[{price,quantity:1}],success_url:allowed+"?promotion=payment_received",cancel_url:allowed+"?promotion=cancelled",metadata:{app:"habeshaloop-test-v1",listing_id,user_id:user.id},integration_identifier:"habeshaloop-promotions-lokqzvaf"});
 if(!session.url||session.livemode)return respond({error:"Sandbox session unavailable"},502);
 return respond({url:session.url});
 }catch{return respond({error:"Checkout unavailable; try again later"},500)}
});
