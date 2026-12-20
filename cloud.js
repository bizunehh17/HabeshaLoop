/* HabeshaLoop cloud client. Only the public Supabase URL and publishable key belong here. */
(async()=>{
 const q=id=>document.getElementById(id), C=window.HL_CONFIG||{}, status=(s)=>{q("cloudStatus").textContent=s;};
 const add=(el,tag,s,cls)=>{const n=document.createElement(tag);n.textContent=s;if(cls)n.className=cls;el.append(n);return n};
 const button=(el,label,fn)=>{const b=add(el,"button",label,"btn ghost");b.type="button";b.onclick=()=>run(fn);return b};
 const run=async fn=>{try{await fn()}catch(e){status(e.message||"Request failed.");alert(e.message||"Request failed. Try again.")}};
 let authMode="signin",authReady=false,authBusy=false,confirmationPending=false;
 function updateAuthMode(mode,{keepNotice=false}={}){
   authMode=mode==="signup"?"signup":"signin";const signup=authMode==="signup";
   q("authTitle").textContent=signup?"Create your HabeshaLoop account":"Sign in to HabeshaLoop";
   q("signinTab").setAttribute("aria-pressed",String(!signup));q("signupTab").setAttribute("aria-pressed",String(signup));
   q("passwordLabel").textContent=signup?"Password (minimum 8 characters)":"Password";
   q("authPassword").autocomplete=signup?"new-password":"current-password";q("authPassword").minLength=signup?8:1;
   q("authPassword").value="";q("confirmPassword").value="";
   q("confirmPasswordRow").hidden=!signup;q("confirmPassword").disabled=!signup;q("confirmPassword").required=signup;q("confirmPassword").minLength=8;
   q("authSubmit").textContent=signup?"Create account":"Sign in";q("resetPassword").hidden=signup;
   q("resendConfirmation").hidden=signup||!confirmationPending;
   q("authSwitchText").textContent=signup?"Already have an account?":"New to HabeshaLoop?";
   q("authSwitchBtn").textContent=signup?"Sign in":"Create an account";
   if(!keepNotice){q("authNotice").hidden=true;q("authNotice").textContent=""}
 }
 function note(message){q("authNotice").textContent=message;q("authNotice").hidden=false;}
 function updateBusy(busy){authBusy=busy;for(const id of ["authSubmit","resetPassword","resendConfirmation"]){q(id).disabled=!authReady||busy;}q("authSubmit").classList.toggle("auth-loading",busy);q("authSubmit").textContent=busy?"Please wait…":authMode==="signup"?"Create account":"Sign in";}
 function openAuth(mode="signin"){if(!window.HLUser)updateAuthMode(mode,{keepNotice:mode==="signin"&&confirmationPending});if(!q("accountDialog").open)q("accountDialog").showModal();}
 window.HLAuthOpen=openAuth;
 q("accountNav").onclick=()=>openAuth("signin");q("signupNav").onclick=()=>openAuth("signup");
 q("signinTab").onclick=()=>{if(!authBusy)updateAuthMode("signin",{keepNotice:confirmationPending})};
 q("signupTab").onclick=()=>{if(!authBusy)updateAuthMode("signup")};
 q("authSwitchBtn").onclick=()=>{if(!authBusy)updateAuthMode(authMode==="signup"?"signin":"signup",{keepNotice:authMode==="signup"&&confirmationPending})};
 updateAuthMode("signin");updateBusy(false);
 if(!C.url||!C.key){status("Cloud setup is not connected. Local browsing remains available.");return;}
 try {
 const {createClient}=await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm");
 const db=createClient(C.url,C.key,{auth:{storageKey:"habeshaloop-auth-v1",flowType:"pkce"}});let user=null, admin=false, activeConversation=null, generation=0;
 const unwrap=({data,error})=>{if(error)throw Error(error.message);return data};
 const root=()=>location.origin+location.pathname;
 const signed=()=>{if(!user){openAuth("signin");throw Error("Please sign in first.")}return user};
 const clear=el=>el.replaceChildren();
 const fmtDate=d=>new Date(d).toLocaleString();
 const profile=async()=>{if(!user)return;const p=unwrap(await db.from("hl_profiles").select("display_name").eq("user_id",user.id).maybeSingle());q("profileName").value=p?.display_name||"";};
 async function imageUrl(path){if(!path)return "";const {data,error}=await db.storage.from("habeshaloop-images").createSignedUrl(path,600);return error?"":data?.signedUrl||"";}
 async function sync(){const seq=++generation;const rows=unwrap(await db.from("hl_listings").select("*,hl_reviews(status,verified)").order("created_at",{ascending:false}).limit(250));
 const promos=unwrap(await db.from("hl_promotions").select("listing_id,expires_at").gt("expires_at",new Date().toISOString()).limit(250));
 const savedRows=user?unwrap(await db.from("hl_saved").select("listing_id").eq("user_id",user.id)):[];if(seq!==generation)return;
 const visible=rows.filter(r=>r.hl_reviews?.status==="approved"||r.owner_id===user?.id).map(async r=>({id:r.id,title:r.title,category:r.category,serviceType:r.service_type||null,city:r.city+", "+r.state,state:r.state,price:r.price,desc:r.description,created:Date.parse(r.created_at),kind:"public",owner:r.owner_id,approved:r.hl_reviews?.status==="approved",verified:!!r.hl_reviews?.verified,premium:promos.some(p=>p.listing_id===r.id),image:await imageUrl(r.image_path)}));const listings=await Promise.all(visible);if(seq!==generation)return;window.HLCloudRows=listings;window.HLCloudSaved=new Set(savedRows.map(x=>x.listing_id));cities();render();}
 async function refreshSession(){const res=await db.auth.getSession();if(res.error)throw res.error;const nextUser=res.data.session?.user||null;if(user?.id!==nextUser?.id){++generation;clearProfileNote();window.HLCloudRows=[];window.HLCloudSaved=new Set();activeConversation=null;q("messages").replaceChildren();q("threads").replaceChildren();q("messageForm").hidden=true;cities();render();}user=nextUser;admin=false;window.HLUser=user; q("authGuest").hidden=!!user;q("authForm").hidden=!!user;q("signupNav").hidden=!!user;q("googleSignIn").hidden=!!user;q("googleSignIn").disabled=!C.googleEnabled;q("googleSignIn").textContent=C.googleEnabled?"Continue with Google":"Google login (setup pending)";q("accountPanel").hidden=!user;q("inboxNav").hidden=!user;q("accountNav").textContent=user?"My account":"Sign in";q("accountEmail").textContent=user?.email||"";if(user){q("authTitle").textContent="My HabeshaLoop account";confirmationPending=false;}else if(q("authTitle").textContent==="My HabeshaLoop account"){updateAuthMode("signin");}q("cloudStatus").textContent=user?"Signed in.": "Browse public ads or sign in to post.";if(user){admin=!!unwrap(await db.from("hl_admins").select("user_id").eq("user_id",user.id).maybeSingle());await profile()}q("adminNav").hidden=!admin;await sync()}
 authReady=true;updateBusy(false);
 q("authForm").onsubmit=async e=>{e.preventDefault();if(authBusy||!authReady)return;const email=q("authEmail").value.trim(),password=q("authPassword").value,signup=authMode==="signup";if(signup&&(password.length<8||password!==q("confirmPassword").value)){note("Passwords must match and contain at least eight characters.");return}updateBusy(true);try{
   if(signup){const r=unwrap(await db.auth.signUp({email,password,options:{emailRedirectTo:root()}}));q("authPassword").value="";q("confirmPassword").value="";
     if(r.session){await refreshSession();status("Account created. You are signed in.");}else{confirmationPending=true;updateAuthMode("signin");note("Check your email for a confirmation link. After confirming your email, return here and sign in. If you already have an account, sign in normally.");q("resendConfirmation").hidden=false;status("Account confirmation is required.");}
   }else{unwrap(await db.auth.signInWithPassword({email,password}));q("authPassword").value="";confirmationPending=false;q("authNotice").hidden=true;await refreshSession();status("Signed in successfully.");}
 }catch(e){note(e.message||"Unable to complete your request. Please try again.")}finally{updateBusy(false)}};
 q("resendConfirmation").onclick=async()=>{if(authBusy||!authReady)return;const email=q("authEmail").value.trim();if(!email){note("Enter the email address you used to sign up.");return}updateBusy(true);try{unwrap(await db.auth.resend({type:"signup",email,options:{emailRedirectTo:root()}}));note("If confirmation is still required, a new email will be sent. Check your spam folder too.");}catch(e){note(e.message||"Could not resend confirmation.");}finally{updateBusy(false)}};
 q("googleSignIn").onclick=()=>run(async()=>{if(!C.googleEnabled)throw Error("Google OAuth is not configured.");unwrap(await db.auth.signInWithOAuth({provider:"google",options:{redirectTo:root()}}))});
 q("logout").onclick=()=>run(async()=>{unwrap(await db.auth.signOut());confirmationPending=false;updateAuthMode("signin");await refreshSession();status("Signed out. You can sign in or create an account.")});
 if(q("deleteAccount"))q("deleteAccount").onclick=()=>run(async()=>{signed();if(prompt("To permanently delete your account, listings, messages and saved cloud data, type DELETE MY ACCOUNT")!=="DELETE MY ACCOUNT")return;q("deleteAccount").disabled=true;try{const result=await db.functions.invoke("hl-delete-account",{body:{confirmation:"DELETE MY ACCOUNT"}});if(result.error||result.data?.deleted!==true)throw Error("Account deletion did not complete. Please try again.");await db.auth.signOut({scope:"local"});window.HLCloudRows=[];window.HLCloudSaved=new Set();activeConversation=null;await refreshSession();status("Your account was deleted.");}finally{q("deleteAccount").disabled=false;}});
 const profileButton=q("profileForm").querySelector("button");
 const profileNote=add(q("profileForm"),"p","","muted");
 profileNote.setAttribute("role","status");
 const clearProfileNote=()=>{profileNote.textContent="";profileButton.textContent="Save profile"};
 q("profileName").addEventListener("input",clearProfileNote);
 window.addEventListener("hl-user-change",clearProfileNote);
 q("profileForm").onsubmit=async e=>{
   e.preventDefault();
   const name=q("profileName").value.trim(),id=user?.id;
   if(!id||profileButton.disabled)return;
   if(!name){profileNote.textContent="Enter a display name.";return}
   let dismissed=false;
   const markDismissed=()=>{dismissed=true};
   q("accountDialog").addEventListener("close",markDismissed,{once:true});
   profileButton.disabled=true;
   q("profileName").readOnly=true;
   profileButton.textContent="Saving…";
   profileNote.textContent="";
   try{
     const existing=unwrap(await db.from("hl_profiles").select("user_id").eq("user_id",id).maybeSingle());
     if(user?.id!==id)return;
     const table=db.from("hl_profiles");
     const change=existing?table.update({display_name:name}).eq("user_id",id):table.insert({user_id:id,display_name:name});
     const saved=unwrap(await change.select("display_name").single());
     if(user?.id!==id)return;
     if(saved?.display_name!==name)throw Error();
     q("profileName").value=name;
     clearProfileNote();
     if(!dismissed&&q("accountDialog").open)q("accountDialog").close();
   }catch{
     if(user?.id===id){profileButton.textContent="Try again";profileNote.textContent="Could not confirm your changes. Please try again."}
   }finally{
     q("accountDialog").removeEventListener("close",markDismissed);
     profileButton.disabled=false;
     q("profileName").readOnly=false;
   }
 };
 q("resetPassword").onclick=()=>run(async()=>{const email=q("authEmail").value.trim();if(!email)throw Error("Enter your email address.");unwrap(await db.auth.resetPasswordForEmail(email,{redirectTo:root()}));status("If the address is registered, a recovery email will be sent.")});
 q("recoveryForm").onsubmit=e=>{e.preventDefault();run(async()=>{unwrap(await db.auth.updateUser({password:q("newPassword").value}));q("newPassword").value="";q("recoveryForm").hidden=true;await refreshSession();status("Password updated.")})};
 window.HLCloud={
 openAuth,
 get user(){return user},
 async publish(data,file){signed();let path=null;if(file){if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5242880)throw Error("Choose a JPEG, PNG or WebP up to 5 MB.");path=user.id+"/"+crypto.randomUUID()+"."+({ "image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[file.type]);unwrap(await db.storage.from("habeshaloop-images").upload(path,file,{upsert:false,contentType:file.type}));}const result=await db.from("hl_listings").insert({title:data.title,category:data.category,service_type:data.serviceType||null,state:data.state,city:data.city.replace(/,\s*[A-Z]{2}\s*$/,""),price:data.price,description:data.desc,image_path:path});if(result.error){if(path)await db.storage.from("habeshaloop-images").remove([path]);throw Error(result.error.message)}await sync();status("Listing submitted for moderation.");},
 async save(id){signed();if(window.HLCloudSaved.has(id))unwrap(await db.from("hl_saved").delete().eq("user_id",user.id).eq("listing_id",id));else unwrap(await db.from("hl_saved").insert({listing_id:id}));await sync()},
 async remove(x){signed();if(x.owner!==user.id)throw Error("You do not own this listing.");if(!confirm("Remove this public listing?"))return;const row=unwrap(await db.from("hl_listings").select("image_path").eq("id",x.id).single());unwrap(await db.from("hl_listings").delete().eq("id",x.id));if(row.image_path)await db.storage.from("habeshaloop-images").remove([row.image_path]);q("detailDialog").close();await sync()},
 async showActions(x){const el=q("cloudActions");clear(el);if(x.kind!=="public")return;if(!user){button(el,"Sign in to contact",async()=>{q("detailDialog").close();q("accountDialog").showModal()});return}if(x.owner===user.id){button(el,"Remove listing",()=>window.HLCloud.remove(x));button(el,"Request business verification",async()=>{const url=prompt("Enter your public business website (HTTPS). Do not share private documents.");if(!url)return;const u=new URL(url);if(u.protocol!=="https:")throw Error("Enter an HTTPS website.");unwrap(await db.from("hl_verification_requests").insert({listing_id:x.id,evidence_url:u.href}));alert("Verification request submitted.")});if(x.approved)button(el,"Promote listing (test checkout)",async()=>{if(!C.paymentsEnabled)throw Error("Test checkout is not configured yet.");const {data,error}=await db.functions.invoke("hl-checkout",{body:{listing_id:x.id}});if(error)throw Error(error.message);const u=new URL(data.url);if(u.hostname!=="checkout.stripe.com")throw Error("Invalid checkout destination.");location.assign(u.href)})}else if(x.approved){button(el,"Message advertiser",async()=>{let c=unwrap(await db.from("hl_conversations").select("id").eq("listing_id",x.id).eq("buyer_id",user.id).maybeSingle());if(!c){const res=await db.from("hl_conversations").insert({listing_id:x.id,seller_id:x.owner}).select("id").single();if(res.error&&res.error.code==="23505")c=unwrap(await db.from("hl_conversations").select("id").eq("listing_id",x.id).eq("buyer_id",user.id).single());else c=unwrap(res)}q("detailDialog").close();q("inboxDialog").showModal();await inbox();await conversation(c.id)});button(el,"Report listing",async()=>{const reason=prompt("Why are you reporting this listing?");if(!reason?.trim())return;unwrap(await db.from("hl_reports").insert({listing_id:x.id,reason:reason.trim().slice(0,500)}));alert("Report submitted.")})}}
 };
 async function inbox(){signed();const el=q("threads");clear(el);const rows=unwrap(await db.from("hl_conversations").select("id,listing_id,created_at,hl_listings(title)").order("created_at",{ascending:false}).limit(100));if(!rows.length)add(el,"p","No conversations yet.");rows.forEach(r=>button(el,r.hl_listings?.title||"Listing conversation",()=>conversation(r.id)))}
 async function conversation(id){signed();activeConversation=id;const el=q("messages");clear(el);const rows=unwrap(await db.from("hl_messages").select("*").eq("conversation_id",id).order("created_at",{ascending:true}).limit(200));rows.forEach(r=>add(el,"p",(r.sender_id===user.id?"You: ":"Advertiser / buyer: ")+r.body+" • "+fmtDate(r.created_at),"message"));q("messageForm").hidden=false}
 q("inboxNav").onclick=()=>run(async()=>{q("inboxDialog").showModal();q("messages").replaceChildren();q("messageForm").hidden=true;await inbox()});
 q("refreshInbox").onclick=()=>run(async()=>{await inbox();if(activeConversation)await conversation(activeConversation)});
 q("messageForm").onsubmit=e=>{e.preventDefault();run(async()=>{signed();const body=q("messageText").value.trim();if(!body||!activeConversation)return;unwrap(await db.from("hl_messages").insert({conversation_id:activeConversation,body}));q("messageText").value="";await conversation(activeConversation)})};
 async function moderation(){if(!admin)throw Error("Administrator access required.");const el=q("moderationList");clear(el);const rows=unwrap(await db.from("hl_listings").select("*,hl_reviews(status,verified)").order("created_at",{ascending:false}).limit(200));const requests=unwrap(await db.from("hl_verification_requests").select("*").limit(200));const reports=unwrap(await db.from("hl_reports").select("*").limit(200));for(const r of rows){const box=add(el,"section","","modrow");add(box,"h3",r.title+" • "+(r.hl_reviews?.status||"pending"));add(box,"p",r.category+(r.service_type?" • "+r.service_type:"")+" — "+r.city+", "+r.state);add(box,"p",r.description);if(r.image_path){const image=document.createElement("img");image.src=await imageUrl(r.image_path);image.alt="Submitted listing photograph";image.style.maxWidth="160px";box.append(image)}const req=requests.filter(x=>x.listing_id===r.id);for(const v of req)add(box,"p","Verification evidence: "+v.evidence_url);for(const p of reports.filter(x=>x.listing_id===r.id))add(box,"p","Report: "+p.reason);const review=async(status,verified)=>{const prior=unwrap(await db.from("hl_reviews").select("listing_id").eq("listing_id",r.id).maybeSingle());unwrap(prior?await db.from("hl_reviews").update({status,verified,reviewed_at:new Date().toISOString()}).eq("listing_id",r.id):await db.from("hl_reviews").insert({listing_id:r.id,status,verified}));await moderation();await sync()};button(box,"Approve",()=>review("approved",false));button(box,"Reject / unpublish",()=>review("rejected",false));if(req.length)button(box,"Approve and verify (after manual review)",()=>review("approved",true));}}
 q("adminNav").onclick=()=>run(async()=>{q("adminDialog").showModal();await moderation()});
 db.auth.onAuthStateChange((event)=>{setTimeout(()=>run(async()=>{await refreshSession();if(event==="PASSWORD_RECOVERY"){q("recoveryForm").hidden=false;q("accountDialog").showModal()}}),0)});
 await refreshSession();setInterval(()=>{if(!document.hidden)sync().catch(()=>{});},480000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)sync().catch(()=>{});});q("postMode").hidden=false; q("publishMode").hidden=false; q("postNotice").textContent="Publish a moderated public advertisement when signed in, or keep a local draft. Do not share private information.";
 }catch(e){authReady=false;updateBusy(false);status("Cloud service unavailable: "+(e.message||"please retry"));console.error("HabeshaLoop cloud initialization failed")}
})();
