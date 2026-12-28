/**
 * Makka Juice Alexandria — Unified Live Data & Sync Store
 * Bridges menu-config.js, data/menu-data.json, localStorage overrides,
 * per-branch pricing/stock/WhatsApp, orders log, and live cross-tab sync.
 */
(function (global) {
  const KEYS = {
    CONFIG_OVERRIDE: 'makka_v2_config_override',
    BRANCH_PRICES:   'makka_v2_branch_prices',   // { [branchId]: { [itemId]: { [sizeLabel]: price } } }
    BRANCH_STOCK:    'makka_v2_branch_stock',    // { [branchId]: { [itemId]: false } }
    CUSTOM_ITEMS:    'makka_v2_custom_items',    // [ { id, categoryId, name, image, featured, prices } ]
    FEATURED_MAP:    'makka_v2_featured_map',    // { [itemId]: boolean }
    ORDERS:          'makka_v2_orders',          // [ Order ]
    SELECTED_BRANCH: 'makka_v2_selected_branch',
    CART_PREFIX:     'makka_v2_cart_',
    OWNER_UNLOCKED:  'makka_v2_owner_unlocked'
  };

  let channel = null;
  try {
    channel = new BroadcastChannel('makka-juice-live-sync');
  } catch (e) {}

  function notify(type, payload) {
    if (channel) {
      try { channel.postMessage({ type, payload, ts: Date.now() }); } catch (e) {}
    }
  }

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      console.warn('Storage write failed', key, e);
    }
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // Merge default MAKKA_CONFIG with owner's live edits from Dashboard
  function getConfig() {
    const base = deepClone(global.MAKKA_CONFIG || { branches: [], promos: [] });
    const override = readJSON(KEYS.CONFIG_OVERRIDE, null);
    if (!override) return base;
    let branches = base.branches;
    if (Array.isArray(override.branches)) {
      const deletedIds = new Set(override.deletedBranchIds || []);
      const existingIds = new Set(override.branches.map(b => b.id));
      const newlyAdded = (base.branches || []).filter(b => !existingIds.has(b.id) && !deletedIds.has(b.id));
      branches = override.branches.concat(newlyAdded);
    }
    return Object.assign({}, base, override, {
      branches,
      promos: Array.isArray(override.promos) ? override.promos : base.promos
    });
  }

  function saveConfig(nextConfig) {
    writeJSON(KEYS.CONFIG_OVERRIDE, nextConfig);
    notify('config_updated');
  }

  function resetConfig() {
    localStorage.removeItem(KEYS.CONFIG_OVERRIDE);
    notify('config_updated');
  }

  // Load menu-data.json and merge custom items + featured toggles
  let cachedBaseMenu = null;
  async function loadMenuData(force) {
    if (!cachedBaseMenu || force) {
      const res = await fetch('data/menu-data.json?v=2026.3');
      if (!res.ok) throw new Error('Failed to load menu-data.json');
      cachedBaseMenu = await res.json();
    }
    const menu = deepClone(cachedBaseMenu);
    const customItems = readJSON(KEYS.CUSTOM_ITEMS, []);
    const featuredMap = readJSON(KEYS.FEATURED_MAP, {});

    if (customItems.length) {
      customItems.forEach(ci => {
        const cat = menu.categories.find(c => c.id === ci.categoryId);
        if (cat) {
          const idx = cat.items.findIndex(x => x.id === ci.id);
          if (idx >= 0) cat.items[idx] = ci;
          else cat.items.unshift(ci);
        }
      });
    }

    menu.categories.forEach(cat => {
      cat.items.forEach(it => {
        if (Object.prototype.hasOwnProperty.call(featuredMap, it.id)) {
          it.featured = !!featuredMap[it.id];
        }
      });
    });

    return menu;
  }

  // Per-branch price overrides
  function getBranchPriceOverrides() {
    return readJSON(KEYS.BRANCH_PRICES, {});
  }

  function setItemBranchPrices(branchId, itemId, sizePriceMap) {
    const all = getBranchPriceOverrides();
    if (!all[branchId]) all[branchId] = {};
    all[branchId][itemId] = sizePriceMap;
    writeJSON(KEYS.BRANCH_PRICES, all);
    notify('prices_updated', { branchId, itemId });
  }

  function clearBranchPriceOverrides(branchId) {
    const all = getBranchPriceOverrides();
    if (branchId) delete all[branchId];
    else {
      localStorage.removeItem(KEYS.BRANCH_PRICES);
      notify('prices_updated');
      return;
    }
    writeJSON(KEYS.BRANCH_PRICES, all);
    notify('prices_updated', { branchId });
  }

  // Resolve effective prices for an item at a specific branch
  function getEffectiveItemPrices(item, branch) {
    const tier = (branch && branch.priceTier) || 'alexandria';
    const basePrices = (item.prices && (item.prices[tier] || item.prices.alexandria)) || {};
    const overrides = getBranchPriceOverrides();
    const branchOv = branch && overrides[branch.id] && overrides[branch.id][item.id];
    if (!branchOv) return Object.assign({}, basePrices);
    return Object.assign({}, basePrices, branchOv);
  }

  // Resolve addon price at a branch
  function getEffectiveAddonPrice(addon, branch) {
    const tier = (branch && branch.priceTier) || 'alexandria';
    if (!addon || !addon.prices) return 0;
    return addon.prices[tier] ?? addon.prices.alexandria ?? 0;
  }

  // Per-branch stock availability
  function getBranchStockMap() {
    return readJSON(KEYS.BRANCH_STOCK, {});
  }

  function isItemAvailable(branchId, itemId) {
    const map = getBranchStockMap();
    if (!map[branchId]) return true;
    return map[branchId][itemId] !== false;
  }

  function setItemAvailability(branchId, itemId, available) {
    const map = getBranchStockMap();
    if (!map[branchId]) map[branchId] = {};
    if (available) delete map[branchId][itemId];
    else map[branchId][itemId] = false;
    writeJSON(KEYS.BRANCH_STOCK, map);
    notify('stock_updated', { branchId, itemId, available });
  }

  function toggleFeatured(itemId, isFeatured) {
    const map = readJSON(KEYS.FEATURED_MAP, {});
    map[itemId] = !!isFeatured;
    writeJSON(KEYS.FEATURED_MAP, map);
    notify('menu_updated');
  }

  function addOrUpdateCustomItem(item) {
    const list = readJSON(KEYS.CUSTOM_ITEMS, []);
    const idx = list.findIndex(x => x.id === item.id);
    if (idx >= 0) list[idx] = item;
    else list.push(item);
    writeJSON(KEYS.CUSTOM_ITEMS, list);
    notify('menu_updated');
  }

  // Branch open/close status calculator
  function getBranchStatus(branch) {
    if (!branch) return { cls: 'closed', open: false, text: 'غير محدد' };
    if (branch.active === false) return { cls: 'paused', open: false, text: 'مغلق مؤقتاً' };
    if (branch.is24h) return { cls: 'open', open: true, text: 'مفتوح 24 ساعة' };
    if (!branch.open || !branch.close) return { cls: 'open', open: true, text: 'مفتوح الآن' };
    const now = new Date();
    const cur = now.getHours() * 60 + now.getMinutes();
    const toMin = (s) => {
      const p = String(s).split(':');
      return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
    };
    const o = toMin(branch.open);
    const c = toMin(branch.close);
    const isOpen = c > o ? (cur >= o && cur < c) : (cur >= o || cur < c);
    return {
      cls: isOpen ? 'open' : 'closed',
      open: isOpen,
      text: (isOpen ? 'مفتوح الآن' : 'مغلق الآن') + ' · ' + branch.open + ' - ' + branch.close
    };
  }

  // WhatsApp formatting helpers
  function formatWaDigits(phone) {
    let d = String(phone || '').replace(/[^0-9]/g, '');
    if (!d) return '';
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) d = '20' + d.slice(1);
    else if (!d.startsWith('20') && d.length === 10) d = '20' + d;
    return d;
  }

  function buildWaUrl(phone, message) {
    const digits = formatWaDigits(phone);
    return 'https://wa.me/' + digits + (message ? '?text=' + encodeURIComponent(message) : '');
  }

  function getBranchDirectUrl(branchId) {
    const base = global.location.origin + global.location.pathname.replace(/[^/]*$/, '');
    return base + 'index.html?branch=' + encodeURIComponent(branchId);
  }

  function getQrUrl(dataUrl, size) {
    const s = size || 300;
    return 'https://api.qrserver.com/v1/create-qr-code/?size=' + s + 'x' + s + '&margin=10&color=165428&bgcolor=ffffff&data=' + encodeURIComponent(dataUrl);
  }

  // Cart per branch
  function getCart(branchId) {
    return readJSON(KEYS.CART_PREFIX + branchId, []);
  }

  function saveCart(branchId, cart) {
    writeJSON(KEYS.CART_PREFIX + branchId, cart);
  }

  // Orders management (supports migration from legacy makka-orders-<branchId>)
  function getOrders() {
    let list = readJSON(KEYS.ORDERS, null);
    if (!Array.isArray(list)) {
      list = [];
      // Migrate any legacy orders from v1 repo
      const cfg = getConfig();
      (cfg.branches || []).forEach(b => {
        const legacy = readJSON('makka-orders-' + b.id, []);
        legacy.forEach((o, idx) => {
          list.push({
            id: 'MK-' + (1000 + list.length + idx),
            at: o.at || new Date().toISOString(),
            branchId: b.id,
            branchName: b.name,
            mode: o.mode || 'pickup',
            customerName: o.customerName || 'عميل واتساب',
            customerPhone: o.customerPhone || '',
            customerAddress: o.customerAddress || '',
            items: (o.items || []).map(it => ({
              name: it.name,
              size: it.size || '',
              categoryName: it.categoryName || '',
              price: Number(it.price) || 0,
              qty: Number(it.qty) || 1,
              addons: it.addons || []
            })),
            subtotal: Number(o.total) || 0,
            deliveryFee: 0,
            discount: 0,
            promoCode: '',
            total: Number(o.total) || 0,
            status: 'completed',
            isDemo: false
          });
        });
      });
      if (list.length) writeJSON(KEYS.ORDERS, list);
    }
    return list;
  }

  function saveOrders(list) {
    writeJSON(KEYS.ORDERS, list);
    notify('orders_updated');
  }

  function recordOrder(order) {
    const list = getOrders();
    const id = 'MK-' + String(Date.now()).slice(-6);
    const full = Object.assign({
      id,
      at: new Date().toISOString(),
      status: 'new',
      isDemo: false
    }, order);
    list.unshift(full);
    saveOrders(list);
    return full;
  }

  function updateOrderStatus(orderId, status) {
    const list = getOrders();
    const target = list.find(o => o.id === orderId);
    if (target) {
      target.status = status;
      saveOrders(list);
    }
  }

  function deleteOrder(orderId) {
    const list = getOrders().filter(o => o.id !== orderId);
    saveOrders(list);
  }

  // Generate realistic demo orders across branches so the Owner can test all charts & reports
  function seedDemoOrders() {
    const existing = getOrders().filter(o => !o.isDemo);
    const cfg = getConfig();
    const branches = cfg.branches || [];
    const sampleItems = [
      { name: 'كنافة دبي', size: 'شوب', categoryId: 'kunafa', categoryName: 'كنافة دبي', price: 85 },
      { name: 'مانجوقطع', size: 'شبح', categoryId: 'fresh', categoryName: 'الفريشات الطبيعية', price: 50 },
      { name: 'افوكادو عسل مكسرات', size: 'شوب', categoryId: 'nuts', categoryName: 'المكسرات والأفوكادو', price: 100 },
      { name: 'قشطوطة مانجو', size: 'طبق', categoryId: 'desserts', categoryName: 'الأطباق والحلواني', price: 55 },
      { name: 'فراولة موز', size: 'شبح', categoryId: 'mixes', categoryName: 'الميكسات', price: 50 },
      { name: 'أم علي مكسرات', size: 'طاجن', categoryId: 'hot-desserts', categoryName: 'الأطباق الساخنة', price: 70 },
      { name: 'قصب سوبيا', size: 'زجاجة', categoryId: 'qasab', categoryName: 'القصب وميكساته', price: 40 },
      { name: 'بوريو ايس كريم', size: 'شوب', categoryId: 'borio', categoryName: 'البوريو', price: 55 },
      { name: 'بلوبيري & بلوسكاي', size: 'شبح', categoryId: 'smoothies', categoryName: 'سموزي مكة', price: 40 },
      { name: 'سنيكرز', size: 'شوب', categoryId: 'chocolate', categoryName: 'الشوكولاتة', price: 100 },
      { name: 'فخفخينة ايس', size: 'كبير', categoryId: 'boxes', categoryName: 'علب مكة والوافل والفريسكا', price: 60 },
      { name: 'الامبراطور', size: 'شوب', categoryId: 'specials', categoryName: 'اختراعات مكة (جديد × جديد)', price: 145 },
      { name: 'سوبيا', size: 'زجاجة', categoryId: 'classics', categoryName: 'في العادي (الكلاسيكيات)', price: 50 },
      { name: 'الليمون نعناع', size: 'شبح', categoryId: 'veggies', categoryName: 'المنعشات والخضروات', price: 40 }
    ];
    const names = ['أحمد محمود', 'سارة إبراهيم', 'كريم طارق', 'نور حسام', 'يوسف عادل', 'مريم خالد', 'عمر شريف', 'ندى سامي', 'مصطفى حسن', 'هدى علاء'];
    const statuses = ['new', 'preparing', 'completed', 'completed', 'completed', 'completed'];
    const demo = [];
    const now = Date.now();

    for (let i = 0; i < 36; i++) {
      const b = branches[i % branches.length];
      const mult = b.priceTier === 'sahel' ? 1.5 : 1;
      const daysAgo = Math.floor(Math.random() * 7);
      const hrsAgo = Math.floor(Math.random() * 20);
      const count = 1 + (i % 3);
      const items = [];
      let subtotal = 0;
      for (let j = 0; j < count; j++) {
        const s = sampleItems[(i * 3 + j * 5) % sampleItems.length];
        const qty = 1 + ((i + j) % 2);
        const unit = Math.round((s.price * mult) / 5) * 5;
        subtotal += unit * qty;
        items.push({
          name: s.name,
          size: s.size,
          categoryId: s.categoryId,
          categoryName: s.categoryName,
          price: unit,
          qty,
          addons: j === 0 && i % 4 === 0 ? [{ name: 'كريمة', price: Math.round(25 * mult) }] : []
        });
        if (j === 0 && i % 4 === 0) subtotal += Math.round(25 * mult) * qty;
      }
      const mode = i % 3 === 0 ? 'pickup' : 'delivery';
      const deliveryFee = mode === 'delivery' ? (b.deliveryFee || 20) : 0;
      const discount = i % 5 === 0 ? Math.round(subtotal * 0.1) : 0;
      demo.push({
        id: 'MK-D' + String(100 + i),
        at: new Date(now - (daysAgo * 86400000 + hrsAgo * 3600000)).toISOString(),
        branchId: b.id,
        branchName: b.name,
        mode,
        customerName: names[i % names.length],
        customerPhone: '010' + String(12345670 + i * 97).slice(0, 8),
        customerAddress: mode === 'delivery' ? (b.zone + ' — بجوار ' + b.name) : '',
        items,
        subtotal,
        deliveryFee,
        discount,
        promoCode: discount ? 'MAKKA10' : '',
        total: subtotal + deliveryFee - discount,
        status: daysAgo === 0 ? statuses[i % 3] : 'completed',
        isDemo: true
      });
    }
    demo.sort((a, b) => new Date(b.at) - new Date(a.at));
    saveOrders([...existing, ...demo]);
    return demo.length;
  }

  function clearDemoOrders() {
    const real = getOrders().filter(o => !o.isDemo);
    saveOrders(real);
  }

  // Export helpers for GitHub Pages publishing & Excel CSV
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }

  function exportConfigJs() {
    const cfg = getConfig();
    const header = '// ===== إعدادات شركة عصير مكة — تم التصدير من لوحة المالك =====\n// ارفع هذا الملف إلى مستودع GitHub Pages لتحديث الفروع وأرقام الواتساب والعروض لكل العملاء.\n';
    const content = header + 'window.MAKKA_CONFIG = ' + JSON.stringify(cfg, null, 2) + ';\n';
    downloadFile('menu-config.js', content, 'application/javascript;charset=utf-8');
  }

  async function exportMenuJson() {
    const menu = await loadMenuData();
    menu.branchPriceOverrides = getBranchPriceOverrides();
    menu.branchStock = getBranchStockMap();
    downloadFile('menu-data.json', JSON.stringify(menu, null, 2), 'application/json;charset=utf-8');
  }

  function exportOrdersCsv(orders, filename) {
    const BOM = '\uFEFF';
    const headers = ['رقم الطلب', 'التاريخ والوقت', 'الفرع', 'العميل', 'الهاتف', 'طريقة الاستلام', 'الأصناف', 'المجموع الفرعي', 'التوصيل', 'الخصم', 'الإجمالي (ج.م)', 'الحالة'];
    const statusAr = { new: 'جديد', preparing: 'قيد التحضير', completed: 'مكتمل', cancelled: 'ملغي' };
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [headers.map(esc).join(',')];
    orders.forEach(o => {
      const itemsTxt = (o.items || []).map(it => `${it.name}${it.size ? ' (' + it.size + ')' : ''} ×${it.qty}`).join(' | ');
      rows.push([
        o.id,
        new Date(o.at).toLocaleString('ar-EG'),
        o.branchName,
        o.customerName,
        o.customerPhone,
        o.mode === 'delivery' ? 'توصيل' : 'استلام من الفرع',
        itemsTxt,
        o.subtotal,
        o.deliveryFee,
        o.discount,
        o.total,
        statusAr[o.status] || o.status
      ].map(esc).join(','));
    });
    downloadFile(filename || 'makka-orders.csv', BOM + rows.join('\n'), 'text/csv;charset=utf-8');
  }

  // Distance in KM (Haversine)
  function distanceKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  // Toast helper
  function toast(message, type) {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'success');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-10px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3000);
  }

  function onSync(callback) {
    if (channel) {
      channel.addEventListener('message', (ev) => callback(ev.data));
    }
    global.addEventListener('storage', (ev) => {
      if (ev.key && ev.key.startsWith('makka_v2_')) {
        callback({ type: 'storage', key: ev.key });
      }
    });
  }

  global.MakkaStore = {
    KEYS,
    getConfig,
    saveConfig,
    resetConfig,
    loadMenuData,
    getBranchPriceOverrides,
    setItemBranchPrices,
    clearBranchPriceOverrides,
    getEffectiveItemPrices,
    getEffectiveAddonPrice,
    getBranchStockMap,
    isItemAvailable,
    setItemAvailability,
    toggleFeatured,
    addOrUpdateCustomItem,
    getBranchStatus,
    formatWaDigits,
    buildWaUrl,
    getBranchDirectUrl,
    getQrUrl,
    getCart,
    saveCart,
    getOrders,
    saveOrders,
    recordOrder,
    updateOrderStatus,
    deleteOrder,
    seedDemoOrders,
    clearDemoOrders,
    exportConfigJs,
    exportMenuJson,
    exportOrdersCsv,
    downloadFile,
    distanceKm,
    toast,
    onSync
  };
})(window);
