(function(){
"use strict";
var $=function(i){return document.getElementById(i)},items=[],id=new URLSearchParams(location.search).get("shop");
function msg(t){$("msg").textContent=t;$("msg").hidden=!t}
function el(tag,text,cls){var e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e}
function render(){
  var q=$("q").value.trim(),list=items.filter(function(p){return p.name.indexOf(q)>=0});
  $("list").textContent="";
  list.forEach(function(p){
    var c=el("div","","chip"+(p.available?"":" out"));
    if(p.img){var i=el("img");i.src=p.img;i.alt="";c.appendChild(i)}
    c.appendChild(el("b",p.name));c.appendChild(el("span",p.price+" ج.م","pr"));c.appendChild(el("small",p.available?"متوفر":"غير متوفر حاليًا"));
    $("list").appendChild(c);
  });
  msg(list.length?"":"لا توجد منتجات");
}
function load(u){return new Promise(function(ok,no){var s=document.createElement("script");s.src=u;s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
var cfg=window.FIREBASE_CONFIG,base="https://www.gstatic.com/firebasejs/10.12.2/firebase-";
if(!id||!cfg||!cfg.apiKey){msg("الرابط غير صحيح أو المنيو لسه ما اتفعلش");return}
function fail(){$("list").textContent="";msg("المنيو غير متاح حاليًا")}
$("q").addEventListener("input",render);
load(base+"app-compat.js").then(function(){return load(base+"firestore-compat.js")}).then(function(){
  firebase.initializeApp(cfg,"menu");
  var r=firebase.app("menu").firestore().collection("public").doc(id);
  r.onSnapshot(function(d){var s=d.exists?d.data():{};if(s.name){$("title").textContent=s.name;document.title=s.name}if(s.cover){$("cover").src=s.cover;$("cover").hidden=false}},fail);
  r.collection("items").onSnapshot(function(s){items=s.docs.map(function(d){return d.data()}).sort(function(a,b){return a.name.localeCompare(b.name,"ar")});render()},fail);
}).catch(function(){msg("تأكد من اتصالك بالنت")});
})();
