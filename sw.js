// Anonymous public homepage only. Never persist API traffic, ticket details,
// auth redirects, customer media or any responses personalized by cookies.
const shell="hl-public-hub-v3";
self.addEventListener("install",event=>event.waitUntil((async()=>{
 const cache=await caches.open(shell);
 const response=await fetch("/",{credentials:"omit",cache:"reload"});
 if(!response.ok)throw Error("Public homepage unavailable");
 await cache.put("/",response);
})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(k=>k.startsWith("hl-public-")&&k!==shell).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
 const req=event.request,url=new URL(req.url);
 if(req.mode!=="navigate"||url.origin!==self.location.origin||url.pathname!=="/"||url.search||req.method!=="GET")return;
 event.respondWith((async()=>{
   try {return await fetch(req)}
   catch {const cache=await caches.open(shell);return (await cache.match("/"))||Response.error()}
 })());
});
