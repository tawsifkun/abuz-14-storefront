// A short storefront navigation transition. Form controls and cart actions remain immediate.
(() => {
  const style = document.createElement('style');
  style.textContent = `
    #pageTransition{position:fixed;inset:0;z-index:4900;display:grid;place-items:center;background:#fffaf5;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .24s ease,visibility 0s linear .24s}
    #pageTransition.is-visible{opacity:1;visibility:visible;transition:opacity .24s ease;pointer-events:auto}
    .transition-flower{position:relative;width:44px;height:44px;animation:transition-bloom .45s ease both}
    .transition-flower span{position:absolute;left:18px;top:3px;width:9px;height:20px;border-radius:100% 100% 35% 35%;background:#bd6d8b;transform-origin:50% 19px;box-shadow:inset 0 -2px 0 #9e5070}
    .transition-flower span:nth-child(2){transform:rotate(72deg)}.transition-flower span:nth-child(3){transform:rotate(144deg)}.transition-flower span:nth-child(4){transform:rotate(216deg)}.transition-flower span:nth-child(5){transform:rotate(288deg)}
    .transition-flower i{position:absolute;left:18px;top:18px;width:9px;height:9px;border-radius:50%;background:#e6bc78}
    @keyframes transition-bloom{from{opacity:.3;transform:scale(.72) rotate(-25deg)}to{opacity:1;transform:scale(1) rotate(0)}}
    .page-is-leaving :is(.head,nav,.hero,main,#detailpage,footer){opacity:0;transition:opacity .22s ease}
    .route-arrival :is(.hero,main,#detailpage){opacity:1}
    .page-is-entering :is(.hero,main,#detailpage){animation:page-slide-in .38s cubic-bezier(.2,.8,.2,1) both}
    @keyframes page-slide-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
    @media(prefers-reduced-motion:reduce){#pageTransition,.page-is-leaving :is(.head,nav,.hero,main,#detailpage,footer),.page-is-entering :is(.hero,main,#detailpage){animation:none!important;transition:none!important}.route-arrival :is(.hero,main,#detailpage){opacity:1}}
  `;
  document.head.append(style);
  const screen = document.createElement('div');
  screen.id = 'pageTransition';
  screen.setAttribute('aria-hidden', 'true');
  screen.innerHTML = '<div class="transition-flower"><span></span><span></span><span></span><span></span><span></span><i></i></div>';
  document.body.append(screen);

  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const arrive = () => {
    document.documentElement.classList.remove('route-arrival', 'page-is-leaving');
    if (reduce()) return;
    document.documentElement.classList.add('page-is-entering');
    setTimeout(() => document.documentElement.classList.remove('page-is-entering'), 430);
  };
  try {
    if (sessionStorage.getItem('abuz14-route-arrival')) {
      sessionStorage.removeItem('abuz14-route-arrival');
      requestAnimationFrame(() => requestAnimationFrame(arrive));
    }
  } catch { document.documentElement.classList.remove('route-arrival'); }

  let navigating = false;
  function navigate(target) {
    if (target.startsWith('#product/')) {
      const product = products.find(item => item.id === Number(target.slice(9)));
      if (product) {
        const slug = String(product.name).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')||'flowers';
        target = `/products/${product.id}-${slug}`;
      }
    } else if (target.startsWith('#') && location.pathname !== '/') {
      target = '/' + target;
    }
    const url = new URL(target, location.href);
    if (url.origin !== location.origin) { location.assign(url.href); return; }
    if (reduce()) { location.assign(url.href); return; }
    if (navigating) return;
    navigating = true;
    document.documentElement.classList.add('page-is-leaving');
    screen.classList.add('is-visible');
    setTimeout(() => {
      const sameDocument = url.pathname === location.pathname && url.search === location.search;
      if (!sameDocument) {
        try { sessionStorage.setItem('abuz14-route-arrival', '1'); } catch {}
        location.assign(url.href);
        return;
      }
      if (url.hash !== location.hash) location.hash = url.hash;
      else if (url.hash) document.getElementById(url.hash.slice(1))?.scrollIntoView();
      document.documentElement.classList.remove('page-is-leaving');
      arrive();
      setTimeout(() => {
        screen.classList.remove('is-visible');
        navigating = false;
      }, 140);
    }, 320);
  }

  window.shopNavigate=navigate;
  window.addEventListener('pageshow',()=>{screen.classList.remove('is-visible');navigating=false;document.documentElement.classList.remove('page-is-leaving','route-arrival')});
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.target || link.hasAttribute('download')) return;
    const raw = link.getAttribute('href');
    if (!raw || (!raw.startsWith('#') && !raw.startsWith('/'))) return;
    if (raw === '#' || raw.startsWith('#payment/')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    navigate(raw);
  }, true);

  // Product cards use click handlers rather than links in the current storefront.
  window.detail = id => {
    const product = products.find(item => item.id === Number(id));
    if (!product) return;
    const slug = String(product.name).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')||'flowers';
    navigate(`/products/${product.id}-${slug}`);
  };
  window.filter = (name) => {
    if (name === 'All') navigate('/#shop');
    else navigate('/categories/' + (String(name).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')||'flowers'));
  };
})();
