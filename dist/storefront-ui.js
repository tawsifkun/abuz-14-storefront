// Refine the existing storefront without changing its backend or payment verification.
(() => {
  const $ = selector => document.querySelector(selector);
  const grid = $('#products');
  if (!grid) return;
  const drawer = $('#drawer'), admin = $('#admin'), confirmation = $('.confirm-panel');
  let title = $('#shop .title');
  const subtitle = $('#shop .sub');
  const collectionTitle = title.textContent, collectionSubtitle = subtitle.textContent;
  grid.setAttribute('aria-label', 'Flower and gift collection');
  $('#resultCount').setAttribute('role', 'status');
  $('#resultCount').setAttribute('aria-live', 'polite');
  $('#shop').tabIndex = -1;
  $('#detailpage').tabIndex = -1;

  const iconButtons = document.querySelectorAll('.icons button');
  iconButtons[0].innerHTML = shopIcon('search');
  iconButtons[1].innerHTML = shopIcon('heart') + '<span id="wishnum">' + wishes.length + '</span>';
  iconButtons[2].innerHTML = shopIcon('bag') + '<span>Bag</span><span id="cartnum">' + cart.reduce((n, item) => n + item.qty, 0) + '</span>';
  const closeButton = drawer.querySelector('header button');
  closeButton.innerHTML = shopIcon('close');
  closeButton.setAttribute('aria-label', 'Close shopping bag');
  closeButton.type = 'button';
  document.querySelectorAll('.loading-flower').forEach(node => { node.innerHTML = shopIcon('flower'); });
  document.querySelectorAll('.tile').forEach((node, index) => {
    const labels = ['Birthday wishes', 'Love & anniversaries', 'Just because'];
    node.innerHTML = '<span>' + labels[index] + '</span>';
  });
  document.querySelectorAll('.benefits > div').forEach((node, index) => {
    const text = node.firstChild;
    if (text?.nodeType === Node.TEXT_NODE) text.remove();
    // Supporting service copy stays free of decorative icons.
  });

  function decorateCards() {
    grid.querySelectorAll('img').forEach(image => { image.removeAttribute('role'); image.removeAttribute('tabindex'); image.removeAttribute('aria-label'); });
    grid.querySelectorAll('.heart').forEach(button => {
      const product = products.find(item => item.id === Number(button.closest('[data-product-id]')?.dataset.productId));
      if (!product) return;
      const saved = wishes.includes(product.id);
      button.setAttribute('aria-pressed', String(saved));
      button.setAttribute('aria-label', (saved ? 'Remove ' : 'Save ') + product.name + (saved ? ' from' : ' to') + ' saved gifts');
    });
    if (savedMode) iconButtons[1].setAttribute('aria-current', 'page');
    else iconButtons[1].removeAttribute('aria-current');
    grid.removeAttribute('aria-busy');
  }
  const renderBase = window.render;
  window.render = function () { renderBase(); decorateCards(); };

  function decorateProduct() {
    const id = Number(location.hash.match(/^#product\/(\d+)$/)?.[1]);
    const product = products.find(item => item.id === id);
    if (!product || !$('#detailpage .product-photo')) return;
    const page = $('#detailpage');
    page.querySelector('.product-note').innerHTML = shopIcon('flower') + '<span>Thoughtfully arranged by Abu’z 14</span>';
    const buttons = page.querySelectorAll('.buyrow button');
    buttons[0].innerHTML = shopIcon('minus');
    buttons[1].innerHTML = shopIcon('plus');
    buttons[3].innerHTML = shopIcon('gift') + '<span>Send as a gift</span>';
    buttons[4].innerHTML = shopIcon('heart');
    buttons[4].setAttribute('aria-label', (wishes.includes(id) ? 'Remove from' : 'Add to') + ' saved gifts');
    buttons[4].setAttribute('aria-pressed', String(wishes.includes(id)));
    buttons[4].onclick=()=>{window.wish(id);buttons[4].innerHTML=shopIcon('heart');buttons[4].setAttribute('aria-pressed',String(wishes.includes(id)));buttons[4].setAttribute('aria-label',(wishes.includes(id)?'Remove from':'Add to')+' saved gifts')};
    page.querySelectorAll('.featuregrid > div').forEach((node, index) => {
      const label = node.querySelector('strong'), detail = node.querySelector('small');
      if (label && detail) node.innerHTML = shopIcon(['truck', 'gift', 'message', 'flower'][index]) + '<strong>' + safeText(label.textContent) + '</strong><small>' + safeText(detail.textContent) + '</small>';
    });
    const gallery = page.querySelector('.thumb');
    const images = product.images?.length ? product.images : [{ url: product.img, alt: product.name }];
    gallery.replaceChildren();
    gallery.hidden = images.length < 2;
    if (images.length < 2) return;
    for (const [index, image] of images.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', 'View ' + product.name + ' photo ' + (index + 1));
      button.setAttribute('aria-pressed', String(index === 0));
      const thumb = document.createElement('img');
      thumb.src = image.url; thumb.alt = ''; thumb.loading = 'lazy';
      button.append(thumb);
      button.onclick = () => {
        gallery.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        const photo = document.createElement('img');
        photo.className = 'product-photo'; photo.src = image.url; photo.alt = image.alt || product.name;
        photo.decoding = 'async'; photo.loading = 'eager';
        page.querySelector('.product-photo').replaceWith(photo);
      };
      gallery.append(button);
    }
  }

  const routeBase = window.route;
  let lastSaved = null;
  window.route = function () {
    savedMode = location.hash === '#saved';
    routeBase();
    const categoryPage=location.pathname.startsWith('/categories/');
    const headingTag=savedMode||categoryPage?'H1':'H2';
    if(title.tagName!==headingTag){const heading=document.createElement(headingTag.toLowerCase());heading.className='title';heading.textContent=title.textContent;title.replaceWith(heading);title=heading}
    grid.setAttribute('aria-label',savedMode?'Saved gifts':'Flower and gift collection');
    if(categoryPage)$('.hero').hidden=true;
    if (savedMode) {
      $('main').hidden = false; $('.hero').hidden = true; $('#detailpage').hidden = true;
      title.textContent = 'Saved gifts'; subtitle.textContent = 'A little collection of your favourites, ready when you are.';
      $('.categories').hidden = true;$('#occasions').hidden=true;$('.tiles').hidden=true;
    } else {
      title.textContent = collectionTitle; subtitle.textContent = collectionSubtitle;
      $('.categories').hidden = false;$('#occasions').hidden=false;$('.tiles').hidden=false;
    }
    if (savedMode !== lastSaved || savedMode) window.render();
    lastSaved = savedMode;
    decorateProduct();
    document.querySelectorAll('.main-nav a').forEach(link => {
      const target = new URL(link.href, location.href);
      const selected = target.pathname === location.pathname && (target.hash === location.hash || (!location.hash && target.hash === '#home'));
      if (selected) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    });
  };

  const form = $('#searchForm'), search = $('#search');
  const initialSearch = new URLSearchParams(location.search).get('q');
  if (initialSearch) search.value = initialSearch.slice(0, 100);
  search.maxLength = 100;
  form.onsubmit = event => {
    event.preventDefault();
    if (location.pathname !== '/') { location.assign('/?q=' + encodeURIComponent(search.value) + '#shop'); return; }
    if (savedMode) { savedMode = false; window.shopNavigate('/#shop'); }
    else if (location.hash !== '#shop') window.shopNavigate('/#shop');
    window.render();
    $('#shop').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  iconButtons[0].onclick = () => { if (search.value.trim()) form.requestSubmit(); else search.focus(); };

  // Optional gift fields use the existing server-side private delivery instructions field.
  const instructions = $('#customerInstructions');
  instructions.maxLength = 130;
  instructions.placeholder = 'Directions or anything else the shop should know';
  instructions.parentElement.firstChild.textContent = 'Delivery notes (optional)';
  const gift = document.createElement('details');
  gift.className = 'gift-details';
  gift.innerHTML = '<summary>Sending this as a gift?</summary><label>Recipient name (optional)<input id="recipientName" autocomplete="off" maxlength="60"></label><label>Recipient phone (optional)<input id="recipientPhone" type="tel" autocomplete="off" maxlength="25"></label><label>Preferred delivery date (optional)<input id="requestedDate" type="date"><span class="field-hint">A requested date. The shop will confirm availability.</span></label><label>Gift message (optional)<textarea id="giftMessage" maxlength="140" placeholder="A few words for their card"></textarea></label>';
  instructions.parentElement.after(gift);
  $('#requestedDate').setAttribute('aria-label','Preferred delivery date (optional)');
  $('#requestedDate').nextElementSibling.id='requestedDateHint';$('#requestedDate').setAttribute('aria-describedby','requestedDateHint');
  const phone = $('#customerPhone');
  phone.parentElement.firstChild.textContent = 'Contact phone';
  phone.setAttribute('aria-label','Contact phone');phone.setAttribute('aria-describedby','contactPhoneHint');
  phone.insertAdjacentHTML('afterend', '<span class="field-hint" id="contactPhoneHint">A Bangladesh number the shop can reach to confirm your request.</span>');
  phone.addEventListener('input', () => {
    const value = phone.value.replace(/[\s-]/g, '');
    phone.setCustomValidity(value && !/^(?:0|\+?880)1[3-9]\d{8}$/.test(value) ? 'Enter a Bangladesh mobile number, such as 01712345678.' : '');
  });
  window.deliveryInstructions = () => [
    $('#recipientName').value.trim() ? 'Recipient: ' + $('#recipientName').value.trim() : '',
    $('#recipientPhone').value.trim() ? 'Recipient phone: ' + $('#recipientPhone').value.trim() : '',
    $('#requestedDate').value ? 'Requested date: ' + $('#requestedDate').value : '',
    $('#giftMessage').value.trim() ? 'Gift message: ' + $('#giftMessage').value.trim() : '',
    instructions.value.trim() ? 'Delivery notes: ' + instructions.value.trim() : ''
  ].filter(Boolean).join('\n');

  const details = document.createElement('section');
  details.id = 'checkoutDetails';
  const heading = drawer.querySelector('h3');
  heading.insertAdjacentHTML('afterend','<p class="field-hint">Name, contact phone and delivery address are required.</p>');
  let node = heading;
  const checkoutNodes = [];
  while (node) { checkoutNodes.push(node); node = node.nextSibling; }
  drawer.append(details);
  checkoutNodes.forEach(item => details.append(item));
  if (!drawer.querySelector('.checkout-policies')) details.insertAdjacentHTML('beforeend', '<p class="checkout-policies"><a href="/privacy-policy">Privacy Policy</a> · <a href="/terms-conditions">Terms</a> · <a href="/delivery-policy">Delivery</a> · <a href="/refund-policy">Refunds</a></p>');
  const persistNote = document.createElement('p'); persistNote.className = 'status';
  persistNote.textContent = 'This browser cannot save your bag or receipt between visits. Keep your order reference and contact the shop for updates.';
  details.append(persistNote);
  function cartState() {
    details.hidden = !cart.length;
    $('#total').hidden = !cart.length;
    persistNote.hidden = shopStorage.persistent;
    if (!cart.length) {
      $('#cartitems').innerHTML = '<div class="empty-bag">' + shopIcon('bag') + '<h2>Your bag is empty</h2><p>Choose an arrangement to make someone’s day.</p><button type="button" class="outline" id="exploreCart">Browse flowers</button></div>';
      $('#exploreCart').onclick = () => { window.cartClose(); window.shopNavigate('/#shop'); };
    }
  }
  const cartRenderBase = window.cartRender;
  window.cartRender = function () { cartRenderBase(); cartState(); };
  drawer.addEventListener('input', event => {
    if (event.target.matches('input,textarea,select')) event.target.removeAttribute('aria-invalid');
  });

  // One dialog controller keeps the bag, owner area and confirmations above the nav,
  // isolates background controls and returns focus when the current task closes.
  const backdrop = document.createElement('div');
  backdrop.className = 'bag-backdrop'; backdrop.hidden = true; backdrop.setAttribute('aria-hidden', 'true');
  document.body.append(backdrop);
  backdrop.onclick = () => window.cartClose();
  admin.setAttribute('role', 'dialog'); admin.setAttribute('aria-modal', 'true'); admin.setAttribute('aria-label', 'Owner dashboard');
  let activeDialog = null, returnFocus = null, savedOverflow = '';
  const inertValues = new Map();
  const visibleDialog = () => !confirmation.hidden ? confirmation : admin.classList.contains('show') ? admin : drawer.classList.contains('open') ? drawer : null;
  const focusable = root => [...root.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(item => item.tabIndex>=0 && !item.closest('[hidden],[aria-hidden="true"]') && item.getClientRects().length);
  function syncDialog() {
    const next = visibleDialog();
    backdrop.hidden = !drawer.classList.contains('open') || next !== drawer;
    iconButtons[2].setAttribute('aria-expanded', String(drawer.classList.contains('open')));
    if (next === activeDialog) {
      for(const modal of [drawer,admin,confirmation])modal.inert=modal!==next;
      if (next && !next.contains(document.activeElement)) (focusable(next)[0] || next).focus({ preventScroll: true });
      return;
    }
    const previous = activeDialog;
    if (!previous && next) { returnFocus = document.activeElement; savedOverflow = document.documentElement.style.overflow; }
    for (const [item, value] of inertValues) item.inert = value;
    inertValues.clear();
    activeDialog = next;
    for(const modal of [drawer,admin,confirmation])modal.inert=modal!==next;
    if (next) {
      document.documentElement.style.overflow = 'hidden';
      for (const child of document.body.children) {
        if (child === next || child === backdrop || child.contains(next) || /^(SCRIPT|STYLE|LINK)$/.test(child.tagName) || child.id === 'pageTransition') continue;
        inertValues.set(child, child.inert); child.inert = true;
      }
      next.tabIndex = -1;
      const target = next === admin ? next.querySelector('#adminAuth input:not(:disabled):not([hidden])') : null;
      const focusTarget=target?.getClientRects().length?target:focusable(next)[0]||next;
      requestAnimationFrame(()=>{if(activeDialog===next&&!next.contains(document.activeElement))focusTarget.focus({preventScroll:true})});
    } else {
      document.documentElement.style.overflow = savedOverflow;
      if (returnFocus?.isConnected && !returnFocus.inert) returnFocus.focus({ preventScroll: true });
    }
  }
  const observer = new MutationObserver(syncDialog);
  for (const target of [drawer, admin, confirmation]) observer.observe(target, { attributes: true, attributeFilter: ['class', 'hidden'], childList: true, subtree: true });
  document.addEventListener('keydown', event => {
    if (!activeDialog || event.target.closest('dialog[open]')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (activeDialog === confirmation) confirmation.hidden = true;
      else if (activeDialog === admin) window.adminClose();
      else window.cartClose();
    }
    if (event.key === 'Tab') {
      const items = focusable(activeDialog), first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === activeDialog)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  const closeCartBase = window.cartClose;
  window.cartClose = function () { closeCartBase(); syncDialog(); };
  const openCartBase = window.cartOpen;
  window.cartOpen = async function () { await openCartBase(); cartState(); syncDialog(); };
  const closeAdminBase = window.adminClose;
  window.adminClose = function () { closeAdminBase(); syncDialog(); };
  window.addEventListener('pageshow', () => { if (!visibleDialog()) document.documentElement.style.overflow = ''; });
  syncDialog();
  const paymentSelect=$('#paymentMethod');
  paymentSelect.addEventListener('change',()=>{$('#customerEmail').parentElement.firstChild.textContent=$('#customerEmail').required?'Email for your payment receipt':'Email for order updates (optional)'});
  window.route();
})();

// Boutique motion and controls: presentation only, with the native sort as fallback.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const hero = document.querySelector('.hero-carousel');
  if (!hero) return;
  const slides = [...hero.querySelectorAll('.hero-slide')];
  const dots = [...hero.querySelectorAll('.hero-dots button')];
  const pause = hero.querySelector('.hero-pause');
  let current = 0, paused = reduce.matches, hovering = false, inView = true, timer;
  function schedule() {
    clearTimeout(timer);
    if (!paused && !hovering && inView && !document.hidden && !hero.contains(document.activeElement) && !hero.hidden) timer = setTimeout(() => show((current + 1) % slides.length), 6500);
  }
  function show(index) {
    current = index;
    slides.forEach((slide, i) => {
      slide.classList.toggle('is-current', i === current);
      slide.setAttribute('aria-hidden', String(i !== current));
      slide.inert = i !== current;
      dots[i].setAttribute('aria-pressed', String(i === current));
    });
    schedule();
  }
  dots.forEach((button, i) => button.addEventListener('click', () => show(i)));
  pause.addEventListener('click', () => {
    paused = !paused;
    pause.textContent = paused ? 'Play' : 'Pause';
    pause.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
    schedule();
  });
  hero.addEventListener('mouseenter', () => { hovering = true; schedule(); });
  hero.addEventListener('mouseleave', () => { hovering = false; schedule(); });
  hero.addEventListener('focusin', () => clearTimeout(timer));
  hero.addEventListener('focusout', () => setTimeout(schedule, 0));
  document.addEventListener('visibilitychange', schedule);
  new IntersectionObserver(entries => { inView = entries[0].isIntersecting; schedule(); }).observe(hero);
  new MutationObserver(schedule).observe(hero, { attributes: true, attributeFilter: ['hidden'] });
  reduce.addEventListener('change', () => { paused = reduce.matches; pause.textContent = paused ? 'Play' : 'Pause'; pause.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow'); schedule(); });
  if (paused) { pause.textContent = 'Play'; pause.setAttribute('aria-label', 'Play slideshow'); }
  schedule();

  const select = document.querySelector('#sortMode');
  const holder = document.createElement('div'); holder.className = 'boutique-sort';
  const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'sort-trigger';
  trigger.id = 'sortTrigger'; trigger.setAttribute('aria-haspopup', 'listbox'); trigger.setAttribute('aria-expanded', 'false'); trigger.setAttribute('aria-controls', 'sortOptions');
  const list = document.createElement('div'); list.id = 'sortOptions'; list.className = 'sort-options'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Sort products'); list.hidden = true;
  const choices = [...select.options].map(option => {
    const button = document.createElement('button'); button.type = 'button'; button.setAttribute('role', 'option'); button.dataset.value = option.value; button.textContent = option.textContent; button.tabIndex = -1;
    button.onclick = () => { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })); update(); close(); trigger.focus(); };
    list.append(button); return button;
  });
  function update() { trigger.textContent = select.selectedOptions[0].textContent; trigger.setAttribute('aria-label', 'Sort by: ' + trigger.textContent); choices.forEach(button => button.setAttribute('aria-selected', String(button.dataset.value === select.value))); }
  function close() { list.hidden = true; trigger.setAttribute('aria-expanded', 'false'); }
  function open() { list.hidden = false; trigger.setAttribute('aria-expanded', 'true'); choices.find(button => button.dataset.value === select.value)?.focus(); }
  trigger.onclick = () => list.hidden ? open() : close();
  holder.addEventListener('keydown', event => {
    if (event.key === 'Escape') { close(); trigger.focus(); event.preventDefault(); }
    else if (event.key === 'Tab') close();
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (list.hidden) return open();
      const at = choices.indexOf(document.activeElement);
      choices[event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 : (at + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length].focus();
    }
  });
  document.addEventListener('pointerdown', event => { if (!holder.contains(event.target)) close(); });
  select.addEventListener('change', update); update();
  select.classList.add('sr-only'); select.tabIndex = -1; select.setAttribute('aria-hidden', 'true');
  select.parentElement.firstChild.textContent = 'Sort by ';
  // Keep the select's existing label and event handler, with a separate accessible popup.
  select.parentElement.after(holder); holder.append(trigger, list);

  const footer = document.querySelector('.boutique-footer');
  const receiptButton = [...footer.children].find(node => node.tagName === 'BUTTON');
  if (receiptButton) { receiptButton.className = ''; footer.querySelector('.footer-owner').prepend(receiptButton); }

  const seen = new Set();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      const node = entry.target;
      if (!reduce.matches && !seen.has(node.dataset.revealKey || node)) {
        node.animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: node.matches('.title,h1,h2') ? 760 : 600, delay: Number(node.dataset.revealDelay || 0), easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
      }
      seen.add(node.dataset.revealKey || node); observer.unobserve(node);
    }
  }, { threshold: 0.08 });
  function decorate() {
    document.querySelectorAll('#products .card').forEach((card, i) => {
      const image = card.querySelector('img');
      if (image && !image.parentElement.classList.contains('card-photo-frame')) {
        const frame = document.createElement('div'); frame.className = 'card-photo-frame'; image.before(frame); frame.append(image);
      }
      card.dataset.revealKey = 'product-' + card.dataset.productId;
      card.dataset.revealDelay = String((i % (innerWidth <= 760 ? 2 : 4)) * 65);
    });
    document.querySelectorAll('#products .card,#detailpage .product-layout,#detailpage .related,.wrap>.title,.wrap>.sub,.tiles,.benefits,.footer-brand,.footer-column').forEach(node => {
      if (!node.dataset.revealReady) { node.dataset.revealReady = 'true'; observer.observe(node); }
    });
  }
  new MutationObserver(decorate).observe(document.querySelector('main'), { childList: true, subtree: true });
  new MutationObserver(decorate).observe(document.querySelector('#detailpage'), { childList: true, subtree: true });
  decorate();
})();
