// Render currently publishes this script at the site root. The worker caches
// only a clean, public HTML shell. Never store authenticated API responses.
if(typeof window==="undefined"){
 const cache="hl-public-hub-1";
 self.addEventListener("install",e=>e.waitUntil(caches.open(cache).then(c=>c.add("/"))));
 self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("hl-public-")&&k!==cache).map(k=>caches.delete(k))))));
 self.addEventListener("fetch",e=>{
   const u=new URL(e.request.url);
   if(e.request.mode!=="navigate"||u.origin!==location.origin||u.pathname!=="/"||u.search||e.request.method!=="GET")return;
   e.respondWith(fetch(e.request).catch(async()=>await caches.match("/")||Response.error()));
 });
}else{
// Public browser configuration. Never put service-role, Stripe or OAuth secrets here.
window.HL_CONFIG = Object.freeze({url:"https://qagxvvxcbezyekmsvnep.supabase.co",key:"sb_publishable_6LKYQ1c7pBOX0Vku_I5dBQ_9T1ezS9l",googleEnabled:false});
}
