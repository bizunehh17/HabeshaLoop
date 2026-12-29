const assert=require("node:assert/strict");
const fs=require("node:fs");
const {chromium}=require("playwright");
const http=require("node:http");
const manifest=JSON.parse(fs.readFileSync("dist/manifest.webmanifest"));
for(const icon of manifest.icons)assert(fs.statSync("dist"+icon.src).size>0);
const entries=fs.readFileSync("dist/sitemap.xml","utf8").match(/\/local\/[^<]+/g);
for(const route of entries){
 const html=fs.readFileSync("dist"+route+"index.html","utf8");
 assert(html.includes('href="https://habeshaloop.com'+route+'"'));
 assert(JSON.parse(html.split('type="application/ld+json">')[1].split("</script>")[0]).itemListElement.length>0);
}
const server=http.createServer((req,res)=>{
 let path=req.url.split("?")[0];
 if(path.endsWith("/"))path+="index.html";
 if(!/^\/[a-z0-9./-]+$/.test(path)||path.includes("..")||!fs.existsSync("dist"+path)){res.writeHead(404);res.end();return}
 res.setHeader("Content-Type",path.endsWith(".js")?"text/javascript":path.endsWith("jpg")?"image/jpeg":path.endsWith("webmanifest")?"application/manifest+json":"text/html; charset=UTF-8");
 res.end(fs.readFileSync("dist"+path));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]});
 try{
  const context=await browser.newContext({viewport:{width:360,height:810}});
  const page=await context.newPage();
  await page.route("**/*",r=>new URL(r.request().url()).hostname==="localhost"?r.continue():r.abort());
  const root="http://localhost:"+server.address().port+"/";
  await page.goto(root,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==="activated",null,{timeout:15000});
  await page.goto(root+"local/md/silver-spring-md/",{waitUntil:"domcontentloaded"});
  assert((await page.locator("article").count())>=1);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await page.unrouteAll();
  assert(await page.evaluate(async()=>!!navigator.serviceWorker.controller&&!!await caches.match("/")));
  const offline=await page.context().newPage();
  await page.context().setOffline(true);
  await offline.goto(root);
  assert(await offline.locator("#directoryNav").isVisible());
  assert(await offline.locator("#hubStatus").innerText().then(x=>x.includes("Offline")));
  console.log("PASS",entries.length,"directory routes, metadata, worker and offline homepage");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
