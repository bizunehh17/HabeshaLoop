// Static pages use only the existing public, sourced business directory.
const fs=require('node:fs');
const html=fs.readFileSync("index.html","utf8");
const read=name=>JSON.parse(html.split("const "+name+"=")[1].split(";\n")[0]);
const states=read("states"), rows=read("directory");
const site="https://habeshaloop.com";
const urls=["/","/?events=1"];
const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
fs.mkdirSync('dist',{recursive:true});
for(const file of ["index.html","cloud.js","cloud-config.js","manifest.webmanifest","sw.js","robots.txt"])
 fs.copyFileSync(file,"dist/"+file);
for(const size of [192,512]){
 const bytes=fs.readFileSync("public/hl-"+size+".b64","utf8");
 fs.writeFileSync("dist/hl-"+size+".jpg",Buffer.from(bytes,'base64'))
}
fs.copyFileSync("public/habeshaloop-share.jpg","dist/habeshaloop-share.jpg");
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const regions=[...new Set(rows.map(x=>x.state))].filter(k=>states[k]).sort();
const path=(k,city)=>"/local/"+k.toLowerCase()+"/"+(city?slug(city)+"/":"");
const link=(url,title)=>'<a href="'+esc(url)+'">'+esc(title)+'</a>';
const nav=regions.map(k=>link(path(k),states[k])).join(" ");
function page(k,city=""){
 const state=states[k],place=city||state,route=path(k,city);
 if(urls.includes(route))throw Error("Duplicate directory slug "+route);
 urls.push(route);
 const items=rows.filter(x=>x.state===k&&(!city||x.city===city));
 const title="Ethiopian and Eritrean businesses in "+place;
 const links=city?link(path(k),"All of "+state):[...new Set(items.map(x=>x.city))].sort().map(c=>link(path(k,c),c)).join(" ");
 const list=items.map((x,i)=>({"@type":"ListItem",position:i+1,item:{"@type":x.category==="Restaurants"?"Restaurant":"LocalBusiness",name:x.title,url:x.source,address:x.address||x.city,telephone:x.phone||undefined}}));
 const ld={"@context":"https://schema.org","@type":"ItemList",name:title,itemListElement:list};
 const intro="Explore "+items.length+" directory "+(items.length===1?"entry":"entries")+" in "+place+", including "+items.slice(0,2).map(x=>x.title).join(" and ")+". Check hours and services directly with each business.";
 const cards=items.map(x=>`<article><small>${esc(x.category)}</small><h2>${esc(x.title)}</h2><p>${esc(x.address||x.city)}</p><p>${esc(x.desc||"")}</p>${x.phone?link("tel:"+x.phone.replace(/[^0-9+]/g,""),x.phone):""} ${link("/?listing="+encodeURIComponent(x.id),"View details")} ${/^https?:/.test(x.source)?link(x.source,"Website ↗"):""}</article>`).join("");
 const out=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | HabeshaLoop</title><meta name="description" content="${esc(intro)}"><link rel="canonical" href="${site+route}"><link rel="icon" href="/hl-192.jpg"><script type="application/ld+json">${JSON.stringify(ld).replaceAll("<","\\u003c")}</script>
 <style>body{margin:auto;max-width:1080px;padding:24px;background:#f8f8f3;color:#163d34;font:16px/1.55 system-ui}header a{display:flex;align-items:center;gap:12px;text-decoration:none;font:700 26px Georgia}img{border-radius:50%}h1{font:700 clamp(32px,5vw,56px)/1.1 Georgia;max-width:26ch;margin:36px 0 16px}h2{font-size:21px;line-height:1.3;margin:8px 0}a{display:inline-block;margin:6px 14px 6px 0;color:#105649;font-weight:650;text-underline-offset:4px}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:14px;margin:22px 0}article{padding:22px;background:white;border:1px solid #d6ded8;border-radius:14px;overflow-wrap:anywhere}small{font-weight:bold}nav{padding:16px 0}main>a{padding:12px 16px;color:white;background:#135444;border-radius:8px;text-decoration:none}</style></head>
 <body><header><a href="/"><img width="42" height="42" alt="" src="/hl-192.jpg">HabeshaLoop</a></header><main><h1>${esc(title)}</h1><p>${esc(intro)}</p>
 ${link("/?area="+k+(city?"&city="+encodeURIComponent(city):""),"Search local listings")} ${link("/?browse=businesses","Explore the business hub")}
 <nav aria-label="Nearby directories">${links}</nav><section>${cards}</section></main><footer><h2>Other locations</h2><nav aria-label="States">${nav}</nav>${link("/?events=1","Events and tickets")}</footer></body></html>`;
 fs.mkdirSync("dist"+route,{recursive:true});fs.writeFileSync("dist"+route+"index.html",out);
}
for(const k of regions){
 page(k);
 for(const city of new Set(rows.filter(x=>x.state===k).map(x=>x.city)))page(k,city);
}
fs.writeFileSync("dist/sitemap.xml",'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(url=>'<url><loc>'+site+url+'</loc></url>').join('\n')+'\n</urlset>\n');
console.log(rows.length+" entries, "+regions.length+" regions, "+(urls.length-regions.length-2)+" local pages");
