/**
 * Makka Juice — Hardened Supabase Realtime & Google Auth Cloud Engine
 * Security model:
 * - Public (anon): SELECT makka_settings, makka_branch_prices, makka_branch_stock,
 *   and active makka_branches WITHOUT branch_pin; INSERT-only (return=minimal, status='new')
 *   into makka_orders. Zero access to makka_orders SELECT/UPDATE/DELETE or makka_customers.
 * - Authenticated Owner (Google OAuth: tarekhafiz25@gmail.com): Full CRUD + Realtime on all makka_* tables.
 */
(function (global) {
  const LS_KEY = 'makka_v3_supabase_creds';
  const OWNER_EMAIL = 'tarekhafiz25@gmail.com';
  const PUBLIC_BRANCH_COLS = 'id,name,zone,address,whatsapp,phone,price_tier,lat,lng,delivery_fee,min_order,open_time,close_time,is_24h,active,instapay_handle,wallet_number,offers,sort_order,updated_at';
  const OWNER_BRANCH_COLS = PUBLIC_BRANCH_COLS + ',branch_pin';

  let client = null;
  let realtimeChannel = null;
  let realtimeScope = 'none'; // 'none' | 'public' | 'owner'
  let authSubscription = null;
  let currentSession = null;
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

  function emit(type, payload) {
    listeners.forEach(fn => {
      try { fn({ type, payload }); } catch (e) {}
    });
  }

  function setStatus(next, errMsg) {
    status = next;
    lastError = errMsg || '';
    emit('status', { status, error: lastError });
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

  function getUser() {
    return (currentSession && currentSession.user) || null;
  }

  function getUserEmail() {
    const u = getUser();
    return (u && u.email) ? String(u.email).trim().toLowerCase() : '';
  }

  function isOwnerAuthenticated() {
    return !!currentSession && getUserEmail() === OWNER_EMAIL;
  }

  function isWrongAuthenticatedUser() {
    const email = getUserEmail();
    return !!currentSession && !!email && email !== OWNER_EMAIL;
  }

  async function signInWithGoogle(redirectTo) {
    if (!client) await init();
    if (!client) return { ok: false, error: 'Supabase غير متصل' };
    const target = redirectTo || (global.location.origin + global.location.pathname);
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: target,
        queryParams: { prompt: 'select_account' }
      }
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true, data };
  }

  async function signOut() {
    if (!client) return;
    try { await client.auth.signOut(); } catch (e) {}
    currentSession = null;
    await subscribeRealtime();
    emit('auth_change', { authenticated: false, email: '' });
  }

  async function init() {
    const creds = getSavedCreds();
    if (realtimeChannel && client) {
      try { await client.removeChannel(realtimeChannel); } catch (e) {}
      realtimeChannel = null;
      realtimeScope = 'none';
    }
    if (authSubscription) {
      try { authSubscription.unsubscribe(); } catch (e) {}
      authSubscription = null;
    }
    client = null;
    currentSession = null;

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
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });

      // Hydrate any active Google OAuth session (including right after OAuth callback)
      const { data: sessData } = await client.auth.getSession();
      currentSession = (sessData && sessData.session) || null;

      // Subscribe to future auth state changes
      const { data: subWrap } = client.auth.onAuthStateChange(async (_event, session) => {
        const prevOwner = isOwnerAuthenticated();
        currentSession = session || null;
        const nextOwner = isOwnerAuthenticated();
        if (prevOwner !== nextOwner || realtimeScope !== (nextOwner ? 'owner' : 'public')) {
          await subscribeRealtime();
        }
        emit('auth_change', {
          authenticated: nextOwner,
          wrongAccount: isWrongAuthenticatedUser(),
          email: getUserEmail()
        });
      });
      authSubscription = subWrap && subWrap.subscription ? subWrap.subscription : null;

      // Clean public connectivity check (anon-safe table)
      const { error } = await client.from('makka_settings').select('id').limit(1);
      if (error) {
        setStatus('error', error.message || 'تعذّر الاتصال بـ Supabase');
        return false;
      }

      setStatus('connected');
      await subscribeRealtime();
      emit('auth_change', {
        authenticated: isOwnerAuthenticated(),
        wrongAccount: isWrongAuthenticatedUser(),
        email: getUserEmail()
      });
      return true;
    } catch (err) {
      setStatus('error', (err && err.message) || 'فشل الاتصال بـ Supabase');
      return false;
    }
  }

  async function subscribeRealtime() {
    if (!client) return;
    const nextScope = isOwnerAuthenticated() ? 'owner' : 'public';
    if (realtimeChannel && realtimeScope === nextScope) return;
    if (realtimeChannel) {
      try { await client.removeChannel(realtimeChannel); } catch (e) {}
      realtimeChannel = null;
    }
    realtimeScope = nextScope;
    try {
      let ch = client
        .channel('makka-realtime-' + nextScope)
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
        });

      // Only authenticated Owner subscribes to private orders & customers tables
      if (nextScope === 'owner') {
        ch = ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'makka_orders' }, (payload) => {
            emit('orders_change', payload);
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'makka_customers' }, (payload) => {
            emit('customers_change', payload);
          });
      }

      realtimeChannel = ch.subscribe();
    } catch (e) {
      console.warn('Supabase Realtime subscribe skipped:', e);
    }
  }

  // ===== Row Mapping Helpers =====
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
    const obj = {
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
      instapayHandle: r.instapay_handle || '',
      walletNumber: r.wallet_number || '',
      offers: Array.isArray(r.offers) ? r.offers : []
    };
    if (Object.prototype.hasOwnProperty.call(r, 'branch_pin')) {
      obj.branchPin = r.branch_pin || '1234';
    }
    return obj;
  }

  function orderToRow(o, forceNewStatus) {
    return {
      id: o.id,
      branch_id: o.branchId,
      branch_name: o.branchName || '',
      mode: o.mode || 'delivery',
      status: forceNewStatus ? 'new' : (o.status || 'new'),
      payment_method: o.paymentMethod || 'cash',
      payment_ref: o.paymentRef || '',
      customer_name: o.customerName || 'عميل عصير مكة',
      customer_phone: o.customerPhone || '',
      customer_address: o.customerAddress || '',
      items: Array.isArray(o.items) ? o.items : [],
      subtotal: Number(o.subtotal) || 0,
      delivery_fee: Number(o.deliveryFee) || 0,      delivery_zone_id: o.deliveryZoneId || null,      delivery_zone_name: o.deliveryZoneName || '',      delivery_zone_fee: Number(o.deliveryZoneFee) || 0,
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
      subtotal: Number(r.subtotal) || 0, deliveryZoneId: r.delivery_zone_id || null, deliveryZoneName: r.delivery_zone_name || '', deliveryZoneFee: Number(r.delivery_zone_fee) || 0,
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

  // ===== Public + Owner Read Snapshot =====
  async function pullSnapshot() {
    if (!isConnected()) return null;
    let owner = isOwnerAuthenticated(); if (!owner && currentSession) { try { const _mm = await fetchMyAdminMember(getUserEmail()); if (_mm && _mm.active) owner = true; } catch (e) {} }

    // Public-safe queries (NEVER requests branch_pin when anon!)
    const branchesQuery = owner
      ? client.from('makka_branches').select(OWNER_BRANCH_COLS).order('sort_order', { ascending: true })
      : client.from('makka_branches').select(PUBLIC_BRANCH_COLS).eq('active', true).order('sort_order', { ascending: true });

    const reqs = [
      client.from('makka_settings').select('*').eq('id', 'global').maybeSingle(),
      branchesQuery,
      client.from('makka_branch_prices').select('*'),
      client.from('makka_branch_stock').select('*')
    ];

    if (owner) {
      reqs.push(client.from('makka_orders').select('*').order('created_at', { ascending: false }).limit(300));
      reqs.push(client.from('makka_customers').select('*').order('total_spent', { ascending: false }).limit(500));
    }

    const results = await Promise.all(reqs);
    const [settingsRes, branchesRes, pricesRes, stockRes] = results;
    const ordersRes = owner ? results[4] : { data: null };
    const custRes = owner ? results[5] : { data: null };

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

    let customers = null;
    if (owner && Array.isArray(custRes.data)) {
      customers = {};
      custRes.data.forEach(r => {
        const c = rowToCustomer(r);
        customers[c.phone] = c;
      });
    }

    return {
      isOwner: owner,
      settings: settingsRes.data ? settingsRes.data.config : null,
      branches: Array.isArray(branchesRes.data) && branchesRes.data.length ? branchesRes.data.map(rowToBranch) : null,
      branchPrices: priceMap,
      branchStock: stockMap,
      orders: owner && Array.isArray(ordersRes.data) ? ordersRes.data.map(rowToOrder) : null,
      customers
    };
  }

  // ===== Guest INSERT-Only Order (return=minimal, status='new', NO SELECT!) =====
  async function insertGuestOrder(order) {
    if (!isConnected()) return { ok: false, error: 'Supabase غير متصل' };
    const row = orderToRow(order, true); // Strictly status: 'new'
    // Pure INSERT without .select() sends Prefer: return=minimal (required by anon RLS!)
    const { error } = await client.from('makka_orders').insert(row);
    if (error) {
      console.warn('Guest order insert error:', error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  }

  // ===== Owner-Only Cloud Mutations =====
  async function upsertSettings(cfg) {
    if (!isConnected() || !isOwnerAuthenticated()) return false;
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
    if (!isConnected() || !isOwnerAuthenticated() || !Array.isArray(branches)) return false;
    const rows = branches.map((b, i) => branchToRow(b, i));
    const { error } = await client.from('makka_branches').upsert(rows);
    return !error;
  }

  async function deleteBranch(branchId) {
    if (!isConnected() || !isOwnerAuthenticated()) return false;
    const { error } = await client.from('makka_branches').delete().eq('id', branchId);
    return !error;
  }

  async function upsertBranchPrice(branchId, itemId, prices) {
    if (!isConnected() || !isOwnerAuthenticated()) return false;
    const { error } = await client.from('makka_branch_prices').upsert({
      branch_id: branchId,
      item_id: itemId,
      prices,
      updated_at: new Date().toISOString()
    });
    return !error;
  }

  async function upsertBranchStock(branchId, itemId, available) {
    if (!isConnected() || !isOwnerAuthenticated()) return false;
    const { error } = await client.from('makka_branch_stock').upsert({
      branch_id: branchId,
      item_id: itemId,
      available: !!available,
      updated_at: new Date().toISOString()
    });
    return !error;
  }

  async function upsertOrderOwner(order) {
    if (!isConnected() || !isOwnerAuthenticated()) return false;
    const { error } = await client.from('makka_orders').upsert(orderToRow(order, false));
    return !error;
  }

  async function updateOrderStatus(orderId, nextStatus) {
    if (!isConnected() || !isOwnerAuthenticated()) return false;
    const { error } = await client.from('makka_orders')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', orderId);
    return !error;
  }

  async function deleteOrder(orderId) {
    if (!isConnected() || !isOwnerAuthenticated()) return false;
    const { error } = await client.from('makka_orders').delete().eq('id', orderId);
    return !error;
  }

  async function upsertCustomer(customer) {
    if (!isConnected() || !isOwnerAuthenticated() || !customer || !customer.phone) return false;
    const { error } = await client.from('makka_customers').upsert(customerToRow(customer));
    return !error;
  }

  async function fetchCustomerByPhone(phone) {
    if (!isConnected() || !isOwnerAuthenticated() || !phone) return null;
    const { data, error } = await client.from('makka_customers').select('*').eq('phone', phone).maybeSingle();
    if (error || !data) return null;
    return rowToCustomer(data);
  }

  async function fetchOrderById(orderId) {
    if (!isConnected() || !isOwnerAuthenticated() || !orderId) return null;
    const { data, error } = await client.from('makka_orders').select('*').eq('id', orderId).maybeSingle();
    if (error || !data) return null;
    return rowToOrder(data);
  }

  async function pushAllLocalToCloud(store) {
    if (!isConnected()) return { ok: false, message: 'غير متصل بـ Supabase' };
    if (!isOwnerAuthenticated()) return { ok: false, message: 'يجب تسجيل دخول المالك بحساب Google أولاً (' + OWNER_EMAIL + ')' };

    const cfg = store.getConfig();
    const sOk = await upsertSettings(cfg);
    const bOk = await syncBranches(cfg.branches || []);
    if (!sOk || !bOk) return { ok: false, message: 'تعذّر رفع الإعدادات أو الفروع — تحقق من صلاحية المالك' };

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
    if (orders.length) await client.from('makka_orders').upsert(orders.map(o => orderToRow(o, false)));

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
    return `// ===== إعدادات الربط السحابي — Supabase Cloud Config =====\n// يستخدم مفتاح anon العام فقط (بدون service_role).\nwindow.MAKKA_SUPABASE = ${JSON.stringify(c, null, 2)};\n`;
  }

  function rowToZone(r){if(!r)return null;const lat=(r.lat===null||r.lat===undefined)?null:Number(r.lat);const lng=(r.lng===null||r.lng===undefined)?null:Number(r.lng);const rad=(r.radius_km===null||r.radius_km===undefined)?null:Number(r.radius_km);return{id:r.id,branchId:r.branch_id,name:r.name||'',fee:Number(r.fee)||0,minOrder:Number(r.min_order)||0,min_order:Number(r.min_order)||0,freeFrom:Number(r.free_from)||0,free_from:Number(r.free_from)||0,active:r.active!==false,lat:lat,lng:lng,radiusKm:rad,radius_km:rad,sortOrder:Number(r.sort_order)||0,sort_order:Number(r.sort_order)||0};} async function fetchDeliveryZones(branchId,includeInactive){if(!client)return[];let q=client.from('makka_delivery_zones').select('*').eq('branch_id',branchId).order('sort_order',{ascending:true}).order('name',{ascending:true});if(!includeInactive)q=q.eq('active',true);const res=await q;if(res.error)throw res.error;return(res.data||[]).map(rowToZone);} async function upsertDeliveryZone(z){if(!isOwnerAuthenticated())throw new Error('Owner login required');const row={id:z.id||('zone-'+Date.now().toString(36)),branch_id:z.branchId,name:z.name,fee:Number(z.fee)||0,min_order:Number(z.minOrder)||0,free_from:Number(z.freeFrom)||0,active:z.active!==false,lat:(z.lat===null||z.lat===undefined||z.lat==='')?null:Number(z.lat),lng:(z.lng===null||z.lng===undefined||z.lng==='')?null:Number(z.lng),radius_km:(z.radiusKm===null||z.radiusKm===undefined||z.radiusKm==='')?null:Number(z.radiusKm),sort_order:Number(z.sortOrder)||0};const res=await client.from('makka_delivery_zones').upsert(row).select().single();if(res.error)throw res.error;return rowToZone(res.data);} async function deleteDeliveryZone(id){if(!isOwnerAuthenticated())throw new Error('Owner login required');const res=await client.from('makka_delivery_zones').delete().eq('id',id);if(res.error)throw res.error;return true;} function rowToAdminMember(r){if(!r)return null;return{email:r.email,name:r.name||'',role:r.role||'viewer',permissions:r.permissions||{},branch_ids:r.branch_ids||[],all_branches:!!r.all_branches,active:r.active!==false};} function getCurrentUserEmail(){try{return(currentSession&&currentSession.user&&currentSession.user.email)||'';}catch(e){return'';}} async function fetchMyAdminMember(email){if(!client||!email)return null;const res=await client.from('makka_admin_members').select('*').eq('email',String(email).toLowerCase().trim()).maybeSingle();if(res.error)throw res.error;return res.data?rowToAdminMember(res.data):null;} async function fetchAdminMembers(){if(!client)return[];const res=await client.from('makka_admin_members').select('*').order('email',{ascending:true});if(res.error)throw res.error;return(res.data||[]).map(rowToAdminMember);} async function upsertAdminMember(m){if(!isOwnerAuthenticated())throw new Error('Owner login required');const row={email:String(m.email).toLowerCase().trim(),name:m.name||'',role:m.role,permissions:m.permissions||{},branch_ids:m.branch_ids||[],all_branches:!!m.all_branches,active:m.active!==false};const res=await client.from('makka_admin_members').upsert(row).select().single();if(res.error)throw res.error;return rowToAdminMember(res.data);} async function deleteAdminMember(email){if(!isOwnerAuthenticated())throw new Error('Owner login required');const res=await client.from('makka_admin_members').delete().eq('email',String(email).toLowerCase().trim());if(res.error)throw res.error;return true;} async function insertAdminAudit(action,targetEmail,details){try{if(!client)return false;const actor=getCurrentUserEmail()||OWNER_EMAIL;const res=await client.from('makka_admin_audit').insert({actor_email:actor,action:action,target_email:targetEmail||'',details:details||{}});return!res.error;}catch(e){return false;}} global.MakkaSupabase = {
    OWNER_EMAIL,
    PUBLIC_BRANCH_COLS,
    getSavedCreds,
    saveCreds,
    getStatus: () => ({ status, error: lastError }),
    isConfigured,
    isConnected,
    getUser,
    getUserEmail,
    isOwnerAuthenticated,
    isWrongAuthenticatedUser,
    signInWithGoogle,
    signOut,
    init,
    onEvent,
    pullSnapshot,
    insertGuestOrder,fetchDeliveryZones,upsertDeliveryZone,deleteDeliveryZone,fetchMyAdminMember,fetchAdminMembers,upsertAdminMember,deleteAdminMember,insertAdminAudit,getCurrentUserEmail,
    upsertSettings,
    syncBranches,
    deleteBranch,
    upsertBranchPrice,
    upsertBranchStock,
    upsertOrder: upsertOrderOwner,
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
