// Human-readable paths also work when JavaScript is unavailable to crawlers.
(() => {
 const slug=value=>String(value).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'flowers';
 const productPath=id=>{const item=products.find(product=>product.id===Number(id));return item?`/products/${item.id}-${slug(item.name)}`:null};
 const categoryPath=name=>`/categories/${slug(name)}`;
 window.seoCategoryPath=categoryPath;
 window.detail=id=>{const path=productPath(id);if(path)location.assign(path)};
 window.filter=(name,button)=>{if(name==='All')location.assign('/#shop');else location.assign(categoryPath(name))};
 function normalizeHash(){const match=location.hash.match(/^#product\/(\d+)$/);if(!match)return;const path=productPath(match[1]);if(path&&location.pathname!==path)location.replace(path)}
 normalizeHash();window.addEventListener('hashchange',normalizeHash);
 document.addEventListener('click',event=>{const link=event.target.closest?.('a[href^="#product/"]');if(!link)return;const match=link.getAttribute('href').match(/^#product\/(\d+)$/),path=match&&productPath(match[1]);if(path){event.preventDefault();location.assign(path)}});
 if(location.pathname.startsWith('/products/')||location.pathname.startsWith('/categories/')){
  document.querySelectorAll('a[href^="#"]:not([href^="#product/"])').forEach(link=>link.setAttribute('href','/'+link.getAttribute('href')));
 }
})();
