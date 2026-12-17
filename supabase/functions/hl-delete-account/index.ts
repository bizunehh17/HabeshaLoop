import { createClient } from "npm:@supabase/supabase-js@2.89.0";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const json=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return json(405,{error:"Use POST."});
 const token=req.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return json(401,{error:"Authentication required."});
 try{
   const body=await req.json().catch(()=>({}));
   if(body.confirmation!=="DELETE MY ACCOUNT")return json(400,{error:"Explicit confirmation required."});
   const url=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
   if(!url||!service)return json(503,{error:"Account management is temporarily unavailable."});
   const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error}=await admin.auth.getUser(token);
   if(error||!data.user)return json(401,{error:"Please sign in again."});
   const uid=data.user.id;
   const bucket=admin.storage.from("habeshaloop-images");
   for(let iteration=0;iteration<100;iteration++){
     const {data:objects,error:listError}=await bucket.list(uid,{limit:100,sortBy:{column:"name",order:"asc"}});
     if(listError)throw Error("Image enumeration failed");
     if(!objects?.length)break;
     if(objects.some(x=>!x.id))throw Error("Unexpected nested storage items");
     const {error:removeError}=await bucket.remove(objects.map(x=>uid+"/"+x.name));
     if(removeError)throw Error("Image removal failed");
     if(iteration===99)throw Error("Image cleanup limit reached");
   }
   const {error:deleteError}=await admin.auth.admin.deleteUser(uid);
   if(deleteError)throw Error("Account deletion failed");
   return json(200,{deleted:true});
 }catch{return json(500,{error:"Account deletion did not complete. Please retry or contact support."});}
});