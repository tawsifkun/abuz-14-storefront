// Small progressive UX layer shared by the storefront, checkout, and owner area.
(() => {
 const css=document.createElement('style');
 css.textContent=`
 #appLoading{position:fixed;inset:0;z-index:5000;display:grid;place-content:center;justify-items:center;gap:16px;background:#fffaf5;color:#651b40;font:15px/1.5 'Avenir Next',Avenir,Arial,sans-serif;transition:opacity .2s ease}
 .loading-flower{font-size:42px;line-height:1;animation:flower-turn 1.8s ease-in-out infinite}
 @keyframes flower-turn{50%{transform:rotate(35deg) scale(1.06)}}
 .skeleton-card{overflow:hidden;border-radius:10px;background:#fff}
 .skeleton-photo,.skeleton-line,.skeleton-metric{background:linear-gradient(100deg,#f2e9e6 25%,#fbf6f3 42%,#f2e9e6 62%);background-size:240% 100%;animation:skeleton-sweep 1.35s ease-in-out infinite}
 .skeleton-photo{height:280px}.skeleton-line{height:15px;border-radius:6px;margin:10px 0}.skeleton-line.short{width:54%}.skeleton-metric{height:35px;width:65%;border-radius:6px;margin-top:16px}
 @keyframes skeleton-sweep{to{background-position-x:-240%}}
 .card .image-wait,.product-photo.image-wait,.related-list img.image-wait{background:#f2e9e6;animation:skeleton-sweep 1.35s ease-in-out infinite;background-image:linear-gradient(100deg,#f2e9e6 25%,#fbf6f3 42%,#f2e9e6 62%);background-size:240% 100%}
 .image-unavailable{display:none!important}.image-fallback{display:grid;place-items:center;min-height:160px;padding:12px;background:#f4ece5;color:#705d68;text-align:center;font-size:13px}
 .shop-state,.owner-empty{grid-column:1/-1;text-align:center;padding:42px 20px;background:#fff;border:1px solid #eadfe2;border-radius:14px;color:#75636c}
 .categories .chip{display:inline-flex;align-items:center;text-decoration:none}
 @media(max-width:700px){.hero{background-image:linear-gradient(90deg,#f3e8dce8 0%,#f3e8dc96 52%,#f3e8dc18 100%),url('/assets/hero-boutique.jpg');background-position:50% center}.hero h1{max-width:280px;font-size:clamp(39px,11vw,56px)}}
 .owner-empty h2,.owner-empty h3{color:#261d27}.owner-error{max-width:620px;margin:18px auto}
 .drawer.open{animation:drawer-in .22s ease-out}.confirm-panel:not([hidden]){animation:fade-in .18s ease-out}.confirm-panel section{animation:content-in .2s ease-out}.route-enter{animation:content-in .2s ease-out}
 @keyframes drawer-in{from{transform:translateX(24px);opacity:.8}to{transform:none;opacity:1}}@keyframes fade-in{from{opacity:0}to{opacity:1}}@keyframes content-in{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
 .cart-updated{animation:cart-pop .22s ease-out}@keyframes cart-pop{50%{background:#fff4f6}}
 .btn[aria-busy=true]::before,.outline[aria-busy=true]::before{content:'';display:inline-block;width:13px;height:13px;margin-right:9px;vertical-align:-2px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:spin .7s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
 .service-error{max-width:650px;margin:20px auto}.toast{max-width:min(92vw,560px);animation:content-in .16s ease-out}
 :focus-visible{outline:3px solid #a33c66;outline-offset:3px}button:disabled{cursor:wait;opacity:.72}
 @media(max-width:800px){.skeleton-photo{height:235px}}@media(max-width:460px){.skeleton-photo{height:195px}}
 @media(prefers-reduced-motion:reduce){#appLoading,.loading-flower,.skeleton-photo,.skeleton-line,.skeleton-metric,.image-wait,.drawer.open,.confirm-panel:not([hidden]),.confirm-panel section,.toast,.cart-updated,.btn[aria-busy=true]::before,.outline[aria-busy=true]::before{animation:none!important;transition:none!important}}
 `;document.head.append(css);

 const loading=document.querySelector('#appLoading');let slowTimer=setTimeout(()=>{if(!loading?.isConnected)return;const label=loading.querySelector('[data-loading-label]');if(label)label.textContent='This is taking longer than usual…';const retry=document.createElement('button');retry.className='outline';retry.textContent='Retry';retry.onclick=()=>location.reload();loading.append(retry)},7000);
 document.addEventListener('abuz14:ready',()=>clearTimeout(slowTimer),{once:true});

 const imageSizes={'01':[[270,360],[540,720],[900,1200]],'02':[[360,360],[720,720],[1200,1200]],'03':[[270,360],[540,720],[900,1200]],'04':[[322,360],[645,720],[1075,1200]],'05':[[288,360],[576,720],[960,1200]],'06':[[264,360],[529,720],[882,1200]],'07':[[294,360],[588,720],[979,1200]],'08':[[288,360],[576,720],[960,1200]],'09':[[360,360],[720,720],[1200,1200]],'10':[[360,360],[720,720],[1200,1200]],'11':[[360,360],[720,720],[1200,1200]],'12':[[270,360],[540,720],[900,1200]],'13':[[270,360],[540,720],[900,1200]],'14':[[270,360],[540,720],[900,1200]],'15':[[292,360],[584,720],[973,1200]],'16':[[282,360],[565,720],[942,1200]]};
 const decorateImage=img=>{
  if(!(img instanceof HTMLImageElement)||img.dataset.uxDecorated)return;
  const match=img.getAttribute('src')?.match(/^\/assets\/product-(\d{2})-720\.webp$/);
  if(match&&imageSizes[match[1]]){const sizes=imageSizes[match[1]],base=`/assets/product-${match[1]}`;img.width=sizes[1][0];img.height=sizes[1][1];img.srcset=[360,720,1200].map((size,index)=>`${base}-${size}.webp ${sizes[index][0]}w`).join(', ');img.sizes=img.classList.contains('product-photo')?'(max-width: 760px) 100vw, 50vw':img.closest('.related-list')?'(max-width: 700px) 50vw, 25vw':'(max-width: 700px) 50vw, 25vw';img.loading=img.classList.contains('product-photo')?'eager':'lazy';img.decoding='async';if(img.classList.contains('product-photo'))img.fetchPriority='high'}
  img.dataset.uxDecorated='true';img.classList.add('image-wait');
  const failed=()=>{img.classList.remove('image-wait');img.classList.add('image-unavailable');img.setAttribute('aria-label',(img.alt||'Product')+' photo unavailable');if(!img.nextElementSibling?.classList.contains('image-fallback')){const node=document.createElement('span');node.className='image-fallback';node.setAttribute('role','img');node.textContent=(img.alt||'Product photo')+' isn’t available right now.';img.insertAdjacentElement('afterend',node)}};
  const loaded=()=>{img.classList.remove('image-wait');img.classList.remove('image-unavailable');img.nextElementSibling?.classList.contains('image-fallback')&&img.nextElementSibling.remove()};
  img.addEventListener('load',loaded,{once:true});img.addEventListener('error',failed,{once:true});
  if(img.complete){img.naturalWidth?loaded():failed()}
 };
 document.querySelectorAll('img').forEach(decorateImage);
 new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node instanceof HTMLImageElement)decorateImage(node);else if(node.querySelectorAll)node.querySelectorAll('img').forEach(decorateImage)}))).observe(document.body,{childList:true,subtree:true});

 const grid=document.querySelector('#products');
 const baseRender=window.render;
 window.render=function(){baseRender();if(!grid)return;grid.querySelector('.stock-empty')?.remove();const cards=[...grid.querySelectorAll('.card')];const visible=cards.map(card=>products.find(p=>p.name===card.querySelector('h3')?.textContent)).filter(Boolean);cards.forEach(card=>{const name=card.querySelector('h3')?.textContent||'product';const image=card.querySelector('img');image?.removeAttribute('role');const add=card.querySelector('.add');add?.setAttribute('aria-label','Add '+name+' to bag');card.querySelector('.heart')?.setAttribute('aria-pressed',String(wishes.includes(Number(card.dataset.productId))))});if(visible.length&&visible.every(p=>!p.available||(p.stock!==null&&p.stock<1))){const note=document.createElement('div');note.className='shop-state stock-empty';note.innerHTML='<h2>Nothing available in this selection</h2><p>Try another category or check back soon.</p>';grid.prepend(note)}};

 const originalCartRender=window.cartRender;
 window.cartRender=function(){originalCartRender();document.querySelectorAll('#cartitems .line').forEach((line,index)=>{if(index===0)line.classList.add('cart-updated')})};

 const search=document.querySelector('#search');search?.setAttribute('aria-label','Search bouquets and gifts');search?.setAttribute('aria-controls','products');
 const drawer=document.querySelector('#drawer');drawer?.setAttribute('role','dialog');drawer?.setAttribute('aria-modal','true');drawer?.setAttribute('aria-label','Shopping bag and checkout');
 const cartButton=[...document.querySelectorAll('.icons button')].find(button=>button.textContent.includes('Bag'));
 cartButton?.setAttribute('aria-controls','drawer');cartButton?.setAttribute('aria-expanded','false');
 const iconButtons=document.querySelectorAll('.icons button');iconButtons[0]?.setAttribute('aria-label','Focus product search');iconButtons[1]?.setAttribute('aria-label','View saved gifts');cartButton?.setAttribute('aria-label','Open shopping bag');
 // Dialog focus, inertness and scrolling are managed together by storefront-ui.js.
 const status=document.querySelector('#checkoutSummary');status?.setAttribute('role','status');status?.setAttribute('aria-live','polite');
 const confirmation=document.querySelector('.confirm-panel');confirmation?.setAttribute('role','dialog');confirmation?.setAttribute('aria-modal','true');confirmation?.setAttribute('aria-labelledby','confirmationTitle');confirmation?.querySelector('h2')?.setAttribute('id','confirmationTitle');confirmation?.setAttribute('aria-live','polite');
 window.addEventListener('offline',()=>window.toast?.('Connection lost. Your bag is saved; some actions may need internet.',true));
 window.addEventListener('online',()=>window.toast?.('You’re back online. You can retry your action.'));

 document.addEventListener('hashchange',()=>{
  const page=document.querySelector('#detailpage');if(page&&!matchMedia('(prefers-reduced-motion: reduce)').matches){page.classList.remove('route-enter');void page.offsetWidth;page.classList.add('route-enter')}
 });

})();
