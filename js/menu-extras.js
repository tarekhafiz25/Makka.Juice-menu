(function(){
'use strict';
function q(s,r){return (r||document).querySelector(s)}
function qa(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function toast(msg){var t=q('#mkToast');if(!t){t=document.createElement('div');t.id='mkToast';t.style.cssText='position:fixed;bottom:70px;right:50%;transform:translateX(50%);background:#0b3d20;color:#fff;padding:10px 18px;border-radius:12px;z-index:10005;font-size:15px;max-width:90vw;text-align:center';document.body.appendChild(t)}t.textContent=msg;t.style.display='block';clearTimeout(t._h);t._h=setTimeout(function(){t.style.display='none'},2600)}
var css='#mkDrawer{position:fixed;top:0;right:0;height:100dvh;width:min(85vw,320px);background:#fff;z-index:10001;transform:translateX(105%);transition:transform .25s ease;overflow-y:auto;padding:16px;box-shadow:-4px 0 24px rgba(0,0,0,.25);box-sizing:border-box}#mkDrawer.open{transform:none}#mkOverlay{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:10000;display:none}#mkOverlay.show{display:block}.mkItem{display:flex;align-items:center;gap:10px;width:100%;text-align:right;background:none;border:0;border-bottom:1px solid #e5efe7;padding:13px 4px;font-size:16px;color:#0b3d20;cursor:pointer;box-sizing:border-box;text-decoration:none;font-family:inherit}#mkBottomBar{position:fixed;bottom:0;left:0;right:0;z-index:9999;background:#0b3d20;display:flex;box-sizing:border-box}#mkBottomBar button{flex:1;background:none;border:0;color:#fff;font-size:15px;padding:12px 4px;cursor:pointer;min-width:0;font-family:inherit}#mkBottomBar button:active{background:#14532d}#mkChips{display:flex;gap:8px;overflow-x:auto;padding:10px 12px;box-sizing:border-box;max-width:100%}.mkChip{flex:0 0 auto;background:#eef6f0;border:1px solid #0b3d20;color:#0b3d20;border-radius:999px;padding:7px 14px;font-size:15px;cursor:pointer;white-space:nowrap;font-family:inherit}.mkVoice{background:#0b3d20;color:#fff;border:0;border-radius:10px;padding:9px 12px;font-size:15px;cursor:pointer;flex:0 0 auto;font-family:inherit}#mobileBottomNav,.mobile-bottom-nav,#floatingCartBar,.floating-cart-bar{display:none!important}.promos-strip{grid-template-columns:minmax(0,1fr)!important;max-width:100%!important;box-sizing:border-box!important}.promo-card{flex-wrap:wrap!important;max-width:100%!important;box-sizing:border-box!important}.promo-card>*{min-width:0!important}.promo-code-btn{white-space:normal!important;overflow-wrap:anywhere;flex-shrink:1!important}#liveOffers{max-width:calc(100vw - 24px)!important;box-sizing:border-box!important}#liveOffers .card{max-width:100%!important;box-sizing:border-box!important;overflow-wrap:anywhere}#liveOffers .code{max-width:100%!important;white-space:normal!important;overflow-wrap:anywhere}@media(max-width:640px){html,body{overflow-x:hidden!important;max-width:100vw!important}.promo-card{flex-direction:column!important;align-items:flex-start!important}img{max-width:100%!important;height:auto}table{display:block;overflow-x:auto;max-width:100%}}body{padding-bottom:56px}';
function addCss(){if(q('#mkExtrasCss'))return;var s=document.createElement('style');s.id='mkExtrasCss';s.textContent=css;document.head.appendChild(s)}
function hideOriginals(){qa('#mobileBottomNav,.mobile-bottom-nav,#floatingCartBar,.floating-cart-bar').forEach(function(e){e.style.setProperty('display','none','important')})}
function clickText(txt){var els=qa('button,a,[role="button"]');for(var i=0;i<els.length;i++){var t=(els[i].innerText||els[i].textContent||'').trim();if(t.indexOf(txt)>=0){els[i].click();return true}}return false}
function scrollToEl(el){if(el)el.scrollIntoView({behavior:'smooth',block:'start'})}
function scrollHead(txt){var hs=qa('h1,h2,h3,h4,[class*="section-title"],[class*="cat-title"]');for(var i=0;i<hs.length;i++){if((hs[i].innerText||'').indexOf(txt)>=0){scrollToEl(hs[i]);return true}}return false}
function openCart(){var b=qa('button');for(var i=0;i<b.length;i++){var al=b[i].getAttribute('aria-label')||'';if(al.indexOf('سلة')>=0){b[i].click();return true}}return clickText('عرض السلة')}
function lastOrder(){try{if(window.Store&&Store.getOrderById&&Store.getLastOrderId){var o=Store.getOrderById(Store.getLastOrderId());if(o)return o}var id=localStorage.getItem('makka_v3_last_order_id');var list=JSON.parse(localStorage.getItem('makka_v2_orders')||'[]');if(id){for(var i=0;i<list.length;i++)if(list[i].id===id)return list[i]}return list[0]||null}catch(e){return null}}
function reorder(){var o=lastOrder();if(!o){toast('لا يوجد طلب سابق محفوظ');return}var items=o.items||o.lines||o.cartItems||o.cart||[];if(!items.length){toast('تعذر قراءة عناصر آخر طلب');return}var added=0;items.forEach(function(it){var pid=it.productId||it.id||it.product_id;var qty=it.qty||it.quantity||1;if(!pid)return;for(var k=0;k<qty;k++){var btn=document.querySelector('[data-add-to-cart="'+pid+'"]')||document.querySelector('button[data-product-id="'+pid+'"]')||document.querySelector('button[data-id="'+pid+'"]')||document.querySelector('[data-add="'+pid+'"]');if(btn){btn.click();added++}}});toast(added?'تمت إضافة عناصر آخر طلب إلى السلة':'لم يتم العثور على أزرار إضافة الأصناف في الصفحة الحالية')}
function savedAddr(){try{return JSON.parse(localStorage.getItem('makka_saved_address_v1')||'null')}catch(e){return null}}
function saveAddrFlow(){var a=prompt('اكتب عنوان التوصيل لحفظه للطلب القادم:');if(a===null)return;var sel=q('#deliveryZoneBox select');var zid=sel?sel.value:'';var zname=sel&&sel.selectedOptions&&sel.selectedOptions[0]?sel.selectedOptions[0].textContent:'';try{localStorage.setItem('makka_saved_address_v1',JSON.stringify({address:a,zoneId:zid,zoneName:zname,at:Date.now()}))}catch(e){}toast('تم حفظ العنوان للطلب القادم')}
function applySaved(){var s=savedAddr();if(!s)return;var sel=q('#deliveryZoneBox select');if(sel&&s.zoneId){for(var i=0;i<sel.options.length;i++){if(sel.options[i].value===s.zoneId){sel.value=s.zoneId;sel.dispatchEvent(new Event('change',{bubbles:true}));break}}}}
function buildDrawer(){if(q('#mkDrawer'))return;var ov=document.createElement('div');ov.id='mkOverlay';document.body.appendChild(ov);var d=document.createElement('div');d.id='mkDrawer';d.setAttribute('role','dialog');var h=document.createElement('div');h.textContent='قائمة مكة';h.style.cssText='font-size:19px;font-weight:800;color:#0b3d20;padding:4px 4px 10px';d.appendChild(h);
function item(label,fn){var b=document.createElement('button');b.className='mkItem';b.textContent=label;b.addEventListener('click',function(){closeDrawer();fn()});d.appendChild(b);return b}
item('الفروع',function(){scrollToEl(q('#branchesSection')||q('#branches'))||scrollHead('اختر الفرع')});
item('العروض الحالية',function(){scrollToEl(q('#liveOffers'))});
item('نقاطي والولاء',function(){clickText('نقاطي')});
item('تتبع طلباتي',function(){if(!clickText('تتبع'))toast('تتبع الطلبات متاح بعد إتمام طلبك من السلة')});
var rb=item('إعادة آخر طلب',function(){reorder()});rb.id='mkReorderItem';
item('عنواني المحفوظ',function(){var s=savedAddr();if(s){applySaved();toast('تم تطبيق العنوان والمنطقة المحفوظين')}else saveAddrFlow()});
var wa=q('a[href*="wa.me"]');var witem=document.createElement('a');witem.className='mkItem';witem.textContent='واتساب الفرع';witem.href=wa?wa.href:'https://wa.me/201000783581';witem.target='_blank';d.appendChild(witem);
var tel=document.createElement('a');tel.className='mkItem';tel.textContent='الخط الساخن 17370';tel.href='tel:17370';d.appendChild(tel);
item('اللغة EN',function(){clickText('EN')});
item('عن مكة وطرق الدفع',function(){scrollToEl(q('footer'))});
ov.addEventListener('click',closeDrawer);document.body.appendChild(d);
function closeDrawer(){d.classList.remove('open');ov.classList.remove('show')}
window.__mkOpenDrawer=function(){d.classList.add('open');ov.classList.add('show')};
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeDrawer()})}
function buildBar(){if(q('#mkBottomBar'))return;var bar=document.createElement('nav');bar.id='mkBottomBar';
function btn(label,fn){var b=document.createElement('button');b.textContent=label;b.addEventListener('click',fn);bar.appendChild(b)}
btn('الرئيسية',function(){window.scrollTo({top:0,behavior:'smooth'})});
btn('المنيو',function(){scrollToEl(q('#menuSection')||q('main'))});
btn('السلة',function(){openCart()});
btn('القائمة',function(){if(window.__mkOpenDrawer)window.__mkOpenDrawer()});
document.body.appendChild(bar)}
function addVoice(){var inp=q('input[type="search"]')||q('input[placeholder*="ابحث"]')||q('input[name*="search"]');if(!inp||q('#mkVoiceBtn'))return;var b=document.createElement('button');b.id='mkVoiceBtn';b.className='mkVoice';b.textContent='بحث صوتي';b.addEventListener('click',function(){var SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){toast('البحث الصوتي غير مدعوم في هذا المتصفح');return}var r=new SR();r.lang='ar-EG';r.onresult=function(e){inp.value=e.results[0][0].transcript;inp.dispatchEvent(new Event('input',{bubbles:true}))};r.onerror=function(){toast('تعذر التعرف على الصوت')};try{r.start()}catch(err){toast('تعذر بدء البحث الصوتي')}});inp.parentNode.insertBefore(b,inp.nextSibling)}
function addChips(){if(q('#mkChips'))return;var inp=q('input[type="search"]')||q('input[placeholder*="ابحث"]');var host=inp?inp.closest('div')||inp.parentNode:null;if(!host||!host.parentNode)return;var bar=document.createElement('div');bar.id='mkChips';
function chip(label,fn){var c=document.createElement('button');c.className='mkChip';c.textContent=label;c.addEventListener('click',fn);bar.appendChild(c)}
chip('الأكثر طلبا في فرعك',function(){scrollHead('الأكثر طلبا')||scrollHead('الأكثر طلباً')});
chip('فريش',function(){scrollHead('فريش')});
chip('سموزي',function(){scrollHead('سموزي')});
chip('كنافة دبي',function(){scrollHead('كنافة')});
chip('قصب',function(){scrollHead('قصب')});
chip('أقل من 40 ج',function(){if(!clickText('أقل من'))toast('استخدم فلتر السعر في قسم المنتجات')});
host.parentNode.insertBefore(bar,host.nextSibling)}
function applyAll(){try{addCss();hideOriginals();buildDrawer();buildBar();addVoice();addChips();var rb=q('#mkReorderItem');if(rb)rb.style.display=lastOrder()?'':'none'}catch(e){}}
applyAll();applySaved();var n=0;var iv=setInterval(function(){applyAll();if(++n>150)clearInterval(iv)},1200);
})();
