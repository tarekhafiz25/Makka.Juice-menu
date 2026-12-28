/**
 * Makka Juice — Supabase Realtime Cloud Engine
 * Connects seamlessly to Supabase (@supabase/supabase-js v2) when configured,
 * hydrates all tables, syncs writes, and pushes instant Realtime updates to
 * Customers, Cashiers/Kitchen screens, and the Owner Dashboard.
 */
(function (global) {
  const LS_KEY = 'makka_v3_supabase_creds';
  let client = null;
  let realtimeChannel = null;
  let status = 'offline'; // 'offline' | 'connecting' | 'connected' | 'error'
  let lastError = '';
  const listeners = new Set();

  function getSavedCreds() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.url && parsed.anonKey) return parsed;
      }
    } catch (e) {}
    const cfg = global.MAKKA_SUPABASE || {};
    if (cfg.url && cfg.anonKey) return { url: cfg.url.trim(), anonKey: cfg.anonKey.trim() };
    return { url: '', anonKey: '' };
  }

  function saveCreds(url, anonKey) {
    const clean = { url: String(url || '').trim().replace(/\/+$/, ''), anonKey: String(anonKey || '').trim() };
    try {
      if (clean.url && clean.anonKey) localStorage.setItem(LS_KEY, JSON.stringify(clean));
      else localStorage.removeItem(LS_KEY);
    } catch (e) {}
    return init();
  }

  function setStatus(next, errMsg) {
    status = next;
    lastError = errMsg || '';
    listeners.forEach(fn => {
      try { fn({ type: 'status', status, error: lastError }); } catch (e) {}
    });
  }

  function emit(type, payload) {
    listeners.forEach(fn => {
      try { fn({ type, payload }); } catch (e) {}
    });
  }

  function onEvent(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function isConfigured() {
    const c = getSavedCreds();
    return !!(c.url && c.anonKey && c.url.startsWith('http'));
  }

  function isConnected() {
    return !!client && status === 'connected';
  }

  async function init() {
    const creds = getSavedCreds();
    if (realtimeChannel && client) {
      try { await client.removeChannel(realtimeChannel); } catch (e) {}
      realtimeChannel = null;
    }
    client = null;

    if (!creds.url || !creds.anonKey) {
      setStatus('offline');
      return false;
    }
    if (!global.supabase || typeof global.supabase.createClient !== 'function') {
      setStatus('error', 'لم يتم تحميل مكتبة Supabase SDK — تحقق من اتصال الإنترنت');
      return false;
    }

    try {
      setStatus('connecting');
      client = global.supabase.createClient(creds.url, creds.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      });

      // Lightweight ping against makka_settings
      const { error } = await client.from('makka_settings').select('id').limit(1);
      if (error) {
        const msg = (error.code === 'PGRST205' || String(error.message || '').includes('makka_settings'))
          ? 'الاتصال بـ Supabase شغال! باقي فقط تشغيل كود SQL (supabase/schema.sql) مرة واحدة في SQL Editor لإنشاء الجداول.'
          : (error.message || 'تأكد من تشغيل كود schema.sql في Supabase');
        setStatus('error', msg);
        return false;
      }

      setStatus('connected');
      subscribeRealtime();
      return true;
    } catch (err) {
      setStatus('error', (err && err.message) || 'فشل الاتصال بـ Supabase');
      return false;
    }
  }

  function subscribeRealtime() {
    if (!client) return;
    try {
      realtimeChannel = client
        .channel('makka-realtime-hub')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'makka_orders' }, (payload) => {
          emit('orders_change', payload);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'makka_branches' }, (payload) => {
          emit('branches_change', payload);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'makka_branch_prices' }, (payload) => {
          emit('prices_change', payload);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'makka_branch_stock' }, (payload) => {
          emit('stock_change', payload);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'makka_settings' }, (payload) => {
          emit('settings_change', payload);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'makka_customers' }, (payload) => {
          emit('customers_change', payload);
        })
        .subscribe();
    } catch (e) {
      console.warn('Supabase Realtime subscribe skipped:', e);
    }
  }

  // ===== Mapping helpers =====
  function branchToRow(b, idx) {
    return {
      id: b.id,
      name: b.name,
      zone: b.zone || 'الإسكندرية',
      address: b.address || '',
      whatsapp: b.whatsapp || '01000783581',
      phone: b.phone || '17370',
      price_tier: b.priceTier || 'alexandria',
      lat: typeof b.lat === 'number' ? b.lat : null,
      lng: typeof b.lng === 'number' ? b.lng : null,
      delivery_fee: Number(b.deliveryFee) || 0,
      min_order: Number(b.minOrder) || 0,
      open_time: b.open || '09:00',
      close_time: b.close || '03:00',
      is_24h: !!b.is24h,
      active: b.active !== false,
      branch_pin: b.branchPin || '1234',
      instapay_handle: b.instapayHandle || '',
      wallet_number: b.walletNumber || '',
      offers: Array.isArray(b.offers) ? b.offers : [],
      sort_order: typeof idx === 'number' ? idx : 0,
      updated_at: new Date().toISOString()
    };
  }

  function rowToBranch(r) {
    return {
      id: r.id,
      name: r.name,
      zone: r.zone || 'الإسكندرية',
      address: r.address || '',
      whatsapp: r.whatsapp || '01000783581',
      phone: r.phone || '17370',
      priceTier: r.price_tier || 'alexandria',
      lat: r.lat != null ? Number(r.lat) : undefined,
      lng: r.lng != null ? Number(r.lng) : undefined,
      deliveryFee: Number(r.delivery_fee) || 0,
      minOrder: Number(r.min_order) || 0,
      open: r.open_time || '09:00',
      close: r.close_time || '03:00',
      is24h: !!r.is_24h,
      active: r.active !== false,
      branchPin: r.branch_pin || '1234',
      instapayHandle: r.instapay_handle || '',
      walletNumber: r.wallet_number || '',
      offers: Array.isArray(r.offers) ? r.offers : []
    };
  }

  function orderToRow(o) {
    return {
      id: o.id,
      branch_id: o.branchId,
      branch_name: o.branchName || '',
      mode: o.mode || 'delivery',
      status: o.status || 'new',
      payment_method: o.paymentMethod || 'cash',
      payment_ref: o.paymentRef || '',
      customer_name: o.customerName || 'عميل عصير مكة',
      customer_phone: o.customerPhone || '',
      customer_address: o.customerAddress || '',
      items: Array.isArray(o.items) ? o.items : [],
      subtotal: Number(o.subtotal) || 0,
      delivery_fee: Number(o.deliveryFee) || 0,
      discount: Number(o.discount) || 0,
      promo_code: o.promoCode || '',
      loyalty_redeemed: Number(o.loyaltyRedeemed) || 0,
      loyalty_earned: Number(o.loyaltyEarned) || 0,
      total: Number(o.total) || 0,
      is_demo: !!o.isDemo,
      created_at: o.at || new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
  }

  function rowToOrder(r) {
    return {
      id: r.id,
      at: r.created_at || new Date().toISOString(),
      branchId: r.branch_id,
      branchName: r.branch_name || '',
      mode: r.mode || 'delivery',
      status: r.status || 'new',
      paymentMethod: r.payment_method || 'cash',
      paymentRef: r.payment_ref || '',
      customerName: r.customer_name || 'عميل عصير مكة',
      customerPhone: r.customer_phone || '',
      customerAddress: r.customer_address || '',
      items: Array.isArray(r.items) ? r.items : [],
      subtotal: Number(r.subtotal) || 0,
      deliveryFee: Number(r.delivery_fee) || 0,
      discount: Number(r.discount) || 0,
      promoCode: r.promo_code || '',
      loyaltyRedeemed: Number(r.loyalty_redeemed) || 0,
      loyaltyEarned: Number(r.loyalty_earned) || 0,
      total: Number(r.total) || 0,
      isDemo: !!r.is_demo
    };
  }

  function customerToRow(c) {
    return {
      phone: c.phone,
      name: c.name || 'عميل عصير مكة',
      points: Math.max(0, Math.round(Number(c.points) || 0)),
      total_orders: Math.max(0, Math.round(Number(c.totalOrders) || 0)),
      total_spent: Number(c.totalSpent) || 0,
      last_branch_id: c.lastBranchId || '',
      last_order_at: c.lastOrderAt || new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
  }

  function rowToCustomer(r) {
    return {
      phone: r.phone,
      name: r.name || 'عميل عصير مكة',
      points: Number(r.points) || 0,
      totalOrders: Number(r.total_orders) || 0,
      totalSpent: Number(r.total_spent) || 0,
      lastBranchId: r.last_branch_id || '',
      lastOrderAt: r.last_order_at || r.updated_at || new Date().toISOString()
    };
  }

  // ===== Cloud Operations =====
  async function pullSnapshot() {
    if (!isConnected()) return null;
    const [settingsRes, branchesRes, pricesRes, stockRes, ordersRes, custRes] = await Promise.all([
      client.from('makka_settings').select('*').eq('id', 'global').maybeSingle(),
      client.from('makka_branches').select('*').order('sort_order', { ascending: true }),
      client.from('makka_branch_prices').select('*'),
      client.from('makka_branch_stock').select('*'),
      client.from('makka_orders').select('*').order('created_at', { ascending: false }).limit(300),
      client.from('makka_customers').select('*').order('total_spent', { ascending: false }).limit(500)
    ]);

    const priceMap = {};
    (pricesRes.data || []).forEach(r => {
      if (!priceMap[r.branch_id]) priceMap[r.branch_id] = {};
      priceMap[r.branch_id][r.item_id] = r.prices || {};
    });

    const stockMap = {};
    (stockRes.data || []).forEach(r => {
      if (r.available === false) {
        if (!stockMap[r.branch_id]) stockMap[r.branch_id] = {};
        stockMap[r.branch_id][r.item_id] = false;
      }
    });

    const customers = {};
    (custRes.data || []).forEach(r => {
      const c = rowToCustomer(r);
      customers[c.phone] = c;
    });

    return {
      settings: settingsRes.data ? settingsRes.data.config : null,
      branches: (branchesRes.data || []).length ? branchesRes.data.map(rowToBranch) : null,
      branchPrices: priceMap,
      branchStock: stockMap,
      orders: (ordersRes.data || []).map(rowToOrder),
      customers
    };
  }

  async function upsertSettings(cfg) {
    if (!isConnected()) return false;
    const copy = Object.assign({}, cfg);
    delete copy.branches;
    const { error } = await client.from('makka_settings').upsert({
      id: 'global',
      config: copy,
      updated_at: new Date().toISOString()
    });
    return !error;
  }

  async function syncBranches(branches) {
    if (!isConnected() || !Array.isArray(branches)) return false;
    const rows = branches.map((b, i) => branchToRow(b, i));
    const { error } = await client.from('makka_branches').upsert(rows);
    return !error;
  }

  async function deleteBranch(branchId) {
    if (!isConnected()) return false;
    const { error } = await client.from('makka_branches').delete().eq('id', branchId);
    return !error;
  }

  async function upsertBranchPrice(branchId, itemId, prices) {
    if (!isConnected()) return false;
    const { error } = await client.from('makka_branch_prices').upsert({
      branch_id: branchId,
      item_id: itemId,
      prices,
      updated_at: new Date().toISOString()
    });
    return !error;
  }

  async function upsertBranchStock(branchId, itemId, available) {
    if (!isConnected()) return false;
    const { error } = await client.from('makka_branch_stock').upsert({
      branch_id: branchId,
      item_id: itemId,
      available: !!available,
      updated_at: new Date().toISOString()
    });
    return !error;
  }

  async function upsertOrder(order) {
    if (!isConnected()) return false;
    const { error } = await client.from('makka_orders').upsert(orderToRow(order));
    return !error;
  }

  async function updateOrderStatus(orderId, nextStatus) {
    if (!isConnected()) return false;
    const { error } = await client.from('makka_orders')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', orderId);
    return !error;
  }

  async function deleteOrder(orderId) {
    if (!isConnected()) return false;
    const { error } = await client.from('makka_orders').delete().eq('id', orderId);
    return !error;
  }

  async function upsertCustomer(customer) {
    if (!isConnected() || !customer || !customer.phone) return false;
    const { error } = await client.from('makka_customers').upsert(customerToRow(customer));
    return !error;
  }

  async function fetchCustomerByPhone(phone) {
    if (!isConnected() || !phone) return null;
    const { data, error } = await client.from('makka_customers').select('*').eq('phone', phone).maybeSingle();
    if (error || !data) return null;
    return rowToCustomer(data);
  }

  async function fetchOrderById(orderId) {
    if (!isConnected() || !orderId) return null;
    const { data, error } = await client.from('makka_orders').select('*').eq('id', orderId).maybeSingle();
    if (error || !data) return null;
    return rowToOrder(data);
  }

  async function pushAllLocalToCloud(store) {
    if (!isConnected()) return { ok: false, message: 'غير متصل بـ Supabase' };
    const cfg = store.getConfig();
    await upsertSettings(cfg);
    await syncBranches(cfg.branches || []);

    const prices = store.getBranchPriceOverrides();
    const priceRows = [];
    Object.keys(prices).forEach(bid => {
      Object.keys(prices[bid] || {}).forEach(iid => {
        priceRows.push({ branch_id: bid, item_id: iid, prices: prices[bid][iid], updated_at: new Date().toISOString() });
      });
    });
    if (priceRows.length) await client.from('makka_branch_prices').upsert(priceRows);

    const stock = store.getBranchStockMap();
    const stockRows = [];
    Object.keys(stock).forEach(bid => {
      Object.keys(stock[bid] || {}).forEach(iid => {
        stockRows.push({ branch_id: bid, item_id: iid, available: stock[bid][iid] !== false, updated_at: new Date().toISOString() });
      });
    });
    if (stockRows.length) await client.from('makka_branch_stock').upsert(stockRows);

    const orders = store.getOrders();
    if (orders.length) await client.from('makka_orders').upsert(orders.map(orderToRow));

    const customers = Object.values(store.getCustomersMap());
    if (customers.length) await client.from('makka_customers').upsert(customers.map(customerToRow));

    return {
      ok: true,
      branches: (cfg.branches || []).length,
      orders: orders.length,
      customers: customers.length
    };
  }

  function exportSupabaseConfigJs() {
    const c = getSavedCreds();
    return `// ===== إعدادات الربط السحابي — Supabase Cloud Config =====\n// ارفع هذا الملف إلى GitHub Pages ليتم ربط كل العملاء والفروع تلقائياً بقاعدة بيانات Supabase.\nwindow.MAKKA_SUPABASE = ${JSON.stringify(c, null, 2)};\n`;
  }

  global.MakkaSupabase = {
    getSavedCreds,
    saveCreds,
    getStatus: () => ({ status, error: lastError }),
    isConfigured,
    isConnected,
    init,
    onEvent,
    pullSnapshot,
    upsertSettings,
    syncBranches,
    deleteBranch,
    upsertBranchPrice,
    upsertBranchStock,
    upsertOrder,
    updateOrderStatus,
    deleteOrder,
    upsertCustomer,
    fetchCustomerByPhone,
    fetchOrderById,
    pushAllLocalToCloud,
    exportSupabaseConfigJs,
    rowToOrder,
    rowToBranch,
    rowToCustomer
  };
})(window);
