/**
 * Makka Juice — Unified Live Data, Supabase Cloud Sync, Loyalty Wallet,
 * Audio Chime Alerts & 80mm Thermal Receipt Store
 */
(function (global) {
  const KEYS = {
    CONFIG_OVERRIDE: 'makka_v2_config_override',
    BRANCH_PRICES:   'makka_v2_branch_prices',   // { [branchId]: { [itemId]: { [sizeLabel]: price } } }
    BRANCH_STOCK:    'makka_v2_branch_stock',    // { [branchId]: { [itemId]: false } }
    CUSTOM_ITEMS:    'makka_v2_custom_items',    // [ { id, categoryId, name, image, featured, prices } ]
    FEATURED_MAP:    'makka_v2_featured_map',    // { [itemId]: boolean }
    ORDERS:          'makka_v2_orders',          // [ Order ]
    CUSTOMERS:       'makka_v3_customers',       // { [phone]: CustomerLoyalty }
    SELECTED_BRANCH: 'makka_v2_selected_branch',
    CART_PREFIX:     'makka_v2_cart_',
    LAST_ORDER_ID:   'makka_v3_last_order_id',
    ROLE_SESSION:    'makka_v3_role_session',    // { role: 'owner'|'branch', branchId?: string }
    OWNER_UNLOCKED:  'makka_v2_owner_unlocked'
  };

  let channel = null;
  try { channel = new BroadcastChannel('makka-juice-live-sync'); } catch (e) {}

  const syncCallbacks = new Set();

  function emitSync(eventObj) {
    syncCallbacks.forEach(fn => {
      try { fn(eventObj); } catch (e) {}
    });
  }

  function notify(type, payload) {
    const msg = { type, payload, ts: Date.now() };
    if (channel) {
      try { channel.postMessage(msg); } catch (e) {}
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

  // ===== Config & Branches =====
  function getConfig() {
    const base = deepClone(global.MAKKA_CONFIG || { branches: [], promos: [] });
    if (!base.loyalty) base.loyalty = { enabled: true, cashbackPercent: 5, pointsPerEgp: 10, minRedeemEgp: 5 };
    if (!base.payments) base.payments = { cash: true, instapay: true, instapayHandle: 'makkajuice@instapay', wallet: true, walletNumber: '01000783581', card: true, paymobUrl: '' };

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
      loyalty: Object.assign({}, base.loyalty, override.loyalty || {}),
      payments: Object.assign({}, base.payments, override.payments || {}),
      branches,
      promos: Array.isArray(override.promos) ? override.promos : base.promos
    });
  }

  function saveConfig(nextConfig, skipCloud) {
    writeJSON(KEYS.CONFIG_OVERRIDE, nextConfig);
    notify('config_updated');
    if (!skipCloud && global.MakkaSupabase && global.MakkaSupabase.isConnected()) {
      global.MakkaSupabase.upsertSettings(nextConfig);
      global.MakkaSupabase.syncBranches(nextConfig.branches || []);
    }
  }

  function deleteBranchCloud(branchId) {
    if (global.MakkaSupabase && global.MakkaSupabase.isConnected()) {
      global.MakkaSupabase.deleteBranch(branchId);
    }
  }

  function resetConfig() {
    localStorage.removeItem(KEYS.CONFIG_OVERRIDE);
    notify('config_updated');
  }

  // ===== Menu Data =====
  let cachedBaseMenu = null;
  async function loadMenuData(force) {
    if (!cachedBaseMenu || force) {
      const res = await fetch('data/menu-data.json?v=2026.4');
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

  // ===== Per-Branch Prices & Stock =====
  function getBranchPriceOverrides() {
    return readJSON(KEYS.BRANCH_PRICES, {});
  }

  function setItemBranchPrices(branchId, itemId, sizePriceMap) {
    const all = getBranchPriceOverrides();
    if (!all[branchId]) all[branchId] = {};
    all[branchId][itemId] = sizePriceMap;
    writeJSON(KEYS.BRANCH_PRICES, all);
    notify('prices_updated', { branchId, itemId });
    if (global.MakkaSupabase && global.MakkaSupabase.isConnected()) {
      global.MakkaSupabase.upsertBranchPrice(branchId, itemId, sizePriceMap);
    }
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

  function getEffectiveItemPrices(item, branch) {
    const tier = (branch && branch.priceTier) || 'alexandria';
    const basePrices = (item.prices && (item.prices[tier] || item.prices.alexandria)) || {};
    const overrides = getBranchPriceOverrides();
    const branchOv = branch && overrides[branch.id] && overrides[branch.id][item.id];
    if (!branchOv) return Object.assign({}, basePrices);
    return Object.assign({}, basePrices, branchOv);
  }

  function getEffectiveAddonPrice(addon, branch) {
    const tier = (branch && branch.priceTier) || 'alexandria';
    if (!addon || !addon.prices) return 0;
    return addon.prices[tier] ?? addon.prices.alexandria ?? 0;
  }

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
    if (global.MakkaSupabase && global.MakkaSupabase.isConnected()) {
      global.MakkaSupabase.upsertBranchStock(branchId, itemId, available);
    }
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

  // ===== Loyalty Points & Cashback Wallet (by Mobile Phone) =====
  function normalizePhone(phone) {
    let d = String(phone || '').replace(/[^0-9]/g, '');
    if (d.startsWith('0020')) d = '0' + d.slice(4);
    else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
    return d;
  }

  function getCustomersMap() {
    return readJSON(KEYS.CUSTOMERS, {});
  }

  function saveCustomersMap(map) {
    writeJSON(KEYS.CUSTOMERS, map);
    notify('customers_updated');
  }

  function getCustomersList() {
    return Object.values(getCustomersMap()).sort((a, b) => (b.totalSpent || 0) - (a.totalSpent || 0));
  }

  function getCustomer(phone) {
    const p = normalizePhone(phone);
    if (!p || p.length < 10) return null;
    const map = getCustomersMap();
    return map[p] || null;
  }

  async function lookupCustomerLive(phone) {
    const p = normalizePhone(phone);
    if (!p || p.length < 10) return null;
    // Only authenticated Owner can read makka_customers directly from Supabase
    if (global.MakkaSupabase && global.MakkaSupabase.isConnected() && global.MakkaSupabase.isOwnerAuthenticated()) {
      const remote = await global.MakkaSupabase.fetchCustomerByPhone(p);
      if (remote) {
        const map = getCustomersMap();
        map[p] = remote;
        writeJSON(KEYS.CUSTOMERS, map);
        return remote;
      }
    }
    return getCustomer(p);
  }

  function getLoyaltyTier(totalSpent) {
    const s = Number(totalSpent) || 0;
    if (s >= 2500) return { id: 'vip', name: 'VIP 👑', nameEn: 'VIP 👑', color: '#8A5300', bg: '#FFF5D6' };
    if (s >= 1000) return { id: 'gold', name: 'ذهبي 🥇', nameEn: 'Gold 🥇', color: '#B77900', bg: '#FFF8DF' };
    if (s >= 300)  return { id: 'silver', name: 'فضي 🥈', nameEn: 'Silver 🥈', color: '#4A5D52', bg: '#EEF2F0' };
    return { id: 'bronze', name: 'برونزي 🥉', nameEn: 'Bronze 🥉', color: '#8C4A22', bg: '#FCEEE6' };
  }

  function pointsToEgp(points) {
    const cfg = getConfig().loyalty || {};
    const rate = Number(cfg.pointsPerEgp) || 10;
    return Math.floor((Number(points) || 0) / rate);
  }

  function calcEarnedPoints(subtotal) {
    const cfg = getConfig().loyalty || {};
    if (cfg.enabled === false) return 0;
    const pct = Number(cfg.cashbackPercent) || 5;
    const rate = Number(cfg.pointsPerEgp) || 10;
    const cashbackEgp = (Number(subtotal) || 0) * (pct / 100);
    return Math.round(cashbackEgp * rate);
  }

  function applyOrderLoyalty(phone, name, branchId, orderSubtotal, redeemedEgp, syncToCloudIfOwner) {
    const p = normalizePhone(phone);
    if (!p || p.length < 10) return { earned: 0, customer: null };
    const cfg = getConfig().loyalty || {};
    const rate = Number(cfg.pointsPerEgp) || 10;
    const earned = calcEarnedPoints(orderSubtotal);
    const redeemedPts = Math.max(0, Math.round((Number(redeemedEgp) || 0) * rate));

    const map = getCustomersMap();
    const cur = map[p] || {
      phone: p,
      name: name || 'عميل عصير مكة',
      points: 0,
      totalOrders: 0,
      totalSpent: 0,
      lastBranchId: branchId || '',
      lastOrderAt: new Date().toISOString()
    };

    cur.name = (name && name !== 'عميل عصير مكة') ? name : cur.name;
    cur.points = Math.max(0, (Number(cur.points) || 0) - redeemedPts) + earned;
    cur.totalOrders = (Number(cur.totalOrders) || 0) + 1;
    cur.totalSpent = (Number(cur.totalSpent) || 0) + (Number(orderSubtotal) || 0);
    cur.lastBranchId = branchId || cur.lastBranchId;
    cur.lastOrderAt = new Date().toISOString();

    map[p] = cur;
    saveCustomersMap(map);

    // Strictly NEVER write makka_customers with anon key — Owner authenticated session only!
    if (syncToCloudIfOwner && global.MakkaSupabase && global.MakkaSupabase.isConnected() && global.MakkaSupabase.isOwnerAuthenticated()) {
      global.MakkaSupabase.upsertCustomer(cur);
    }
    return { earned, customer: cur };
  }

  function adjustCustomerPoints(phone, deltaPoints, name) {
    const p = normalizePhone(phone);
    if (!p || p.length < 10) return null;
    const map = getCustomersMap();
    const cur = map[p] || {
      phone: p,
      name: name || 'عميل عصير مكة',
      points: 0,
      totalOrders: 0,
      totalSpent: 0,
      lastBranchId: '',
      lastOrderAt: new Date().toISOString()
    };
    cur.points = Math.max(0, (Number(cur.points) || 0) + Math.round(Number(deltaPoints) || 0));
    map[p] = cur;
    saveCustomersMap(map);
    if (global.MakkaSupabase && global.MakkaSupabase.isConnected() && global.MakkaSupabase.isOwnerAuthenticated()) {
      global.MakkaSupabase.upsertCustomer(cur);
    }
    return cur;
  }

  function getInactiveCustomers(days) {
    const d = Number(days) || 14;
    const cutoff = Date.now() - d * 86400000;
    return getCustomersList().filter(c => new Date(c.lastOrderAt || 0).getTime() <= cutoff);
  }

  // ===== Branch Status & Helpers =====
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

  // ===== Cart =====
  function getCart(branchId) {
    return readJSON(KEYS.CART_PREFIX + branchId, []);
  }

  function saveCart(branchId, cart) {
    writeJSON(KEYS.CART_PREFIX + branchId, cart);
  }

  // ===== Orders =====
  function getOrders() {
    let list = readJSON(KEYS.ORDERS, null);
    if (!Array.isArray(list)) {
      list = [];
      writeJSON(KEYS.ORDERS, list);
    }
    return list;
  }

  function saveOrders(list) {
    writeJSON(KEYS.ORDERS, list);
    notify('orders_updated');
  }

  function saveLastOrderId(orderId) {
    try { localStorage.setItem(KEYS.LAST_ORDER_ID, orderId || ''); } catch (e) {}
  }

  function getLastOrderId() {
    try { return localStorage.getItem(KEYS.LAST_ORDER_ID) || ''; } catch (e) { return ''; }
  }

  function getOrderById(orderId) {
    if (!orderId) return null;
    return getOrders().find(o => o.id === orderId) || null;
  }

  async function fetchOrderLive(orderId) {
    if (!orderId) return null;
    // Only authenticated Owner can SELECT makka_orders from Supabase
    if (global.MakkaSupabase && global.MakkaSupabase.isConnected() && global.MakkaSupabase.isOwnerAuthenticated()) {
      const remote = await global.MakkaSupabase.fetchOrderById(orderId);
      if (remote) {
        const list = getOrders();
        const idx = list.findIndex(o => o.id === remote.id);
        if (idx >= 0) list[idx] = remote;
        else list.unshift(remote);
        writeJSON(KEYS.ORDERS, list);
        return remote;
      }
    }
    return getOrderById(orderId);
  }

  function recordOrder(order) {
    const list = getOrders();
    const id = 'MK-' + String(Date.now()).slice(-6);
    const full = Object.assign({
      id,
      at: new Date().toISOString(),
      status: 'new',
      paymentMethod: 'cash',
      paymentRef: '',
      loyaltyRedeemed: 0,
      loyaltyEarned: 0,
      isDemo: false
    }, order, { status: 'new' });
    list.unshift(full);
    writeJSON(KEYS.ORDERS, list);
    saveLastOrderId(id);
    notify('new_order', full);

    if (global.MakkaSupabase && global.MakkaSupabase.isConnected()) {
      // Guest uses pure INSERT (return=minimal, status='new'); Owner can also use insertGuestOrder cleanly
      full._cloudPromise = global.MakkaSupabase.insertGuestOrder(full);
    }
    return full;
  }

  function updateOrderStatus(orderId, status) {
    const list = getOrders();
    const target = list.find(o => o.id === orderId);
    if (target) {
      target.status = status;
      writeJSON(KEYS.ORDERS, list);
      notify('order_status_updated', { orderId, status, branchId: target.branchId });
      if (global.MakkaSupabase && global.MakkaSupabase.isConnected() && global.MakkaSupabase.isOwnerAuthenticated()) {
        global.MakkaSupabase.updateOrderStatus(orderId, status);
      }
    }
  }

  function deleteOrder(orderId) {
    const list = getOrders().filter(o => o.id !== orderId);
    saveOrders(list);
    if (global.MakkaSupabase && global.MakkaSupabase.isConnected() && global.MakkaSupabase.isOwnerAuthenticated()) {
      global.MakkaSupabase.deleteOrder(orderId);
    }
  }

  // ===== Role Session =====
  function getRoleSession() {
    return readJSON(KEYS.ROLE_SESSION, { role: 'owner', branchId: null });
  }

  function setRoleSession(sess) {
    writeJSON(KEYS.ROLE_SESSION, sess || { role: 'owner', branchId: null });
  }

  // ===== Demo Data Seeder (Orders + Customers for Loyalty CRM) =====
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
    const demoCustomers = [
      { name: 'أحمد محمود', phone: '01012345671' },
      { name: 'سارة إبراهيم', phone: '01123456782' },
      { name: 'كريم طارق', phone: '01234567893' },
      { name: 'نور حسام', phone: '01545678904' },
      { name: 'يوسف عادل', phone: '01056789015' },
      { name: 'مريم خالد', phone: '01167890126' },
      { name: 'عمر شريف', phone: '01278901237' },
      { name: 'ندى سامي', phone: '01089012348' },
      { name: 'مصطفى حسن', phone: '01190123459' },
      { name: 'هدى علاء', phone: '01011223344' }
    ];
    const payMethods = ['cash', 'instapay', 'wallet', 'card', 'cash'];
    const liveStatuses = ['new', 'preparing', 'out_for_delivery', 'completed'];
    const demo = [];
    const custMap = getCustomersMap();
    const now = Date.now();

    for (let i = 0; i < 42; i++) {
      const b = branches[i % branches.length];
      const cust = demoCustomers[i % demoCustomers.length];
      const mult = b.priceTier === 'sahel' ? 1.5 : 1;
      const daysAgo = i < 6 ? 0 : (i > 35 ? 18 + (i % 10) : Math.floor(Math.random() * 7));
      const hrsAgo = i < 6 ? i : Math.floor(Math.random() * 20);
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
      const payMethod = payMethods[i % payMethods.length];
      const earned = calcEarnedPoints(subtotal);
      const atIso = new Date(now - (daysAgo * 86400000 + hrsAgo * 3600000)).toISOString();

      demo.push({
        id: 'MK-D' + String(100 + i),
        at: atIso,
        branchId: b.id,
        branchName: b.name,
        mode,
        paymentMethod: payMethod,
        paymentRef: payMethod === 'instapay' ? 'IPA-' + (4100 + i) : '',
        customerName: cust.name,
        customerPhone: cust.phone,
        customerAddress: mode === 'delivery' ? (b.zone + ' — بجوار ' + b.name) : '',
        items,
        subtotal,
        deliveryFee,
        discount,
        promoCode: discount ? 'MAKKA10' : '',
        loyaltyRedeemed: 0,
        loyaltyEarned: earned,
        total: subtotal + deliveryFee - discount,
        status: i < 4 ? liveStatuses[i] : 'completed',
        isDemo: true
      });

      const curC = custMap[cust.phone] || {
        phone: cust.phone,
        name: cust.name,
        points: 0,
        totalOrders: 0,
        totalSpent: 0,
        lastBranchId: b.id,
        lastOrderAt: atIso
      };
      curC.points += earned;
      curC.totalOrders += 1;
      curC.totalSpent += subtotal;
      if (new Date(atIso) > new Date(curC.lastOrderAt)) {
        curC.lastOrderAt = atIso;
        curC.lastBranchId = b.id;
      }
      custMap[cust.phone] = curC;
    }

    if (custMap['01089012348']) custMap['01089012348'].lastOrderAt = new Date(now - 19 * 86400000).toISOString();
    if (custMap['01190123459']) custMap['01190123459'].lastOrderAt = new Date(now - 24 * 86400000).toISOString();

    saveCustomersMap(custMap);
    demo.sort((a, b) => new Date(b.at) - new Date(a.at));
    saveOrders([...existing, ...demo]);
    return demo.length;
  }

  function clearDemoOrders() {
    const real = getOrders().filter(o => !o.isDemo);
    saveOrders(real);
  }

  // ===== Supabase Cloud Bootstrap & Live Realtime Sync =====
  let cloudBound = false;
  async function initCloud() {
    if (!global.MakkaSupabase) return false;
    if (!cloudBound) {
      cloudBound = true;
      global.MakkaSupabase.onEvent(async (ev) => {
        if (ev.type === 'status') {
          emitSync({ type: 'cloud_status', status: ev.payload.status, error: ev.payload.error });
          return;
        }
        if (ev.type === 'auth_change') {
          if (ev.payload && ev.payload.authenticated) {
            await hydrateFromCloud();
          }
          emitSync({ type: 'auth_change', payload: ev.payload });
          return;
        }
        if (ev.type === 'orders_change' && ev.payload) {
          const p = ev.payload;
          const list = getOrders();
          if (p.eventType === 'DELETE' && p.old && p.old.id) {
            writeJSON(KEYS.ORDERS, list.filter(o => o.id !== p.old.id));
            emitSync({ type: 'orders_updated' });
          } else if (p.new && p.new.id) {
            const ord = global.MakkaSupabase.rowToOrder(p.new);
            const idx = list.findIndex(o => o.id === ord.id);
            const isBrandNew = idx < 0;
            if (idx >= 0) list[idx] = ord;
            else list.unshift(ord);
            writeJSON(KEYS.ORDERS, list);
            emitSync({ type: isBrandNew ? 'new_order' : 'order_status_updated', payload: ord });
          }
          return;
        }
        if (['branches_change', 'prices_change', 'stock_change', 'settings_change', 'customers_change'].includes(ev.type)) {
          await hydrateFromCloud();
          emitSync({ type: ev.type });
        }
      });
    }

    const ok = await global.MakkaSupabase.init();
    if (ok) {
      await hydrateFromCloud();
      emitSync({ type: 'cloud_hydrated' });
    }
    return ok;
  }

  async function hydrateFromCloud() {
    if (!global.MakkaSupabase || !global.MakkaSupabase.isConnected()) return false;
    const snap = await global.MakkaSupabase.pullSnapshot();
    if (!snap) return false;

    const currentCfg = getConfig();
    // Auto-seed settings & all 18 branches ONLY when authenticated Owner connects to an empty DB!
    if (snap.isOwner && (!snap.branches || !snap.branches.length)) {
      await global.MakkaSupabase.upsertSettings(currentCfg);
      await global.MakkaSupabase.syncBranches(currentCfg.branches || []);
    } else if (snap.settings || snap.branches) {
      const merged = Object.assign({}, currentCfg, snap.settings || {}, {
        branches: snap.branches && snap.branches.length ? snap.branches : currentCfg.branches
      });
      writeJSON(KEYS.CONFIG_OVERRIDE, merged);
    }
    if (snap.branchPrices && Object.keys(snap.branchPrices).length) {
      writeJSON(KEYS.BRANCH_PRICES, snap.branchPrices);
    }
    if (snap.branchStock) {
      writeJSON(KEYS.BRANCH_STOCK, snap.branchStock);
    }
    if (snap.isOwner && Array.isArray(snap.orders)) {
      writeJSON(KEYS.ORDERS, snap.orders);
    }
    if (snap.isOwner && snap.customers) {
      writeJSON(KEYS.CUSTOMERS, snap.customers);
    }
    return true;
  }

  // ===== Web Audio API Chime Alert for Cashier / KDS =====
  function playOrderChime() {
    try {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [587.33, 880.0, 1174.66]; // D5 - A5 - D6 bright pleasant bell
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.13);
        gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.13);
        gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + i * 0.13 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.13 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.13);
        osc.stop(ctx.currentTime + i * 0.13 + 0.38);
      });
    } catch (e) {}
  }

  // ===== 80mm Thermal POS Receipt Printer =====
  function printThermalReceipt(order) {
    if (!order) return;
    const cfg = getConfig();
    const payAr = { cash: 'كاش عند الاستلام', instapay: 'إنستا باي ⚡', wallet: 'محفظة إلكترونية 📱', card: 'بطاقة بنكية 💳' };
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const itemsRows = (order.items || []).map(it => {
      const addSum = (it.addons || []).reduce((s, a) => s + Number(a.price || 0), 0);
      const lineTotal = (Number(it.price) + addSum) * Number(it.qty || 1);
      const addons = (it.addons || []).length ? `<div class="sub">+ ${esc(it.addons.map(a => a.name).join('، '))}</div>` : '';
      const notes = it.notes ? `<div class="sub">ملاحظة: ${esc(it.notes)}</div>` : '';
      return `
        <tr>
          <td>
            <div class="it-name">${esc(it.name)} ${it.size ? `(${esc(it.size)})` : ''}</div>
            ${addons}${notes}
          </td>
          <td class="c">${it.qty}</td>
          <td class="r">${lineTotal}</td>
        </tr>
      `;
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<title>فاتورة ${esc(order.id)} — عصير مكة</title>
<style>
  @page { size: 80mm auto; margin: 2mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Cairo', Tahoma, Arial, sans-serif; width: 76mm; margin: 0 auto; padding: 4mm 2mm; color: #000; font-size: 12px; line-height: 1.45; }
  .center { text-align: center; }
  .logo { width: 48px; height: 48px; border-radius: 50%; margin: 0 auto 4px; display: block; object-fit: cover; }
  h1 { font-size: 17px; font-weight: 900; }
  .meta { font-size: 11px; margin: 6px 0; border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 6px 0; }
  .meta div { display: flex; justify-content: space-between; margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; }
  th { border-bottom: 1.5px solid #000; padding: 4px 2px; font-size: 11px; text-align: right; }
  td { border-bottom: 1px dotted #999; padding: 5px 2px; vertical-align: top; }
  .c { text-align: center; width: 26px; font-weight: 800; }
  .r { text-align: left; width: 46px; font-weight: 800; }
  .it-name { font-weight: 800; font-size: 12px; }
  .sub { font-size: 10.5px; color: #222; }
  .totals { margin-top: 6px; padding-top: 6px; border-top: 1.5px solid #000; }
  .totals div { display: flex; justify-content: space-between; margin: 2px 0; font-size: 12px; }
  .totals .grand { font-size: 16px; font-weight: 900; border-top: 1px dashed #000; padding-top: 5px; margin-top: 4px; }
  .foot { margin-top: 10px; text-align: center; font-size: 11px; border-top: 1px dashed #000; padding-top: 6px; }
  .no-print { margin: 12px auto; display: block; padding: 8px 18px; background: #165428; color: #fff; border: 0; border-radius: 8px; font-weight: 800; cursor: pointer; }
  @media print { .no-print { display: none; } }
</style>
</head>
<body>
  <div class="center">
    <img class="logo" src="assets/logo.webp" alt="عصير مكة">
    <h1>عصير مكة — Makka Juice</h1>
    <div style="font-weight:800;font-size:12px">فرع ${esc(order.branchName)}</div>
    <div style="font-size:11px">الخط الساخن: ${esc(cfg.hotline || '17370')}</div>
  </div>
  <div class="meta">
    <div><span>رقم الطلب:</span><strong>${esc(order.id)}</strong></div>
    <div><span>التاريخ:</span><span>${new Date(order.at).toLocaleString('ar-EG')}</span></div>
    <div><span>النوع:</span><strong>${order.mode === 'delivery' ? 'توصيل دليفري' : 'استلام من الفرع'}</strong></div>
    <div><span>الدفع:</span><strong>${esc(payAr[order.paymentMethod] || 'كاش')}</strong></div>
    ${order.paymentRef ? `<div><span>مرجع الدفع:</span><span>${esc(order.paymentRef)}</span></div>` : ''}
    <div><span>العميل:</span><span>${esc(order.customerName)}</span></div>
    ${order.customerPhone ? `<div><span>الموبايل:</span><span dir="ltr">${esc(order.customerPhone)}</span></div>` : ''}
    ${order.customerAddress ? `<div style="display:block;margin-top:3px"><strong>العنوان:</strong> ${esc(order.customerAddress)}</div>` : ''}
  </div>
  <table>
    <thead><tr><th>الصنف</th><th class="c">ك</th><th class="r">السعر</th></tr></thead>
    <tbody>${itemsRows}</tbody>
  </table>
  <div class="totals">
    <div><span>المجموع الفرعي</span><span>${order.subtotal} ج.م</span></div>
    ${order.deliveryFee ? `<div><span>التوصيل</span><span>${order.deliveryFee} ج.م</span></div>` : ''}
    ${order.discount ? `<div><span>خصم كود ${esc(order.promoCode)}</span><span>-${order.discount} ج.م</span></div>` : ''}
    ${order.loyaltyRedeemed ? `<div><span>كاش باك نقاط الولاء</span><span>-${order.loyaltyRedeemed} ج.م</span></div>` : ''}
    <div class="grand"><span>الإجمالي المطلوب</span><span>${order.total} ج.م</span></div>
    ${order.loyaltyEarned ? `<div style="font-size:11px;margin-top:4px"><span>⭐ نقاط مضافة للمحفظة:</span><strong>+${order.loyaltyEarned} نقطة</strong></div>` : ''}
  </div>
  <div class="foot">
    <strong>لو عصير.. يبقى مكة! 🌿</strong><br>
    شكراً لطلبك من عصير مكة
  </div>
  <button class="no-print" onclick="window.print()">🖨️ طباعة الفاتورة</button>
  <script>setTimeout(() => { try { window.print(); } catch(e){} }, 350);</script>
</body>
</html>`;

    const win = global.open('', '_blank', 'width=360,height=640');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } else {
      toast('اسمح بفتح النوافذ المنبثقة لطباعة الفاتورة الحرارية', 'warning');
    }
  }

  // ===== Exports =====
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function exportConfigJs() {
    const cfg = getConfig();
    const header = '// ===== إعدادات شركة عصير مكة — تم التصدير من لوحة المالك =====\n';
    const content = header + 'window.MAKKA_CONFIG = ' + JSON.stringify(cfg, null, 2) + ';\n';
    downloadFile('menu-config.js', content, 'application/javascript;charset=utf-8');
  }

  function exportSupabaseConfigJs() {
    if (!global.MakkaSupabase) return;
    downloadFile('supabase-config.js', global.MakkaSupabase.exportSupabaseConfigJs(), 'application/javascript;charset=utf-8');
  }

  async function exportMenuJson() {
    const menu = await loadMenuData();
    menu.branchPriceOverrides = getBranchPriceOverrides();
    menu.branchStock = getBranchStockMap();
    downloadFile('menu-data.json', JSON.stringify(menu, null, 2), 'application/json;charset=utf-8');
  }

  function exportOrdersCsv(orders, filename) {
    const BOM = '\uFEFF';
    const headers = ['رقم الطلب', 'التاريخ والوقت', 'الفرع', 'العميل', 'الهاتف', 'طريقة الاستلام', 'طريقة الدفع', 'الأصناف', 'المجموع الفرعي', 'التوصيل', 'الخصم', 'كاش باك مستخدم', 'الإجمالي (ج.م)', 'الحالة'];
    const statusAr = { new: 'جديد', confirmed: 'مؤكد', preparing: 'قيد التحضير', out_for_delivery: 'خرج للتوصيل', completed: 'مكتمل', cancelled: 'ملغي' };
    const payAr = { cash: 'كاش', instapay: 'إنستا باي', wallet: 'محفظة', card: 'بطاقة' };
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [headers.map(esc).join(',')];
    orders.forEach(o => {
      const itemsTxt = (o.items || []).map(it => `${it.name}${it.size ? ' (' + it.size + ')' : ''} ×${it.qty}`).join(' | ');
      rows.push([
        o.id, new Date(o.at).toLocaleString('ar-EG'), o.branchName, o.customerName, o.customerPhone,
        o.mode === 'delivery' ? 'توصيل' : 'استلام من الفرع', payAr[o.paymentMethod] || 'كاش',
        itemsTxt, o.subtotal, o.deliveryFee, o.discount, o.loyaltyRedeemed || 0, o.total, statusAr[o.status] || o.status
      ].map(esc).join(','));
    });
    downloadFile(filename || 'makka-orders.csv', BOM + rows.join('\n'), 'text/csv;charset=utf-8');
  }

  function distanceKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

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
    }, 3200);
  }

  function onSync(callback) {
    syncCallbacks.add(callback);
    if (channel) {
      channel.addEventListener('message', (ev) => callback(ev.data));
    }
    global.addEventListener('storage', (ev) => {
      if (ev.key && (ev.key.startsWith('makka_v2_') || ev.key.startsWith('makka_v3_'))) {
        callback({ type: 'storage', key: ev.key });
      }
    });
  }

  global.MakkaStore = {
    KEYS,
    getConfig,
    saveConfig,
    deleteBranchCloud,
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
    // Loyalty & CRM
    normalizePhone,
    getCustomersMap,
    saveCustomersMap,
    getCustomersList,
    getCustomer,
    lookupCustomerLive,
    getLoyaltyTier,
    pointsToEgp,
    calcEarnedPoints,
    applyOrderLoyalty,
    adjustCustomerPoints,
    getInactiveCustomers,
    // Branches & Helpers
    getBranchStatus,
    formatWaDigits,
    buildWaUrl,
    getBranchDirectUrl,
    getQrUrl,
    getCart,
    saveCart,
    // Orders & Live Tracking
    getOrders,
    saveOrders,
    saveLastOrderId,
    getLastOrderId,
    getOrderById,
    fetchOrderLive,
    recordOrder,
    updateOrderStatus,
    deleteOrder,
    // Roles & Cloud & Audio & Receipt
    getRoleSession,
    setRoleSession,
    initCloud,
    hydrateFromCloud,
    playOrderChime,
    printThermalReceipt,
    // Demo & Exports
    seedDemoOrders,
    clearDemoOrders,
    exportConfigJs,
    exportSupabaseConfigJs,
    exportMenuJson,
    exportOrdersCsv,
    downloadFile,
    distanceKm,
    toast,
    onSync
  };
})(window);
