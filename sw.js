var V="shop-v4";
var LOCAL=["./","index.html","style.css","app.js","catalog.html","catalog.js","config.js","manifest.webmanifest","images/cover.svg","images/icon-192.png","images/icon-512.png","images/favicon.png"];
var B="https://www.gstatic.com/firebasejs/10.12.2/firebase-";
var EXT=["https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",B+"app-compat.js",B+"auth-compat.js",B+"firestore-compat.js"];
self.addEventListener("install",function(e){
  e.waitUntil(caches.open(V).then(function(c){
    return c.addAll(LOCAL).then(function(){
      return Promise.all(EXT.map(function(u){return fetch(u,{mode:"no-cors"}).then(function(r){return c.put(u,r)}).catch(function(){})}));
    });
  }).then(function(){return self.skipWaiting()}));
});
self.addEventListener("activate",function(e){
  e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(n){return n.indexOf("shop-")===0&&n!==V}).map(function(n){return caches.delete(n)}))}).then(function(){return self.clients.claim()}));
});
self.addEventListener("fetch",function(e){
  var r=e.request,u=new URL(r.url);
  if(r.method!=="GET")return;
  var own=u.origin===location.origin;
  if(!own&&!/(^|\.)gstatic\.com$|^fonts\.googleapis\.com$|^cdnjs\.cloudflare\.com$/.test(u.hostname))return;
  function net(){return fetch(r).then(function(res){if(res.ok||res.type==="opaque"){var copy=res.clone();caches.open(V).then(function(c){c.put(r,copy)})}return res})}
  if(own)e.respondWith(net().catch(function(){return caches.match(r,{ignoreSearch:true}).then(function(m){return m||caches.match("index.html")})}));
  else e.respondWith(caches.match(r).then(function(m){return m||net()}));
});
