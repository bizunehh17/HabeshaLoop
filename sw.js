// Only store the anonymous public homepage. Never cache auth returns, API
// traffic, ad details, tickets, dashboard data or signed media.
const shell="hl-public-hub-v2";
self.addEventListener("install",e=>e.waitUntil(caches.open(shell).then(c=>c.add("/"))));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("hl-public-")&&k!==shell).map(k=>caches.delete(k))))));
self.addEventListener("fetch",e=>{
 const url=new URL(e.request.url);
 if(e.request.mode!=="navigate"||url.origin!==location.origin||url.pathname!=="/"||url.search||e.request.method!=="GET")return;
 e.respondWith(fetch(e.request).catch(async()=>await caches.match("/",{cacheName:shell})||Response.error()));
});
