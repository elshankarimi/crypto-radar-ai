const CACHE="crypto-radar-shell-v8";
const SHELL=["/","/manifest.webmanifest"];
self.addEventListener("install",event=>event.waitUntil(Promise.all([caches.open(CACHE).then(cache=>cache.addAll(SHELL)),self.skipWaiting()])));
self.addEventListener("activate",event=>event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("crypto-radar-shell-")&&key!==CACHE).map(key=>caches.delete(key)))),self.clients.claim()])));
self.addEventListener("fetch",event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=="GET"||url.origin!==self.location.origin||request.headers.has("authorization")||request.headers.has("cookie"))return;
 const cacheable=url.pathname==="/"||url.pathname==="/manifest.webmanifest"||url.pathname.startsWith("/assets/");
 if(!cacheable)return;
 if(url.pathname==="/"){
  event.respondWith(fetch(request).then(response=>{
   if(response.ok){const copy=response.clone();void caches.open(CACHE).then(cache=>cache.put(request,copy));}
   return response;
  }).catch(()=>caches.match(request)));
  return;
 }
 event.respondWith(caches.match(request).then(cached=>cached||fetch(request).then(response=>{
  if(response.ok){const copy=response.clone();void caches.open(CACHE).then(cache=>cache.put(request,copy));}
  return response;
 })));
});
