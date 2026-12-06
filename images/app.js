
(function(){
"use strict";
var $=function(s){return document.querySelector(s)};
var $$=function(s){return Array.prototype.slice.call(document.querySelectorAll(s))};
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function num(v){var s=String(v==null?"":v).replace(/[٠-٩]/g,function(d){return "٠١٢٣٤٥٦٧٨٩".indexOf(d)}).replace(/٫/g,".").replace(/,(?=\d{3}(\D|$))/g,"").replace(/,/g,".");var n=parseFloat(s);return isFinite(n)?n:0}
function fmt(n){return (Math.round((+n||0)*100)/100).toLocaleString("en-US",{maximumFractionDigits:2})}
function money(n){return fmt(n)+" ج.م"}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function norm(s){return String(s||"").toLowerCase().replace(/[ً-ْـ]/g,"").replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي")}
function pad(n){return n<10?"0"+n:""+n}
function hm(ts){var d=new Date(ts),h=d.getHours();return pad(h%12||12)+":"+pad(d.getMinutes())+" "+(h>=12?"م":"ص")}
function dmy(ts){var d=new Date(ts);return d.getDate()+"/"+(d.getMonth()+1)}
function dkey(ts){var d=new Date(ts);return d.getFullYear()+"-"+d.getMonth()+"-"+d.getDate()}

var toastT;
function toast(msg){var el=$("#toast span");el.textContent=msg;el.classList.add("on");clearTimeout(toastT);toastT=setTimeout(function(){el.classList.remove("on")},2600)}

/* ---------- البيانات ---------- */
var S={products:{},sales:{},settings:{},logs:{},members:{},shops:{}};
var loaded={products:false,sales:false,settings:false};
var DB=null,mode="loading",LS="shop-system-v1";
var st={view:"cashier",range:"today",cart:[],busy:false,last:null,editing:null,low:false,armed:null,slow:false,err:false};

function lsLoad(){try{var d=JSON.parse(localStorage.getItem(LS)||"null");if(d){["products","sales","settings","logs"].forEach(function(c){S[c]=d[c]||{}})}}catch(e){}}
function lsSave(){try{localStorage.setItem(LS,JSON.stringify({products:S.products,sales:S.sales,settings:S.settings,logs:S.logs}));return true}catch(e){toast("تعذر الحفظ: مساحة المتصفح ممتلئة أو غير متاحة");return false}}
function cloudFail(){toast("تعذر الحفظ على الحساب")}
function put(col,id,data){
  var old=S[col][id];S[col][id]=data;
  if(DB){ref(col).doc(id).set(data).catch(cloudFail);if(col==="products")pubItem(id,data);return Promise.resolve(true)}
  var ok=lsSave();if(!ok){if(old)S[col][id]=old;else delete S[col][id]}
  return Promise.resolve(ok);
}
function del(col,id){
  delete S[col][id];
  if(DB){ref(col).doc(id).delete().catch(cloudFail);if(col==="products")pubItem(id,null);return Promise.resolve(true)}
  return Promise.resolve(lsSave());
}
function adjustQty(pid,delta){
  var p=S.products[pid];if(!p||!delta)return;
  var was=(+p.qty||0)>0;
  p.qty=Math.round(((+p.qty||0)+delta)*1000)/1000;
  if(DB&&p.show!==false&&was!==(p.qty>0))pubRef().collection("items").doc(pid).update({available:p.qty>0}).catch(function(){});
  if(DB)DB.collection("products").doc(pid).update({qty:firebase.firestore.FieldValue.increment(delta)}).catch(cloudFail);
  else lsSave();
}
function addLog(type,text){put("logs",uid(),{ts:Date.now(),type:type,text:text,uid:ME.uid,by:ME.name})}

var auth=null,fs=null,unsubs=[],dataSubs=[],pend={},leaving=false;
var ME={uid:"local",email:"",name:"",role:"owner"};
function isOwner(){return ME.role==="owner"}
function canManage(){return ME.role==="owner"||ME.role==="admin"}
function empty(){return {products:{},sales:{},settings:{},logs:{},members:{},shops:{}}}
var SHOP="",shopWatch=null;
function ref(col){return col==="members"||col==="shops"?fs.collection(col):DB.collection(col)}
function pubRef(){return fs.collection("public").doc(SHOP)}
function pubItem(id,p){
  if(!DB||!canManage())return;
  var r=pubRef().collection("items").doc(id);
  (p&&p.show!==false?r.set({name:p.name,price:+p.price||0,img:p.img||"",available:(+p.qty||0)>0}):r.delete()).catch(cloudFail);
}
function pubShop(){if(DB&&canManage())pubRef().set({name:shopName(),cover:settings().cover||""}).catch(cloudFail)}
function useLocal(){DB=null;mode="local";S=empty();lsLoad();loaded={products:true,sales:true,settings:true};renderAll()}
function loadScript(u){return new Promise(function(ok,no){var s=document.createElement("script");s.src=u;s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
function gate(msg,form,out){$("#gate").hidden=false;$("#gMsg").textContent=msg;$("#gForm").hidden=!form;$("#gOut").hidden=!out;$$("dialog[open]").forEach(function(d){d.close()})}
function stopData(){dataSubs.forEach(function(u){u()});dataSubs=[];pend={};DB=null;SHOP="";var k={members:S.members,shops:S.shops};S=empty();S.members=k.members;S.shops=k.shops;loaded={products:false,sales:false,settings:false};st.cart=[];st.last=null;st.err=false;st.who="";resetForm()}
function stopWatch(){if(shopWatch)shopWatch();shopWatch=null}
function stopAll(){unsubs.forEach(function(u){u()});unsubs=[];stopWatch();stopData();S=empty();ME={uid:"",email:"",name:"",role:"none"}}
function openShop(id){
  stopData();SHOP=id;DB=fs.collection("shops").doc(id);mode="cloud";$("#gate").hidden=true;$$("dialog[open]").forEach(function(d){d.close()});
  ["products","sales","settings","logs"].forEach(function(col){
    var q=DB.collection(col);
    if((col==="sales"&&!canManage())||(col==="logs"&&!isOwner()))q=q.where("uid","==",ME.uid);
    dataSubs.push(q.onSnapshot({includeMetadataChanges:true},function(snap){
      pend[col]=snap.metadata.hasPendingWrites;
      var o={};snap.docs.forEach(function(d){o[d.id]=d.data()});S[col]=o;loaded[col]=true;renderAll();
    },function(){st.err=true;loaded[col]=true;renderAll()}));
  });
  setView(st.view);renderAll();
}
function toMap(snap){var o={};snap.docs.forEach(function(d){o[d.id]=d.data()});return o}
function ownerStart(){
  function fail(){gate("تعذر قراءة البيانات. تأكد إن قواعد firestore.rules منشورة وإيميلك مكتوب فيها.",false,true)}
  gate("جاري تحميل المحلات…",false,true);
  unsubs.push(fs.collection("members").onSnapshot(function(s){S.members=toMap(s);renderAll()},fail));
  unsubs.push(fs.collection("shops").onSnapshot({includeMetadataChanges:true},function(s){
    S.shops=toMap(s);var ids=Object.keys(S.shops);
    if(!ids.length){if(!s.metadata.fromCache)fs.collection("shops").doc("main").set({name:"المحل الأول",active:true}).catch(fail);return}
    if(!SHOP||!S.shops[SHOP]){var last="";try{last=localStorage.getItem("shop-last")}catch(e){}openShop(S.shops[last]?last:ids[0])}else renderAll();
  },fail));
}
function onUser(user){
  stopAll();
  if(leaving)return;
  if(!user){gate("الدخول للمصرح لهم فقط",true,false);return}
  if(!user.emailVerified){gate("فعّل الإيميل من الرسالة اللي وصلتلك (راجع Spam)، وبعدين اعمل خروج وادخل تاني.",false,true);return}
  var mail=user.email.toLowerCase();
  if(mail===String(window.OWNER_EMAIL||"").trim().toLowerCase()){ME={uid:user.uid,email:mail,name:"المالك",role:"owner"};ownerStart();return}
  gate("جاري التحقق من الصلاحية…",false,true);
  function deny(){stopWatch();stopData();ME.role="none";gate("حسابك أو محلك غير مفعل. تواصل مع المالك.",false,true)}
  function wait(){if(!navigator.onLine)gate("لازم تتصل بالنت أول مرة للتحقق من حسابك.",false,true)}
  var cur="";
  unsubs.push(fs.collection("members").doc(mail).onSnapshot({includeMetadataChanges:true},function(d){
    var m=d.exists?d.data():null;
    if(!m||!m.active||!m.shop){cur="";if(!d.metadata.fromCache)deny();else wait();return}
    var role=m.role==="admin"?"admin":"cashier",key=role+"|"+m.shop+"|"+m.name;
    if(key===cur)return;
    cur=key;stopWatch();stopData();ME={uid:user.uid,email:mail,name:m.name||mail,role:role};
    shopWatch=fs.collection("shops").doc(m.shop).onSnapshot({includeMetadataChanges:true},function(x){
      var s=x.exists?x.data():null;
      if(!s||!s.active){if(!x.metadata.fromCache){cur="";deny()}else wait();return}
      S.shops={};S.shops[m.shop]=s;
      if(SHOP!==m.shop)openShop(m.shop);else renderAll();
    },function(){cur="";deny()});
  },function(){cur="";deny()}));
}
function startData(){
  var cfg=window.FIREBASE_CONFIG;
  if(!cfg||!cfg.apiKey){useLocal();return}
  stopAll();gate("جاري التحميل…",false,false);
  var base="https://www.gstatic.com/firebasejs/10.12.2/firebase-";
  loadScript(base+"app-compat.js").then(function(){return loadScript(base+"auth-compat.js")}).then(function(){return loadScript(base+"firestore-compat.js")}).then(function(){
    firebase.initializeApp(cfg);auth=firebase.auth();auth.languageCode="ar";
    fs=firebase.firestore();
    fs.enablePersistence({synchronizeTabs:true}).catch(function(){});
    auth.onAuthStateChanged(onUser);
  }).catch(function(){gate("تعذر تحميل نظام الدخول. اتصل بالنت وافتح التطبيق تاني.",false,false)});
}

function shopName(){return (S.settings.main&&S.settings.main.shopName)||(S.shops&&S.shops[SHOP]&&S.shops[SHOP].name)||"اسم المحل"}

/* ---------- الواجهة العامة ---------- */
function renderStatus(){
  var el=$("#status"),cls="dot",txt;
  var waiting=Object.keys(pend).some(function(k){return pend[k]});
  if(mode==="loading"){cls+=" slow";txt="جاري التحميل…"}
  else if(st.err){cls+=" slow";txt="تعذر الاتصال بالبيانات"}
  else if(st.slow){cls+=" slow";txt="تعذر الوصول للبيانات حتى الآن، قد تكون غير محدثة"}
  else if(mode==="cloud"&&!navigator.onLine){cls+=" local";txt="بدون نت: الحفظ على الجهاز وهيترفع لما النت يرجع"}
  else if(mode==="cloud"&&waiting){cls+=" local";txt="جاري رفع العمليات…"}
  else if(mode==="local"){cls+=" local";txt="غير محمي: لسه ما ربطتش Firebase"}
  else txt=ME.name+" · متزامن";
  el.innerHTML='<span class="'+cls+'"></span><span>'+esc(txt)+"</span>";
  var inp=$("#shopName");if(document.activeElement!==inp)inp.value=shopName();
}
function setView(v){
  if((v==="inventory"&&!canManage())||(v==="users"&&!(isOwner()&&mode==="cloud")))v="cashier";
  st.view=v;
  $$("nav button").forEach(function(b){b.setAttribute("aria-selected",b.dataset.view===v?"true":"false")});
  ["cashier","inventory","reports","users"].forEach(function(n){$("#v-"+n).hidden=(n!==v)});
  if(v==="reports")renderReports();
  if(v==="cashier"){setTimeout(function(){try{$("#q").focus()}catch(e){}},0)}
}
function renderAll(){applyLook();applyRole();renderStatus();renderSuggest();renderCart();renderInv();if(st.view==="reports")renderReports()}

/* ---------- الكاشير ---------- */
function plist(){return Object.keys(S.products).map(function(id){var p=S.products[id];return {id:id,name:p.name,barcode:p.barcode||"",price:+p.price||0,cost:+p.cost||0,qty:+p.qty||0,min:+p.min||0,img:p.img||""}})}
function popularity(){var m={};Object.keys(S.sales).forEach(function(k){(S.sales[k].items||[]).forEach(function(i){m[i.pid]=(m[i.pid]||0)+i.qty})});return m}
function matches(q){
  var list=plist(),t=q.trim(),nq=norm(t),pop=popularity();
  if(nq)list=list.filter(function(p){return norm(p.name).indexOf(nq)>=0||(p.barcode&&p.barcode.indexOf(t)>=0)});
  list.sort(function(a,b){return (pop[b.id]||0)-(pop[a.id]||0)||a.name.localeCompare(b.name,"ar")});
  return list.slice(0,18);
}
function renderSuggest(){
  var box=$("#sug");
  if(!loaded.products){box.innerHTML='<div class="empty" style="grid-column:1/-1">جاري تحميل الأصناف…</div>';return}
  if(!Object.keys(S.products).length){
    box.innerHTML='<div class="empty" style="grid-column:1/-1">لا توجد أصناف بعد. أضف أصنافك من تبويب المخزون، أو ابدأ بأصناف تجريبية تعدّلها لاحقًا.<br><button class="btn" data-act="seed">إضافة أصناف تجريبية</button></div>';
    return;
  }
  var m=matches($("#q").value);
  if(!m.length){box.innerHTML='<div class="empty" style="grid-column:1/-1">لا يوجد صنف مطابق</div>';return}
  box.innerHTML=m.map(function(p){
    return '<button class="chip'+(p.qty<=0?" out":"")+'" data-add="'+esc(p.id)+'">'+(p.img?'<img alt="" src="'+esc(p.img)+'">':"")+'<b>'+esc(p.name)+'</b><span class="pr num">'+money(p.price)+'</span><small class="num">'+(p.qty<=0?"نفد من المخزون":"المتاح: "+fmt(p.qty))+"</small></button>";
  }).join("");
}
function addToCart(pid){
  var it=null;st.cart.forEach(function(c){if(c.pid===pid)it=c});
  if(it)it.qty=Math.round((it.qty+1)*1000)/1000;else st.cart.push({pid:pid,qty:1});
  st.last=null;renderCart();
}
function calc(){
  st.cart=st.cart.filter(function(c){return S.products[c.pid]});
  var sub=0,cost=0,rows=st.cart.map(function(c){
    var p=S.products[c.pid],line=(+p.price||0)*c.qty;sub+=line;cost+=(+p.cost||0)*c.qty;return {c:c,p:p,line:line};
  });
  var disc=Math.min(Math.max(num($("#disc").value),0),sub);
  return {rows:rows,sub:sub,cost:cost,disc:disc,total:sub-disc};
}
function renderCart(){
  var t=calc(),box=$("#cart");
  if(!t.rows.length)box.innerHTML='<div class="empty">الفاتورة فارغة. اختر صنفًا أو امسح الباركود.</div>';
  else box.innerHTML=t.rows.map(function(r){
    var over=r.c.qty>(+r.p.qty||0);
    return '<div class="crow"><div class="cname">'+esc(r.p.name)+'<small class="num">'+money(r.p.price)+(over?' <span class="w">· أكبر من المخزون ('+fmt(r.p.qty)+')</span>':"")+'</small></div>'+
      '<div class="qty"><button data-dec="'+esc(r.c.pid)+'" aria-label="إنقاص">−</button><input type="text" inputmode="decimal" data-qty="'+esc(r.c.pid)+'" value="'+fmt(r.c.qty)+'" aria-label="الكمية"><button data-inc="'+esc(r.c.pid)+'" aria-label="زيادة">+</button></div>'+
      '<div class="line num">'+fmt(r.line)+'</div><button class="x" data-rm="'+esc(r.c.pid)+'" aria-label="حذف من الفاتورة">×</button></div>';
  }).join("");
  $("#sub").textContent=fmt(t.sub);
  $("#total").textContent=fmt(t.total);
  var rv=$("#recv").value.trim();
  $("#chg").textContent=rv?fmt(num(rv)-t.total):"—";
  $("#pay").disabled=!t.rows.length||st.busy;
  var rc=$("#receipt");
  if(st.last){rc.hidden=false;rc.innerHTML=receiptHtml(st.last)}else{rc.hidden=true;rc.innerHTML=""}
}
function receiptText(s){
  var L=[shopName(),"فاتورة رقم "+s.no+" · "+dmy(s.ts)+" "+hm(s.ts),"------------------------"];
  s.items.forEach(function(i){L.push(i.name+"  "+fmt(i.qty)+" × "+fmt(i.price)+" = "+fmt(i.qty*i.price))});
  L.push("------------------------");
  if(s.discount>0)L.push("المجموع: "+fmt(s.subtotal),"خصم: "+fmt(s.discount));
  L.push("الإجمالي: "+fmt(s.total)+" ج.م");
  if(s.paid>0)L.push("المدفوع: "+fmt(s.paid),"الباقي: "+fmt(s.paid-s.total));
  L.push("شكرًا لزيارتكم");
  return L.join("\n");
}
function receiptHtml(s){
  var h='<h3>'+esc(shopName())+'</h3><div class="hint" style="text-align:center">فاتورة رقم '+esc(s.no)+" · "+dmy(s.ts)+" "+hm(s.ts)+'</div><hr>';
  s.items.forEach(function(i){h+='<div class="rl"><span>'+esc(i.name)+' <span class="num">× '+fmt(i.qty)+'</span></span><span class="num">'+fmt(i.qty*i.price)+"</span></div>"});
  h+="<hr>";
  if(s.discount>0)h+='<div class="rl"><span>خصم</span><span class="num">'+fmt(s.discount)+"</span></div>";
  h+='<div class="rl"><b>الإجمالي</b><b class="num">'+money(s.total)+"</b></div>";
  if(s.paid>0)h+='<div class="rl"><span>المدفوع</span><span class="num">'+fmt(s.paid)+'</span></div><div class="rl"><span>الباقي</span><span class="num">'+fmt(s.paid-s.total)+"</span></div>";
  h+='<div class="acts"><button class="btn sm" data-act="copyR">نسخ الفاتورة</button><button class="btn sm" data-act="newR">فاتورة جديدة</button></div>';
  return h;
}
function nextNo(){var m=0;Object.keys(S.sales).forEach(function(k){if((S.sales[k].no||0)>m)m=S.sales[k].no});return m+1}
function checkout(){
  var t=calc();
  if(!t.rows.length||st.busy)return;
  var paid=num($("#recv").value);
  if(paid>0&&paid<t.total-0.0001){toast("المبلغ المدفوع أقل من الإجمالي");return}
  st.busy=true;$("#pay").disabled=true;
  var sale={no:nextNo(),ts:Date.now(),
    items:t.rows.map(function(r){return {pid:r.c.pid,name:r.p.name,price:+r.p.price||0,cost:+r.p.cost||0,qty:r.c.qty}}),
    subtotal:t.sub,discount:t.disc,total:t.total,paid:paid,profit:t.total-t.cost,uid:ME.uid,by:ME.name};
  put("sales",uid(),sale).then(function(ok){
    st.busy=false;
    if(ok){t.rows.forEach(function(r){adjustQty(r.c.pid,-r.c.qty)});addLog("بيع","فاتورة "+sale.no+" بقيمة "+money(sale.total));st.cart=[];$("#disc").value="";$("#recv").value="";st.last=sale;toast("تم البيع · "+money(sale.total))}
    renderAll();
  });
}

/* ---------- المخزون ---------- */
function resetForm(){
  st.editing=null;$("#pShow").checked=true;setPImg("");$("#pImg").value="";
  ["pName","pCode","pPrice","pCost","pQty","pMin","pIn"].forEach(function(id){$("#"+id).value=""});
  $("#formTitle").textContent="إضافة صنف";$("#inWrap").hidden=true;$("#cancelP").hidden=true;
}
function editProduct(id){
  var p=S.products[id];if(!p)return;
  st.editing=id;$("#pShow").checked=p.show!==false;setPImg(p.img||"");$("#pImg").value="";
  $("#pName").value=p.name;$("#pCode").value=p.barcode||"";$("#pPrice").value=p.price;$("#pCost").value=p.cost||"";
  $("#pQty").value=p.qty;$("#pMin").value=p.min||"";$("#pIn").value="";
  $("#formTitle").textContent="تعديل: "+p.name;$("#inWrap").hidden=false;$("#cancelP").hidden=false;
  $("#pName").scrollIntoView({block:"center"});$("#pName").focus();
}
function saveProduct(){
  var name=$("#pName").value.trim(),code=$("#pCode").value.trim(),price=num($("#pPrice").value),cost=num($("#pCost").value);
  if(!name){toast("اكتب اسم الصنف");return}
  if(price<=0){toast("اكتب سعر البيع");return}
  if(code){
    var dup=plist().filter(function(p){return p.barcode===code&&p.id!==st.editing})[0];
    if(dup){toast("هذا الباركود مسجل للصنف: "+dup.name);return}
  }
  var id=st.editing||uid();
  var qty=num($("#pQty").value);if(st.editing)qty+=num($("#pIn").value);
  var min=$("#pMin").value.trim()===""?5:num($("#pMin").value);
  var wasEdit=!!st.editing;
  put("products",id,{name:name,barcode:code,price:price,cost:cost,qty:qty,min:min,img:pImg,show:$("#pShow").checked,updated:Date.now()}).then(function(ok){
    if(ok){addLog(wasEdit?"تعديل صنف":"إضافة صنف",name+" · الكمية "+fmt(qty)+" · السعر "+fmt(price));toast(wasEdit?"تم حفظ التعديل":"تمت إضافة الصنف");resetForm();$("#pName").focus()}
    renderAll();
  });
}
function status(p){
  if(p.qty<=0)return '<span class="pill bad">نفد</span>';
  if(p.qty<=p.min)return '<span class="pill warn">ناقص</span>';
  return '<span class="pill good">متوفر</span>';
}
function renderInv(){
  var body=$("#invBody"),em=$("#invEmpty"),all=plist();
  if(!loaded.products){body.innerHTML="";em.innerHTML='<div class="empty">جاري تحميل الأصناف…</div>';$("#invSum").textContent="";return}
  var low=all.filter(function(p){return p.qty<=p.min}).length,val=all.reduce(function(a,p){return a+p.cost*Math.max(p.qty,0)},0);
  $("#invSum").textContent=all.length?(all.length+" صنف · قيمة المخزون بسعر الشراء "+money(val)+" · "+low+" صنف ناقص"):"";
  var q=$("#invQ").value.trim(),nq=norm(q);
  var list=all.filter(function(p){
    if(st.low&&p.qty>p.min)return false;
    return !nq||norm(p.name).indexOf(nq)>=0||(p.barcode&&p.barcode.indexOf(q)>=0);
  }).sort(function(a,b){return a.name.localeCompare(b.name,"ar")});
  body.innerHTML=list.map(function(p){
    var armed=st.armed===p.id;
    return "<tr><td>"+(p.img?'<img class="thumb" alt="" src="'+esc(p.img)+'">':"")+"<b>"+esc(p.name)+"</b>"+(p.barcode?'<small class="num" dir="ltr" style="text-align:right">'+esc(p.barcode)+"</small>":"")+'</td><td class="num">'+fmt(p.price)+'</td><td class="num">'+(p.cost?fmt(p.cost):"—")+'</td><td class="num">'+fmt(p.qty)+"</td><td>"+status(p)+'</td><td style="white-space:nowrap"><button class="btn sm" data-edit="'+esc(p.id)+'">تعديل</button> <button class="btn sm danger'+(armed?" armed":"")+'" data-del="'+esc(p.id)+'">'+(armed?"تأكيد الحذف؟":"حذف")+"</button></td></tr>";
  }).join("");
  if(!all.length)em.innerHTML='<div class="empty">المخزون فارغ. أضف أول صنف من النموذج بالأعلى.<br><button class="btn" data-act="seed">أو ابدأ بأصناف تجريبية</button></div>';
  else if(!list.length)em.innerHTML='<div class="empty">لا توجد نتائج</div>';
  else em.innerHTML="";
}
function seed(){
  if(!canManage())return;
  var items=[["أرز مصري 1 كجم","",38,33,40],["سكر 1 كجم","",32,28,50],["زيت عباد الشمس 800 مل","",78,70,24],["مكرونة 400 جم","",14,11.5,60],["شاي 250 جم","",62,55,30],["لبن علبة 1 لتر","",45,41,36],["بيض (طبق)","",130,118,12],["جبنة رومي ربع كيلو","",75,66,10],["مياه معدنية 1.5 لتر","",8,6,80],["صابون سائل","",55,46,18],["عصير علبة","",12,9,48],["بسكويت","",6,4.5,100]];
  var chain=Promise.resolve(true);
  items.forEach(function(r){chain=chain.then(function(){return put("products",uid(),{name:r[0],barcode:r[1],price:r[2],cost:r[3],qty:r[4],min:5,updated:Date.now(),example:true})})});
  chain.then(function(){toast("أضفنا أصناف تجريبية، عدّل أسعارها أو احذفها");renderAll()});
}

/* ---------- التقارير ---------- */
function rangeStart(r){
  var d=new Date();d.setHours(0,0,0,0);
  if(r==="7")d.setDate(d.getDate()-6);else if(r==="30")d.setDate(d.getDate()-29);else if(r==="all")return 0;
  return d.getTime();
}
function barChart(b){
  var W=600,H=190,pl=8,pr=8,pt=22,pb=26,max=1;
  b.forEach(function(x){if(x.v>max)max=x.v});
  var n=b.length,bw=(W-pl-pr)/n,gap=Math.min(6,bw*0.25);
  var s='<svg class="chart" viewBox="0 0 '+W+" "+H+'" role="img" aria-label="رسم بياني للمبيعات">';
  s+='<line class="gr" x1="'+pl+'" x2="'+(W-pr)+'" y1="'+pt+'" y2="'+pt+'"/><text class="tl" x="'+pl+'" y="'+(pt-6)+'">'+fmt(max)+"</text>";
  s+='<line class="ax" x1="'+pl+'" x2="'+(W-pr)+'" y1="'+(H-pb)+'" y2="'+(H-pb)+'"/>';
  var step=Math.ceil(n/10);
  b.forEach(function(x,i){
    var h=(H-pb-pt)*x.v/max,xx=pl+i*bw+gap/2,y=H-pb-h;
    s+='<rect class="bar" x="'+xx.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+Math.max(1,bw-gap).toFixed(1)+'" height="'+(x.v>0?Math.max(h,1):0).toFixed(1)+'" rx="2"><title>'+esc(x.label)+": "+fmt(x.v)+" ج.م</title></rect>";
    if(i%step===0)s+='<text class="tl" x="'+(xx+(bw-gap)/2).toFixed(1)+'" y="'+(H-8)+'" text-anchor="middle">'+esc(x.label)+"</text>";
  });
  return s+"</svg>";
}
function renderReports(){
  $$("#rangeSeg button").forEach(function(b){b.setAttribute("aria-pressed",b.dataset.r===st.range?"true":"false")});
  if(!loaded.sales){$("#kpis").innerHTML="";$("#chart").innerHTML='<div class="empty">جاري تحميل المبيعات…</div>';return}
  var from=rangeStart(st.range),sales=Object.keys(S.sales).map(function(k){return Object.assign({id:k},S.sales[k])}).filter(function(s){return s.ts>=from&&byWho(s)}).sort(function(a,b){return b.ts-a.ts});
  var tot=0,pr=0;sales.forEach(function(s){tot+=s.total;pr+=s.profit});
  $("#kpis").innerHTML=
    '<div class="kpi main"><span>المبيعات</span><b class="num">'+money(tot)+"</b></div>"+
    (canManage()?'<div class="kpi"><span>صافي الربح</span><b class="num">'+money(pr)+"</b></div>":"")+
    '<div class="kpi"><span>عدد الفواتير</span><b class="num">'+sales.length+"</b></div>"+
    '<div class="kpi"><span>متوسط الفاتورة</span><b class="num">'+money(sales.length?tot/sales.length:0)+"</b></div>";
  var buckets=[],map={};
  if(st.range==="today"){
    $("#chartTitle").textContent="المبيعات بالساعة";
    for(var h=0;h<24;h++){var bk={label:""+h,v:0};buckets.push(bk);map[h]=bk}
    sales.forEach(function(s){map[new Date(s.ts).getHours()].v+=s.total});
  }else{
    $("#chartTitle").textContent="المبيعات باليوم";
    var start=new Date(from||(sales.length?sales[sales.length-1].ts:Date.now()));start.setHours(0,0,0,0);
    var end=new Date();end.setHours(0,0,0,0);
    var minStart=new Date(end);minStart.setDate(minStart.getDate()-59);
    if(start<minStart)start=minStart;
    for(var d=new Date(start);d<=end;d.setDate(d.getDate()+1)){var b2={label:dmy(d.getTime()),v:0};buckets.push(b2);map[dkey(d.getTime())]=b2}
    sales.forEach(function(s){var b3=map[dkey(s.ts)];if(b3)b3.v+=s.total});
  }
  $("#chart").innerHTML=sales.length?barChart(buckets):'<div class="empty">لا توجد مبيعات في هذه الفترة</div>';
  var agg={};
  sales.forEach(function(s){s.items.forEach(function(i){var a=agg[i.name]||(agg[i.name]={n:i.name,q:0,v:0});a.q+=i.qty;a.v+=i.qty*i.price})});
  var top=Object.keys(agg).map(function(k){return agg[k]}).sort(function(a,b){return b.v-a.v}).slice(0,8),mx=top.length?top[0].v:1;
  $("#top").innerHTML=top.length?top.map(function(a){return '<div class="rank"><span>'+esc(a.n)+' <span class="hint num">× '+fmt(a.q)+'</span></span><b class="num">'+fmt(a.v)+'</b><div class="t"><i style="width:'+Math.max(2,a.v/mx*100).toFixed(0)+'%"></i></div></div>'}).join(""):'<div class="empty">لا توجد بيانات</div>';
  var low=plist().filter(function(p){return p.qty<=p.min}).sort(function(a,b){return a.qty-b.qty}).slice(0,10);
  $("#low").innerHTML=low.length?low.map(function(p){return '<div class="inv"><span>'+esc(p.name)+"</span><span>"+status(p)+' <span class="num hint">'+fmt(p.qty)+"</span></span></div>"}).join(""):'<div class="empty">كل الأصناف متوفرة</div>';
  var rec=sales;
  renderLogs();
  $("#recent").innerHTML=rec.length?rec.map(function(s){
    var names=s.items.slice(0,3).map(function(i){return i.name}).join("، ")+(s.items.length>3?" وغيرها":"");
    return '<div class="inv"><span><b>فاتورة '+esc(s.no)+'</b><small>'+dmy(s.ts)+" · "+hm(s.ts)+(isOwner()&&s.by?" · "+esc(s.by):"")+" · "+esc(names)+'</small></span><span><b class="num">'+money(s.total)+'</b>'+(canManage()?' <button class="btn sm" data-inv="'+esc(s.id)+'">تعديل</button>':"")+'</span></div>';
  }).join(""):'<div class="empty">لا توجد فواتير في هذه الفترة</div>';
}

/* ---------- الأحداث ---------- */
$$("nav button").forEach(function(b){b.addEventListener("click",function(){location.hash=b.dataset.view;setView(b.dataset.view)})});
window.addEventListener("hashchange",function(){var v=location.hash.replace("#","");if(v==="cashier"||v==="inventory"||v==="reports"||v==="users")setView(v)});
$("#q").addEventListener("input",renderSuggest);
$("#q").addEventListener("keydown",function(e){
  if(e.key!=="Enter")return;
  e.preventDefault();
  var q=this.value.trim();if(!q)return;
  var byCode=plist().filter(function(p){return p.barcode&&p.barcode===q})[0];
  if(byCode)addToCart(byCode.id);
  else{
    var m=matches(q);
    if(m.length===1)addToCart(m[0].id);
    else if(!m.length){toast("لا يوجد صنف بهذا الاسم أو الباركود");return}
    else{toast("اختر الصنف من القائمة");return}
  }
  this.value="";renderSuggest();
});
$("#sug").addEventListener("click",function(e){
  var a=e.target.closest("[data-add]");if(a){addToCart(a.dataset.add);return}
  if(e.target.closest('[data-act="seed"]'))seed();
});
$("#cart").addEventListener("click",function(e){
  var t=e.target.closest("button");if(!t)return;
  var pid=t.dataset.inc||t.dataset.dec||t.dataset.rm;if(!pid)return;
  var it=null;st.cart.forEach(function(c){if(c.pid===pid)it=c});if(!it)return;
  if(t.dataset.inc)it.qty=Math.round((it.qty+1)*1000)/1000;
  else if(t.dataset.dec)it.qty=Math.max(0,Math.round((it.qty-1)*1000)/1000);
  if(t.dataset.rm||it.qty<=0)st.cart=st.cart.filter(function(c){return c.pid!==pid});
  renderCart();
});
$("#cart").addEventListener("change",function(e){
  var pid=e.target.dataset&&e.target.dataset.qty;if(!pid)return;
  var q=num(e.target.value);
  st.cart=q>0?st.cart.map(function(c){if(c.pid===pid)c.qty=q;return c}):st.cart.filter(function(c){return c.pid!==pid});
  renderCart();
});
$("#disc").addEventListener("input",renderCart);
$("#recv").addEventListener("input",renderCart);
$("#pay").addEventListener("click",checkout);
$("#clear").addEventListener("click",function(){st.cart=[];$("#disc").value="";$("#recv").value="";renderCart()});
$("#receipt").addEventListener("click",function(e){
  var a=e.target.closest("[data-act]");if(!a||!st.last)return;
  if(a.dataset.act==="newR"){st.last=null;renderCart();$("#q").focus()}
  if(a.dataset.act==="copyR"){
    var txt=receiptText(st.last);
    var ok=function(){toast("تم نسخ الفاتورة")};
    var fail=function(){toast("تعذر النسخ التلقائي، حدد النص وانسخه يدويًا")};
    try{navigator.clipboard.writeText(txt).then(ok,fail)}catch(err){fail()}
  }
});
$("#saveP").addEventListener("click",saveProduct);
$("#cancelP").addEventListener("click",resetForm);
$("#v-inventory").addEventListener("keydown",function(e){if(e.key==="Enter"&&e.target.closest(".form"))saveProduct()});
$("#invQ").addEventListener("input",renderInv);
$("#fAll").addEventListener("click",function(){st.low=false;$("#fAll").setAttribute("aria-pressed","true");$("#fLow").setAttribute("aria-pressed","false");renderInv()});
$("#fLow").addEventListener("click",function(){st.low=true;$("#fLow").setAttribute("aria-pressed","true");$("#fAll").setAttribute("aria-pressed","false");renderInv()});
var armT;
$("#v-inventory").addEventListener("click",function(e){
  var ed=e.target.closest("[data-edit]");if(ed){editProduct(ed.dataset.edit);return}
  var dl=e.target.closest("[data-del]");
  if(dl){
    var id=dl.dataset.del;clearTimeout(armT);
    if(st.armed===id){st.armed=null;var nm=S.products[id]?S.products[id].name:"";del("products",id).then(function(ok){if(ok)addLog("حذف صنف",nm);if(ok)toast("تم حذف الصنف");if(st.editing===id)resetForm();renderAll()})}
    else{st.armed=id;armT=setTimeout(function(){st.armed=null;renderInv()},3000);renderInv()}
    return;
  }
  if(e.target.closest('[data-act="seed"]'))seed();
});
$("#rangeSeg").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;st.range=b.dataset.r;renderReports()});
$("#shopName").addEventListener("change",function(){
  var v=this.value.trim()||"اسم المحل";
  saveSetting("shopName",v);
});


/* ---------- الصور ---------- */
var pImg="";
function setPImg(v){pImg=v;$("#pPrevWrap").hidden=!v;if(v)$("#pPrev").src=v;else $("#pPrev").removeAttribute("src")}
function shrink(file,max,done){
  var url=URL.createObjectURL(file),im=new Image();
  im.onload=function(){var k=Math.min(1,max/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(url);done(c.toDataURL("image/jpeg",0.75))};
  im.onerror=function(){URL.revokeObjectURL(url);toast("الملف ليس صورة صالحة")};
  im.src=url;
}
$("#pImg").addEventListener("change",function(){if(this.files[0])shrink(this.files[0],320,setPImg)});
$("#pImgDel").addEventListener("click",function(){setPImg("");$("#pImg").value=""});

/* ---------- الشكل ---------- */
var TK="shop-theme";
function theme(){var t=null;try{t=localStorage.getItem(TK)}catch(e){}return t||document.documentElement.dataset.theme||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")}
function settings(){return Object.assign({},S.settings.main||{})}
function saveSetting(k,v){var m=settings();m[k]=v;put("settings","main",m).then(function(){
  if(k==="shopName"||k==="cover")pubShop();
  if(k==="shopName"&&DB&&isOwner())put("shops",SHOP,Object.assign({},S.shops[SHOP],{name:v}));
  renderAll()})}
function applyLook(){
  var r=document.documentElement,t=theme(),m=settings(),c=(m.colors||{})[t]||{};
  r.dataset.theme=t;
  ["accent","bg","surface","ink"].forEach(function(k){if(c[k])r.style.setProperty("--"+k,c[k]);else r.style.removeProperty("--"+k)});
  $("#themeBtn").textContent=t==="dark"?"☀️ نهاري":"🌙 ليلي";
  var cv=$("#cover"),src=m.cover||"images/cover.svg";if(cv.getAttribute("src")!==src){cv.hidden=false;cv.setAttribute("src",src)}
  [["waNum",sendPref("wa")],["mail",sendPref("mail")||ME.email]].forEach(function(x){var el=$("#"+x[0]);if(document.activeElement!==el)el.value=x[1]||""});
  $("#accInfo").textContent=auth&&auth.currentUser?"مسجل الدخول: "+auth.currentUser.email:"الحماية غير مفعلة. اتبع خطوات README.";
  $("#logout").hidden=!auth;
}
$("#cover").addEventListener("error",function(){this.hidden=true});
$("#themeBtn").addEventListener("click",function(){var t=theme()==="dark"?"light":"dark";try{localStorage.setItem(TK,t)}catch(e){}document.documentElement.dataset.theme=t;applyLook()});
function toHex(v){v=v.trim();return /^#[0-9a-f]{6}$/i.test(v)?v:"#000000"}
$("#colorBtn").addEventListener("click",function(){var cs=getComputedStyle(document.documentElement);$$("[data-c]").forEach(function(i){i.value=toHex(cs.getPropertyValue("--"+i.dataset.c))});$("#colorDlg").showModal()});
$$("[data-c]").forEach(function(i){i.addEventListener("change",function(){var all=Object.assign({},settings().colors),t=theme();all[t]=Object.assign({},all[t]);all[t][i.dataset.c]=i.value;saveSetting("colors",all)})});
$("#resetColors").addEventListener("click",function(){var all=Object.assign({},settings().colors);delete all[theme()];saveSetting("colors",all);$("#colorDlg").close()});
$("#coverUrl").addEventListener("change",function(){var v=this.value.trim();if(/^https:\/\//i.test(v))saveSetting("cover",v);else if(v)toast("الرابط لازم يبدأ بـ https")});
$("#coverFile").addEventListener("change",function(){if(this.files[0])shrink(this.files[0],1100,function(d){saveSetting("cover",d)})});
$("#resetCover").addEventListener("click",function(){saveSetting("cover","")});
$$("[data-close]").forEach(function(b){b.addEventListener("click",function(){b.closest("dialog").close()})});

/* ---------- الحساب ---------- */
$("#accBtn").addEventListener("click",function(){applyLook();$("#accDlg").showModal()});
function authErr(e){var m={"auth/email-already-in-use":"الإيميل له حساب بالفعل، اضغط دخول","auth/weak-password":"كلمة السر لازم 6 حروف على الأقل","auth/invalid-email":"الإيميل غير صحيح","auth/network-request-failed":"لا يوجد اتصال بالنت","auth/too-many-requests":"محاولات كتير، استنى شوية"};$("#gMsg").textContent=m[e.code]||"الإيميل أو كلمة السر غير صحيحة"}
function creds(){return [$("#aMail").value.trim(),$("#aPass").value]}
$("#login").addEventListener("click",function(){var c=creds();auth.signInWithEmailAndPassword(c[0],c[1]).then(function(){$("#aPass").value=""},authErr)});
$("#aPass").addEventListener("keydown",function(e){if(e.key==="Enter")$("#login").click()});
$("#signup").addEventListener("click",function(){var c=creds();auth.createUserWithEmailAndPassword(c[0],c[1]).then(function(r){$("#aPass").value="";return r.user.sendEmailVerification()}).catch(authErr)});
$("#resetPass").addEventListener("click",function(){var m=creds()[0];if(!m){$("#gMsg").textContent="اكتب الإيميل الأول";return}auth.sendPasswordResetEmail(m).then(function(){$("#gMsg").textContent="لو الإيميل مسجل هتوصلك رسالة"},authErr)});
function signOut(){
  if(DB&&(!navigator.onLine||Object.keys(pend).some(function(k){return pend[k]}))){toast("فيه نت مقطوع أو عمليات لسه ما اترفعتش، اتصل بالنت الأول");$("#accDlg").close();return}
  leaving=true;stopAll();gate("جاري الخروج…",false,false);
  function reload(){location.reload()}
  auth.signOut().then(function(){return fs.terminate()}).then(function(){return fs.clearPersistence()}).then(reload,reload);
}
$("#logout").addEventListener("click",signOut);
$("#gOut").addEventListener("click",signOut);

/* ---------- الصلاحيات ---------- */
function sendKey(k){return "shop-send-"+k+"-"+ME.uid}
function sendPref(k){try{return localStorage.getItem(sendKey(k))||""}catch(e){return ""}}
function setSendPref(k,v){try{localStorage.setItem(sendKey(k),v)}catch(e){}}
function byWho(s){return !st.who||s.uid===st.who}
function applyRole(){
  var admin=isOwner()&&mode==="cloud";
  $('nav [data-view="inventory"]').hidden=!canManage();
  $('nav [data-view="users"]').hidden=!admin;
  $("#colorBtn").hidden=!canManage();$("#shopName").readOnly=!canManage();
  $("#dlBackup").hidden=!canManage();$("#upBackup").parentNode.hidden=!canManage();
  $("#menuBtn").hidden=!(mode==="cloud"&&canManage()&&SHOP);
  var pick=$("#shopPick");pick.hidden=!(admin&&SHOP);
  $$('[data-act="seed"]').forEach(function(b){b.hidden=!canManage()});
  var boss=canManage()&&mode==="cloud";
  $("#whoWrap").hidden=!boss;
  if(!boss)return;
  var seen={};Object.keys(S.sales).forEach(function(k){var s=S.sales[k];if(s.uid)seen[s.uid]=s.by||s.uid});
  var sel=$("#who");sel.innerHTML='<option value="">كل المستخدمين</option>'+Object.keys(seen).map(function(u){return '<option value="'+esc(u)+'">'+esc(seen[u])+"</option>"}).join("");
  sel.value=st.who||"";
  if(!admin)return;
  var opts=Object.keys(S.shops).map(function(id){return '<option value="'+esc(id)+'">'+esc(S.shops[id].name)+"</option>"}).join("");
  if(document.activeElement!==pick){pick.innerHTML=opts;pick.value=SHOP}
  var us=$("#uShop");if(document.activeElement!==us){var keep=us.value;us.innerHTML=opts;us.value=S.shops[keep]?keep:SHOP}
  $("#shList").innerHTML=Object.keys(S.shops).map(function(id){var s=S.shops[id];return '<div class="inv"><span><b>'+esc(s.name)+'</b><small>'+(s.active?"مفعل":"موقوف")+'</small></span><button class="btn sm" data-stog="'+esc(id)+'">'+(s.active?"إيقاف":"تفعيل")+"</button></div>"}).join("");
  $("#uList").innerHTML=Object.keys(S.members).map(function(id){var m=S.members[id];return '<div class="inv"><span><b>'+esc(m.name)+'</b><small dir="ltr">'+esc(id)+'</small><small>'+esc(S.shops[m.shop]?S.shops[m.shop].name:"بدون محل")+" · "+(m.role==="admin"?"صاحب محل":"كاشير")+" · "+(m.active?"مفعل":"موقوف")+'</small></span><span class="tools"><button class="btn sm" data-utog="'+esc(id)+'">'+(m.active?"إيقاف":"تفعيل")+'</button><button class="btn sm" data-urole="'+esc(id)+'">تغيير الصلاحية</button><button class="btn sm danger" data-udel="'+esc(id)+'">حذف</button></span></div>'}).join("")||'<div class="empty">مفيش مستخدمين غيرك</div>';
}
$("#who").addEventListener("change",function(){st.who=this.value;renderReports()});
$("#uAdd").addEventListener("click",function(){
  if(!isOwner()||!DB)return;
  var n=$("#uName").value.trim(),m=$("#uMail").value.trim().toLowerCase();
  if(!n||!/^[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+$/.test(m)){toast("اكتب الاسم وإيميل صحيح");return}
  if(!$("#uShop").value){toast("اختار المحل");return}
  put("members",m,{name:n,role:$("#uRole").value,shop:$("#uShop").value,active:true});addLog("مستخدم",n+" · "+m);$("#uName").value=$("#uMail").value="";renderAll();
});
$("#uList").addEventListener("click",function(e){
  var b=e.target.closest("button");if(!b||!isOwner())return;
  var id=b.dataset.utog||b.dataset.urole||b.dataset.udel,m=S.members[id];if(!m)return;
  if(b.dataset.udel){if(!confirm("حذف "+m.name+"؟"))return;del("members",id);addLog("حذف مستخدم",id)}
  else{var n=Object.assign({},m);if(b.dataset.utog)n.active=!m.active;else n.role=m.role==="admin"?"cashier":"admin";put("members",id,n);addLog("تعديل مستخدم",id+" · "+n.role+" · "+(n.active?"مفعل":"موقوف"))}
  renderAll();
});

/* ---------- المحلات والمنيو ---------- */
$("#shopPick").addEventListener("change",function(){if(!isOwner())return;try{localStorage.setItem("shop-last",this.value)}catch(e){}this.blur();openShop(this.value)});
$("#shAdd").addEventListener("click",function(){
  var n=$("#shName").value.trim();if(!isOwner()||!DB||!n){toast("اكتب اسم المحل");return}
  put("shops",uid(),{name:n,active:true});$("#shName").value="";renderAll();
});
$("#shList").addEventListener("click",function(e){
  var b=e.target.closest("[data-stog]");if(!b||!isOwner())return;
  var id=b.dataset.stog,s=S.shops[id];put("shops",id,{name:s.name,active:!s.active});renderAll();
});
function menuUrl(){var u=new URL("catalog.html",location.href);u.search="?shop="+encodeURIComponent(SHOP);return u.href}
function syncMenu(){pubShop();Object.keys(S.products).forEach(function(id){pubItem(id,S.products[id])})}
$("#menuBtn").addEventListener("click",function(){
  if(!loaded.products||!loaded.settings){toast("استنى تحميل البيانات");return}
  syncMenu();var url=menuUrl(),box=$("#qr");
  $("#menuLink").href=url;$("#menuLink").textContent=url;$("#qrName").textContent=shopName();
  box.textContent="جاري تجهيز الكود…";$("#menuDlg").showModal();
  (window.QRCode?Promise.resolve():loadScript("https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js")).then(function(){box.textContent="";new QRCode(box,{text:url,width:240,height:240,correctLevel:QRCode.CorrectLevel.M})}).catch(function(){box.textContent="تعذر تجهيز الكود، اتصل بالنت وحاول تاني"});
});
$("#qrCopy").addEventListener("click",function(){navigator.clipboard.writeText(menuUrl()).then(function(){toast("تم نسخ الرابط")},function(){toast("انسخ الرابط يدويًا")})});
$("#qrSave").addEventListener("click",function(){
  var src=$("#qr canvas");if(!src){toast("الكود لسه ما جهزش");return}
  var c=document.createElement("canvas");c.width=c.height=300;var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,300,300);x.drawImage(src,30,30,240,240);
  var a=document.createElement("a");a.href=c.toDataURL("image/png");a.download="menu-qr.png";document.body.appendChild(a);a.click();a.remove();
});

/* ---------- تعديل الفواتير ---------- */
var E=null;
function eCalc(){var sub=0,cost=0;E.items.forEach(function(i){sub+=i.qty*i.price;cost+=i.qty*(i.cost||0)});var d=Math.min(Math.max(num($("#eDisc").value),0),sub);return {sub:sub,disc:d,total:sub-d,profit:sub-d-cost}}
function eRender(){
  $("#eRows").innerHTML=E.items.map(function(i,n){return '<div class="erow"><span>'+esc(i.name)+'</span><input inputmode="decimal" aria-label="الكمية" data-i="'+n+'" data-f="qty" value="'+i.qty+'"><input inputmode="decimal" aria-label="السعر" data-i="'+n+'" data-f="price" value="'+i.price+'"><button class="x" data-erm="'+n+'" aria-label="حذف">×</button></div>'}).join("");
  eTot();
}
function eTot(){$("#eTotal").textContent="الإجمالي: "+money(eCalc().total)}
function openInvoice(id){
  if(!canManage())return;
  var s=S.sales[id];if(!s)return;
  E=JSON.parse(JSON.stringify(s));E.id=id;
  $("#eTitle").textContent="تعديل فاتورة "+s.no;$("#eDisc").value=s.discount||0;$("#ePaid").value=s.paid||0;$("#eDel").textContent="حذف الفاتورة";E.armed=false;
  $("#eAdd").innerHTML='<option value="">اختر…</option>'+plist().map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.name)+"</option>"}).join("");
  eRender();$("#editDlg").showModal();
}
function stockDiff(oldItems,newItems){var m={};oldItems.forEach(function(i){m[i.pid]=(m[i.pid]||0)+i.qty});newItems.forEach(function(i){m[i.pid]=(m[i.pid]||0)-i.qty});Object.keys(m).forEach(function(k){adjustQty(k,m[k])})}
$("#recent").addEventListener("click",function(e){var b=e.target.closest("[data-inv]");if(b)openInvoice(b.dataset.inv)});
$("#eRows").addEventListener("input",function(e){var t=e.target;if(!t.dataset.f)return;E.items[+t.dataset.i][t.dataset.f]=Math.max(0,num(t.value));eTot()});
$("#eRows").addEventListener("click",function(e){var b=e.target.closest("[data-erm]");if(b){E.items.splice(+b.dataset.erm,1);eRender()}});
$("#eDisc").addEventListener("input",eTot);
$("#eAdd").addEventListener("change",function(){var p=S.products[this.value];if(p){E.items.push({pid:this.value,name:p.name,price:+p.price||0,cost:+p.cost||0,qty:1});eRender()}this.value=""});
$("#eSave").addEventListener("click",function(){
  var old=S.sales[E.id];if(!old){toast("الفاتورة لم تعد موجودة");return}
  var items=E.items.filter(function(i){return i.qty>0});if(!items.length){toast("الفاتورة فارغة، استخدم حذف الفاتورة");return}
  E.items=items;var c=eCalc(),before=old.total,oldItems=old.items;
  var s={no:old.no,ts:old.ts,items:items,subtotal:c.sub,discount:c.disc,total:c.total,paid:num($("#ePaid").value),profit:c.profit,edited:Date.now(),uid:old.uid||ME.uid,by:old.by||ME.name};
  put("sales",E.id,s).then(function(ok){if(!ok)return;stockDiff(oldItems,items);addLog("تعديل فاتورة","فاتورة "+s.no+" من "+money(before)+" إلى "+money(s.total));st.last=null;$("#editDlg").close();toast("تم تعديل الفاتورة");renderAll()});
});
$("#eDel").addEventListener("click",function(){
  if(!E.armed){E.armed=true;this.textContent="اضغط للتأكيد";return}
  var old=S.sales[E.id];if(!old)return;
  del("sales",E.id).then(function(ok){if(!ok)return;stockDiff(old.items,[]);addLog("حذف فاتورة","فاتورة "+old.no+" بقيمة "+money(old.total));st.last=null;$("#editDlg").close();renderAll()});
});

/* ---------- الإرسال والملفات ---------- */
function rangeSales(){var f=rangeStart(st.range);return Object.keys(S.sales).map(function(k){return S.sales[k]}).filter(function(s){return s.ts>=f&&byWho(s)}).sort(function(a,b){return a.ts-b.ts})}
function csv(rows){return "﻿"+rows.map(function(r){return r.map(function(v){var s=String(v==null?"":v);if(typeof v==="string"&&/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}).join(",")}).join("\r\n")}
function download(name,text,type){var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:type}));a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},2000)}
function invoicesCsv(){var r=[["رقم الفاتورة","التاريخ","الصنف","الكمية","السعر","إجمالي الصنف","خصم الفاتورة","إجمالي الفاتورة","المدفوع"]];rangeSales().forEach(function(s){s.items.forEach(function(i){r.push([s.no,new Date(s.ts).toLocaleString("en-GB"),i.name,i.qty,i.price,i.qty*i.price,s.discount,s.total,s.paid])})});return csv(r)}
function summary(max){
  var l=rangeSales(),t=0;l.forEach(function(s){t+=s.total});
  var out=shopName()+"\nعدد الفواتير: "+l.length+"\nالإجمالي: "+money(t)+"\n";
  for(var i=l.length-1;i>=0;i--){var line="\nفاتورة "+l[i].no+" · "+dmy(l[i].ts)+" · "+money(l[i].total);if(encodeURIComponent(out+line).length>max){out+="\n… الباقي في الملف";break}out+=line}
  return out;
}
$("#waNum").addEventListener("change",function(){setSendPref("wa",this.value.replace(/\D/g,""))});
$("#mail").addEventListener("change",function(){setSendPref("mail",this.value.trim())});
$("#sendWa").addEventListener("click",function(){window.open("https://wa.me/"+$("#waNum").value.replace(/\D/g,"")+"?text="+encodeURIComponent(summary(5000)),"_blank")});
$("#sendMail").addEventListener("click",function(){location.href="mailto:"+encodeURIComponent($("#mail").value.trim()).replace("%40","@")+"?subject="+encodeURIComponent("فواتير "+shopName())+"&body="+encodeURIComponent(summary(1600))});
$("#shareFile").addEventListener("click",function(){
  if(!rangeSales().length){toast("لا توجد فواتير في هذه الفترة");return}
  var text=invoicesCsv();
  try{var f=new File([text],"invoices.csv",{type:"text/csv"});if(navigator.canShare&&navigator.canShare({files:[f]})){navigator.share({files:[f],title:"فواتير "+shopName()}).catch(function(e){if(e.name!=="AbortError")download("invoices.csv",text,"text/csv")});return}}catch(e){}
  download("invoices.csv",text,"text/csv");toast("تم تحميل الملف، أرفقه في الإيميل أو الواتساب");
});
function logs(){return Object.keys(S.logs).map(function(k){return S.logs[k]}).sort(function(a,b){return b.ts-a.ts})}
function renderLogs(){$("#logList").innerHTML=logs().slice(0,10).map(function(l){return '<div class="inv"><span><b>'+esc(l.type)+"</b><small>"+(isOwner()&&l.by?esc(l.by)+" · ":"")+esc(l.text)+'</small></span><small class="num">'+dmy(l.ts)+" "+hm(l.ts)+"</small></div>"}).join("")||'<div class="empty">لا توجد عمليات بعد</div>'}
$("#dlLog").addEventListener("click",function(){download("operations.csv",csv([["التاريخ","المستخدم","العملية","التفاصيل"]].concat(logs().map(function(l){return [new Date(l.ts).toLocaleString("en-GB"),l.by||"",l.type,l.text]}))),"text/csv")});
$("#dlBackup").addEventListener("click",function(){download("shop-backup.json",JSON.stringify(S),"application/json")});
$("#upBackup").addEventListener("change",function(){
  var f=this.files[0],input=this;if(!f||!canManage())return;
  f.text().then(function(t){
    var d=JSON.parse(t);if(!d||!d.products||!d.sales)throw 0;
    ["products","sales","settings"].concat(!DB||isOwner()?["logs"]:[]).forEach(function(c){Object.keys(d[c]||{}).forEach(function(id){var v=d[c][id];if(DB&&(c==="sales"||c==="logs")&&!v.uid){v.uid=ME.uid;v.by=ME.name}put(c,id,v)})});
    toast("تم استرجاع النسخة");renderAll();
  }).catch(function(){toast("ملف النسخة غير صالح")});
  input.value="";
});

/* ---------- التطبيق والعمل بدون نت ---------- */
window.addEventListener("online",renderStatus);
window.addEventListener("offline",renderStatus);
if("serviceWorker" in navigator&&location.protocol!=="file:")navigator.serviceWorker.register("sw.js").catch(function(){});
var installEv=null;
window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();installEv=e;$("#installBtn").hidden=false});
$("#installBtn").addEventListener("click",function(){if(!installEv)return;installEv.prompt();installEv=null;this.hidden=true});

var h0=location.hash.replace("#","");
setView(h0==="inventory"||h0==="reports"?h0:"cashier");
renderAll();
startData();
})();
