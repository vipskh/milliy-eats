// The Eats admin page (/admin/eats): one HTML file, no build, no library. It talks to /admin/api/eats/* with the same admin password as /admin
// (kept in sessionStorage under the same key). The restaurant's work (accept, ready, the kitchen ticket, the menu and the stock) is here too.
// The script below uses no backticks and no dollar-brace: it sits inside a template string.
export const EATS_ADMIN_HTML = String.raw`<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Milliy Eats admin</title><style>
:root{color-scheme:light dark;--b:#d0d4da;--bg:#fff;--fg:#1b1f24;--mut:#667;--ok:#1a7f4b;--err:#c0392b}@media(prefers-color-scheme:dark){:root{--b:#3a3f47;--bg:#16181c;--fg:#e6e8eb;--mut:#99a}}
body{margin:0;padding:16px;font:14px system-ui,sans-serif;background:var(--bg);color:var(--fg)}main{max-width:1100px;margin:auto}
h1{font-size:20px}h2{font-size:16px;margin-top:28px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid var(--b);padding:6px 4px;text-align:left;vertical-align:top}
.w{overflow-x:auto}input,select,button,textarea{font:inherit;padding:6px 8px;border:1px solid var(--b);border-radius:6px;background:var(--bg);color:var(--fg)}
td input{width:90px}td input.n{width:150px}button{cursor:pointer}button.p{background:var(--ok);color:#fff;border-color:var(--ok)}button.d{color:var(--err)}.mut{color:var(--mut)}
.row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0;align-items:center}#err{color:var(--err);min-height:18px}.tag{display:inline-block;padding:1px 8px;border-radius:10px;border:1px solid var(--b);font-size:12px}
.tag.PLACED{border-color:#d68a00;color:#d68a00}.tag.DELIVERED{border-color:var(--ok);color:var(--ok)}.tag.CANCELLED{border-color:var(--err);color:var(--err)}
nav a{margin-right:12px}
</style></head><body><main>
<h1>Milliy Eats admin</h1><nav><a href="/admin">Taksi admin</a></nav><div id="err"></div>
<div id="login" class="row"><input id="pw" type="password" placeholder="Parol"><button class="p" id="go">Kirish</button></div>
<div id="app" hidden>
<h2>Buyurtmalar <span class="mut" id="ostate"></span></h2>
<div class="row"><select id="ofilter"><option value="">Hammasi</option><option>PLACED</option><option>ACCEPTED</option><option>READY</option><option>ASSIGNED</option><option>PICKED</option><option>DELIVERED</option><option>CANCELLED</option></select><button id="orefresh">Yangilash</button><label class="mut"><input type="checkbox" id="oauto" checked> har 5 soniyada</label></div>
<div class="w"><table id="orders"></table></div>

<h2>Restoranlar</h2><div class="w"><table id="rests"></table></div>
<div class="row"><input id="rname" placeholder="Nomi" size="16"><input id="raddr" placeholder="Manzil" size="22"><input id="rlat" placeholder="lat 41.31" size="9"><input id="rlng" placeholder="lng 69.28" size="9"><input id="rcu" placeholder="oshxonalar: pizza,coffee" size="22"><button class="p" id="radd">Restoran qo'shish</button></div>
<div class="row mut" id="cuisines"></div>

<h2>Menyu</h2>
<div class="row"><select id="mrest"></select><button id="mload">Ko'rsatish</button></div>
<div class="w"><table id="items"></table></div>
<div class="row"><select id="isec"></select><input id="iname" placeholder="Taom nomi" size="18"><input id="iprice" type="number" placeholder="Narx (so'm)" style="width:120px"><input id="iimg" placeholder="Rasm havolasi" size="24"><input id="idesc" placeholder="Tavsif" size="24"><button class="p" id="iadd">Taom qo'shish</button></div>
<div class="row"><input id="stitle" placeholder="Yangi bo'lim nomi" size="18"><button id="sadd">Bo'lim qo'shish</button></div>

<h2>Aksiyalar va promo kodlar</h2><div class="w"><table id="offers"></table></div>
<div class="row"><input id="ocode" placeholder="KOD (bo'sh = avtomatik)" size="14"><input id="otitle" placeholder="Nomi" size="18"><select id="okind"><option value="percent">foiz</option><option value="amount">summa</option><option value="free_delivery">yetkazish bepul</option></select><input id="oval" type="number" placeholder="qiymat" style="width:90px"><input id="omin" type="number" placeholder="eng kam buyurtma" style="width:140px"><input id="orest" type="number" placeholder="restoran id (bo'sh = hammasi)" style="width:200px"><button class="p" id="oadd">Qo'shish</button></div>

<h2>Eng yaqin bo'sh kuryerlar</h2>
<div class="row"><input id="clat" placeholder="lat" size="9" value="41.311"><input id="clng" placeholder="lng" size="9" value="69.28"><input id="ckm" type="number" placeholder="km" style="width:70px" value="15"><button id="cgo">Qidirish</button></div>
<div class="w"><table id="couriers"></table></div>

<h2>Hisobotlar</h2><div class="row"><button id="rep">Yangilash</button></div>
<h3>Reyting</h3><div class="w"><table id="rrat"></table></div>
<h3>Kunlik tushum (Toshkent vaqti)</h3><div class="w"><table id="rrev"></table></div>
<h3>Ochiq buyurtmalar</h3><div class="w"><table id="ropen"></table></div>
<h3>Bosqichlar (daqiqa)</h3><div class="w"><table id="rst"></table></div>
</div></main><script>
var $=function(id){return document.getElementById(id)};var pw=sessionStorage.getItem('pw')||'';var RESTS=[];var CUIS=[];var MENU=null;
var api=function(m,p,b){return fetch('/admin/api/'+p,{method:m,headers:{'Content-Type':'application/json',Authorization:'Bearer '+pw},body:b?JSON.stringify(b):undefined}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error((j.error&&j.error.message)||r.status);return j})})};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
var money=function(n){return String(Math.round(n||0)).replace(/\B(?=(\d{3})+(?!\d))/g,' ')};
var when=function(t){if(!t)return '';var d=new Date(t*1000);return d.toLocaleString('uz',{hour12:false,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})};
var act=function(f){return function(){var a=arguments;$('err').textContent='';return Promise.resolve().then(function(){return f.apply(null,a)}).catch(function(e){$('err').textContent=e.message})}};
var tbl=function(id,head,rows){$(id).innerHTML='<tr>'+head.map(function(h){return '<th>'+esc(h)+'</th>'}).join('')+'</tr>'+rows.join('')};

function signedIn(ok){$('login').hidden=ok;$('app').hidden=!ok}
function loadAll(){return api('GET','eats/restaurants').then(function(r){RESTS=r.restaurants;CUIS=r.cuisines;signedIn(true);$('cuisines').textContent='Oshxona kodlari: '+CUIS.map(function(c){return c.code}).join(', ');
  $('mrest').innerHTML=RESTS.map(function(x){return '<option value="'+x.id+'">'+esc(x.name)+'</option>'}).join('');drawRests();return Promise.all([loadOrders(),loadOffers(),MENU?loadMenu(MENU.rid):Promise.resolve()])}).catch(function(e){signedIn(false);$('err').textContent=pw?e.message:''})}

// ---- orders
var NEXT={PLACED:['ACCEPTED'],ACCEPTED:['READY'],READY:['PICKED','DELIVERED'],ASSIGNED:['PICKED'],PICKED:['DELIVERED']};
var LBL={ACCEPTED:'Qabul qilish',READY:'Tayyor',PICKED:'Olib ketildi',DELIVERED:'Yetkazildi'};
function loadOrders(){var f=$('ofilter').value;return api('GET','eats/orders'+(f?'?status='+f:'')).then(function(r){
  tbl('orders',['№','Restoran','Mijoz','Holat','Jami','Vaqt','Kuryer safari',''],r.orders.map(function(o){
    var b=(NEXT[o.status]||[]).map(function(s){return '<button data-st="'+o.id+':'+s+'">'+LBL[s]+'</button>'}).join(' ');
    var open=['PLACED','ACCEPTED','READY','ASSIGNED','PICKED'].indexOf(o.status)>=0;
    return '<tr><td>'+esc(o.number)+'</td><td>'+esc(o.restaurant)+'</td><td>'+esc(o.phone)+'</td><td><span class="tag '+o.status+'">'+o.status+'</span></td><td>'+money(o.total)+'</td><td>'+when(o.created_at)+'</td><td>'+(o.booking_id?'T'+(1000+o.booking_id):(o.status==='READY'?'<button data-dp="'+o.id+'">Kuryer qidirish</button>':''))+'</td><td>'+b+(open?' <button class="d" data-cx="'+o.id+'">Bekor</button>':'')+' <button data-tk="'+o.id+'">Chek</button></td></tr>'}));
  $('ostate').textContent='('+r.orders.length+' ta, '+new Date().toLocaleTimeString('uz',{hour12:false})+')'})}
$('orders').addEventListener('click',function(e){var t=e.target;
  if(t.dataset.st){var p=t.dataset.st.split(':');act(function(){return api('POST','eats/orders/'+p[0]+'/status',{status:p[1]}).then(loadOrders)})()}
  else if(t.dataset.cx){var why=prompt('Bekor qilish sababi','Restoran bekor qildi');if(why===null)return;act(function(){return api('POST','eats/orders/'+t.dataset.cx+'/status',{status:'CANCELLED',reason:why}).then(loadOrders)})()}
  else if(t.dataset.dp){act(function(){return api('POST','eats/orders/'+t.dataset.dp+'/dispatch',{}).then(loadOrders)})()}
  else if(t.dataset.tk){ticket(t.dataset.tk)}});
$('ofilter').onchange=act(loadOrders);$('orefresh').onclick=act(loadOrders);
setInterval(function(){if(!$('app').hidden&&$('oauto').checked)act(loadOrders)()},5000);

// the kitchen ticket: the order's lines and notes on a page made for the printer
function ticket(id){api('GET','eats/orders/'+id).then(function(r){var o=r.order;var w=window.open('','_blank','width=380,height=640');if(!w){$('err').textContent='Oyna ochilmadi (brauzer to‘sdi)';return}
  var rows=r.items.map(function(i){return '<tr><td><b>'+i.qty+' ×</b></td><td>'+esc(i.name)+(i.options?'<br><small>'+esc(i.options)+'</small>':'')+(i.note?'<br><small><i>“'+esc(i.note)+'”</i></small>':'')+'</td></tr>'}).join('');
  w.document.write('<!doctype html><meta charset="utf-8"><title>'+esc(o.number)+'</title><style>body{font:14px monospace;margin:10px}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse}td{padding:4px 0;border-bottom:1px dashed #000}small{color:#444}@media print{button{display:none}}</style>'
  +'<h1>'+esc(o.number)+'</h1><div>'+esc(o.restaurant)+'</div><div>'+when(o.created_at)+'</div><hr><table>'+rows+'</table><hr>'
  +(o.note?'<div><b>Izoh:</b> '+esc(o.note)+'</div>':'')+(o.utensils?'<div>Qoshiq-vilka: '+o.utensils+'</div>':'')
  +'<div>Mijoz: '+esc(o.phone)+'</div><div>Manzil: '+esc(o.address)+'</div><div><b>Naqd olinadi: '+money(o.total)+' so‘m</b></div><br><button onclick="print()">Chop etish</button>');w.document.close()}).catch(function(e){$('err').textContent=e.message})}

// ---- restaurants
function drawRests(){tbl('rests',['id','Nomi','Oshxona','Buyurtma','Reyting','Komissiya %','Ochiq','Faol','Hamyon','Hamyon: summa','Izoh',''],RESTS.map(function(r){
  return '<tr><td>'+r.id+'</td><td><input class="n" data-f="name" data-id="'+r.id+'" value="'+esc(r.name)+'"></td><td>'+esc(r.cuisines||'')+'</td><td>'+r.orders+'</td><td>'+(r.review_count?(r.rating_avg+' ('+r.review_count+')'):'—')+'</td>'
  +'<td><input type="number" style="width:60px" data-f="commission_pct" data-id="'+r.id+'" value="'+r.commission_pct+'"></td>'
  +'<td><input type="checkbox" data-f="is_open" data-id="'+r.id+'"'+(r.is_open?' checked':'')+'></td><td><input type="checkbox" data-f="is_active" data-id="'+r.id+'"'+(r.is_active?' checked':'')+'></td>'
  +'<td>'+money(r.wallet_balance)+'</td><td><input type="number" id="wa'+r.id+'" style="width:90px" placeholder="so‘m"></td><td><input id="wn'+r.id+'" style="width:110px" placeholder="izoh"></td>'
  +'<td><button data-save="'+r.id+'">Saqlash</button> <button data-top="'+r.id+'">Hamyonni to‘ldirish</button></td></tr>'}))}
$('rests').addEventListener('click',function(e){var t=e.target;var id=t.dataset.save||t.dataset.top;if(!id)return;
  act(function(){
    if(t.dataset.save){var b={};document.querySelectorAll('[data-id="'+id+'"]').forEach(function(i){b[i.dataset.f]=i.type==='checkbox'?(i.checked?1:0):(i.type==='number'?Number(i.value):i.value)});return api('PUT','eats/restaurants/'+id,b).then(loadAll)}
    var amt=Number($('wa'+id).value);if(!amt)throw new Error('Summani kiriting');
    // the restaurant pays its commission in: the balance goes up (it goes down by itself when an order is delivered)
    return api('POST','eats/restaurants/'+id+'/wallet',{kind:'topup',amount:Math.abs(amt),note:$('wn'+id).value}).then(loadAll)})()});
$('radd').onclick=act(function(){return api('POST','eats/restaurants',{name:$('rname').value,address:$('raddr').value,lat:Number($('rlat').value),lng:Number($('rlng').value),cuisines:$('rcu').value.split(',').map(function(s){return s.trim()}).filter(Boolean)}).then(function(){['rname','raddr','rlat','rlng','rcu'].forEach(function(i){$(i).value=''});return loadAll()})});

// ---- menu
function loadMenu(rid){return api('GET','eats/restaurants/'+rid+'/menu').then(function(m){MENU={rid:rid,sections:m.sections,items:m.items,options:m.options};
  $('isec').innerHTML=m.sections.map(function(s){return '<option value="'+s.id+'">'+esc(s.title)+'</option>'}).join('');
  var st={};m.sections.forEach(function(s){st[s.id]=s.title});
  tbl('items',['id','Bo‘lim','Nomi','Narx','Mavjud','Tanlovlar',''],m.items.map(function(i){var o=m.options.filter(function(x){return x.item_id===i.id}).map(function(x){return esc(x.title)+(x.price_delta?' ('+(x.price_delta>0?'+':'')+money(x.price_delta)+')':'')}).join(', ');
    return '<tr><td>'+i.id+'</td><td>'+esc(st[i.section_id]||'')+'</td><td><input class="n" data-i="name" data-id="'+i.id+'" value="'+esc(i.name)+'"></td><td><input type="number" style="width:90px" data-i="price" data-id="'+i.id+'" value="'+i.price+'"></td><td><input type="checkbox" data-i="is_available" data-id="'+i.id+'"'+(i.is_available?' checked':'')+'></td><td class="mut">'+o+'</td><td><button data-isave="'+i.id+'">Saqlash</button> <button class="d" data-idel="'+i.id+'">O‘chirish</button></td></tr>'}))})}
$('mload').onclick=act(function(){return loadMenu($('mrest').value)});
$('items').addEventListener('click',function(e){var t=e.target;
  if(t.dataset.isave){act(function(){var b={};document.querySelectorAll('[data-i][data-id="'+t.dataset.isave+'"]').forEach(function(i){b[i.dataset.i]=i.type==='checkbox'?(i.checked?1:0):(i.type==='number'?Number(i.value):i.value)});return api('PUT','eats/items/'+t.dataset.isave,b).then(function(){return loadMenu(MENU.rid)})})()}
  else if(t.dataset.idel){if(!confirm('Taom o‘chirilsinmi? Eski cheklar saqlanadi.'))return;act(function(){return api('DELETE','eats/items/'+t.dataset.idel).then(function(){return loadMenu(MENU.rid)})})()}});
$('iadd').onclick=act(function(){if(!MENU)throw new Error('Avval restoranni tanlab Ko‘rsatish ni bosing');return api('POST','eats/restaurants/'+MENU.rid+'/items',{section_id:Number($('isec').value)||null,name:$('iname').value,price:Number($('iprice').value),image:$('iimg').value,description:$('idesc').value}).then(function(){['iname','iprice','iimg','idesc'].forEach(function(i){$(i).value=''});return loadMenu(MENU.rid)})});
$('sadd').onclick=act(function(){if(!MENU)throw new Error('Avval restoranni tanlab Ko‘rsatish ni bosing');return api('POST','eats/restaurants/'+MENU.rid+'/sections',{title:$('stitle').value}).then(function(){$('stitle').value='';return loadMenu(MENU.rid)})});

// ---- offers and promo codes
function loadOffers(){return api('GET','eats/offers').then(function(r){tbl('offers',['id','Restoran','Kod','Nomi','Turi','Qiymat','Eng kam','Faol'],r.offers.map(function(o){
  return '<tr><td>'+o.id+'</td><td>'+(o.restaurant_id||'hammasi')+'</td><td>'+esc(o.code||'(avtomatik)')+'</td><td>'+esc(o.title)+'</td><td>'+o.kind+'</td><td>'+o.value+'</td><td>'+money(o.min_order)+'</td><td><input type="checkbox" data-of="'+o.id+'"'+(o.is_active?' checked':'')+'></td></tr>'}))})}
$('offers').addEventListener('change',function(e){var t=e.target;if(t.dataset.of)act(function(){return api('PUT','eats/offers/'+t.dataset.of,{is_active:t.checked?1:0}).then(loadOffers)})()});
$('oadd').onclick=act(function(){return api('POST','eats/offers',{code:$('ocode').value,title:$('otitle').value,kind:$('okind').value,value:Number($('oval').value)||0,min_order:Number($('omin').value)||0,restaurant_id:$('orest').value?Number($('orest').value):null}).then(function(){['ocode','otitle','oval','omin','orest'].forEach(function(i){$(i).value=''});return loadOffers()})});

// ---- the nearest free couriers (Q6)
$('cgo').onclick=act(function(){return api('GET','eats/couriers-near?lat='+$('clat').value+'&lng='+$('clng').value+'&km='+$('ckm').value).then(function(r){tbl('couriers',['Ism','Telefon','Davlat raqami','Masofa (m)','Joy yangilangan'],r.couriers.map(function(c){return '<tr><td>'+esc(c.name)+'</td><td>'+esc(c.phone)+'</td><td>'+esc(c.plate)+'</td><td>'+c.distance_m+'</td><td>'+when(c.located_at)+'</td></tr>'}));if(!r.couriers.length)$('couriers').innerHTML='<tr><td class="mut">Bo‘sh kuryer yo‘q</td></tr>'})});

// ---- reports (the views)
$('rep').onclick=act(function(){return api('GET','eats/reports').then(function(r){
  tbl('rrat',['Restoran','Sharhlar','O‘rtacha baho'],r.ratings.map(function(x){return '<tr><td>'+esc(x.name)+'</td><td>'+x.review_count+'</td><td>'+(x.rating_avg==null?'—':x.rating_avg)+'</td></tr>'}));
  tbl('rrev',['Kun','Restoran id','Buyurtma','Tushum (taom)','O‘rtacha chek'],r.daily_revenue.map(function(x){return '<tr><td>'+x.day+'</td><td>'+x.restaurant_id+'</td><td>'+x.orders+'</td><td>'+money(x.revenue)+'</td><td>'+money(x.avg_order)+'</td></tr>'}));
  tbl('ropen',['№','Restoran','Mijoz','Holat','Jami','Kuryer id','Safar holati'],r.open_orders.map(function(x){return '<tr><td>'+esc(x.number)+'</td><td>'+esc(x.restaurant_name)+'</td><td>'+esc(x.customer_phone)+'</td><td>'+x.status+'</td><td>'+money(x.total)+'</td><td>'+(x.courier_id||'')+'</td><td>'+esc(x.booking_status||'')+'</td></tr>'}));
  tbl('rst',['Buyurtma','Restoran qabul qilguncha','Tayyorlash','Kuryer'],r.stage_minutes.map(function(x){return '<tr><td>'+esc(x.number)+'</td><td>'+x.wait_for_restaurant+'</td><td>'+x.cooking+'</td><td>'+x.courier+'</td></tr>'}))})});

$('go').onclick=function(){pw=$('pw').value;sessionStorage.setItem('pw',pw);loadAll().then(function(){if(!$('app').hidden)$('rep').click()})};
$('pw').onkeydown=function(e){if(e.key==='Enter')$('go').click()};
if(pw)loadAll().then(function(){if(!$('app').hidden)$('rep').click()});
</script></body></html>`;
