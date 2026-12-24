// Storage can be blocked or full. Keep the current visit usable and surface persistence limits.
(() => {
  const memory = new Map();
  let persistent = true;
  const api = {
    get persistent() { return persistent; },
    getItem(key) {
      if (memory.has(key)) return memory.get(key);
      try { return localStorage.getItem(key); } catch { persistent = false; return null; }
    },
    setItem(key, value) {
      memory.set(key, String(value));
      try { localStorage.setItem(key, String(value)); } catch { persistent = false; }
    },
    removeItem(key) {
      memory.delete(key);
      try { localStorage.removeItem(key); } catch { persistent = false; }
    }
  };
  window.shopStorage = new Proxy(api, {
    get(target, key) { return key in target ? target[key] : target.getItem(key); },
    set(target, key, value) { target.setItem(key, value); return true; }
  });
  window.readShopJSON = (key, fallback) => {
    try { return JSON.parse(shopStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
  };
  window.shopProductPath = product => {const slug=String(product.name).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')||'flowers';return '/products/'+product.id+'-'+slug};
  const paths = {
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    heart: '<path d="M20.7 5.3a5.5 5.5 0 0 0-7.8 0L12 6.4l-1-1.1a5.5 5.5 0 0 0-7.7 7.8L12 22l8.7-8.9a5.5 5.5 0 0 0 0-7.8Z"/>',
    bag: '<path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    gift: '<path d="M3 8h18v4H3zM5 12v9h14v-9M12 8v13"/><path d="M12 8H8a3 3 0 1 1 3-3l1 3Zm0 0h4a3 3 0 1 0-3-3l-1 3Z"/>',
    truck: '<path d="M2 5h12v12H2zM14 10h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
    message: '<path d="M4 4h16v12H9l-5 4V4Z"/>',
    flower: '<path d="M12 9c-6-7-10 1-4 4-4 6 4 10 6 4 7 3 10-5 3-7 1-7-7-8-5-1Z"/><circle cx="12" cy="12" r="2"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
    check: '<path d="m5 12 4 4L19 6"/>'
  };
  window.shopIcon = name => '<svg class="shop-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (paths[name] || paths.flower) + '</svg>';
})();
