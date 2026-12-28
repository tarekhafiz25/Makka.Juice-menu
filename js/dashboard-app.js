/**
 * Makka Juice Alexandria — Owner Command Center Controller
 * Provides live analytics, SVG charts, per-branch WhatsApp/pricing/stock management,
 * order lifecycle tracking, promo codes, CSV/JSON/JS export, and printable QR sheet.
 */
(function () {
  const Store = window.MakkaStore;
  const $ = (id) => document.getElementById(id);

  let config = Store.getConfig();
  let menuData = null;
  let activeTab = 'overview';
  let globalBranchId = 'all';
  let globalRange = 'all';
  let roleSession = Store.getRoleSession(); // { role: 'owner'|'branch', branchId }
  let kdsSoundEnabled = true;

  const TAB_TITLES = {
    overview: ['📊 نظرة عامة والتحليلات التنفيذية', 'متابعة فورية لمبيعات كل فرع، الطلبات، الأسعار، وأرقام الواتساب — الخط الساخن 17370'],
    kds:      ['🔔 شاشة الكاشير والمطبخ المباشرة (Live KDS)', 'استقبال الطلبات لحظياً مع تنبيه صوتي، تحديث مراحل التحضير، وطباعة الفواتير الحرارية 80mm'],
    branches: ['📍 إدارة الفروع والواتساب وقوائم الأسعار', 'تحكم كامل في كل فرع على حدة: رقم الواتساب، قائمة الأسعار، التوصيل، ورمز PIN الكاشير'],
    menu:     ['🧃 إدارة المنيو وأسعار الفروع', 'عدّل سعر أي صنف لأي فرع معين أو أوقف توفره لحظياً مع مزامنة فورية لمنيو العملاء'],
    orders:   ['🧾 سجل الطلبات والفواتير المباشر', 'متابعة الطلبات الواردة من المنيو الإلكتروني وطباعة الفواتير الحرارية وتصدير Excel'],
    loyalty:  ['🏆 نظام الولاء والعملاء والدفع الإلكتروني', 'إدارة الكاش باك، محفظة النقاط، تذكير العملاء الغائبين، وإعدادات إنستا باي وPaymob'],
    promos:   ['🎁 العروض وأكواد الخصم', 'إدارة أكواد الخصم والعروض الترويجية لكل الفروع أو لفرع محدد'],
    cloud:    ['☁️ الربط السحابي اللحظي — Supabase', 'ربط قاعدة بيانات Supabase PostgreSQL & Realtime للمزامنة الفورية بين المالك والفروع والعملاء'],
    publish:  ['🚀 التصدير والنشر وأكواد QR', 'تصدير ملفات الإعدادات والمنيو لـ GitHub Pages وطباعة أكواد QR لجميع الفروع']
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmtMoney(n) {
    return Math.round(Number(n) || 0).toLocaleString('ar-EG') + ' ج.م';
  }

  function getTierName(tierId) {
    if (!menuData || !menuData.priceTiers) return tierId;
    const t = menuData.priceTiers.find(x => x.id === tierId);
    return t ? t.short : tierId;
  }

  // ===== Global Filters =====
  function getFilteredOrders() {
    const all = Store.getOrders();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const effectiveBranch = roleSession.role === 'branch' && roleSession.branchId ? roleSession.branchId : globalBranchId;

    return all.filter(o => {
      if (effectiveBranch !== 'all' && o.branchId !== effectiveBranch) return false;
      const ts = new Date(o.at).getTime();
      if (globalRange === 'today' && ts < startOfToday.getTime()) return false;
      if (globalRange === '7d' && ts < now - 7 * 86400000) return false;
      if (globalRange === '30d' && ts < now - 30 * 86400000) return false;
      return true;
    });
  }

  function populateSelects() {
    const bOpts = `<option value="all">كل الفروع (${config.branches.length})</option>` +
      config.branches.map(b => `<option value="${esc(b.id)}">فرع ${esc(b.name)}</option>`).join('');
    $('globalBranchFilter').innerHTML = bOpts;
    $('globalBranchFilter').value = roleSession.role === 'branch' && roleSession.branchId ? roleSession.branchId : globalBranchId;
    $('globalBranchFilter').disabled = roleSession.role === 'branch';

    const prevEditB = $('menuEditBranchSelect').value;
    $('menuEditBranchSelect').innerHTML = config.branches.map(b =>
      `<option value="${esc(b.id)}">فرع ${esc(b.name)} (${esc(getTierName(b.priceTier))})</option>`
    ).join('');
    if (roleSession.role === 'branch' && roleSession.branchId) {
      $('menuEditBranchSelect').value = roleSession.branchId;
      $('menuEditBranchSelect').disabled = true;
    } else {
      $('menuEditBranchSelect').disabled = false;
      if (prevEditB && config.branches.some(b => b.id === prevEditB)) {
        $('menuEditBranchSelect').value = prevEditB;
      }
    }

    if ($('roleBranchSelect')) {
      $('roleBranchSelect').innerHTML = config.branches.map(b =>
        `<option value="${esc(b.id)}">فرع ${esc(b.name)} (${esc(b.zone || '')})</option>`
      ).join('');
    }

    $('prBranch').innerHTML = bOpts;

    if (menuData && menuData.priceTiers) {
      $('bePriceTier').innerHTML = menuData.priceTiers.map(t =>
        `<option value="${esc(t.id)}">${esc(t.name)}</option>`
      ).join('');
    }

    if (menuData) {
      const prevCat = $('menuEditCatSelect').value;
      $('menuEditCatSelect').innerHTML = `<option value="all">كل الأقسام (${menuData.categories.length})</option>` +
        menuData.categories.map(c => `<option value="${esc(c.id)}">${c.icon} ${esc(c.name)} (${c.items.length})</option>`).join('');
      if (prevCat) $('menuEditCatSelect').value = prevCat;

      $('niCategory').innerHTML = menuData.categories.map(c =>
        `<option value="${esc(c.id)}">${c.icon} ${esc(c.name)}</option>`
      ).join('');
    }

    const scopedOrders = getFilteredOrders();
    const activeKds = scopedOrders.filter(o => ['new', 'confirmed', 'preparing', 'out_for_delivery'].includes(o.status)).length;
    $('navBranchCount').textContent = config.branches.length;
    $('navOrderCount').textContent = scopedOrders.length;
    if ($('navKdsCount')) $('navKdsCount').textContent = activeKds;
    if ($('navCustomersCount')) $('navCustomersCount').textContent = Store.getCustomersList().length;
    if (menuData) {
      const totalItems = menuData.categories.reduce((s, c) => s + c.items.length, 0);
      $('navMenuCount').textContent = totalItems;
    }
  }

  // ===== TAB 1: OVERVIEW & ANALYTICS =====
  function renderOverview() {
    const orders = getFilteredOrders();
    const validOrders = orders.filter(o => o.status !== 'cancelled');
    const totalRev = validOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const avgOrder = validOrders.length ? Math.round(totalRev / validOrders.length) : 0;
    const activeOrders = orders.filter(o => o.status === 'new' || o.status === 'preparing').length;
    const openBranches = config.branches.filter(b => Store.getBranchStatus(b).open).length;
    const totalItems = menuData ? menuData.categories.reduce((s, c) => s + c.items.length, 0) : 0;

    $('kpiGrid').innerHTML = `
      <div class="kpi-card highlight">
        <div class="kpi-top"><span>إجمالي المبيعات</span><span>💰</span></div>
        <div class="kpi-val">${fmtMoney(totalRev)}</div>
        <div class="kpi-sub">${validOrders.length} طلب فعّال</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>إجمالي الطلبات</span><span>🧾</span></div>
        <div class="kpi-val">${orders.length}</div>
        <div class="kpi-sub">${activeOrders} قيد المتابعة الآن</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>متوسط قيمة الطلب</span><span>📊</span></div>
        <div class="kpi-val">${fmtMoney(avgOrder)}</div>
        <div class="kpi-sub">لكل فاتورة</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>الفروع المفتوحة الآن</span><span>📍</span></div>
        <div class="kpi-val">${openBranches} / ${config.branches.length}</div>
        <div class="kpi-sub">فروع نشطة</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span>أصناف المنيو</span><span>🧃</span></div>
        <div class="kpi-val">${totalItems}</div>
        <div class="kpi-sub">${menuData ? menuData.categories.length : 0} قسم متكامل</div>
      </div>
    `;

    // 1. Branch revenue horizontal bars
    const byBranch = {};
    config.branches.forEach(b => { byBranch[b.id] = { branch: b, rev: 0, count: 0 }; });
    validOrders.forEach(o => {
      if (!byBranch[o.branchId]) byBranch[o.branchId] = { branch: { id: o.branchId, name: o.branchName }, rev: 0, count: 0 };
      byBranch[o.branchId].rev += Number(o.total) || 0;
      byBranch[o.branchId].count++;
    });
    const branchStats = Object.values(byBranch).sort((a, b) => b.rev - a.rev);
    const maxBranchRev = Math.max(1, ...branchStats.map(x => x.rev));

    $('branchRevenueChart').innerHTML = branchStats.length
      ? branchStats.slice(0, 8).map(st => {
          const pct = Math.round((st.rev / maxBranchRev) * 100);
          return `
            <div class="bar-row">
              <div class="bar-row-meta">
                <span>فرع ${esc(st.branch.name)} <small style="color:var(--ink-500)">(${st.count} طلب)</small></span>
                <span style="color:var(--brand-green-800)">${fmtMoney(st.rev)}</span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
            </div>
          `;
        }).join('')
      : '<p style="color:var(--ink-500);font-size:13.5px">لا توجد مبيعات مسجلة بعد — اضغط "✨ تحميل بيانات تجريبية" للمعاينة الفورية.</p>';

    // 2. Delivery vs Pickup Donut SVG
    const delCount = validOrders.filter(o => o.mode === 'delivery').length;
    const pickCount = validOrders.length - delCount;
    const totalM = Math.max(1, validOrders.length);
    const delPct = Math.round((delCount / totalM) * 100);
    const pickPct = validOrders.length ? 100 - delPct : 0;
    const r = 64, circ = 2 * Math.PI * r;
    const delDash = (delPct / 100) * circ;

    $('modeDonutChart').innerHTML = `
      <svg width="164" height="164" viewBox="0 0 164 164">
        <circle cx="82" cy="82" r="${r}" fill="none" stroke="#F3EFE6" stroke-width="15"/>
        <circle cx="82" cy="82" r="${r}" fill="none" stroke="#F08222" stroke-width="15"
          stroke-dasharray="${circ}" stroke-dashoffset="0" transform="rotate(-90 82 82)"/>
        <circle cx="82" cy="82" r="${r}" fill="none" stroke="#28823E" stroke-width="15"
          stroke-dasharray="${delDash} ${circ}" stroke-dashoffset="0" transform="rotate(-90 82 82)"/>
        <text x="82" y="78" text-anchor="middle" font-size="22" font-weight="900" fill="#18231B">${validOrders.length}</text>
        <text x="82" y="98" text-anchor="middle" font-size="11.5" font-weight="700" fill="#637368">إجمالي الطلبات</text>
      </svg>
      <div class="donut-legend">
        <div class="legend-item">
          <span class="legend-swatch" style="background:#28823E"></span>
          <span>🚚 توصيل للعنوان: <b>${delCount}</b> (${delPct}%)</span>
        </div>
        <div class="legend-item">
          <span class="legend-swatch" style="background:#F08222"></span>
          <span>🏪 استلام من الفرع: <b>${pickCount}</b> (${pickPct}%)</span>
        </div>
      </div>
    `;

    // 3. 7-Day Revenue Trend SVG
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('ar-EG', { weekday: 'short' });
      days.push({ key, label, rev: 0 });
    }
    validOrders.forEach(o => {
      const k = new Date(o.at).toISOString().slice(0, 10);
      const slot = days.find(x => x.key === k);
      if (slot) slot.rev += Number(o.total) || 0;
    });
    const maxDay = Math.max(100, ...days.map(d => d.rev));
    const W = 460, H = 185, padB = 28, padT = 22;
    const barW = 36, gap = (W - 40) / days.length;
    const barsSvg = days.map((d, idx) => {
      const bh = Math.max(4, ((H - padB - padT) * d.rev) / maxDay);
      const x = 20 + idx * gap + (gap - barW) / 2;
      const y = H - padB - bh;
      return `
        <g>
          <rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="8" fill="${idx === 6 ? '#F08222' : '#28823E'}"/>
          <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" font-size="11" font-weight="800" fill="#18231B">${d.rev ? Math.round(d.rev) : ''}</text>
          <text x="${x + barW / 2}" y="${H - 8}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#637368">${d.label}</text>
        </g>
      `;
    }).join('');
    $('dailyTrendChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-height:210px">${barsSvg}</svg>`;

    // 4. Top selling products
    const itemMap = {};
    validOrders.forEach(o => {
      (o.items || []).forEach(it => {
        if (!itemMap[it.name]) itemMap[it.name] = { name: it.name, qty: 0, rev: 0 };
        itemMap[it.name].qty += Number(it.qty) || 1;
        itemMap[it.name].rev += (Number(it.price) || 0) * (Number(it.qty) || 1);
      });
    });
    const topItems = Object.values(itemMap).sort((a, b) => b.qty - a.qty).slice(0, 7);
    const maxQty = Math.max(1, ...topItems.map(x => x.qty));
    $('topItemsChart').innerHTML = topItems.length
      ? topItems.map(it => `
          <div class="bar-row">
            <div class="bar-row-meta">
              <span>${esc(it.name)}</span>
              <span><b>${it.qty}</b> طلب · ${fmtMoney(it.rev)}</span>
            </div>
            <div class="bar-track"><div class="bar-fill mango" style="width:${Math.round((it.qty / maxQty) * 100)}%"></div></div>
          </div>
        `).join('')
      : '<p style="color:var(--ink-500);font-size:13.5px">ستظهر الأصناف الأكثر مبيعاً هنا بمجرد تسجيل الطلبات.</p>';

    // 5. Overview Branch Summary Table
    $('overviewBranchTable').innerHTML = config.branches.map(b => {
      const st = Store.getBranchStatus(b);
      const bOrders = validOrders.filter(o => o.branchId === b.id);
      const bMoney = bOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
      const bAvg = bOrders.length ? Math.round(bMoney / bOrders.length) : 0;
      return `
        <tr>
          <td><strong>${esc(b.name)}</strong><br><small style="color:var(--ink-500)">${esc(b.zone || '')}</small></td>
          <td><span style="font-weight:800;color:var(--brand-green-800)">${esc(getTierName(b.priceTier))}</span></td>
          <td><span class="status-pill ${st.cls}">${st.open ? 'مفتوح' : 'مغلق'}</span></td>
          <td dir="ltr" style="text-align:right;font-weight:800;color:var(--wa-dark)">${esc(b.whatsapp)}</td>
          <td><b>${bOrders.length}</b></td>
          <td><b style="color:var(--brand-green-800)">${fmtMoney(bMoney)}</b></td>
          <td>${fmtMoney(bAvg)}</td>
          <td style="white-space:nowrap">
            <a class="btn btn-green btn-sm" href="index.html?branch=${esc(b.id)}" target="_blank">المنيو</a>
            <button type="button" class="btn btn-ghost btn-sm" data-quick-edit-branch="${esc(b.id)}">تعديل</button>
          </td>
        </tr>
      `;
    }).join('');

    $('overviewBranchTable').querySelectorAll('[data-quick-edit-branch]').forEach(btn => {
      btn.onclick = () => openBranchModal(btn.dataset.quickEditBranch);
    });
  }

  // ===== TAB 2: BRANCHES MANAGER =====
  function renderBranchesManager() {
    $('branchesManagerTable').innerHTML = config.branches.map(b => {
      const st = Store.getBranchStatus(b);
      return `
        <tr>
          <td><strong>${esc(b.name)}</strong><br><small style="color:var(--ink-500)">${esc(b.zone || '')}</small></td>
          <td style="max-width:210px">${esc(b.address || '')}</td>
          <td dir="ltr" style="text-align:right;font-weight:800;color:var(--wa-dark)">${esc(b.whatsapp)}</td>
          <td><b>${esc(getTierName(b.priceTier))}</b></td>
          <td>${typeof b.deliveryFee === 'number' ? b.deliveryFee + ' ج' : '—'}</td>
          <td>${b.is24h ? '24 ساعة' : `${b.open || '—'} - ${b.close || '—'}`}</td>
          <td><span class="status-pill ${st.cls}">${st.text}</span></td>
          <td style="white-space:nowrap">
            <button type="button" class="btn btn-green btn-sm" data-edit-b="${esc(b.id)}">✏️ تعديل</button>
            <a class="btn btn-ghost btn-sm" href="index.html?branch=${esc(b.id)}" target="_blank">↗</a>
            <button type="button" class="btn btn-danger btn-sm" data-del-b="${esc(b.id)}">🗑️</button>
          </td>
        </tr>
      `;
    }).join('');

    $('branchesManagerTable').querySelectorAll('[data-edit-b]').forEach(btn => {
      btn.onclick = () => openBranchModal(btn.dataset.editB);
    });
    $('branchesManagerTable').querySelectorAll('[data-del-b]').forEach(btn => {
      btn.onclick = () => {
        if (config.branches.length <= 1) {
          Store.toast('لا يمكن حذف آخر فرع في النظام', 'error');
          return;
        }
        const b = config.branches.find(x => x.id === btn.dataset.delB);
        if (!b || !confirm(`هل تريد حذف فرع "${b.name}"؟`)) return;
        config.branches = config.branches.filter(x => x.id !== b.id);
        config.deletedBranchIds = Array.from(new Set([...(config.deletedBranchIds || []), b.id]));
        Store.saveConfig(config);
        Store.deleteBranchCloud(b.id);
        refreshAll();
        Store.toast(`تم حذف فرع ${b.name}`, 'success');
      };
    });
  }

  function openBranchModal(branchId) {
    const b = branchId ? config.branches.find(x => x.id === branchId) : null;
    $('beModalTitle').textContent = b ? `✏️ تعديل فرع ${b.name}` : '➕ إضافة فرع جديد';
    $('beId').value = b ? b.id : '';
    $('beName').value = b ? b.name : '';
    $('beZone').value = b ? (b.zone || '') : 'الإسكندرية';
    $('beAddress').value = b ? (b.address || '') : '';
    $('beWhatsapp').value = b ? (b.whatsapp || '') : '01000783581';
    $('bePriceTier').value = b ? (b.priceTier || 'alexandria') : 'alexandria';
    $('beDeliveryFee').value = b && typeof b.deliveryFee === 'number' ? b.deliveryFee : 20;
    $('beMinOrder').value = b && typeof b.minOrder === 'number' ? b.minOrder : 50;
    $('beOpen').value = b && b.open ? b.open : '09:00';
    $('beClose').value = b && b.close ? b.close : '02:00';
    if ($('bePin')) $('bePin').value = b && b.branchPin ? b.branchPin : '1234';
    if ($('beInstapay')) $('beInstapay').value = b && b.instapayHandle ? b.instapayHandle : '';
    if ($('beWallet')) $('beWallet').value = b && b.walletNumber ? b.walletNumber : '';
    $('beIs24h').checked = b ? !!b.is24h : false;
    $('beActive').checked = b ? b.active !== false : true;
    $('beLat').value = b && typeof b.lat === 'number' ? b.lat : '';
    $('beLng').value = b && typeof b.lng === 'number' ? b.lng : '';
    const firstOffer = b && b.offers && b.offers[0]
      ? (typeof b.offers[0] === 'string' ? b.offers[0] : (b.offers[0].title || ''))
      : '';
    $('beOffer').value = firstOffer;
    openModal('branchEditModal');
  }

  function saveBranchFromModal() {
    const name = ($('beName').value || '').trim();
    const whatsapp = ($('beWhatsapp').value || '').trim();
    if (!name || !whatsapp) {
      Store.toast('يرجى إدخال اسم الفرع ورقم الواتساب', 'warning');
      return;
    }
    const existingId = $('beId').value;
    const latVal = parseFloat($('beLat').value);
    const lngVal = parseFloat($('beLng').value);
    const offerText = ($('beOffer').value || '').trim();

    const obj = {
      id: existingId || ('branch-' + Date.now().toString(36)),
      name,
      zone: ($('beZone').value || '').trim(),
      address: ($('beAddress').value || '').trim(),
      whatsapp,
      phone: config.hotline || '17370',
      priceTier: $('bePriceTier').value || 'alexandria',
      lat: Number.isFinite(latVal) ? latVal : null,
      lng: Number.isFinite(lngVal) ? lngVal : null,
      deliveryFee: Number($('beDeliveryFee').value) || 0,
      minOrder: Number($('beMinOrder').value) || 0,
      open: $('beOpen').value || '09:00',
      close: $('beClose').value || '02:00',
      branchPin: ($('bePin') && $('bePin').value.trim()) || '1234',
      instapayHandle: ($('beInstapay') && $('beInstapay').value.trim()) || '',
      walletNumber: ($('beWallet') && $('beWallet').value.trim()) || '',
      is24h: $('beIs24h').checked,
      active: $('beActive').checked,
      offers: offerText ? [{ title: offerText, text: '' }] : []
    };

    const idx = config.branches.findIndex(x => x.id === obj.id);
    if (idx >= 0) config.branches[idx] = obj;
    else config.branches.push(obj);

    Store.saveConfig(config);
    closeModal('branchEditModal');
    refreshAll();
    Store.toast(`تم حفظ إعدادات فرع ${name} وتحديث المنيو فوراً!`, 'success');
  }

  // ===== TAB 3: MENU & PER-BRANCH PRICE MANAGER =====
  function renderMenuManager() {
    if (!menuData) return;
    const branchId = $('menuEditBranchSelect').value || (config.branches[0] && config.branches[0].id);
    const branch = config.branches.find(b => b.id === branchId) || config.branches[0];
    const catFilter = $('menuEditCatSelect').value || 'all';
    const q = ($('menuEditSearch').value || '').trim().toLowerCase();
    const overrides = Store.getBranchPriceOverrides()[branch.id] || {};

    const rows = [];
    let count = 0;
    menuData.categories.forEach(cat => {
      if (catFilter !== 'all' && cat.id !== catFilter) return;
      cat.items.forEach(it => {
        if (q && !it.name.toLowerCase().includes(q) && !cat.name.toLowerCase().includes(q)) return;
        count++;
        if (rows.length >= 120) return; // keep DOM super snappy; search narrows instantaneously
        const effPrices = Store.getEffectiveItemPrices(it, branch);
        const itemOv = overrides[it.id] || {};
        const avail = Store.isItemAvailable(branch.id, it.id);

        const priceInputs = Object.entries(effPrices).map(([sz, pr]) => {
          const isMod = Object.prototype.hasOwnProperty.call(itemOv, sz);
          return `
            <label class="price-cell-box ${isMod ? 'modified' : ''}">
              <span>${esc(sz)}</span>
              <input type="number" step="0.5" min="0" value="${pr}"
                data-price-item="${esc(it.id)}" data-price-size="${esc(sz)}">
            </label>
          `;
        }).join('');

        rows.push(`
          <tr>
            <td><img class="thumb-sm" src="${esc(it.image || cat.image)}" data-fb="${esc(it.fallbackImage || cat.image)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=this.dataset.fb" alt="" loading="lazy"></td>
            <td><strong>${esc(it.name)}</strong><br><small style="color:var(--ink-500)">${cat.icon} ${esc(cat.name)}</small></td>
            <td><div class="price-edit-group">${priceInputs}</div></td>
            <td>
              <button type="button" class="btn btn-sm ${it.featured ? 'btn-mango' : 'btn-ghost'}" data-toggle-feat="${esc(it.id)}" data-feat="${it.featured ? '1' : '0'}">
                ${it.featured ? '⭐ مميز' : '☆ عادي'}
              </button>
            </td>
            <td>
              <button type="button" class="btn btn-sm ${avail ? 'btn-green' : 'btn-danger'}" data-toggle-stock="${esc(it.id)}" data-avail="${avail ? '1' : '0'}">
                ${avail ? '✅ متوفر' : '⛔ نفذ'}
              </button>
            </td>
          </tr>
        `);
      });
    });

    const ovCount = Object.keys(overrides).length;
    $('menuEditStatusBar').textContent =
      `فرع ${branch.name} (${getTierName(branch.priceTier)}) · عرض ${Math.min(count, 120)} من أصل ${count} صنف${ovCount ? ` · يوجد ${ovCount} صنف بأسعار مخصصة لهذا الفرع` : ''}`;

    $('menuManagerTable').innerHTML = rows.join('') || '<tr><td colspan="5" style="text-align:center;padding:24px">لا توجد أصناف مطابقة</td></tr>';

    // Bind instant price edits
    $('menuManagerTable').querySelectorAll('[data-price-item]').forEach(inp => {
      inp.onchange = () => {
        const itemId = inp.dataset.priceItem;
        const sizeLbl = inp.dataset.priceSize;
        const val = parseFloat(inp.value);
        if (!Number.isFinite(val) || val < 0) return;
        const curOv = Object.assign({}, (Store.getBranchPriceOverrides()[branch.id] || {})[itemId] || {});
        curOv[sizeLbl] = val;
        Store.setItemBranchPrices(branch.id, itemId, curOv);
        inp.closest('.price-cell-box').classList.add('modified');
        Store.toast(`تم تحديث سعر "${sizeLbl}" في فرع ${branch.name} إلى ${val} ج.م`, 'success');
      };
    });

    $('menuManagerTable').querySelectorAll('[data-toggle-feat]').forEach(btn => {
      btn.onclick = async () => {
        const next = btn.dataset.feat !== '1';
        Store.toggleFeatured(btn.dataset.toggleFeat, next);
        menuData = await Store.loadMenuData();
        renderMenuManager();
      };
    });

    $('menuManagerTable').querySelectorAll('[data-toggle-stock]').forEach(btn => {
      btn.onclick = () => {
        const next = btn.dataset.avail !== '1';
        Store.setItemAvailability(branch.id, btn.dataset.toggleStock, next);
        renderMenuManager();
        Store.toast(next ? 'تم تفعيل توفر الصنف' : 'تم إيقاف الصنف في هذا الفرع', 'success');
      };
    });
  }

  async function saveNewItem() {
    const name = ($('niName').value || '').trim();
    const catId = $('niCategory').value;
    const shob = parseFloat($('niShob').value);
    if (!name || !Number.isFinite(shob) || shob <= 0) {
      Store.toast('يرجى إدخال اسم الصنف وسعر الشوب على الأقل', 'warning');
      return;
    }
    const basePrices = {};
    const rabl = parseFloat($('niRabl').value);
    const shabah = parseFloat($('niShabah').value);
    const bottle = parseFloat($('niBottle').value);
    if (Number.isFinite(rabl) && rabl > 0) basePrices['ربل'] = rabl;
    basePrices['شوب'] = shob;
    if (Number.isFinite(shabah) && shabah > 0) basePrices['شبح'] = shabah;
    if (Number.isFinite(bottle) && bottle > 0) basePrices['زجاجة'] = bottle;

    const roundP = (v) => v >= 30 ? Math.round(v / 5) * 5 : Math.round(v);
    const prices = {};
    [['alexandria', 1], ['tier15', 1.15], ['tier20', 1.2], ['apps', 1.3], ['tier40', 1.4], ['sahel', 1.5]].forEach(([t, m]) => {
      prices[t] = {};
      Object.entries(basePrices).forEach(([sz, p]) => { prices[t][sz] = roundP(p * m); });
    });

    const cat = menuData.categories.find(c => c.id === catId);
    Store.addOrUpdateCustomItem({
      id: 'custom-' + Date.now().toString(36),
      categoryId: catId,
      name,
      image: cat ? cat.image : 'assets/images/cat-fresh.webp',
      featured: $('niFeatured').checked,
      prices
    });
    menuData = await Store.loadMenuData();
    closeModal('newItemModal');
    $('niName').value = '';
    $('niRabl').value = '';
    $('niShob').value = '';
    $('niShabah').value = '';
    $('niBottle').value = '';
    refreshAll();
    Store.toast(`تمت إضافة "${name}" إلى المنيو بنجاح!`, 'success');
  }

  function applyBulkPercentage() {
    const branchId = $('menuEditBranchSelect').value;
    const branch = config.branches.find(b => b.id === branchId);
    const catId = $('menuEditCatSelect').value;
    const pctStr = prompt(`أدخل نسبة التعديل لأسعار فرع "${branch.name}" (مثال: 10 لزيادة 10% أو -5 لتخفيض 5%):`, '10');
    if (pctStr === null) return;
    const pct = parseFloat(pctStr);
    if (!Number.isFinite(pct) || pct === 0) return;
    const mult = 1 + pct / 100;
    let updated = 0;

    menuData.categories.forEach(cat => {
      if (catId !== 'all' && cat.id !== catId) return;
      cat.items.forEach(it => {
        const eff = Store.getEffectiveItemPrices(it, branch);
        const next = {};
        Object.entries(eff).forEach(([sz, pr]) => {
          next[sz] = Math.max(1, Math.round(pr * mult));
        });
        Store.setItemBranchPrices(branch.id, it.id, next);
        updated++;
      });
    });
    renderMenuManager();
    Store.toast(`تم تعديل أسعار ${updated} صنف بنسبة ${pct > 0 ? '+' : ''}${pct}% لفرع ${branch.name}`, 'success');
  }

  // ===== TAB 4: LIVE ORDERS LOG =====
  function renderOrdersTable() {
    const q = ($('orderSearchInput').value || '').trim().toLowerCase();
    const stFilter = $('orderStatusFilter').value;
    const modeFilter = $('orderModeFilter').value;
    const list = getFilteredOrders().filter(o => {
      if (stFilter !== 'all' && o.status !== stFilter) return false;
      if (modeFilter !== 'all' && o.mode !== modeFilter) return false;
      if (q) {
        const hay = `${o.id} ${o.customerName} ${o.customerPhone} ${o.branchName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const payLabel = { cash: '💵 كاش', instapay: '⚡ إنستا باي', wallet: '📱 محفظة', card: '💳 كارت' };
    $('ordersTableBody').innerHTML = list.length
      ? list.map(o => {
          const itemsSummary = (o.items || []).map(it => `${it.name} ×${it.qty}`).join('، ');
          return `
            <tr>
              <td><strong dir="ltr">${esc(o.id)}</strong>${o.isDemo ? '<br><small style="color:var(--mango-600)">تجريبي</small>' : ''}</td>
              <td style="white-space:nowrap;font-size:12px">${new Date(o.at).toLocaleString('ar-EG')}</td>
              <td><b>${esc(o.branchName)}</b></td>
              <td>${esc(o.customerName)}<br><small dir="ltr" style="color:var(--ink-500)">${esc(o.customerPhone || '')}</small></td>
              <td>${o.mode === 'delivery' ? '🚚 توصيل' : '🏪 استلام'}<br><small style="color:var(--brand-green-800);font-weight:800">${payLabel[o.paymentMethod] || '💵 كاش'}</small></td>
              <td style="max-width:220px;font-size:12.5px">${esc(itemsSummary)}</td>
              <td><b style="color:var(--brand-green-800)">${fmtMoney(o.total)}</b></td>
              <td>
                <select class="status-select ${esc(o.status)}" data-order-status="${esc(o.id)}">
                  <option value="new" ${o.status === 'new' ? 'selected' : ''}>جديد</option>
                  <option value="preparing" ${o.status === 'preparing' ? 'selected' : ''}>قيد التحضير</option>
                  <option value="out_for_delivery" ${o.status === 'out_for_delivery' ? 'selected' : ''}>خرج للتوصيل</option>
                  <option value="completed" ${o.status === 'completed' ? 'selected' : ''}>مكتمل</option>
                  <option value="cancelled" ${o.status === 'cancelled' ? 'selected' : ''}>ملغي</option>
                </select>
              </td>
              <td style="white-space:nowrap">
                <button type="button" class="btn btn-ghost btn-sm" data-print-order="${esc(o.id)}" title="طباعة فاتورة حرارية 80mm">🖨️</button>
                <button type="button" class="btn btn-ghost btn-sm" data-view-order="${esc(o.id)}">👁️</button>
                <button type="button" class="btn btn-danger btn-sm" data-del-order="${esc(o.id)}">🗑️</button>
              </td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="9" style="text-align:center;padding:30px;color:var(--ink-500)">لا توجد طلبات مسجلة حالياً. يمكنك تجربة إرسال طلب من المنيو أو الضغط على "✨ تحميل بيانات تجريبية".</td></tr>';

    $('ordersTableBody').querySelectorAll('[data-order-status]').forEach(sel => {
      sel.onchange = () => {
        Store.updateOrderStatus(sel.dataset.orderStatus, sel.value);
        sel.className = 'status-select ' + sel.value;
        renderOverview();
        renderKdsBoard();
        populateSelects();
        Store.toast('تم تحديث حالة الطلب', 'success');
      };
    });
    $('ordersTableBody').querySelectorAll('[data-print-order]').forEach(btn => {
      btn.onclick = () => {
        const ord = Store.getOrders().find(x => x.id === btn.dataset.printOrder);
        if (ord) Store.printThermalReceipt(ord);
      };
    });
    $('ordersTableBody').querySelectorAll('[data-view-order]').forEach(btn => {
      btn.onclick = () => openOrderDetail(btn.dataset.viewOrder);
    });
    $('ordersTableBody').querySelectorAll('[data-del-order]').forEach(btn => {
      btn.onclick = () => {
        if (!confirm('حذف هذا الطلب من السجل؟')) return;
        Store.deleteOrder(btn.dataset.delOrder);
        refreshAll();
      };
    });
  }

  function openOrderDetail(orderId) {
    const o = Store.getOrders().find(x => x.id === orderId);
    if (!o) return;
    const payLabel = { cash: '💵 كاش عند الاستلام', instapay: '⚡ إنستا باي', wallet: '📱 محفظة إلكترونية', card: '💳 بطاقة بنكية' };
    $('odTitle').textContent = `🧾 فاتورة الطلب ${o.id}`;
    $('odBody').innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13.5px;background:var(--bg-canvas);padding:12px;border-radius:12px">
        <div><b>الفرع:</b> ${esc(o.branchName)}</div>
        <div><b>الوقت:</b> ${new Date(o.at).toLocaleString('ar-EG')}</div>
        <div><b>العميل:</b> ${esc(o.customerName)}</div>
        <div><b>الموبايل:</b> <span dir="ltr">${esc(o.customerPhone || '—')}</span></div>
        <div><b>طريقة الدفع:</b> ${payLabel[o.paymentMethod] || '💵 كاش'}</div>
        <div><b>مرجع الدفع:</b> <span dir="ltr">${esc(o.paymentRef || '—')}</span></div>
        <div style="grid-column:1/-1"><b>الاستلام:</b> ${o.mode === 'delivery' ? '🚚 توصيل — ' + esc(o.customerAddress || '') : '🏪 استلام من الفرع'}</div>
      </div>
      <table class="data-table">
        <thead><tr><th>الصنف</th><th>الحجم</th><th>الكمية</th><th>السعر</th></tr></thead>
        <tbody>
          ${(o.items || []).map(it => `
            <tr>
              <td><b>${esc(it.name)}</b>${(it.addons || []).length ? `<br><small style="color:var(--mango-600)">+ ${it.addons.map(a => esc(a.name)).join('، ')}</small>` : ''}</td>
              <td>${esc(it.size || '—')}</td>
              <td>×${it.qty}</td>
              <td><b>${fmtMoney((it.price + (it.addons || []).reduce((s, a) => s + a.price, 0)) * it.qty)}</b></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <div style="background:var(--brand-green-50);padding:12px;border-radius:12px;font-size:14px;display:flex;flex-direction:column;gap:5px">
        <div style="display:flex;justify-content:space-between"><span>المجموع الفرعي</span><b>${fmtMoney(o.subtotal)}</b></div>
        <div style="display:flex;justify-content:space-between"><span>رسوم التوصيل</span><b>${fmtMoney(o.deliveryFee)}</b></div>
        ${o.discount ? `<div style="display:flex;justify-content:space-between;color:var(--mango-600)"><span>الخصم (${esc(o.promoCode)})</span><b>− ${fmtMoney(o.discount)}</b></div>` : ''}
        ${o.loyaltyRedeemed ? `<div style="display:flex;justify-content:space-between;color:var(--brand-green-700)"><span>🏆 كاش باك نقاط الولاء</span><b>− ${fmtMoney(o.loyaltyRedeemed)}</b></div>` : ''}
        <div style="display:flex;justify-content:space-between;font-size:17px;font-weight:900;color:var(--brand-green-900);border-top:1px dashed var(--brand-green-500);padding-top:6px">
          <span>الإجمالي</span><span>${fmtMoney(o.total)}</span>
        </div>
      </div>
    `;
    const waHref = o.customerPhone
      ? Store.buildWaUrl(o.customerPhone, `مرحباً ${o.customerName}، بخصوص طلبك رقم ${o.id} من عصير مكة (فرع ${o.branchName}) 🧃`)
      : '';
    $('odFooter').innerHTML = `
      <button type="button" class="btn btn-mango" id="odPrintThermalBtn">🖨️ طباعة حرارية 80mm</button>
      ${waHref ? `<a class="btn btn-green" href="${esc(waHref)}" target="_blank" rel="noopener">💬 واتساب العميل</a>` : ''}
      <button type="button" class="btn btn-ghost" data-close-modal="orderDetailModal">إغلاق</button>
    `;
    $('odPrintThermalBtn').onclick = () => Store.printThermalReceipt(o);
    $('odFooter').querySelector('[data-close-modal]').onclick = () => closeModal('orderDetailModal');
    openModal('orderDetailModal');
  }

  // ===== TAB 5: PROMOS =====
  function renderPromosTable() {
    const promos = config.promos || [];
    $('promosTableBody').innerHTML = promos.length
      ? promos.map(p => {
          const bName = !p.branchId || p.branchId === 'all'
            ? 'جميع الفروع'
            : ('فرع ' + ((config.branches.find(b => b.id === p.branchId) || {}).name || p.branchId));
          return `
            <tr>
              <td><strong dir="ltr" style="background:var(--mango-100);color:var(--mango-600);padding:3px 10px;border-radius:8px">${esc(p.code)}</strong></td>
              <td><b>${esc(p.title)}</b><br><small style="color:var(--ink-500)">${esc(p.description || '')}</small></td>
              <td><b>${p.type === 'percent' ? p.value + '%' : fmtMoney(p.value)}</b></td>
              <td>${fmtMoney(p.minOrder || 0)}</td>
              <td>${esc(bName)}</td>
              <td>
                <button type="button" class="btn btn-sm ${p.active ? 'btn-green' : 'btn-ghost'}" data-toggle-promo="${esc(p.id)}">
                  ${p.active ? '✅ مفعل' : '⏸️ متوقف'}
                </button>
              </td>
              <td><button type="button" class="btn btn-danger btn-sm" data-del-promo="${esc(p.id)}">🗑️</button></td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="7" style="text-align:center;padding:24px">لا توجد أكواد خصم حالياً</td></tr>';

    $('promosTableBody').querySelectorAll('[data-toggle-promo]').forEach(btn => {
      btn.onclick = () => {
        const p = (config.promos || []).find(x => x.id === btn.dataset.togglePromo);
        if (p) {
          p.active = !p.active;
          Store.saveConfig(config);
          renderPromosTable();
        }
      };
    });
    $('promosTableBody').querySelectorAll('[data-del-promo]').forEach(btn => {
      btn.onclick = () => {
        config.promos = (config.promos || []).filter(x => x.id !== btn.dataset.delPromo);
        Store.saveConfig(config);
        renderPromosTable();
        Store.toast('تم حذف العرض', 'success');
      };
    });
  }

  function savePromoFromModal() {
    const code = ($('prCode').value || '').trim().toUpperCase();
    const title = ($('prTitle').value || '').trim();
    const value = Number($('prValue').value);
    if (!code || !title || !value) {
      Store.toast('أدخل كود الخصم والعنوان والقيمة', 'warning');
      return;
    }
    if (!config.promos) config.promos = [];
    config.promos.unshift({
      id: 'promo-' + Date.now().toString(36),
      code,
      title,
      description: ($('prDesc').value || '').trim(),
      type: $('prType').value,
      value,
      minOrder: Number($('prMin').value) || 0,
      branchId: $('prBranch').value || 'all',
      active: true
    });
    Store.saveConfig(config);
    closeModal('promoModal');
    $('prCode').value = '';
    $('prTitle').value = '';
    $('prDesc').value = '';
    renderPromosTable();
    Store.toast(`تم تفعيل كود الخصم ${code}`, 'success');
  }

  // ===== TAB 6: QR PRINT SHEET =====
  function renderQrSheet() {
    $('qrSheetGrid').innerHTML = config.branches.map(b => {
      const url = Store.getBranchDirectUrl(b.id);
      return `
        <div class="qr-sheet-card">
          <img class="qr-logo" src="assets/logo.webp" alt="عصير مكة">
          <strong style="font-size:15.5px;color:var(--brand-green-900)">عصير مكة — فرع ${esc(b.name)}</strong>
          <span style="font-size:11.5px;color:var(--ink-500)">امسح الكود لتصفح المنيو والطلب واتساب</span>
          <img class="qr-img" src="${esc(Store.getQrUrl(url, 260))}" alt="QR ${esc(b.name)}" loading="lazy">
          <span style="font-size:12px;font-weight:800;color:var(--wa-dark)" dir="ltr">💬 ${esc(b.whatsapp)}</span>
          <span style="font-size:11px;color:var(--ink-500)">الخط الساخن: 17370</span>
        </div>
      `;
    }).join('');
  }

  // ===== TAB KDS: LIVE CASHIER & KITCHEN ORDER SCREEN =====
  function renderKdsBoard() {
    const board = $('kdsBoard');
    if (!board) return;
    const orders = getFilteredOrders();
    const cols = [
      { key: 'new', title: '🆕 طلبات جديدة', next: 'preparing', nextLabel: '🍹 بدء التحضير' },
      { key: 'preparing', title: '🍹 قيد التحضير', next: 'out_for_delivery', nextLabel: '🛵 خرج للتوصيل' },
      { key: 'out_for_delivery', title: '🛵 في الطريق', next: 'completed', nextLabel: '✅ تم التسليم' },
      { key: 'completed', title: '✅ مكتملة اليوم', next: null, nextLabel: '' }
    ];
    const payLabel = { cash: '💵 كاش', instapay: '⚡ إنستا باي', wallet: '📱 محفظة', card: '💳 كارت' };

    board.innerHTML = cols.map(col => {
      const list = orders.filter(o => (col.key === 'new' ? (o.status === 'new' || o.status === 'confirmed') : o.status === col.key)).slice(0, 15);
      const cards = list.length ? list.map(o => {
        const itemsHtml = (o.items || []).map(it =>
          `<div>• <b>${esc(it.name)}</b> ${it.size ? `(${esc(it.size)})` : ''} <b>×${it.qty}</b>${it.notes ? ` — <i>${esc(it.notes)}</i>` : ''}</div>`
        ).join('');
        return `
          <div class="kds-card">
            <div class="kds-card-top">
              <strong dir="ltr">${esc(o.id)}</strong>
              <span style="font-size:11.5px;color:var(--ink-500)">${new Date(o.at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div style="font-size:12px;font-weight:800;color:var(--brand-green-800)">
              📍 ${esc(o.branchName)} · ${o.mode === 'delivery' ? '🚚 توصيل' : '🏪 استلام'} · ${payLabel[o.paymentMethod] || '💵 كاش'}
            </div>
            <div style="font-size:12px;color:var(--ink-700)">👤 ${esc(o.customerName)} ${o.customerPhone ? `<span dir="ltr">(${esc(o.customerPhone)})</span>` : ''}</div>
            <div class="kds-items">${itemsHtml}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-weight:900;font-size:13.5px;color:var(--brand-green-900)">
              <span>الإجمالي</span><span>${fmtMoney(o.total)}</span>
            </div>
            <div class="kds-actions">
              ${col.next ? `<button type="button" class="btn btn-green btn-sm" style="flex:1" data-kds-next="${esc(o.id)}" data-status="${col.next}">${col.nextLabel}</button>` : ''}
              <button type="button" class="btn btn-ghost btn-sm" data-kds-print="${esc(o.id)}" title="طباعة حرارية 80mm">🖨️ 80mm</button>
            </div>
          </div>
        `;
      }).join('') : `<div style="text-align:center;color:var(--ink-400);font-size:12.5px;padding:24px 8px">لا توجد طلبات في هذه المرحلة</div>`;

      return `
        <div class="kds-col ${col.key}">
          <div class="kds-col-head">
            <span>${col.title}</span>
            <span class="badge" style="background:var(--ink-900);color:#fff;padding:2px 8px;border-radius:999px;font-size:11.5px">${list.length}</span>
          </div>
          ${cards}
        </div>
      `;
    }).join('');

    board.querySelectorAll('[data-kds-next]').forEach(btn => {
      btn.onclick = () => {
        const oid = btn.dataset.kdsNext;
        const nextSt = btn.dataset.status;
        Store.updateOrderStatus(oid, nextSt);
        // Credit customer loyalty points into Supabase makka_customers strictly via authenticated Owner!
        if (nextSt === 'completed') {
          const ord = Store.getOrders().find(x => x.id === oid);
          if (ord && ord.customerPhone && !ord.loyaltyCredited) {
            Store.applyOrderLoyalty(ord.customerPhone, ord.customerName, ord.branchId, ord.subtotal, ord.loyaltyRedeemed || 0, true);
            ord.loyaltyCredited = true;
          }
        }
        refreshAll();
        Store.toast('تم نقل الطلب للمرحلة التالية وتحديث Supabase لحظياً!', 'success');
      };
    });
    board.querySelectorAll('[data-kds-print]').forEach(btn => {
      btn.onclick = () => {
        const ord = Store.getOrders().find(x => x.id === btn.dataset.kdsPrint);
        if (ord) Store.printThermalReceipt(ord);
      };
    });
  }

  // ===== TAB LOYALTY & PAYMENTS CRM =====
  function renderLoyaltyCrm() {
    if (!$('crmTableBody')) return;
    const lCfg = config.loyalty || {};
    const pCfg = config.payments || {};
    if ($('cfgLoyaltyEnabled')) $('cfgLoyaltyEnabled').checked = lCfg.enabled !== false;
    if ($('cfgLoyaltyPct')) $('cfgLoyaltyPct').value = lCfg.cashbackPercent || 5;
    if ($('cfgLoyaltyMin')) $('cfgLoyaltyMin').value = lCfg.minRedeemEgp || 5;
    if ($('cfgInstapay')) $('cfgInstapay').value = pCfg.instapayHandle || '';
    if ($('cfgWallet')) $('cfgWallet').value = pCfg.walletNumber || '';
    if ($('cfgPaymobUrl')) $('cfgPaymobUrl').value = pCfg.paymobUrl || '';

    // Inactive customers (14+ days)
    const inactive = Store.getInactiveCustomers(14);
    const inBox = $('inactiveCustomersList');
    if (inBox) {
      inBox.innerHTML = inactive.length ? inactive.map(c => {
        const days = Math.floor((Date.now() - new Date(c.lastOrderAt).getTime()) / 86400000);
        const egp = Store.pointsToEgp(c.points);
        const msg = `أهلاً ${c.name} 🌿 وحشتنا في عصير مكة!\nعندك رصيد ${c.points} نقطة (${egp} ج.م كاش باك) في محفظتك + خصم إضافي 10% بكود MAKKA10 على طلبك القادم 🥭✨\nاطلب الآن: ${window.location.origin + window.location.pathname.replace(/[^/]*$/, '')}`;
        return `
          <div class="inactive-row">
            <div>
              <strong>${esc(c.name)}</strong> (<span dir="ltr">${esc(c.phone)}</span>)
              — غائب منذ <b>${days} يوم</b> · رصيده: <b>${c.points} نقطة (${egp} ج.م)</b>
            </div>
            <a class="btn btn-green btn-sm" href="${esc(Store.buildWaUrl(c.phone, msg))}" target="_blank" rel="noopener">💬 أرسل تذكير عودة واتساب</a>
          </div>
        `;
      }).join('') : '<div style="font-size:13px;color:var(--ink-500)">ممتاز! لا يوجد عملاء غائبون أكثر من 14 يوماً حالياً (اضغط "✨ تحميل بيانات تجريبية" لتجربة التذكير).</div>';
    }

    // CRM Table
    const q = ($('crmSearchInput') && $('crmSearchInput').value || '').trim().toLowerCase();
    const list = Store.getCustomersList().filter(c => {
      if (!q) return true;
      return (c.name || '').toLowerCase().includes(q) || (c.phone || '').includes(q);
    });

    $('crmTableBody').innerHTML = list.length ? list.map(c => {
      const tier = Store.getLoyaltyTier(c.totalSpent);
      const egp = Store.pointsToEgp(c.points);
      const waMsg = `أهلاً ${c.name} 🧃 رصيدك الحالي في محفظة ولاء عصير مكة هو ${c.points} نقطة (${egp} ج.م كاش باك)!`;
      return `
        <tr>
          <td><b>${esc(c.name)}</b></td>
          <td dir="ltr">${esc(c.phone)}</td>
          <td><span style="background:${tier.bg};color:${tier.color};padding:3px 10px;border-radius:999px;font-size:12px;font-weight:900">${tier.name}</span></td>
          <td><b>${c.points}</b></td>
          <td><b style="color:var(--brand-green-800)">${fmtMoney(egp)}</b></td>
          <td>${c.totalOrders}</td>
          <td>${fmtMoney(c.totalSpent)}</td>
          <td style="font-size:12px">${new Date(c.lastOrderAt).toLocaleDateString('ar-EG')}</td>
          <td style="white-space:nowrap">
            <button type="button" class="btn btn-mango btn-sm" data-gift-pts="${esc(c.phone)}">+50 🎁</button>
            <a class="btn btn-green btn-sm" href="${esc(Store.buildWaUrl(c.phone, waMsg))}" target="_blank" rel="noopener">💬</a>
          </td>
        </tr>
      `;
    }).join('') : '<tr><td colspan="9" style="text-align:center;padding:26px;color:var(--ink-500)">لا يوجد عملاء مسجلون بعد — يُضاف العميل تلقائياً فور إرسال طلب برقم موبايله أو عند تحميل البيانات التجريبية.</td></tr>';

    $('crmTableBody').querySelectorAll('[data-gift-pts]').forEach(btn => {
      btn.onclick = () => {
        Store.adjustCustomerPoints(btn.dataset.giftPts, 50);
        renderLoyaltyCrm();
        populateSelects();
        Store.toast('تمت إضافة +50 نقطة هدية لمحفظة العميل 🎁', 'success');
      };
    });
  }

  // ===== OWNER GOOGLE AUTH GATE (Supabase OAuth — tarekhafiz25@gmail.com only) =====
  function enforceOwnerAuthGate() {
    const sb = window.MakkaSupabase;
    const gate = $('ownerAuthGate');
    const shell = $('dashAppShell');
    const alertEl = $('authGateAlert');
    const signInBtn = $('googleSignInGateBtn');
    const signOutGateBtn = $('authGateSignOutBtn');
    if (!gate || !shell || !sb) return false;

    const isOwner = sb.isOwnerAuthenticated();
    const isWrong = sb.isWrongAuthenticatedUser();
    const email = sb.getUserEmail();

    if (isOwner) {
      gate.style.display = 'none';
      shell.style.display = 'grid';
      if ($('sidebarOwnerEmail')) $('sidebarOwnerEmail').textContent = '✅ ' + email;
      return true;
    }

    gate.style.display = 'flex';
    shell.style.display = 'none';
    if (isWrong) {
      alertEl.style.display = 'block';
      alertEl.textContent = `❌ الحساب (${email}) غير مصرّح له بالدخول. يرجى تسجيل الخروج والدخول بحساب المالك: ${sb.OWNER_EMAIL}`;
      if (signOutGateBtn) signOutGateBtn.style.display = 'inline-flex';
      if (signInBtn) signInBtn.style.display = 'none';
    } else {
      alertEl.style.display = 'none';
      if (signOutGateBtn) signOutGateBtn.style.display = 'none';
      if (signInBtn) signInBtn.style.display = 'inline-flex';
    }
    return false;
  }

  // ===== TAB CLOUD: SUPABASE SETUP & STATUS =====
  function updateCloudStatusUI() {
    const sb = window.MakkaSupabase;
    if (!sb) return;
    const st = sb.getStatus();
    const creds = sb.getSavedCreds();
    if ($('sbUrlInput') && !$('sbUrlInput').value) $('sbUrlInput').value = creds.url || '';
    if ($('sbKeyInput') && !$('sbKeyInput').value) $('sbKeyInput').value = creds.anonKey || '';

    const badge = $('dashCloudBadge');
    const panelBadge = $('cloudPanelStatusBadge');
    const msgEl = $('sbStatusMessage');

    if (st.status === 'connected' && sb.isOwnerAuthenticated()) {
      if (badge) { badge.className = 'cloud-pill connected'; badge.textContent = '☁️ Supabase Realtime (المالك)'; }
      if (panelBadge) { panelBadge.className = 'status-pill open'; panelBadge.textContent = 'متصل بصلاحية المالك ⚡'; }
      if (msgEl) { msgEl.style.color = 'var(--brand-green-800)'; msgEl.textContent = `✅ متصل بنجاح بحساب المالك (${sb.getUserEmail()}) — كل الطلبات والفروع والأسعار والمخزون والعملاء تتزامن لحظياً!`; }
    } else if (st.status === 'connected') {
      if (badge) { badge.className = 'cloud-pill offline'; badge.textContent = '🔐 سجّل دخول Google للمالك'; }
      if (panelBadge) { panelBadge.className = 'status-pill paused'; panelBadge.textContent = 'بانتظار دخول المالك'; }
      if (msgEl) { msgEl.style.color = 'var(--warning)'; msgEl.textContent = `سجّل الدخول بحساب Google (${sb.OWNER_EMAIL}) لتفعيل قراءة الطلبات والتعديل السحابي.`; }
    } else if (st.status === 'error') {
      if (badge) { badge.className = 'cloud-pill offline'; badge.textContent = '⚠️ خطأ اتصال Supabase'; }
      if (panelBadge) { panelBadge.className = 'status-pill closed'; panelBadge.textContent = 'خطأ في الاتصال'; }
      if (msgEl) { msgEl.style.color = 'var(--danger)'; msgEl.textContent = '❌ ' + (st.error || 'تعذّر الاتصال بـ Supabase'); }
    } else {
      if (badge) { badge.className = 'cloud-pill offline'; badge.textContent = '💾 وضع محلي — اربط Supabase'; }
      if (panelBadge) { panelBadge.className = 'status-pill paused'; panelBadge.textContent = 'غير متصل'; }
      if (msgEl) { msgEl.style.color = 'var(--ink-500)'; msgEl.textContent = 'أدخل Project URL و Anon Public Key للاتصال.'; }
    }
  }

  // ===== MULTI-ROLE UI ENFORCEMENT =====
  function applyRoleUI() {
    roleSession = Store.getRoleSession();
    const isBranch = roleSession.role === 'branch' && roleSession.branchId;
    const b = isBranch ? config.branches.find(x => x.id === roleSession.branchId) : null;

    if ($('sidebarRoleTitle')) $('sidebarRoleTitle').textContent = isBranch ? 'شاشة كاشير ومدير فرع' : 'لوحة المالك العام';
    if ($('sidebarRoleSub')) $('sidebarRoleSub').textContent = isBranch && b ? `فرع ${b.name}` : `Makka Juice — ${config.branches.length} فرعاً`;

    $('dashNav').querySelectorAll('[data-owner-only="1"]').forEach(btn => {
      btn.style.display = isBranch ? 'none' : 'flex';
    });

    if (isBranch) {
      globalBranchId = roleSession.branchId;
      if (!['kds', 'orders', 'menu'].includes(activeTab)) switchTab('kds');
    }
  }

  // ===== Navigation & Modals =====
  function switchTab(tab) {
    activeTab = tab;
    $('dashNav').querySelectorAll('.dash-nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tab));
    const [title, sub] = TAB_TITLES[tab] || TAB_TITLES.overview;
    $('pageTitle').textContent = title;
    $('pageSubtitle').textContent = sub;
    if (tab === 'publish') renderQrSheet();
    if (tab === 'kds') renderKdsBoard();
    if (tab === 'loyalty') renderLoyaltyCrm();
    if (tab === 'cloud') updateCloudStatusUI();
  }

  function openModal(id) { $(id).classList.add('open'); }
  function closeModal(id) { $(id).classList.remove('open'); }

  function refreshAll() {
    config = Store.getConfig();
    applyRoleUI();
    populateSelects();
    renderOverview();
    renderKdsBoard();
    renderBranchesManager();
    renderMenuManager();
    renderOrdersTable();
    renderLoyaltyCrm();
    renderPromosTable();
    updateCloudStatusUI();
    if (activeTab === 'publish') renderQrSheet();
  }

  function wireEvents() {
    $('dashNav').querySelectorAll('.dash-nav-btn').forEach(btn => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });

    if ($('dashCloudBadge')) $('dashCloudBadge').onclick = () => switchTab('cloud');

    // Role Switcher
    if ($('openRoleModalBtn')) {
      $('openRoleModalBtn').onclick = () => {
        $('roleTypeSelect').value = roleSession.role || 'owner';
        $('roleBranchWrap').style.display = roleSession.role === 'branch' ? 'flex' : 'none';
        if (roleSession.branchId) $('roleBranchSelect').value = roleSession.branchId;
        $('rolePinInput').value = '';
        openModal('roleSwitchModal');
      };
    }
    if ($('roleTypeSelect')) {
      $('roleTypeSelect').onchange = () => {
        $('roleBranchWrap').style.display = $('roleTypeSelect').value === 'branch' ? 'flex' : 'none';
      };
    }
    if ($('applyRoleBtn')) {
      $('applyRoleBtn').onclick = () => {
        const nextRole = $('roleTypeSelect').value;
        const pin = ($('rolePinInput').value || '').trim();
        if (nextRole === 'owner') {
          const expected = String(config.ownerPin || '17370');
          if (pin !== expected) {
            Store.toast(`الرمز السري غير صحيح (الافتراضي للمالك: ${expected})`, 'error');
            return;
          }
          Store.setRoleSession({ role: 'owner', branchId: null });
          globalBranchId = 'all';
          closeModal('roleSwitchModal');
          refreshAll();
          switchTab('overview');
          Store.toast('تم الدخول بصلاحية المالك العام 👑', 'success');
        } else {
          const bid = $('roleBranchSelect').value;
          const b = config.branches.find(x => x.id === bid);
          const expected = String((b && b.branchPin) || '1234');
          if (pin !== expected) {
            Store.toast(`الرمز السري لفرع ${b ? b.name : ''} غير صحيح (الافتراضي: ${expected})`, 'error');
            return;
          }
          Store.setRoleSession({ role: 'branch', branchId: bid });
          closeModal('roleSwitchModal');
          refreshAll();
          switchTab('kds');
          Store.toast(`تم الدخول كمدير/كاشير فرع ${b ? b.name : ''} 🏪`, 'success');
        }
      };
    }

    // KDS Sound & Refresh
    if ($('kdsSoundToggleBtn')) {
      $('kdsSoundToggleBtn').onclick = () => {
        kdsSoundEnabled = !kdsSoundEnabled;
        $('kdsSoundToggleBtn').textContent = kdsSoundEnabled ? '🔊 الصوت مفعّل' : '🔇 الصوت مكتوم';
        $('kdsSoundToggleBtn').className = 'btn btn-sm ' + (kdsSoundEnabled ? 'btn-green' : 'btn-ghost');
      };
    }
    if ($('kdsTestSoundBtn')) {
      $('kdsTestSoundBtn').onclick = () => {
        Store.playOrderChime();
        Store.toast('🔔 تم تشغيل صوت تنبيه الطلب الجديد!', 'success');
      };
    }
    if ($('kdsRefreshBtn')) {
      $('kdsRefreshBtn').onclick = async () => {
        await Store.hydrateFromCloud();
        refreshAll();
        Store.toast('تم تحديث شاشة الكاشير الآن', 'success');
      };
    }

    // Loyalty & Payments Settings
    if ($('saveLoyaltyCfgBtn')) {
      $('saveLoyaltyCfgBtn').onclick = () => {
        config.loyalty = Object.assign({}, config.loyalty || {}, {
          enabled: $('cfgLoyaltyEnabled').checked,
          cashbackPercent: Math.max(1, Number($('cfgLoyaltyPct').value) || 5),
          pointsPerEgp: 10,
          minRedeemEgp: Math.max(1, Number($('cfgLoyaltyMin').value) || 5)
        });
        Store.saveConfig(config);
        Store.toast('تم حفظ إعدادات الولاء والكاش باك 🏆', 'success');
      };
    }
    if ($('savePaymentCfgBtn')) {
      $('savePaymentCfgBtn').onclick = () => {
        config.payments = Object.assign({}, config.payments || {}, {
          cash: true,
          instapay: true,
          instapayHandle: ($('cfgInstapay').value || '').trim(),
          wallet: true,
          walletNumber: ($('cfgWallet').value || '').trim(),
          card: true,
          paymobUrl: ($('cfgPaymobUrl').value || '').trim()
        });
        Store.saveConfig(config);
        Store.toast('تم حفظ إعدادات الدفع الإلكتروني 💳', 'success');
      };
    }
    if ($('crmSearchInput')) $('crmSearchInput').oninput = renderLoyaltyCrm;

    // Supabase Cloud Tab Actions
    if ($('copySchemaSqlBtn')) {
      $('copySchemaSqlBtn').onclick = async () => {
        try {
          const res = await fetch('supabase/schema.sql?v=2026.4');
          const txt = await res.text();
          if (navigator.clipboard) await navigator.clipboard.writeText(txt);
          Store.toast('تم نسخ كود supabase/schema.sql — الصقه في Supabase SQL Editor وشغّله!', 'success');
        } catch (e) {
          Store.toast('افتح الملف supabase/schema.sql من المستودع مباشرة', 'warning');
        }
      };
    }
    if ($('sbConnectBtn')) {
      $('sbConnectBtn').onclick = async () => {
        const url = ($('sbUrlInput').value || '').trim();
        const key = ($('sbKeyInput').value || '').trim();
        if (!url || !key) {
          Store.toast('أدخل Project URL ومفتاح Anon Key أولاً', 'warning');
          return;
        }
        const ok = await window.MakkaSupabase.saveCreds(url, key);
        updateCloudStatusUI();
        if (ok) {
          await Store.hydrateFromCloud();
          refreshAll();
          Store.toast('☁️ تم الاتصال بـ Supabase Realtime بنجاح!', 'success');
        } else {
          Store.toast('تعذّر الاتصال — تأكد من تشغيل schema.sql وصحة البيانات', 'error');
        }
      };
    }
    if ($('sbPushDataBtn')) {
      $('sbPushDataBtn').onclick = async () => {
        if (!window.MakkaSupabase || !window.MakkaSupabase.isConnected()) {
          Store.toast('اتصل بـ Supabase أولاً قبل رفع البيانات', 'warning');
          return;
        }
        const res = await window.MakkaSupabase.pushAllLocalToCloud(Store);
        if (res.ok) Store.toast(`🚀 تم رفع ${res.branches} فرع و${res.orders} طلب و${res.customers} عميل إلى Supabase!`, 'success');
        else Store.toast(res.message || 'فشل الرفع', 'error');
      };
    }
    if ($('sbPullDataBtn')) {
      $('sbPullDataBtn').onclick = async () => {
        const ok = await Store.hydrateFromCloud();
        if (ok) { refreshAll(); Store.toast('تم سحب أحدث البيانات من Supabase ⚡', 'success'); }
        else Store.toast('غير متصل بـ Supabase حالياً', 'warning');
      };
    }
    if ($('sbExportConfigBtn')) $('sbExportConfigBtn').onclick = () => { Store.exportSupabaseConfigJs(); Store.toast('تم تحميل supabase-config.js', 'success'); };
    if ($('pubExportSbBtn')) $('pubExportSbBtn').onclick = () => { Store.exportSupabaseConfigJs(); Store.toast('تم تحميل supabase-config.js', 'success'); };

    $('globalBranchFilter').onchange = (e) => {
      globalBranchId = e.target.value;
      renderOverview();
      renderKdsBoard();
      renderOrdersTable();
    };
    $('globalRangeFilter').onchange = (e) => {
      globalRange = e.target.value;
      renderOverview();
      renderKdsBoard();
      renderOrdersTable();
    };

    $('seedDemoBtn').onclick = () => {
      const n = Store.seedDemoOrders();
      refreshAll();
      Store.toast(`تم تحميل ${n} طلب تجريبي + عملاء ولاء موزّعين على الـ 18 فرعاً!`, 'success');
    };
    $('clearDemoOrdersBtn').onclick = () => {
      Store.clearDemoOrders();
      refreshAll();
      Store.toast('تم مسح الطلبات التجريبية والإبقاء على الطلبات الحقيقية فقط', 'success');
    };

    $('addBranchBtn').onclick = () => openBranchModal(null);
    $('saveBranchModalBtn').onclick = saveBranchFromModal;
    $('resetBranchesBtn').onclick = () => {
      if (!confirm('استعادة بيانات الفروع الأصلية من menu-config.js؟')) return;
      Store.resetConfig();
      refreshAll();
      Store.toast('تمت استعادة الإعدادات الأصلية', 'success');
    };

    $('menuEditBranchSelect').onchange = renderMenuManager;
    $('menuEditCatSelect').onchange = renderMenuManager;
    $('menuEditSearch').oninput = renderMenuManager;
    $('bulkPriceBtn').onclick = applyBulkPercentage;
    $('clearBranchOverridesBtn').onclick = () => {
      const bid = $('menuEditBranchSelect').value;
      if (!confirm('استعادة أسعار الإكسيل الأصلية لهذا الفرع؟')) return;
      Store.clearBranchPriceOverrides(bid);
      renderMenuManager();
      Store.toast('تمت استعادة أسعار الإكسيل الأصلية للفرع', 'success');
    };

    $('addNewItemBtn').onclick = () => openModal('newItemModal');
    $('saveNewItemBtn').onclick = saveNewItem;

    $('orderSearchInput').oninput = renderOrdersTable;
    $('orderStatusFilter').onchange = renderOrdersTable;
    $('orderModeFilter').onchange = renderOrdersTable;

    $('addPromoBtn').onclick = () => openModal('promoModal');
    $('savePromoBtn').onclick = savePromoFromModal;

    // Export actions
    const doExportCfg = () => { Store.exportConfigJs(); Store.toast('تم تحميل menu-config.js المحدث', 'success'); };
    const doExportMenu = async () => { await Store.exportMenuJson(); Store.toast('تم تحميل menu-data.json المحدث', 'success'); };
    const doExportCsv = () => { Store.exportOrdersCsv(getFilteredOrders(), 'makka-juice-orders.csv'); Store.toast('تم تصدير الطلبات بصيغة Excel CSV', 'success'); };

    $('sidebarExportConfigBtn').onclick = doExportCfg;
    $('pubExportConfigBtn').onclick = doExportCfg;
    $('pubExportMenuBtn').onclick = doExportMenu;
    $('exportOverviewCsvBtn').onclick = doExportCsv;
    $('exportOrdersCsvBtn').onclick = doExportCsv;
    $('pubExportAllCsvBtn').onclick = () => { Store.exportOrdersCsv(Store.getOrders(), 'makka-all-orders.csv'); Store.toast('تم تصدير جميع الطلبات', 'success'); };
    $('printQrSheetBtn').onclick = () => window.print();

    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.onclick = () => closeModal(btn.dataset.closeModal);
    });
    document.querySelectorAll('.modal-backdrop').forEach(bd => {
      bd.onclick = (e) => { if (e.target === bd) closeModal(bd.id); };
    });

    // Google OAuth Sign-In / Sign-Out
    if ($('googleSignInGateBtn')) {
      $('googleSignInGateBtn').onclick = async () => {
        $('googleSignInGateBtn').disabled = true;
        const res = await window.MakkaSupabase.signInWithGoogle(window.location.origin + window.location.pathname);
        if (!res.ok) {
          $('googleSignInGateBtn').disabled = false;
          if ($('authGateAlert')) {
            $('authGateAlert').style.display = 'block';
            $('authGateAlert').textContent = '❌ تعذّر بدء تسجيل الدخول بجوجل: ' + (res.error || '');
          }
        }
      };
    }
    const doSignOut = async () => {
      await window.MakkaSupabase.signOut();
      enforceOwnerAuthGate();
      Store.toast('تم تسجيل الخروج بنجاح', 'success');
    };
    if ($('authGateSignOutBtn')) $('authGateSignOutBtn').onclick = doSignOut;
    if ($('sidebarSignOutBtn')) $('sidebarSignOutBtn').onclick = doSignOut;

    // Live updates (Supabase Realtime + Auth State + Cross-Tab)
    Store.onSync(async (ev) => {
      if (ev && ev.type === 'cloud_status') {
        updateCloudStatusUI();
        return;
      }
      if (ev && ev.type === 'auth_change') {
        if (enforceOwnerAuthGate()) {
          if (!menuData) menuData = await Store.loadMenuData();
          refreshAll();
        }
        return;
      }
      if (!window.MakkaSupabase || !window.MakkaSupabase.isOwnerAuthenticated()) return;
      if (ev && ev.type === 'new_order') {
        const ord = ev.payload;
        const matchesRole = roleSession.role !== 'branch' || !ord || ord.branchId === roleSession.branchId;
        if (matchesRole) {
          if (kdsSoundEnabled) Store.playOrderChime();
          Store.toast(`🔔 طلب جديد وصل! ${ord ? (ord.id + ' — فرع ' + ord.branchName) : ''}`, 'success');
        }
      }
      menuData = await Store.loadMenuData();
      refreshAll();
    });
  }

  async function init() {
    wireEvents();
    try {
      await Store.initCloud();
      if (enforceOwnerAuthGate()) {
        menuData = await Store.loadMenuData();
        refreshAll();
      }
    } catch (err) {
      console.error(err);
      enforceOwnerAuthGate();
    }
  }

  init();
})();
