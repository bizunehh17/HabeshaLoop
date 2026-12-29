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
 function openAuth(mode="signin"){if(window.HLUser)q("authTitle").textContent="My HabeshaLoop account";else updateAuthMode(mode,{keepNotice:mode==="signin"&&confirmationPending});if(!q("accountDialog").open)q("accountDialog").showModal();}
 window.HLAuthOpen=openAuth;
 q("accountNav").onclick=()=>openAuth("signin");q("signupNav").onclick=()=>openAuth("signup");
 q("signinTab").onclick=()=>{if(!authBusy)updateAuthMode("signin",{keepNotice:confirmationPending})};
 q("signupTab").onclick=()=>{if(!authBusy)updateAuthMode("signup")};
 q("authSwitchBtn").onclick=()=>{if(!authBusy)updateAuthMode(authMode==="signup"?"signin":"signup",{keepNotice:authMode==="signup"&&confirmationPending})};
 updateAuthMode("signin");updateBusy(false);
 if(!C.url||!C.key){status("Cloud setup is not connected. Local browsing remains available.");return;}
 try {
 let googleReady=false;
 fetch(C.url+"/auth/v1/settings",{headers:{apikey:C.key},signal:AbortSignal.timeout(8000)})
 .then(r=>r.ok?r.json():null).then(settings=>{
 googleReady=settings?.external?.google===true;
 if(googleReady){q("googleSignIn").textContent="Continue with Google";q("googleSignIn").disabled=false;q("googleSignIn").hidden=!!window.HLUser;}
 }).catch(()=>{});
 const {createClient}=await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm");
 const db=createClient(C.url,C.key,{auth:{storageKey:"habeshaloop-auth-v1",flowType:"pkce"}});let user=null, admin=false, activeConversation=null, generation=0;
 const unwrap=({data,error})=>{if(error)throw Error(error.message);return data};
 const root=()=>location.origin+location.pathname;
 const signed=()=>{if(!user){openAuth("signin");throw Error("Please sign in first.")}return user};
 const clear=el=>el.replaceChildren();
 const fmtDate=d=>new Date(d).toLocaleString();
 const profile=async()=>{if(!user)return;const p=unwrap(await db.from("hl_profiles").select("display_name").eq("user_id",user.id).maybeSingle());q("profileName").value=p?.display_name||"";};
 async function imageUrl(path){if(!path)return "";const {data,error}=await db.storage.from("habeshaloop-images").createSignedUrl(path,600);return error?"":data?.signedUrl||"";}
 const hasTerm=r=>r.legacy_listing===true||(Date.parse(r.visible_from)<=Date.now()&&Date.parse(r.visible_until)>Date.now());
 const eventClosed=r=>r.event_cancelled_at||(r.event_info&&Date.parse(r.event_info.ends)<=Date.now());
 const reviewStatus=r=>r.event_revision&&r.event_revision!==r.hl_reviews?.event_revision?"pending":r.hl_reviews?.status;
 const visibleAd=r=>!eventClosed(r)&&!r.sandbox_only&&reviewStatus(r)==="approved"&&hasTerm(r);
 async function cloudRow(r,promos){
   const promoted=pkg=>promos.find(p=>p.listing_id===r.id&&p.package===pkg&&Date.parse(p.expires_at)>Date.now());
   return {id:r.id,title:r.title,category:r.category,serviceType:r.service_type||null,city:r.city+", "+r.state,state:r.state,
     price:r.price,desc:r.description,created:Date.parse(r.visible_from||r.created_at),kind:"public",owner:r.owner_id,
     approved:visibleAd(r),verified:!!r.hl_reviews?.verified,premium:!!promoted("premium"),featured:!!promoted("featured"),
     event:r.event_info,cancelled:!!r.event_cancelled_at,image:await imageUrl(r.image_path),
     until:r.event_info&&(!r.visible_until||Date.parse(r.event_info.ends)<Date.parse(r.visible_until))?r.event_info.ends:r.visible_until};
 }
 let expiryTimer,publicReady=false;
 // A shared ad may live outside the first results page. Enforce the same
 // approval, live date, and sandbox checks even for a signed-in owner.
 const sharedTarget=async (items,promos,seq)=>{
   const id=discovery.pending;
   if(!id)return;
   let item=items.find(x=>x.id===id);
   if(!item){
     const r=unwrap(await db.from("hl_listings").select("*,hl_reviews(status,verified,event_revision)").eq("id",id).maybeSingle());
     if(r?.id===id&&visibleAd(r))item=await cloudRow(r,promos);
   }
   if(seq===generation&&discovery.pending===id)discovery.finishListing(item);
 };
 window.addEventListener("hl-discovery-ready",()=>{
   if(discovery.pending&&publicReady)sharedTarget(window.HLCloudRows,[],generation).catch(()=>{});
 },{once:true});
 async function sync(){
   const seq=++generation;
   const rows=unwrap(await db.from("hl_listings").select("*,hl_reviews(status,verified,event_revision)").order("created_at",{ascending:false}).limit(250));
   if(!q("eventsPage").hidden){
     const events=unwrap(await db.from("hl_listings").select("*,hl_reviews(status,verified,event_revision)").eq("category","Events")
       .gt("event_ends_at",new Date().toISOString()).order("event_ends_at").limit(1000));
     const existing=new Set(rows.map(r=>r.id));
     for(const event of events)if(!existing.has(event.id))rows.push(event);
   }
   const promos=unwrap(await db.from("hl_promotions").select("listing_id,expires_at,package").gt("expires_at",new Date().toISOString()).limit(250));
   const savedRows=user?unwrap(await db.from("hl_saved").select("listing_id").eq("user_id",user.id)):[];
   if(seq!==generation)return;
   const listings=await Promise.all(rows.filter(visibleAd).map(r=>cloudRow(r,promos)));
   if(seq!==generation)return;
   window.HLCloudRows=listings;window.HLCloudSaved=new Set(savedRows.map(x=>x.listing_id));cities();render();
   publicReady=true;hlEvents.ready();
   if(discovery.pending)sharedTarget(listings,promos,seq).catch(()=>{});
   clearTimeout(expiryTimer);
   const next=Math.min(...listings.map(x=>Date.parse(x.until)).concat(promos.map(p=>Date.parse(p.expires_at))).filter(Number.isFinite));
   if(Number.isFinite(next))expiryTimer=setTimeout(()=>{
     window.HLCloudRows=window.HLCloudRows.filter(x=>!x.until||Date.parse(x.until)>Date.now());
     for(const x of window.HLCloudRows)for(const p of promos)if(p.listing_id===x.id&&Date.parse(p.expires_at)<=Date.now())x[p.package]=false;
     discovery.expire(listings.filter(x=>x.until&&Date.parse(x.until)<=Date.now()).map(x=>x.id));
     if(listings.some(x=>x.id===activeId&&x.until&&Date.parse(x.until)<=Date.now()))q("detailDialog").close();
     cities();render();sync().catch(()=>{});
   },Math.min(2147483000,Math.max(20,next-Date.now()+25)));
 }
 async function refreshSession(){const res=await db.auth.getSession();if(res.error)throw res.error;const nextUser=res.data.session?.user||null;if(user?.id!==nextUser?.id){++generation;window.dispatchEvent(new Event("hl-user-change"));window.HLCloudRows=[];window.HLCloudSaved=new Set();activeConversation=null;q("messages").replaceChildren();q("threads").replaceChildren();q("messageForm").hidden=true;cities();render();}if(user?.id!==nextUser?.id)admin=false;user=nextUser;window.HLUser=user; q("authGuest").hidden=!!user;q("authForm").hidden=!!user;q("signupNav").hidden=!!user;q("googleSignIn").hidden=!!user||!googleReady;q("googleSignIn").disabled=!googleReady;q("googleSignIn").textContent=googleReady?"Continue with Google":"Google login (setup pending)";q("accountPanel").hidden=!user;q("inboxNav").hidden=!user;q("accountNav").textContent=user?"My account":"Sign in";q("accountEmail").textContent=user?.email||"";if(user){q("authTitle").textContent="My HabeshaLoop account";confirmationPending=false;}else if(q("authTitle").textContent==="My HabeshaLoop account"){updateAuthMode("signin");}q("cloudStatus").textContent=user?"Signed in.": "Browse public ads or sign in to post.";if(user){admin=!!unwrap(await db.from("hl_admins").select("user_id").eq("user_id",user.id).maybeSingle());await profile()}q("adminNav").hidden=!admin;if(!admin&&q("adminDialog").open){q("adminDialog").close();resetModeration()}await sync();
 if(user&&pendingListing){
   const listing=window.HLCloudRows.find(x=>x.id===pendingListing);
   pendingListing=null;
   if(listing?.approved&&listing.owner!==user.id){q("accountDialog").close();await window.HLCloud.startChat(listing)}
 }
}
 authReady=true;updateBusy(false);
 q("authForm").onsubmit=async e=>{e.preventDefault();if(authBusy||!authReady)return;const email=q("authEmail").value.trim(),password=q("authPassword").value,signup=authMode==="signup";if(signup&&(password.length<8||password!==q("confirmPassword").value)){note("Passwords must match and contain at least eight characters.");return}updateBusy(true);try{
   if(signup){const r=unwrap(await db.auth.signUp({email,password,options:{emailRedirectTo:root()}}));q("authPassword").value="";q("confirmPassword").value="";
     if(r.session){await refreshSession();status("Account created. You are signed in.");}else{confirmationPending=true;updateAuthMode("signin");note("Check your email for a confirmation link. After confirming your email, return here and sign in. If you already have an account, sign in normally.");q("resendConfirmation").hidden=false;status("Account confirmation is required.");}
   }else{unwrap(await db.auth.signInWithPassword({email,password}));q("authPassword").value="";confirmationPending=false;q("authNotice").hidden=true;await refreshSession();status("Signed in successfully.");}
 }catch(e){note(e.message||"Unable to complete your request. Please try again.")}finally{updateBusy(false)}};
 q("resendConfirmation").onclick=async()=>{if(authBusy||!authReady)return;const email=q("authEmail").value.trim();if(!email){note("Enter the email address you used to sign up.");return}updateBusy(true);try{unwrap(await db.auth.resend({type:"signup",email,options:{emailRedirectTo:root()}}));note("If confirmation is still required, a new email will be sent. Check your spam folder too.");}catch(e){note(e.message||"Could not resend confirmation.");}finally{updateBusy(false)}};
 q("googleSignIn").onclick=()=>run(async()=>{if(!googleReady)throw Error("Google OAuth is not configured.");unwrap(await db.auth.signInWithOAuth({provider:"google",options:{redirectTo:root()}}))});
 q("logout").onclick=()=>run(async()=>{unwrap(await db.auth.signOut());confirmationPending=false;updateAuthMode("signin");await refreshSession();status("Signed out. You can sign in or create an account.")});
 if(q("deleteAccount"))q("deleteAccount").onclick=()=>run(async()=>{signed();if(prompt("To permanently delete your account, listings, messages and saved cloud data, type DELETE MY ACCOUNT")!=="DELETE MY ACCOUNT")return;q("deleteAccount").disabled=true;try{const result=await db.functions.invoke("hl-delete-account",{body:{confirmation:"DELETE MY ACCOUNT"}});if(result.error||result.data?.deleted!==true)throw Error("Account deletion did not complete. Please try again.");await db.auth.signOut({scope:"local"});window.HLCloudRows=[];window.HLCloudSaved=new Set();activeConversation=null;await refreshSession();status("Your account was deleted.");}finally{q("deleteAccount").disabled=false;}});
 const management=add(q("accountPanel"),"section");
 management.id="hlBilling";
 q("profileForm").before(management);
 add(management,"h3","Listings and payments");
 const tabs=add(management,"div","","billing-tabs");
 const managementBody=add(management,"div");
 managementBody.setAttribute("aria-live","polite");
 let managementSeq=0,checkoutBusy=false;
 function resetBilling(){stopOwnerUpdates();managementSeq++;clear(managementBody);for(const b of tabs.children)b.setAttribute("aria-pressed","false")}
 window.addEventListener("hl-user-change",resetBilling);
 q("accountDialog").addEventListener("close",resetBilling);
 const rates={
   standard:"Standard · $5 for 30 days",
   featured:"Featured · $4.99 for 7 days",
   premium:"Premium · $9.99 for 30 days"
 };
 const paidLabels={pending:"Checkout pending",failed:"Payment failed",expired:"Checkout expired",refunded:"Refunded",
   disputed:"Dispute under review",partial_refund_review:"Partial refund under review",dispute_lost:"Payment reversed"};
 const inReview=p=>p?.status==="disputed"||p?.status==="partial_refund_review";
 const current=p=>p?.status==="paid"&&Date.parse(p.expires_at)>Date.now();
 const historyLabel=p=>p.status==="paid"?(p.expires_at?(current(p)?"Paid":"Paid · term ended"):"Paid · waiting for approval"):paidLabels[p.status]||"Processing";
 async function billingCall(body){
   const {data,error}=await db.functions.invoke("hl-checkout",{body});
   if(error)throw Error((await error.context?.json?.().catch(()=>null))?.error||"Could not reach checkout. Try again later.");
   return data;
 }
 function buy(el,r,pkg,label,enabled){
   const b=button(el,(r.sandbox_only?"Sandbox · ":"")+label,async()=>{
     if(checkoutBusy||!enabled)return;
     const owner=signed().id;
     if(r.owner_id!==owner)throw Error("Sign in as the owner of this listing.");
     checkoutBusy=true;b.disabled=true;b.textContent="Opening Stripe…";
     try{
       const live=!r.sandbox_only;
       const {url}=await billingCall({listing_id:r.id,package:pkg,mode:live?"live":"test"});
       if(owner!==user?.id)throw Error("Account changed. Please sign in again.");
       const u=new URL(url);
       if(u.origin!=="https://checkout.stripe.com"||u.username||u.password||
          !u.pathname.includes(live?"/cs_live_":"/cs_test_"))throw Error("Invalid checkout destination.");
       location.assign(u.href);
     }finally{checkoutBusy=false;b.disabled=false;b.textContent=(r.sandbox_only?"Sandbox · ":"")+label}
   });
   b.disabled=!enabled;
 }
 function renderBilling(box,r,history,liveEnabled){
   if(r.event_info){
     add(box,"p",hlEvents.when(r.event_info),"ev-time");
     if(eventClosed(r)){add(box,"p",r.event_cancelled_at?"Event cancelled":"Event ended","billing-label");return}
     add(box,"p","Placement ends at the end of the event or the 30-day ad term, whichever comes first.","billing-note");
   }
   const sandbox=r.sandbox_only, enabled=sandbox||liveEnabled;
   const entries=history.filter(p=>p.listing_id===r.id&&p.livemode!==sandbox);
   const standard=entries.find(p=>p.package==="standard");
   const approved=reviewStatus(r)==="approved", active=hasTerm(r);
   if(sandbox)add(box,"p","Private sandbox · never public","billing-label");
   if(!approved){
     add(box,"p",reviewStatus(r)==="rejected"?"Not approved · edit and resubmit":"Waiting for review","billing-label");
     add(box,"p",standard?.status==="paid"&&!standard.expires_at?"Payment received. Your term starts after approval.":active?"Your existing term continues while changes are reviewed.":"You can pay after approval.","billing-note");
     return;
   }
   if(!active){
     if(inReview(standard)){
       add(box,"p",paidLabels[standard.status]+". Please contact support.","billing-label");return;
     }
     if(standard?.status==="paid"&&!standard.expires_at){
       add(box,"p","Payment received · checking activation","billing-label");return;
     }
     const ended=r.visible_until&&Date.parse(r.visible_until)<=Date.now();
     add(box,"p",ended?"Expired "+fmtDate(r.visible_until):"Approved · ready to publish","billing-label");
     if(standard&&standard.status!=="paid")add(box,"p",historyLabel(standard),"billing-note");
     add(box,"p","30 days from payment verification. No automatic renewal.","billing-note");
     buy(box,r,"standard",standard?.status==="pending"?"Resume checkout · $5":ended?"Renew for $5":"Pay $5 and publish",enabled);
   }else{
     add(box,"p",r.legacy_listing?"Published · existing listing, no fee due":(sandbox?"Test term ends ":"Published until ")+fmtDate(r.visible_until),"billing-label");
     if(!r.legacy_listing)add(box,"p","Renew manually for $5 after expiry. Edits do not reset the end date.","billing-note");
     add(box,"h4","Optional promotions");
     add(box,"p","Promotions run only while your listing is visible. They do not extend its end date.","billing-note");
     for(const pkg of ["featured","premium"]){
       const last=entries.find(p=>p.package===pkg);
       if(current(last))add(box,"p",rates[pkg]+" · active until "+fmtDate(last.expires_at));
       else if(inReview(last))add(box,"p",rates[pkg]+" · "+historyLabel(last));
       else buy(box,r,pkg,(last?.status==="pending"?"Resume · ":"")+rates[pkg],enabled);
     }
   }
   if(!enabled)add(box,"p","Checkout is temporarily unavailable. Your listing is saved.","notice");
 }
 // A conversation counts only once, and only after a buyer sends a message.
 // Fetch no message content and keep this optional read outside the payment path.
 async function showInquiries(who,seq,labels){
   if(!labels.size)return;
   const {data,error,count}=await db.from("hl_conversations")
     .select("listing_id,hl_messages!inner(id)",{count:"exact"})
     .eq("seller_id",who).neq("hl_messages.sender_id",who)
     .limit(1,{referencedTable:"hl_messages"});
   if(error||seq!==managementSeq||who!==user?.id||!data||data.length!==count)return;
   const totals=new Map();
   for(const {listing_id,hl_messages} of data)if(hl_messages?.length)
     totals.set(listing_id,(totals.get(listing_id)||0)+1);
   for(const [id,label] of labels){
     const n=totals.get(id)||0;
     label.textContent=n===1?"1 buyer conversation":"Buyer conversations · "+n;
     label.hidden=false;
   }
 }
 // Watch only the signed-in owner's open listings tab. Do not replace the
 // dashboard while someone is checking out or looking at another dialog.
 const ownerSnapshot=rows=>JSON.stringify(rows.map(r=>[r.id,reviewStatus(r),r.hl_reviews?.verified,
   r.visible_from,r.visible_until,r.event_cancelled_at]).sort((a,b)=>a[0].localeCompare(b[0])));
 let ownerTimer,checkOwner;
 function stopOwnerUpdates(){clearTimeout(ownerTimer);checkOwner=null}
 function watchOwner(view,who,seq,rows){
   if(!rows.length||!["listings","drafts"].includes(view))return;
   const previous=ownerSnapshot(rows);
   let checking=false;
   const active=()=>managementSeq===seq&&user?.id===who&&q("accountDialog").open;
   const visible=()=>active()&&!document.hidden&&!checkoutBusy&&!document.querySelector("dialog[open]:not(#accountDialog)");
   const check=async()=>{
     if(checking||!active())return;
     clearTimeout(ownerTimer);
     checking=true;
     try{
       if(!visible())return;
       const next=unwrap(await db.from("hl_listings")
         .select("id,visible_from,visible_until,event_cancelled_at,event_revision,hl_reviews(status,verified,event_revision)")
         .eq("owner_id",who).order("created_at",{ascending:false}).limit(250));
       if(!visible()||ownerSnapshot(next)===previous)return;
       const approved=next.some(r=>reviewStatus(r)==="approved"&&
         rows.some(old=>old.id===r.id&&reviewStatus(old)!=="approved"));
       await manage(view,approved?"Your listing was approved.":"Your listing status changed.");
       sync().catch(()=>{});
     }catch{/* Keep the working dashboard and retry on the next refresh. */}
     finally{
       checking=false;
       if(active())ownerTimer=setTimeout(check,20000);
     }
   };
   checkOwner=check;ownerTimer=setTimeout(check,20000);
 }
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkOwner?.()});
 window.addEventListener("focus",()=>checkOwner?.());
 async function manage(view,notice=""){
   stopOwnerUpdates();
   const who=signed().id,seq=++managementSeq;
   for(const b of tabs.children)b.setAttribute("aria-pressed",String(b.dataset.view===view));
   clear(managementBody);add(managementBody,"p","Loading…","muted");
   const [ads,fees,extras,availability]=await Promise.all([
     db.from("hl_listings").select("*,hl_reviews(status,verified,event_revision)").eq("owner_id",who).order("created_at",{ascending:false}).limit(250),
     db.rpc("hl_my_listing_history"),db.rpc("hl_my_payment_history"),billingCall({action:"availability"}).catch(()=>({enabled:false}))
   ]);
   if(seq!==managementSeq||user?.id!==who)return;
   clear(managementBody);
   if(ads.error||fees.error||extras.error){add(managementBody,"p","Could not load payments. Refresh before trying checkout again.","notice");button(managementBody,"Refresh",()=>manage(view));return}
   const rows=ads.data,activeTests=new Set(rows.filter(r=>r.sandbox_only).map(r=>r.id));
   const history=[...fees.data,...extras.data].filter(p=>p.livemode||activeTests.has(p.listing_id))
     .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
   add(managementBody,"h3",({listings:"My listings",drafts:"Drafts and pending",payments:"Payment history",promotions:"Manage promotions"})[view]);
   if(notice){
     const change=add(managementBody,"div",notice,"notice");
     change.setAttribute("role","status");
     if(view==="drafts")button(change,"Open My listings",()=>manage("listings"));
   }
   watchOwner(view,who,seq,rows);
   if(view==="payments"){
     if(!history.length)add(managementBody,"p","No payments yet.","muted");
     for(const p of history){
       const box=add(managementBody,"section","","payment-box");
       add(box,"h4",rows.find(r=>r.id===p.listing_id)?.title||"Previous listing");
       add(box,"p",(p.livemode?"":"Sandbox · ")+p.package[0].toUpperCase()+p.package.slice(1)+" · $"+(p.amount_cents/100).toFixed(2));
       add(box,"p",historyLabel(p),"billing-label");
       add(box,"p","Checkout started "+fmtDate(p.created_at),"billing-note");
       if(p.status==="paid"&&p.expires_at)add(box,"p",(current(p)?"Ends ":"Ended ")+fmtDate(p.expires_at),"billing-note");
     }
     const support=add(managementBody,"a","Payment or refund help");
     support.href="mailto:hello@habeshaloop.com?subject=Listing%20payment%20support";
   }else{
     const list=rows.filter(r=>view==="drafts"?reviewStatus(r)!=="approved":view==="promotions"?hasTerm(r)&&reviewStatus(r)==="approved":true);
     if(view==="drafts"){
       add(managementBody,"p","Local drafts stay on this device. Open a draft to submit it for review. Approved ads move to My listings.","billing-note");
       for(const local of custom){
         const box=add(managementBody,"section","","payment-box");
         add(box,"h4",local.title);button(box,"Edit draft",()=>{q("accountDialog").close();openEditor(local)});
       }
     }
     if(!list.length&&!(view==="drafts"&&custom.length))add(managementBody,"p",view==="promotions"?"Publish a listing to add a promotion.":"No listings in this section.","muted");
     const labels=new Map();
     for(const r of list){
       const box=add(managementBody,"section","","payment-box");
       add(box,"h4",r.title);add(box,"p",r.city+", "+r.state+" · "+r.category,"muted");
       if(view==="listings"&&visibleAd(r)){
         const label=add(box,"p","","billing-note");
         label.hidden=true;labels.set(r.id,label);
       }
       renderBilling(box,r,history,availability.enabled===true);
       if(r.event_info&&!r.event_cancelled_at&&!r.sandbox_only){
         if(r.event_info.mode==="free")button(box,"Ticket counts & check-in",()=>hlEvents.manage(r));
         if(!eventClosed(r))button(box,"Cancel event",async()=>{
           if(!confirm("Cancel "+r.title+"? The ad will close and any unused HabeshaLoop tickets will become invalid. Contact attendees and handle external refunds separately. This cannot be undone."))return;
           await window.HLCloud.eventAction("cancel_event",r.id);await sync();await manage(view);
         });
       }
       if(visibleAd(r))button(box,"Share listing",()=>{
         if(visibleAd(r))discovery.shareListing({id:r.id,title:r.title,city:r.city+", "+r.state,kind:"public",approved:true,event:r.event_info,price:r.price,until:r.visible_until});
       });
       button(box,"View or edit listing",async()=>{
         const x=await cloudRow(r,[]);
         if(seq!==managementSeq||user?.id!==who)return;
         q("accountDialog").close();showDetail(x);
       });
     }
     showInquiries(who,seq,labels).catch(()=>{});
   }
   button(managementBody,"Refresh",async()=>{await sync();await manage(view)});
 }
 for(const [label,view] of [["My listings","listings"],["Drafts & pending","drafts"],["Manage promotions","promotions"],["Payment history","payments"]]){
   const b=button(tabs,label,()=>manage(view));b.dataset.view=view;b.setAttribute("aria-pressed","false");
 }
 async function checkoutReturn(){
   const u=new URL(location.href),result=u.searchParams.get("checkout");
   if(!["cancelled","return"].includes(result))return;
   u.searchParams.delete("checkout");window.history.replaceState(null,"",u.href);
   openAuth();
   status(result==="cancelled"?"Checkout cancelled. You can resume from My listings.":"Checking payment status. Only verified Stripe payments activate a placement.");
   if(user)await manage(result==="cancelled"?"listings":"payments");
   else status("Sign in to check your listings and payment history.");
 }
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
 let pendingListing=null, chatSeq=0;
 function resetChat(){
   ++chatSeq;activeConversation=null;
   q("messageText").value="";q("messageForm").hidden=true;
   q("chatTitle").textContent="";clear(q("messages"));
 }
 q("inboxDialog").addEventListener("close",resetChat);
 window.addEventListener("hl-user-change",()=>{resetChat();q("inboxDialog").close()});
 q("accountDialog").addEventListener("close",()=>{pendingListing=null});
 window.HLCloud={
 startChat(x){return run(async()=>{
   if(x.kind!=="public"||!x.approved||!x.owner)return;
   q("detailDialog").close();
   if(!user){pendingListing=x.id;openAuth("signin");return}
   const buyer=user.id;
   if(buyer===x.owner)return;
   resetChat();clear(q("threads"));
   const seq=chatSeq;
   q("chatTitle").textContent=x.title;
   q("messages").textContent="Opening conversation…";
   if(!q("inboxDialog").open)q("inboxDialog").showModal();
   try{
     const lookup=async()=>unwrap(await db.from("hl_conversations").select("id").eq("listing_id",x.id).eq("buyer_id",buyer).maybeSingle());
     let c=await lookup();
     if(seq!==chatSeq)return;
     if(!c){
       const res=await db.from("hl_conversations").insert({listing_id:x.id,seller_id:x.owner}).select("id").single();
       c=res.error?.code==="23505"?await lookup():unwrap(res);
     }
     if(seq===chatSeq)await conversation(c.id,x.title);
   }catch(e){if(seq===chatSeq)q("messages").textContent="Could not open this chat. Please close and retry."}
 })},

 openAuth,
 get user(){return user},
 async assistant(body){
   const id=signed().id;
   const {data,error}=await db.functions.invoke("hl-ai",{body});
   if(user?.id!==id)throw Error("Account changed.");
   if(error){
     const detail=await error.context?.json?.().catch(()=>null);
     const messages={quota:"Fair-use limit reached. Try later.",length:"Shorten the request. Maximum characters including listing context "+detail?.limit,
       safety:"Remove sensitive contact details, unsafe claims or discriminatory language.",
       review:"The draft failed validation. Check facts or try again.",signin:"Sign in again.",model:"Choose an allowed free model.",owner:"Only the owner can edit this listing.",admin:"Administrator access required.",disabled:"AI is currently disabled."};
     throw Error(messages[detail?.error]||"Service unavailable. Your form is unchanged. You can continue manually.");
   }
   return data;
 },
 async eventAction(action,id=null,value={}){
   const who=user?.id;
   if(action!=="availability")signed();
   const response=await db.rpc("hl_event_action",{p_action:action,p_listing:id,p_value:value});
   if(who!==user?.id)throw Error("Account changed. Please reopen your tickets.");
   if(response.error)throw Error(response.error.code==="P0001"?response.error.message:"Could not confirm the ticket request. Refresh My tickets before trying again.");
   return response.data;
 },
 async edit(id,data){
   if(data.event){
     await this.eventAction("edit",id,{...data,city:data.city.replace(/,\s*[A-Z]{2}$/,"")});
     status("Event submitted for moderation.");await sync().catch(()=>{});return;
   }
   const result=await this.assistant({action:"edit",data:{...data,id,city:data.city.replace(/,\s*[A-Z]{2}$/,"")}});
   if(!result?.saved)throw Error("Changes were not confirmed.");
   status("Changes submitted for moderation.");
   await sync().catch(()=>status("Changes saved. Refresh to update your listings."));
 },
 async publish(data,file){signed();let path=null;if(file){if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5242880)throw Error("Choose a JPEG, PNG or WebP up to 5 MB.");path=user.id+"/"+crypto.randomUUID()+"."+({ "image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[file.type]);unwrap(await db.storage.from("habeshaloop-images").upload(path,file,{upsert:false,contentType:file.type}));}const result=await db.from("hl_listings").insert({title:data.title,category:data.category,service_type:data.serviceType||null,state:data.state,city:data.city.replace(/,\s*[A-Z]{2}\s*$/,""),price:data.price,description:data.desc,image_path:path,...(data.event?{event_info:data.event}:{})});if(result.error){if(path)await db.storage.from("habeshaloop-images").remove([path]);throw Error(result.error.message)}await sync().catch(()=>{});status("Listing submitted for moderation.");},
 async save(id){signed();if(window.HLCloudSaved.has(id))unwrap(await db.from("hl_saved").delete().eq("user_id",user.id).eq("listing_id",id));else unwrap(await db.from("hl_saved").insert({listing_id:id}));await sync()},
 async remove(x){signed();if(x.owner!==user.id)throw Error("You do not own this listing.");if(!confirm(x.event?"Remove this event? Unused HabeshaLoop tickets will become invalid. Notify attendees and take care of any external refunds separately.":"Remove this listing? Any active placement will end. Contact support for refund questions."))return;const row=unwrap(await db.from("hl_listings").select("image_path").eq("id",x.id).single());unwrap(await db.from("hl_listings").delete().eq("id",x.id));if(row.image_path)await db.storage.from("habeshaloop-images").remove([row.image_path]);q("detailDialog").close();await sync()},
 async showActions(x){const el=q("cloudActions");clear(el);if(x.kind!=="public")return;if(!user){button(el,"Sign in to contact",()=>window.HLCloud.startChat(x));return}if(x.owner===user.id){button(el,"Remove listing",()=>window.HLCloud.remove(x));button(el,"Request business verification",async()=>{const url=prompt("Enter your public business website (HTTPS). Do not share private documents.");if(!url)return;const u=new URL(url);if(u.protocol!=="https:")throw Error("Enter an HTTPS website.");unwrap(await db.from("hl_verification_requests").insert({listing_id:x.id,evidence_url:u.href}));alert("Verification request submitted.")});
     button(el,"Manage listing and payments",async()=>{
       q("detailDialog").close();openAuth();await manage("listings");
     });
   }else if(x.approved){button(el,"Message advertiser",()=>window.HLCloud.startChat(x));button(el,"Report listing",async()=>{const reason=prompt("Why are you reporting this listing?");if(!reason?.trim())return;unwrap(await db.from("hl_reports").insert({listing_id:x.id,reason:reason.trim().slice(0,500)}));alert("Report submitted.")})}}
 };
 async function inbox(){signed();const el=q("threads");clear(el);const rows=unwrap(await db.from("hl_conversations").select("id,listing_id,created_at,hl_listings(title)").order("created_at",{ascending:false}).limit(100));if(!rows.length)add(el,"p","No conversations yet.");rows.forEach(r=>button(el,r.hl_listings?.title||"Listing conversation",()=>conversation(r.id,r.hl_listings?.title)))}
 async function conversation(id,title){
   const owner=signed().id;
   if(id!==activeConversation)resetChat();
   const seq=++chatSeq;
   q("chatTitle").textContent=title||q("chatTitle").textContent||"Private conversation";
   const rows=unwrap(await db.from("hl_messages").select("*").eq("conversation_id",id).order("created_at",{ascending:false}).limit(200));
   if(seq!==chatSeq||user?.id!==owner||!q("inboxDialog").open)return;
   const el=q("messages");clear(el);
   rows.reverse().forEach(r=>add(el,"p",(r.sender_id===owner?"You: ":"Other participant: ")+r.body+" • "+fmtDate(r.created_at),"message"));
   if(!rows.length)add(el,"p","Send the first message.","muted");
   activeConversation=id;
   q("messageForm").hidden=false;
   q("messageText").focus();
 }
 q("inboxNav").onclick=()=>run(async()=>{resetChat();q("inboxDialog").showModal();await inbox()});
 q("refreshInbox").onclick=()=>run(async()=>{await inbox();if(activeConversation)await conversation(activeConversation)});
 q("messageForm").onsubmit=e=>{e.preventDefault();run(async()=>{
   const who=signed().id, id=activeConversation, field=q("messageText"), body=field.value.trim();
   if(!body||!id||field.disabled)return;
   field.disabled=true;
   try{
     unwrap(await db.from("hl_messages").insert({conversation_id:id,body}));
     if(id===activeConversation&&who===user?.id){field.value="";await conversation(id)}
   }finally{field.disabled=false;if(activeConversation===id)field.focus()}
 })};
 // The inbox is private to the current administrator. Keep each decision
 // attached to its card and confirm the saved row before changing its status.
 const modPanel=q("adminDialog"),modList=q("moderationList"),modFilter=q("moderationFilter");
 const modNotice=q("moderationNotice"),modRefresh=q("moderationRefresh");
 const modSelect="*,hl_reviews(status,verified,event_revision,reviewed_at)";
 const modLabels={pending:"Needs review",public:"Approved · Published",payment:"Approved · Awaiting payment",
   expired:"Approved · Expired",rejected:"Rejected · Not public",closed:"Event closed"};
 let modVersion=0,modCards=[],modLoading=false;
 const reviewing=new Set();
 // A lost response is ambiguous. Bound the wait, then check the saved state
 // instead of sending the action a second time.
 function timedReview(query){
   return typeof query.abortSignal==="function"&&typeof globalThis.AbortSignal?.timeout==="function"
     ?query.abortSignal(AbortSignal.timeout(12000)):query;
 }
 function phase(r){
   if(eventClosed(r))return "closed";
   const state=reviewStatus(r);
   if(state==="rejected")return "rejected";
   if(state!=="approved")return "pending";
   if(visibleAd(r))return "public";
   return r.visible_until&&Date.parse(r.visible_until)<=Date.now()?"expired":"payment";
 }
 function statusLine(r){
   switch(phase(r)){
     case "public":return r.legacy_listing?"This existing listing is public. No listing fee is due.":
       "Public until "+fmtDate(r.event_ends_at&&Date.parse(r.event_ends_at)<Date.parse(r.visible_until)?r.event_ends_at:r.visible_until)+".";
     case "payment":return "The owner can publish from My account → My listings after the $5 payment is verified.";
     case "expired":return "The owner can renew from My listings for $5. The listing is hidden until renewal.";
     case "closed":return r.event_cancelled_at?"This event was cancelled.":"This event ended.";
     case "rejected":return "Hidden from the public. The owner can edit and resubmit it for review.";
     default:return hasTerm(r)?"Approval makes this listing public immediately.":"The listing stays private until approval and verified payment.";
   }
 }
 function feedback(el,text,level="info"){
   el.dataset.level=level;el.textContent=text;
 }
 function modCurrent(version,actor){
   return modPanel.open&&version===modVersion&&user?.id===actor&&admin;
 }
 function resetModeration(){
   modVersion++;modCards=[];modLoading=false;clear(modList);
   q("moderationSummary").textContent="";feedback(modNotice,"");
   modList.removeAttribute("aria-busy");modFilter.value="all";
 }
 modPanel.addEventListener("close",resetModeration);
 window.addEventListener("hl-user-change",()=>{modPanel.close();resetModeration()});
 const modFields=["title","category","service_type","price","city","state","description","owner_id","image_path",
   "event_revision","event_cancelled_at","legacy_listing","visible_from","visible_until"];
 function sameSnapshot(a,b){
   return modFields.every(k=>a[k]===b[k])&&["status","reviewed_at","verified","event_revision"]
     .every(k=>a.hl_reviews?.[k]===b.hl_reviews?.[k])&&phase(a)===phase(b);
 }
 function displayCards(){
   modRefresh.disabled=modLoading||reviewing.size>0;
   modFilter.disabled=modRefresh.disabled;
   if(modLoading)return;
   const counts={all:modCards.length};
   for(const item of modCards){
     const key=phase(item.row);counts[key]=(counts[key]||0)+1;
     item.box.hidden=modFilter.value!=="all"&&modFilter.value!==key;
   }
   for(const o of modFilter.options){
     if(!o.dataset.label)o.dataset.label=o.textContent;
     o.textContent=o.dataset.label+" ("+(counts[o.value]||0)+")";
   }
   const n=counts.pending||0;
   q("moderationSummary").textContent=(modCards.length===200?"Latest 200 listings · ":"")+(n?n+" awaiting review":"No listings awaiting review")+
     " · "+(counts.public||0)+" published · "+(counts.payment||0)+" awaiting payment";
   q("modEmpty")?.remove();
   if(!counts[modFilter.value])add(modList,"p",counts.all?"No listings match this filter.":"No listings to review.","muted").id="modEmpty";
 }
 modFilter.onchange=()=>{feedback(modNotice,"");displayCards()};
 function modButton(parent,label,action,cls="ghost"){
   const b=add(parent,"button",label,"btn "+cls);
   b.type="button";b.onclick=action;return b;
 }
 function drawReview(item){
   const {row:r,box,requests,reports}=item;
   clear(box);
   const state=phase(r),heading=add(box,"div","","mod-heading");
   item.active=hasTerm(r);
   add(heading,"h3",r.title);
   const badge=add(heading,"span",modLabels[state],"mod-badge");
   badge.dataset.state=state;
   add(box,"p",[r.category,r.service_type,r.city+", "+r.state].filter(Boolean).join(" · "),"mod-metadata");
   if(r.price)add(box,"p",r.price);
   if(r.event_info){
     const e=r.event_info;
     add(box,"p",e.type+" · "+e.host+" · "+e.venue);
     add(box,"p",hlEvents.when(e),"ev-time");
     add(box,"p",e.mode==="external"?"Check the ticket destination before approval · "+e.url:
       e.mode==="free"?e.capacity+" free tickets":"Event announcement");
   }
   add(box,"p",r.description).style.whiteSpace="pre-wrap";
   if(item.photo){
     const image=add(box,"img","","mod-photo");image.src=item.photo;image.alt="Submitted listing photograph";
   }
   for(const v of requests)add(box,"p","Verification evidence · "+v.evidence_url);
   for(const p of reports)add(box,"p","Report · "+p.reason);
   if(r.hl_reviews?.verified&&state!=="pending")add(box,"p","Verified business","ev-time");
   if(r.hl_reviews?.reviewed_at&&state!=="pending")add(box,"p","Last reviewed "+fmtDate(r.hl_reviews.reviewed_at),"mod-metadata");
   add(box,"p",statusLine(r),"mod-metadata");
   item.note=add(box,"p","","mod-status");
   item.note.tabIndex=-1;item.note.setAttribute("role","status");item.note.setAttribute("aria-atomic","true");
   item.actions=add(box,"div","","mod-actions");
   renderActions(item);
 }
 function renderActions(item){
   const {row:r,actions,requests}=item;
   clear(actions);
   const key=phase(r),approved=reviewStatus(r)==="approved";
   if(key==="closed")return;
   if(reviewing.has(r.id)){feedback(item.note,"Saving decision…");return}
   const publish=hasTerm(r);
   if(!approved){
     const label=publish?"Approve and publish":"Approve for checkout";
     modButton(actions,label,()=>saveReview(item,"approved",false),"");
   }
   if(requests.length&&!r.hl_reviews?.verified){
     modButton(actions,approved?"Verify business":"Approve and verify",()=>saveReview(item,"approved",true));
   }
   if(key==="public"){
     const link=add(actions,"a","View public listing ↗","mod-public");
     link.href="/?listing="+encodeURIComponent(r.id);link.target="_blank";link.rel="noopener noreferrer";
   }
   if(key!=="rejected"){
     const label=key==="public"?"Unpublish":approved?"Withdraw approval":"Reject";
     const reject=modButton(actions,label,()=>{
       clear(actions);
       const warning=key==="public"?"This will immediately hide the listing from visitors. It does not refund a payment.":
         approved?"The owner won’t be able to publish until you approve it again.":"The owner will need to edit and resubmit this listing.";
       feedback(item.note,warning,"warning");
       const cancel=modButton(actions,"Cancel",()=>{
         feedback(item.note,"No changes made.");renderActions(item);
         item.actions.querySelector(".mod-danger")?.focus();
       });
       modButton(actions,"Confirm "+label.toLowerCase(),()=>saveReview(item,"rejected",false),"mod-confirm");
       cancel.focus();
     },"ghost mod-danger");
     reject.setAttribute("aria-label",label+" "+r.title);
   }
 }
 async function latestReview(id){
   const row=unwrap(await timedReview(db.from("hl_listings").select(modSelect).eq("id",id)).maybeSingle());
   if(!row||row.sandbox_only)throw Error("Unavailable listing");
   return row;
 }
 async function saveReview(item,status,verified){
   const r=item.row,version=modVersion,actor=user?.id;
   if(!actor||!modCurrent(version,actor)||!item.box.isConnected||reviewing.has(r.id)||eventClosed(r))return;
   if(reviewStatus(r)===status&&(!verified||r.hl_reviews?.verified))return;
   const current=()=>modCurrent(version,actor)&&item.box.isConnected;
   reviewing.add(r.id);displayCards();
   item.box.setAttribute("aria-busy","true");
   for(const button of item.actions.querySelectorAll("button"))button.disabled=true;
   feedback(item.note,"Saving decision…");
   let latest,message,level="ok",attempted=false;
   try{
     const before=await latestReview(r.id);
     if(!current())return;
     if(!sameSnapshot(r,before)||item.active!==hasTerm(before)||eventClosed(before)){
       latest=before;level="warning";message="This listing changed. Review the latest details before deciding.";
     }else{
       const decision={status,verified,...(r.event_revision?{event_revision:r.event_revision}:{})};
       // A second session must not overwrite a newer decision. A pending insert
       // is protected by the unique listing_id on hl_reviews.
       const reviews=db.from("hl_reviews"),prior=before.hl_reviews;
       const query=prior?reviews.update({...decision,reviewed_at:new Date().toISOString()})
         .eq("listing_id",r.id).eq("reviewed_at",prior.reviewed_at).eq("status",prior.status).eq("verified",prior.verified):
         reviews.insert({listing_id:r.id,...decision});
       attempted=true;
       const saved=unwrap(await timedReview(query.select("listing_id,status,verified,reviewed_at,event_revision")).maybeSingle());
       if(!current())return;
       latest=await latestReview(r.id);
       if(!saved||saved.listing_id!==r.id||saved.status!==status||saved.verified!==verified||
          reviewStatus(latest)!==status||latest.hl_reviews?.verified!==verified||
          latest.hl_reviews?.reviewed_at!==saved.reviewed_at){
         level="warning";message="The decision changed or could not be confirmed. Check the current status before trying again.";
       }else if(status==="rejected"){
         message=visibleAd(r)?"Unpublished. Visitors can no longer see this listing.":
           reviewStatus(r)==="approved"?"Approval withdrawn. This listing is private.":"Rejected. This listing is private.";
       }else{
         message=(verified?"Approved and verified. ":"Approved. ")+(visibleAd(latest)?"This listing is now public.":
           phase(latest)==="payment"?"The owner can now pay $5 in My listings.":statusLine(latest));
       }
     }
   }catch{
     if(!current())return;
     if(attempted)try{latest=await latestReview(r.id)}catch{}
     level="warning";
     message=latest?"We couldn’t confirm your change. The current status is shown above.":
       "Couldn’t confirm this listing. Refresh the list before trying again.";
   }finally{
     reviewing.delete(r.id);item.box.removeAttribute("aria-busy");
     if(current()){
       if(latest){
         const replaced=latest.image_path!==r.image_path;
         item.row=latest;if(replaced)item.photo=null;
         drawReview(item);
         if(replaced&&latest.image_path){clear(item.actions);message="The photo changed. Refresh the list to review it.";level="warning"}
       }else clear(item.actions);
       displayCards();
       const target=item.box.hidden?modNotice:item.note;
       feedback(target,(item.box.hidden?r.title+" · ":"")+message,level);
       if(!latest)modButton(item.actions,"Reload listings",loadModeration);
       if(item.box.hidden||document.activeElement===document.body||document.activeElement===modPanel||item.box.contains(document.activeElement))target.focus();
     }else if(modPanel.open&&user?.id===actor&&admin&&!reviewing.size){
       loadModeration();
     }
     if(attempted||latest)sync().catch(()=>{
       if(current())feedback(modNotice,"Refresh the page to update the public results.","warning");
     });
   }
 }
 async function loadModeration(){
   if(!admin||!user||!modPanel.open||reviewing.size)return;
   const version=++modVersion,actor=user.id;
   modLoading=true;modList.setAttribute("aria-busy","true");displayCards();
   clear(modList);modCards=[];q("moderationSummary").textContent="";
   feedback(modNotice,"Loading listings…");
   try{
     const [ads,checks,flags]=await Promise.all([
       timedReview(db.from("hl_listings").select(modSelect).eq("sandbox_only",false).order("created_at",{ascending:false}).limit(200)),
       timedReview(db.from("hl_verification_requests").select("*").limit(200)),
       timedReview(db.from("hl_reports").select("*").limit(200))
     ]);
     if(!modCurrent(version,actor))return;
     const rows=unwrap(ads).filter(r=>!r.sandbox_only),requests=unwrap(checks),reports=unwrap(flags);
     rows.sort((a,b)=>Number(phase(b)==="pending")-Number(phase(a)==="pending"));
     for(const row of rows){
       const item={row,box:add(modList,"article","","modrow"),requests:requests.filter(x=>x.listing_id===row.id),
         reports:reports.filter(x=>x.listing_id===row.id)};
       modCards.push(item);drawReview(item);
       if(row.image_path){
         const image=add(item.box,"img","","mod-photo");
         image.alt="Submitted listing photograph";item.note.before(image);
         imageUrl(row.image_path).then(url=>{
           if(!modCurrent(version,actor)||item.row.image_path!==row.image_path)return;
           if(url){item.photo=url;image.src=url}else image.alt="Photo unavailable. Refresh to retry.";
         }).catch(()=>{image.alt="Photo unavailable. Refresh to retry."});
       }
     }
     feedback(modNotice,"");
   }catch{
     if(modCurrent(version,actor))feedback(modNotice,"Couldn’t load the review list. Refresh to try again.","warning");
   }finally{
     if(version===modVersion){
       modLoading=false;modList.removeAttribute("aria-busy");displayCards();
       if(!modCards.length&&modNotice.textContent){q("moderationSummary").textContent="";clear(modList)}
     }
   }
 }
 modRefresh.onclick=loadModeration;
 q("adminNav").onclick=()=>{
   if(!admin)return;
   if(!modPanel.open)modPanel.showModal();
   if(reviewing.size)feedback(modNotice,"Saving decision…");else loadModeration();
 };
 hub.init(async(op,v={})=>{
   const result=await db.rpc("hl_hub",{op,v});
   if(result.error)throw Error(result.error.code==="P0001"?result.error.message:"Could not complete the request. Check the fields and try again.");
   return result.data;
 });
 db.auth.onAuthStateChange((event)=>{setTimeout(()=>run(async()=>{await refreshSession();if(event==="PASSWORD_RECOVERY"){q("recoveryForm").hidden=false;q("accountDialog").showModal()}}),0)});
 await refreshSession();await checkoutReturn();setInterval(()=>{if(!document.hidden)sync().catch(()=>{});},480000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)sync().catch(()=>{});});q("postMode").hidden=false; q("publishMode").hidden=false; configurePostMode();
 }catch(e){authReady=false;updateBusy(false);status("Cloud service unavailable: "+(e.message||"please retry"));console.error("HabeshaLoop cloud initialization failed")}
})();
/* Bundled listing assistant */
(() => {
  const q = (id) => document.getElementById(id);
  const modal = document.createElement("dialog");
  modal.id = "hlAI";
  modal.setAttribute("aria-labelledby", "aiHeading");
  document.body.append(modal);
  let epoch = 0;
  modal.onclose = () => {
    epoch++;
    modal.replaceChildren();
  };
  window.addEventListener("hl-user-change", () => {
    modal.close();
    if (editing?.owner) q("postDialog").close();
  });
  function add(parent, tag, text = "", cls = "") {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = cls;
    parent.append(el);
    return el;
  }
  function button(parent, label, fn, primary = false) {
    const el = add(parent, "button", label, primary ? "btn" : "btn ghost");
    el.type = "button";
    el.onclick = fn;
    return el;
  }
  function field(parent, label, value = "", options = null, rows = 0) {
    const box = add(parent, "label", label);
    const el = add(
      box,
      options ? "select" : rows ? "textarea" : "input",
      "",
      "field",
    );
    if (options) for (const entry of options) el.add(new Option(entry, entry));
    if (rows) el.rows = rows;
    el.value = value;
    el.dir = "auto";
    return el;
  }
  function start(title) {
    modal.replaceChildren();
    const heading = add(modal, "div", "", "dialog-head");
    add(heading, "h2", title).id = "aiHeading";
    button(heading, "Cancel", () => modal.close());
    modal.showModal();
    return ++epoch;
  }
  const tools = {
    generate: "Generate with AI",
    improve: "Improve My Description",
    grammar: "Fix Grammar",
    professional: "Make It Professional",
    expand: "Expand Description",
    shorten: "Shorten Description",
    translate: "Translate Listing",
    keywords: "Generate Keywords",
    chat: "Ask HL Assist",
  };
  const languages = [
    "English",
    "Afaan Oromoo",
    "Tigrinya",
    "Somali",
    "Arabic",
  ];
  const styles = [
    "Professional",
    "Friendly",
    "Business-oriented",
    "Persuasive",
    "Formal",
    "Community-focused",
    "Simple and easy to understand",
    "Luxury and premium",
  ];
  function open(chat) {
    if (!window.HLCloud?.user) return window.HLAuthOpen ? window.HLAuthOpen() : q("accountNav").click();
    const current = start("✦ HL Assist");
    add(modal, "h3", "Your Smart Assistant for Better Listings.");
    add(
      modal,
      "p",
      "Create, improve, and translate your listings with free AI-powered assistance.",
      "muted",
    );
    const controls = add(modal, "div", "", "gridAI");
    const mode = field(
      controls,
      "Task",
      chat ? tools.chat : tools.generate,
      Object.values(tools),
    );
    const style = field(controls, "Writing style", styles[0], styles);
    const target = field(controls, "Write in", "English", languages);
    const second = field(controls, "Also include", "One language", [
      "One language",
      ...languages,
    ]);
    const options = Array.from(q("postCat").options, (o) => o.value);
    const category = field(
      modal,
      "Listing category",
      chat ? "Help me choose" : q("postCat").value,
      ["Help me choose", ...options],
    );
    const timeline = add(modal, "section");
    timeline.setAttribute("role", "log");
    const suggestion = add(timeline, "p", "", "pane reply");
    const score = add(modal, "div", "", "pane");
    const notes = field(
      modal,
      chat
        ? "Ask about your listing or HabeshaLoop"
        : "Details or existing text",
      chat ? "" : q("description").value,
      null,
      4,
    );
    notes.maxLength = 10000;
    notes.placeholder = "Describe your offer or answer a follow-up question…";
    const memory = [];
    let previousDraft = "";
    function assess() {
      const c = category.value;
      const tutor = c === "Education & Tutoring";
      const rental = ["Rentals", "Real Estate"].includes(c);
      const service =
        /Services|Personal Care|Businesses|Restaurants|Catering/.test(c);
      suggestion.textContent = tutor
        ? "What subject and level do you teach? Online or in person?"
        : rental
          ? "Where is the property? Include bedrooms, bathrooms, rent, utilities, parking and availability."
          : service
            ? "What do you offer, where, and how can customers book?"
            : c === "Jobs"
              ? "What are the role, duties, schedule and pay?"
              : c === "Events"
                ? "What is happening, when and where?"
                : "What would you like to list? I can help choose a category or improve an existing draft.";
      score.replaceChildren();
      if (chat) return;
      const text = (notes.value || previousDraft || memory.join(" ")).trim();
      const checks = [
        ["a descriptive title", q("title").value.trim().length >= 8],
        ["category", options.includes(c)],
        ["city and state", q("location").value.trim() && q("postState").value],
        ["more details and features", text.length >= 60],
      ];
      if (c !== "Community")
        checks.push([
          "price or rate if applicable",
          q("price").value.trim() || /[$€£]|\bfree\b/i.test(text),
        ]);
      if (c !== "Jobs")
        checks.push([
          "a relevant photo",
          editing?.image || q("listingImage").files.length,
        ]);
      if (service)
        checks.push(
          ["service area", /serving|area|online|virtual/i.test(text)],
          ["business hours", /hours|open|am\b|pm\b/i.test(text)],
        );
      if (tutor)
        checks.push(["lesson format", /online|virtual|in.person/i.test(text)]);
      const missing = checks.filter((x) => !x[1]).map((x) => x[0]);
      const n = Math.round(100 * (1 - missing.length / checks.length));
      add(score, "strong", "Draft completeness · " + n + "/100");
      const bar = add(score, "progress");
      bar.max = 100;
      bar.value = n;
      if (missing.length)
        add(score, "p", "Consider adding " + missing.join(", ") + ".");
      add(
        score,
        "small",
        "Field coverage only. This does not assess credibility, certification or engagement. " +
          (service
            ? "Consider a public website and booking details in your final listing."
            : ""),
      );
    }
    assess();
    notes.oninput = category.onchange = assess;
    add(
      modal,
      "small",
      chat
        ? "Only your chat text and category are shared with the AI provider. Omit personal data."
        : "Sending shares your notes, title, category, service, location and price with the AI provider. Omit personal data. Photos stay here.",
    );
    const actions = add(modal, "div", "", "rowAI");
    const status = add(modal, "p");
    status.setAttribute("role", "status");
    const preview = add(modal, "section");
    const go = button(actions, "Send", () => submit(false), true);
    mode.onchange = () => {
      go.textContent = mode.value === tools.chat ? "Send" : mode.value;
    };
    mode.onchange();
    const retry = button(actions, "Try Again", () => submit(true));
    retry.hidden = true;
    button(actions, "Cancel", () => modal.close());
    let last;
    go.disabled=true;
    controls.hidden=true;
    go.hidden=true;
    status.textContent="Checking AI availability…";
    window.HLCloud.assistant({action:"availability"}).then(result=>{
      if(current!==epoch||!modal.open)return;
      if(!result?.available) return manual();
      controls.hidden=false;
      go.hidden=false;
      go.disabled=false;
      status.textContent="";
    }).catch(manual);
    function manual(){
      if(current!==epoch||!modal.open)return;
      status.textContent="AI is offline. Use the category prompts to write your own draft. No text is sent to an AI provider.";
      notes.placeholder="Write your listing here…";
      notes.maxLength=1000;
      const use=button(actions,"Use my draft",()=>{
        const desc=notes.value.trim();
        if(!desc||desc.length>1000){notes.focus();return}
        if(chat&&q("description").value&&!confirm("Replace your current draft?"))return;
        if(options.includes(category.value)){
          q("postCat").value=category.value;
          syncPostService();
        }
        q("description").value=desc;
        modal.close();
        if(!q("postDialog").open)q("postBottom").click();
        q("description").focus();
      },true);
      actions.prepend(use);
      controls.remove();
      go.remove();
      score.hidden=chat;
    }
    async function submit(repeat) {
      if (go.disabled) return;
      const message = notes.value.trim();
      if (!repeat && !message && !q("title").value.trim() && !memory.length) {
        status.textContent = "Add some facts or ask a question first.";
        return;
      }
      const facts = ["Category " + category.value];
      if (!chat) facts.push(...lessonInfo());
      if (!chat)
        for (const [name, id] of Object.entries({
          Title: "title",
          Service: "postService",
          City: "location",
          State: "postState",
          Price: "price",
        })) {
          if (q(id).value) facts.push(name + " " + q(id).value);
        }
      const action = Object.keys(tools).find((k) => tools[k] === mode.value);
      if (previousDraft && message)
        facts.push("Previous draft for editing only: " + previousDraft);
      const body = repeat
        ? last
        : {
            action,
            style: style.value,
            languages: [
              ...new Set([
                target.value,
                ...(second.selectedIndex ? [second.value] : []),
              ]),
            ],
            options,
            facts,
            notes: [...memory, message].join("\n"),
          };
      last = body;
      go.disabled = retry.disabled = true;
      notes.disabled = true;
      status.textContent = "Working on your request…";
      try {
        const { output } = await window.HLCloud.assistant(body);
        if (current !== epoch || !modal.open) return;
        status.textContent = "";
        if (output.description) previousDraft = output.description;
        if (!repeat && message) {
          add(timeline, "p", message, "pane mine").dir = "auto";
          memory.push(message);
          notes.value = "";
        }
        assess();
        if (output.reply)
          add(timeline, "p", output.reply, "pane reply").dir = "auto";
        if (output.reply && !output.description && !output.keywords) {
          memory.push("Question for context only: " + output.reply);
          notes.disabled = false;
          notes.focus();
        }
        preview.replaceChildren();
        if (output.description || output.keywords) showDraft(output);
        else timeline.lastChild.scrollIntoView({ block: "nearest" });
      } catch (e) {
        status.textContent = e.message;
      } finally {
        go.disabled = retry.disabled = notes.disabled = false;
        retry.hidden = false;
      }
    }
    function showDraft(out) {
      add(preview, "h3", "Review your draft");
      add(
        preview,
        "p",
        "Verify every fact and translation. Only the description and any fields you select will transfer. Nothing is published here.",
      );
      const fields = {};
      const labels = {
        title: "Title",
        description: "Description",
        short: "Short description",
        features: "Features and benefits",
        category: "Suggested category",
        subcategory: "Suggested subcategory",
        keywords: "Keywords and tags",
        cta: "Call to action",
        seo: "SEO summary",
      };
      for (const [key, label] of Object.entries(labels))
        if (out[key])
          fields[key] = field(
            preview,
            label,
            out[key],
            key === "category" ? options : null,
            key === "description" ? 7 : 2,
          );
      const include = {};
      for (const key of ["title", "category", "keywords"])
        if (fields[key]) {
          const box = add(
            preview,
            "label",
            " Include " + labels[key].toLowerCase(),
          );
          include[key] = document.createElement("input");
          include[key].type = "checkbox";
          box.prepend(include[key]);
          include[key].checked = !fields.description && key === "keywords";
        }
      const row = add(preview, "div", "", "rowAI");
      const feedback = add(preview, "p");
      feedback.setAttribute("role", "status");
      button(
        row,
        fields.description ? "Use This Description" : "Append keywords",
        () => {
          if (current !== epoch || !window.HLCloud?.user) return;
          const desc = [
            fields.description?.value ?? q("description").value,
            include.keywords?.checked ? fields.keywords.value : "",
          ]
            .filter(Boolean)
            .join("\n");
          if (
            !desc.trim() ||
            desc.length > 1000 ||
            (include.title?.checked && fields.title.value.length > 80)
          ) {
            feedback.textContent =
              "Use up to 80 title characters and 1–1,000 description characters.";
            return;
          }
          if (
            chat &&
            q("description").value &&
            !confirm("Replace the current form description?")
          )
            return;
          if (include.title?.checked) q("title").value = fields.title.value;
          if (include.category?.checked) {
            q("postCat").value = fields.category.value;
            syncPostService();
            if (
              fields.subcategory?.value &&
              Array.from(q("postService").options).some(
                (o) => o.value === fields.subcategory.value,
              )
            )
              q("postService").value = fields.subcategory.value;
          }
          q("description").value = desc;
          modal.close();
          if (!q("postDialog").open) q("postBottom").click();
          q("description").focus();
        },
        true,
      );
      button(row, "Regenerate", () => submit(true));
      button(row, "Edit", () => {
        const f = fields.description || fields.keywords;
        f.focus();
        f.select();
      });
      button(row, "Copy", async () => {
        try {
          await navigator.clipboard.writeText(
            Object.values(fields)
              .map((f) => f.value)
              .join("\n\n"),
          );
          feedback.textContent = "Copied.";
        } catch {
          feedback.textContent = "Select the text and copy manually.";
        }
      });
      button(row, "Cancel", () => modal.close());
      preview.scrollIntoView({ block: "start" });
    }
  }
  q("aiStart").onclick = () => open(false);
  q("aiChat").onclick = () => open(true);
  q("aiManage").onclick = async () => {
    const current = start("HL Assist administration");
    const status = add(modal, "p", "Loading…");
    status.setAttribute("role", "status");
    const panel = add(modal, "div");
    async function refresh(settings) {
      try {
        const data = await window.HLCloud.assistant(
          settings ? { action: "settings", settings } : { action: "stats" },
        );
        if (epoch !== current) return;
        panel.replaceChildren();
        status.textContent = settings ? "Settings saved." : "";
        const cfg = data.settings;
        add(
          panel,
          "p",
          cfg.provider +
            " · " +
            (data.configured
              ? "Key configured"
              : "Provider unavailable or model disallowed") +
            " · " +
            (data.last
              ? data.last.result + " at " + data.last.time
              : "No requests yet"),
        );
        const stats = add(panel, "div", "", "gridAI");
        for (const [name, k] of Object.entries({
          "All requests": "total",
          "Today (UTC)": "today",
          "This month": "month",
          "Active users this month": "active_month",
          Generated: "generated",
          Translations: "translations",
          Failed: "failed",
          "Blocked outputs": "blocked",
          Tokens: "tokens",
        }))
          add(stats, "div", name + " · " + data[k], "pane");
        add(
          panel,
          "p",
          "Estimated API cost $" + data.estimatedUSD + " · Free-only mode",
        );
        add(
          panel,
          "p",
          Object.entries(data.features || {})
            .sort((a, b) => b[1] - a[1])
            .map(([k, n]) => k + " " + n)
            .join(" · "),
        );
        const form = add(panel, "form");
        const enabled = field(form, "Enable AI");
        enabled.type = "checkbox";
        enabled.checked = cfg.enabled;
        enabled.className = "";
        const inputs = {
          provider: field(form, "Provider", cfg.provider, [
            "openrouter",
            "groq",
          ]),
          model: field(form, "Free model ID", cfg.model),
        };
        const grid = add(form, "div", "", "gridAI");
        for (const [key, [label, min, max]] of Object.entries({
          per_minute: ["Per user per minute", 1, 30],
          per_day: ["Per user per day", 1, 500],
          platform_day: ["Platform daily", 1, 50000],
          platform_month: ["Platform monthly", 1, 500000],
          input_chars: ["Input characters", 500, 10000],
          output_tokens: ["Output tokens", 300, 4000],
        })) {
          const el = (inputs[key] = field(grid, label, cfg[key]));
          el.type = "number";
          el.required = true;
          el.min = min;
          el.max = max;
        }
        const save = add(form, "button", "Save settings", "btn");
        form.onsubmit = async (e) => {
          e.preventDefault();
          save.disabled = true;
          const next = { enabled: enabled.checked };
          for (const [k, v] of Object.entries(inputs))
            next[k] = v.type === "number" ? v.valueAsNumber : v.value.trim();
          await refresh(next);
          save.disabled = false;
        };
      } catch (e) {
        status.textContent = e.message;
        status.scrollIntoView();
      }
    }
    await refresh();
  };
})();
