/**
 * Makka Juice — World-Class Customer Menu Controller
 * Features:
 * 1. Supabase Realtime Cloud Sync (live prices, stock, orders, loyalty)
 * 2. PWA Installable Mobile App + Web Push / Browser Notifications
 * 3. Loyalty Points & Cashback Wallet (by mobile phone)
 * 4. Smart Upsell Combos & 1-Tap Extra Toppings + Promo Progress Nudge
 * 5. Electronic Payments (Cash / InstaPay / E-Wallet / Card-Paymob)
 * 6. Live Order Status Tracker + Full Bilingual AR / EN Toggle
 */
(function () {
  const Store = window.MakkaStore;
  const I18n = window.MakkaI18n;
  const SWEET_CATS = new Set(['kunafa', 'boxes', 'desserts', 'hot-desserts', 'icecream']);

  let config = Store.getConfig();
  let menuData = null;
  let currentBranch = null;
  let activeCategory = 'all';
  let activeQuickFilter = 'all';
  let searchQuery = '';
  let activeSectionZone = 'all';
  let activeModalZone = 'all';
  let deliveryMode = 'delivery'; let branchZones = []; let selectedZoneId = ''; let zoneOutOfCoverage = false;
  let paymentMethod = 'cash';
  let paymentRef = '';
  let appliedPromo = null;
  let redeemLoyalty = false;
  let checkoutCustomer = null;
  let userDistances = {};
  let deferredInstallPrompt = null;
  let trackedOrderId = Store.getLastOrderId();

  // Product modal state
  let modalItem = null;
  let modalSelectedSize = null;
  let modalSelectedAddons = new Set();
  let modalQty = 1;

  const $ = (id) => document.getElementById(id);
  const ASSET_VER = '2026.4';

  function imgSrc(p) {
    if (!p) return '';
    return p.includes('?') ? p : (p + '?v=' + ASSET_VER);
  }

  function formatMoney(n) {
    const val = Number(n) || 0;
    const num = Number.isInteger(val) ? val : val.toFixed(1);
    return `${num} ${I18n.t('currency')}`;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getTierMeta(tierId) {
    if (!menuData || !menuData.priceTiers) return { name: 'أسعار الإسكندرية', short: 'الإسكندرية', badge: 'أسعار الإسكندرية' };
    return menuData.priceTiers.find(t => t.id === tierId) || menuData.priceTiers[0];
  }

  // ===== PWA Registration & Notifications =====
  function setupPwa() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    const dismissed = localStorage.getItem('makka_pwa_dismissed') === '1';
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const strip = $('pwaInstallStrip');
    if (strip && (dismissed || isStandalone)) strip.style.display = 'none';

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (strip && !dismissed) strip.style.display = 'flex';
    });

    if ($('pwaInstallBtn')) {
      $('pwaInstallBtn').onclick = async () => {
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          const res = await deferredInstallPrompt.userChoice;
          deferredInstallPrompt = null;
          if (res && res.outcome === 'accepted') {
            Store.toast(I18n.getLang() === 'en' ? 'Makka Juice app installed!' : 'تم تثبيت تطبيق عصير مكة على جهازك 🎉', 'success');
            if (strip) strip.style.display = 'none';
          }
        } else {
          const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
          Store.toast(
            isIos
              ? 'على آيفون: اضغط زر المشاركة ⬆️ بالأسفل ثم اختر "إضافة إلى الشاشة الرئيسية"'
              : 'افتح قائمة المتصفح (⋮) واختر "تثبيت التطبيق / Add to Home Screen"',
            'success'
          );
        }
      };
    }

    if ($('pwaNotifyBtn')) {
      $('pwaNotifyBtn').onclick = async () => {
        if (!('Notification' in window)) {
          Store.toast('المتصفح لا يدعم الإشعارات', 'warning');
          return;
        }
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          Store.toast('تم تفعيل إشعارات عروض عصير مكة وحالة الطلب 🔔', 'success');
          try {
            new Notification('عصير مكة 🧃', {
              body: 'أهلاً بك! ستصلك إشعارات فورية بحالة طلباتك وأقوى العروض.',
              icon: 'assets/icon-192.png'
            });
          } catch (e) {}
        } else {
          Store.toast('تم رفض إذن الإشعارات من المتصفح', 'warning');
        }
      };
    }

    if ($('pwaDismissBtn')) {
      $('pwaDismissBtn').onclick = () => {
        localStorage.setItem('makka_pwa_dismissed', '1');
        if (strip) strip.style.display = 'none';
      };
    }
  }

  function pushLocalNotification(title, body) {
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body, icon: 'assets/icon-192.png' });
      } catch (e) {}
    }
  }

  // ===== Language Switcher (AR / EN) =====
  function syncLanguageUI() {
    I18n.applyDomLang();
    const isEn = I18n.getLang() === 'en';
    if ($('langToggleBtn')) $('langToggleBtn').textContent = isEn ? 'عربي' : 'EN';
    if ($('footerCloudStatus')) {
      const online = window.MakkaSupabase && window.MakkaSupabase.isConnected();
      $('footerCloudStatus').textContent = online ? I18n.t('footerCloudOnline') : I18n.t('footerCloudLocal');
    }
    if (currentBranch) {
      updateBranchUI();
      renderPromos();
      renderFeatured();
      renderCategoryRail();
      renderMenu();
      renderSectionBranches();
      renderCart();
      updateTrackBadges();
    }
  }

  // ===== Branch Selection & Rendering =====
  function resolveInitialBranch() {
    const params = new URLSearchParams(window.location.search);
    const qId = params.get('branch');
    const savedId = localStorage.getItem(Store.KEYS.SELECTED_BRANCH);
    const activeBranches = config.branches.filter(b => b.active !== false);
    const pool = activeBranches.length ? activeBranches : config.branches;
    return pool.find(b => b.id === qId) ||
           pool.find(b => b.id === savedId) ||
           pool[0];
  }

  function selectBranch(branch, shouldToast) {
    if (!branch) return;
    currentBranch = branch; loadBranchZones(branch.id);
    appliedPromo = null;
    if ($('promoCodeInput')) $('promoCodeInput').value = '';
    if ($('promoFeedback')) $('promoFeedback').textContent = '';

    try { localStorage.setItem(Store.KEYS.SELECTED_BRANCH, branch.id); } catch (e) {}
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('branch', branch.id);
      window.history.replaceState({}, '', url.toString());
    } catch (e) {}

    updateBranchUI();
    renderPromos();
    renderFeatured();
    renderCategoryRail();
    renderMenu();
    renderSectionBranches();
    renderCart();

    if (shouldToast) {
      Store.toast(
        I18n.getLang() === 'en'
          ? `Switched to ${I18n.branchName(branch)}`
          : `تم التبديل إلى فرع ${branch.name}`,
        'success'
      );
    }
  }

  function updateBranchUI() {
    const b = currentBranch;
    const tier = getTierMeta(b.priceTier);
    const st = Store.getBranchStatus(b);
    const bDisplay = I18n.branchName(b);
    const waHref = Store.buildWaUrl(b.whatsapp, `مرحباً عصير مكة — فرع ${b.name} 🧃\nأريد الاستفسار عن المنيو والطلب.`);

    $('navBranchName').textContent = I18n.t('branchPrefix') + bDisplay;
    $('navTierTag').textContent = I18n.getLang() === 'en' ? (b.priceTier === 'sahel' ? 'North Coast' : 'Standard') : tier.short;
    $('navTierTag').className = 'branch-tier-tag' + (b.priceTier === 'sahel' ? ' sahel' : '');
    $('navBranchDot').style.background = st.open ? 'var(--brand-green-500)' : 'var(--danger)';

    $('heroBranchTitle').textContent = I18n.t('branchPrefix') + bDisplay + (b.zone ? ' — ' + I18n.zoneName(b.zone) : '');
    $('heroBranchStatus').className = 'status-pill ' + st.cls;
    $('heroBranchStatus').textContent = I18n.getLang() === 'en'
      ? (b.is24h ? I18n.t('open24h') : (st.open ? I18n.t('openNow') : I18n.t('closedNow')))
      : st.text;
    $('heroBranchAddr').textContent = I18n.branchAddress(b);
    $('heroPriceTierLabel').textContent = '🏷️ ' + (I18n.getLang() === 'en' ? (b.priceTier === 'sahel' ? 'North Coast Prices' : 'Branch Prices') : tier.badge);
    $('heroDeliveryFee').textContent = typeof b.deliveryFee === 'number'
      ? `${I18n.t('deliveryFeePrefix')} ${formatMoney(b.deliveryFee)}`
      : I18n.t('deliveryByArea');

    $('heroWaNum').textContent = b.whatsapp || config.hotline;
    $('heroWaBtn').href = waHref;
    $('mobileWaBtn').href = waHref;

    $('featuredBranchLabel').textContent = I18n.t('branchPrefix') + bDisplay;
    $('menuActiveTierHint').textContent = I18n.getLang() === 'en'
      ? `WhatsApp: ${b.whatsapp}`
      : `الأسعار المعروضة: ${tier.name} · واتساب الفرع: ${b.whatsapp}`;
    $('cartBranchSubtitle').textContent = `${I18n.t('branchPrefix')}${bDisplay} · ${b.whatsapp}`;
    $('fcbBranchHint').textContent = I18n.t('branchPrefix') + bDisplay;

    const directUrl = Store.getBranchDirectUrl(b.id);
    $('qrBranchLabel').textContent = I18n.t('branchPrefix') + bDisplay;
    $('qrModalImg').src = Store.getQrUrl(directUrl, 320);
    $('qrUrlText').textContent = directUrl;
    $('openQrMapBtn').href = b.lat && b.lng
      ? `https://www.google.com/maps/search/?api=1&query=${b.lat},${b.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('عصير مكة ' + b.name + ' ' + b.address)}`;
  }

  function renderPromos() {
    const strip = $('promosStrip');
    const b = currentBranch;
    const cards = [];

    (config.promos || []).forEach(p => {
      if (!p.active) return;
      if (p.branchId && p.branchId !== 'all' && p.branchId !== b.id) return;
      cards.push(`
        <div class="promo-card">
          <div>
            <strong>🎁 ${escapeHtml(I18n.promoTitle(p))}</strong>
            <p>${escapeHtml(I18n.promoDesc(p))}</p>
          </div>
          <button type="button" class="promo-code-btn" data-copy-promo="${escapeHtml(p.code)}">
            ${escapeHtml(p.code)}
          </button>
        </div>
      `);
    });

    (b.offers || []).forEach(of => {
      const title = I18n.offerTitle(of);
      const text = I18n.offerText(of);
      cards.push(`
        <div class="promo-card branch-offer">
          <div>
            <strong>🌿 ${escapeHtml(title)}</strong>
            ${text ? `<p>${escapeHtml(text)}</p>` : ''}
          </div>
          <span class="branch-tier-tag">${I18n.t('branchOfferTag')}</span>
        </div>
      `);
    });

    strip.innerHTML = cards.join('');
    strip.style.display = cards.length ? 'grid' : 'none';

    strip.querySelectorAll('[data-copy-promo]').forEach(btn => {
      btn.onclick = () => {
        const code = btn.dataset.copyPromo;
        if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
        if ($('promoCodeInput')) $('promoCodeInput').value = code;
        Store.toast(I18n.getLang() === 'en' ? `Promo code ${code} copied — apply it in your cart!` : `تم نسخ كود الخصم ${code} — استخدمه في السلة!`, 'success');
      };
    });
  }

  // ===== Featured Best Sellers Rail =====
  function renderFeatured() {
    const rail = $('featuredRail');
    if (!menuData || !currentBranch) return;
    const featured = [];
    menuData.categories.forEach(cat => {
      if (cat.id === 'addons') return;
      cat.items.forEach(it => {
        if (it.featured && Store.isItemAvailable(currentBranch.id, it.id)) {
          featured.push({ item: it, cat });
        }
      });
    });

    if (!featured.length) {
      $('featuredSection').style.display = 'none';
      return;
    }
    $('featuredSection').style.display = 'block';

    rail.innerHTML = featured.slice(0, 14).map(({ item, cat }) => {
      const prices = Store.getEffectiveItemPrices(item, currentBranch);
      const entries = Object.entries(prices);
      const firstSize = entries[0] ? entries[0][0] : 'السعر';
      const minPrice = entries.length ? Math.min(...entries.map(e => Number(e[1]))) : 0;
      const fbImg = escapeHtml(imgSrc(item.fallbackImage || cat.image));
      return `
        <article class="featured-card">
          <div class="featured-img-wrap" data-open-item="${escapeHtml(item.id)}" style="cursor:pointer">
            <img src="${escapeHtml(imgSrc(item.image) || fbImg)}" data-fb="${fbImg}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=this.dataset.fb" alt="${escapeHtml(item.name)}" loading="lazy" decoding="async">
            <span class="featured-tag">${I18n.t('featuredBadge')}</span>
          </div>
          <div class="featured-body">
            <span class="featured-cat">${cat.icon} ${escapeHtml(I18n.catName(cat))}</span>
            <h3 class="featured-title">${escapeHtml(I18n.itemName(item))}</h3>
            <div class="featured-foot">
              <div class="price-start"><small>${I18n.t('startsFrom')}</small>${formatMoney(minPrice)}</div>
              <button type="button" class="btn-add-quick" data-quick-add="${escapeHtml(item.id)}" data-size="${escapeHtml(firstSize)}" data-price="${minPrice}">
                ${I18n.t('addQuick')}
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    bindItemActions(rail);
  }

  // ===== Category Rail & Menu Grid =====
  function renderCategoryRail() {
    const rail = $('categoryRail');
    if (!menuData) return;
    const totalCount = menuData.categories.reduce((acc, c) => acc + c.items.length, 0);
    let html = `
      <button type="button" class="cat-pill ${activeCategory === 'all' ? 'active' : ''}" data-cat="all">
        <span>${I18n.t('allCats')}</span>
        <span class="cnt">${totalCount}</span>
      </button>
    `;
    menuData.categories.forEach(cat => {
      html += `
        <button type="button" class="cat-pill ${activeCategory === cat.id ? 'active' : ''}" data-cat="${escapeHtml(cat.id)}">
          <span>${cat.icon} ${escapeHtml(I18n.catName(cat))}</span>
          <span class="cnt">${cat.items.length}</span>
        </button>
      `;
    });
    rail.innerHTML = html;
    rail.querySelectorAll('.cat-pill').forEach(btn => {
      btn.onclick = () => {
        activeCategory = btn.dataset.cat;
        renderCategoryRail();
        renderMenu();
        const menuEl = $('menuSection');
        if (menuEl) menuEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });
  }

  function findItemById(itemId) {
    if (!menuData) return null;
    for (const cat of menuData.categories) {
      const found = cat.items.find(i => i.id === itemId);
      if (found) return { item: found, cat };
    }
    return null;
  }

  function renderMenu() {
    const container = $('menuContainer');
    if (!menuData || !currentBranch) return;

    const q = searchQuery.trim().toLowerCase();
    let totalShown = 0;
    const sectionsHtml = [];

    menuData.categories.forEach(cat => {
      if (activeCategory !== 'all' && activeCategory !== cat.id) return;
      if (activeQuickFilter === 'drinks' && (SWEET_CATS.has(cat.id) || cat.id === 'addons')) return;
      if (activeQuickFilter === 'sweets' && !SWEET_CATS.has(cat.id)) return;

      const filtered = cat.items.filter(it => {
        if (q) {
          const matchAr = it.name.toLowerCase().includes(q) || cat.name.toLowerCase().includes(q);
          const matchEn = I18n.itemName(it).toLowerCase().includes(q) || I18n.catName(cat).toLowerCase().includes(q);
          if (!matchAr && !matchEn) return false;
        }
        if (activeQuickFilter === 'featured' && !it.featured) return false;
        if (activeQuickFilter === 'budget') {
          const pVals = Object.values(Store.getEffectiveItemPrices(it, currentBranch));
          if (!pVals.length || Math.min(...pVals) > 40) return false;
        }
        return true;
      });

      if (!filtered.length) return;
      totalShown += filtered.length;

      const cardsHtml = filtered.map(it => {
        const prices = Store.getEffectiveItemPrices(it, currentBranch);
        const entries = Object.entries(prices);
        const available = Store.isItemAvailable(currentBranch.id, it.id);
        const defaultEntry = entries[0] || ['السعر', 0];
        const fbImg = escapeHtml(imgSrc(it.fallbackImage || cat.image));

        const sizeChipsHtml = entries.map(([lbl, pr], idx) => `
          <button type="button" class="size-chip ${idx === 0 ? 'active' : ''}" data-select-size="${escapeHtml(lbl)}" data-price="${pr}">
            <span>${escapeHtml(I18n.sizeName(lbl))}</span>
            <strong>${pr} ${I18n.t('currencyShort')}</strong>
          </button>
        `).join('');

        return `
          <article class="product-card ${available ? '' : 'unavailable'}" data-item-card="${escapeHtml(it.id)}">
            <div class="product-media" data-open-item="${escapeHtml(it.id)}">
              <img src="${escapeHtml(imgSrc(it.image) || fbImg)}" data-fb="${fbImg}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=this.dataset.fb" alt="${escapeHtml(it.name)}" loading="lazy" decoding="async">
              <div class="prod-badges">
                ${it.featured ? `<span class="prod-badge-star">${I18n.t('featuredBadge')}</span>` : '<span></span>'}
                ${!available ? `<span class="prod-badge-soldout">${I18n.t('soldOut')}</span>` : `<span class="prod-badge-info">${I18n.t('ingredientsBadge')}</span>`}
              </div>
            </div>
            <div class="product-body">
              <div class="product-title-row">
                <h4 class="product-name" data-open-item="${escapeHtml(it.id)}" style="cursor:pointer">${escapeHtml(I18n.itemName(it))}</h4>
              </div>
              <div class="product-sizes">${sizeChipsHtml}</div>
              <div class="product-footer">
                <div class="active-price-display" data-card-price>${formatMoney(defaultEntry[1])} <small>/ ${escapeHtml(I18n.sizeName(defaultEntry[0]))}</small></div>
                <div class="prod-cta-group">
                  <button type="button" class="btn-customize" data-open-item="${escapeHtml(it.id)}" ${!available ? 'disabled' : ''}>
                    ${I18n.t('customize')}
                  </button>
                  <button type="button" class="btn-add-quick" data-card-add="${escapeHtml(it.id)}" data-size="${escapeHtml(defaultEntry[0])}" data-price="${defaultEntry[1]}" ${!available ? 'disabled' : ''}>
                    ${I18n.t('addQuick')}
                  </button>
                </div>
              </div>
            </div>
          </article>
        `;
      }).join('');

      sectionsHtml.push(`
        <div class="cat-section" id="cat-${escapeHtml(cat.id)}">
          <div class="cat-section-header">
            <div class="cat-section-title">
              <span style="font-size:24px">${cat.icon}</span>
              <div>
                <h3>${escapeHtml(I18n.catName(cat))}</h3>
                <span>${escapeHtml(I18n.catDesc(cat))}</span>
              </div>
            </div>
            <span class="cat-count-badge">${filtered.length} ${I18n.t('itemsCountSuffix')}</span>
          </div>
          <div class="products-grid">${cardsHtml}</div>
        </div>
      `);
    });

    $('menuResultCount').textContent = `${I18n.t('showingPrefix')} ${totalShown} ${I18n.t('itemsCountSuffix')} ${I18n.t('inBranch')} ${I18n.branchName(currentBranch)}`;
    container.innerHTML = sectionsHtml.length
      ? sectionsHtml.join('')
      : `<div class="empty-state"><strong>${I18n.t('noResultsTitle')}</strong><p>${I18n.t('noResultsSub')}</p></div>`;

    bindItemActions(container);
  }

  function bindItemActions(root) {
    root.querySelectorAll('.size-chip').forEach(chip => {
      chip.onclick = () => {
        const card = chip.closest('.product-card');
        card.querySelectorAll('.size-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const sz = chip.dataset.selectSize;
        const pr = Number(chip.dataset.price);
        const priceEl = card.querySelector('[data-card-price]');
        if (priceEl) priceEl.innerHTML = `${formatMoney(pr)} <small>/ ${escapeHtml(I18n.sizeName(sz))}</small>`;
        const addBtn = card.querySelector('[data-card-add]');
        if (addBtn) {
          addBtn.dataset.size = sz;
          addBtn.dataset.price = pr;
        }
      };
    });

    root.querySelectorAll('[data-card-add], [data-quick-add]').forEach(btn => {
      btn.onclick = () => {
        const itemId = btn.dataset.cardAdd || btn.dataset.quickAdd;
        const found = findItemById(itemId);
        if (!found) return;
        addToCart({
          itemId: found.item.id,
          name: found.item.name,
          categoryId: found.cat.id,
          categoryName: found.cat.name,
          size: btn.dataset.size,
          unitPrice: Number(btn.dataset.price),
          addons: [],
          notes: '',
          qty: 1
        });
      };
    });

    root.querySelectorAll('[data-open-item]').forEach(el => {
      el.onclick = () => {
        const found = findItemById(el.dataset.openItem);
        if (!found) return;
        if (!Store.isItemAvailable(currentBranch.id, found.item.id)) {
          Store.toast(I18n.t('soldOut'), 'warning');
          return;
        }
        openProductModal(found.item, found.cat);
      };
    });
  }

  // ===== Product Customizer Modal =====
  function openProductModal(item, cat) {
    modalItem = { item, cat };
    const prices = Store.getEffectiveItemPrices(item, currentBranch);
    const entries = Object.entries(prices);
    modalSelectedSize = entries[0] ? { label: entries[0][0], price: Number(entries[0][1]) } : { label: 'السعر', price: 0 };
    modalSelectedAddons = new Set();
    modalQty = 1;

    $('pmTitle').textContent = I18n.itemName(item);
    const pmImg = $('pmImg');
    pmImg.referrerPolicy = 'no-referrer';
    pmImg.onerror = () => { pmImg.onerror = null; pmImg.src = imgSrc(item.fallbackImage || cat.image); };
    pmImg.src = imgSrc(item.image || item.fallbackImage || cat.image);
    pmImg.alt = item.name;

    $('pmCatBadge').textContent = `${cat.icon} ${I18n.catName(cat)}`;
    $('pmDesc').textContent = I18n.getLang() === 'en'
      ? `Prepared fresh daily at Makka Juice using 100% natural ingredients.`
      : (item.description || cat.description || 'محضّر طازجاً يومياً في عصير مكة بمكونات طبيعية 100%.');
    const ings = Array.isArray(item.ingredients) && item.ingredients.length
      ? item.ingredients
      : [item.name, 'مكونات طبيعية طازجة 100%'];
    $('pmIngredientsList').innerHTML = ings.map(ing =>
      `<span class="pm-ing-pill">✓ ${escapeHtml(I18n.getLang() === 'en' ? I18n.translateFoodName(ing) : ing)}</span>`
    ).join('');

    $('pmNotes').value = '';
    $('pmQtyVal').textContent = '1';

    $('pmSizes').innerHTML = entries.map(([lbl, pr], i) => `
      <button type="button" class="size-opt-card ${i === 0 ? 'active' : ''}" data-pm-size="${escapeHtml(lbl)}" data-pm-price="${pr}">
        <span>${escapeHtml(I18n.sizeName(lbl))}</span>
        <strong>${formatMoney(pr)}</strong>
      </button>
    `).join('');

    $('pmSizes').querySelectorAll('.size-opt-card').forEach(btn => {
      btn.onclick = () => {
        $('pmSizes').querySelectorAll('.size-opt-card').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        modalSelectedSize = { label: btn.dataset.pmSize, price: Number(btn.dataset.pmPrice) };
        updateProductModalTotal();
      };
    });

    const addonsWrap = $('pmAddonsWrap');
    if (cat.id === 'addons' || !menuData.quickAddons || !menuData.quickAddons.length) {
      addonsWrap.style.display = 'none';
    } else {
      addonsWrap.style.display = 'block';
      $('pmAddons').innerHTML = menuData.quickAddons.map(ad => {
        const p = Store.getEffectiveAddonPrice(ad, currentBranch);
        return `
          <button type="button" class="addon-chip" data-addon-id="${escapeHtml(ad.id)}">
            <span>${escapeHtml(I18n.getLang() === 'en' ? I18n.translateFoodName(ad.name) : ad.name)}</span>
            <small>+${p} ${I18n.t('currencyShort')}</small>
          </button>
        `;
      }).join('');
      $('pmAddons').querySelectorAll('.addon-chip').forEach(chip => {
        chip.onclick = () => {
          const aid = chip.dataset.addonId;
          if (modalSelectedAddons.has(aid)) {
            modalSelectedAddons.delete(aid);
            chip.classList.remove('selected');
          } else {
            modalSelectedAddons.add(aid);
            chip.classList.add('selected');
          }
          updateProductModalTotal();
        };
      });
    }

    updateProductModalTotal();
    openModal('productModal');
  }

  function updateProductModalTotal() {
    let addonsSum = 0;
    (menuData.quickAddons || []).forEach(ad => {
      if (modalSelectedAddons.has(ad.id)) {
        addonsSum += Store.getEffectiveAddonPrice(ad, currentBranch);
      }
    });
    const total = ((modalSelectedSize ? modalSelectedSize.price : 0) + addonsSum) * modalQty;
    $('pmLineTotal').textContent = formatMoney(total);
  }

  // ===== Smart Upsell Combos & Addons Engine =====
  function renderSmartUpsells(cart, subtotal) {
    const wrap = $('smartUpsellWrap');
    if (!wrap || !menuData || !cart.length) {
      if (wrap) wrap.style.display = 'none';
      return;
    }
    wrap.style.display = 'block';

    // 1. Promo Progress Nudge
    const nudgeEl = $('promoProgressNudge');
    const activePromo = (config.promos || []).find(p => p.active && (!p.branchId || p.branchId === 'all' || p.branchId === currentBranch.id) && p.minOrder > 0);
    if (nudgeEl && activePromo && !appliedPromo && subtotal < activePromo.minOrder) {
      const rem = activePromo.minOrder - subtotal;
      nudgeEl.style.display = 'block';
      nudgeEl.textContent = I18n.getLang() === 'en'
        ? `🎯 Add ${rem} EGP more to unlock promo code ${activePromo.code}!`
        : `🎯 باقي ${rem} ج.م فقط لتفعيل كود الخصم ${activePromo.code} (${activePromo.title})!`;
    } else if (nudgeEl) {
      nudgeEl.style.display = 'none';
    }

    // 2. Smart Complementary Item Recommendations
    const cartIds = new Set(cart.map(c => c.itemId));
    const hasDrinks = cart.some(c => !SWEET_CATS.has(c.categoryId) && c.categoryId !== 'addons');
    const hasSweets = cart.some(c => SWEET_CATS.has(c.categoryId));

    const preferredCats = hasDrinks && !hasSweets
      ? ['kunafa', 'desserts', 'boxes']
      : (hasSweets && !hasDrinks ? ['fresh', 'mixes', 'classics'] : ['kunafa', 'fresh', 'nuts']);

    const picks = [];
    preferredCats.forEach(cid => {
      const cat = menuData.categories.find(c => c.id === cid);
      if (!cat) return;
      const cand = cat.items.find(it => !cartIds.has(it.id) && Store.isItemAvailable(currentBranch.id, it.id) && it.featured)
                || cat.items.find(it => !cartIds.has(it.id) && Store.isItemAvailable(currentBranch.id, it.id));
      if (cand) picks.push({ item: cand, cat });
    });

    const rail = $('smartUpsellRail');
    if (rail) {
      rail.innerHTML = picks.slice(0, 3).map(({ item, cat }) => {
        const prices = Store.getEffectiveItemPrices(item, currentBranch);
        const entries = Object.entries(prices);
        const sz = entries[0] ? entries[0][0] : 'السعر';
        const pr = entries[0] ? Number(entries[0][1]) : 0;
        const fb = escapeHtml(imgSrc(item.fallbackImage || cat.image));
        return `
          <div class="upsell-card">
            <img src="${escapeHtml(imgSrc(item.image) || fb)}" data-fb="${fb}" onerror="this.onerror=null;this.src=this.dataset.fb" alt="${escapeHtml(item.name)}">
            <div class="u-name">${escapeHtml(I18n.itemName(item))}</div>
            <div class="u-price">${formatMoney(pr)}</div>
            <button type="button" data-upsell-add="${escapeHtml(item.id)}" data-size="${escapeHtml(sz)}" data-price="${pr}">${I18n.t('addQuick')}</button>
          </div>
        `;
      }).join('');

      rail.querySelectorAll('[data-upsell-add]').forEach(btn => {
        btn.onclick = () => {
          const found = findItemById(btn.dataset.upsellAdd);
          if (!found) return;
          addToCart({
            itemId: found.item.id,
            name: found.item.name,
            categoryId: found.cat.id,
            categoryName: found.cat.name,
            size: btn.dataset.size,
            unitPrice: Number(btn.dataset.price),
            addons: [],
            notes: '',
            qty: 1
          });
        };
      });
    }

    // 3. Quick 1-tap Addon Chips (Cream, Nuts, Ice Cream, Honey)
    const chipsEl = $('smartAddonChips');
    if (chipsEl && menuData.quickAddons && menuData.quickAddons.length) {
      const topAddons = menuData.quickAddons.slice(0, 4);
      chipsEl.innerHTML = topAddons.map(ad => {
        const p = Store.getEffectiveAddonPrice(ad, currentBranch);
        return `<button type="button" class="upsell-addon-btn" data-cart-addon="${escapeHtml(ad.id)}">+ ${escapeHtml(I18n.getLang() === 'en' ? I18n.translateFoodName(ad.name) : ad.name)} (${p} ${I18n.t('currencyShort')})</button>`;
      }).join('');
      chipsEl.querySelectorAll('[data-cart-addon]').forEach(btn => {
        btn.onclick = () => {
          const ad = menuData.quickAddons.find(a => a.id === btn.dataset.cartAddon);
          if (!ad) return;
          const p = Store.getEffectiveAddonPrice(ad, currentBranch);
          addToCart({
            itemId: 'addon-' + ad.id,
            name: 'إضافة ' + ad.name,
            categoryId: 'addons',
            categoryName: 'الإضافات',
            size: 'إضافة',
            unitPrice: p,
            addons: [],
            notes: '',
            qty: 1
          });
        };
      });
    }
  }

  // ===== Electronic Payment UI =====
  function renderPaymentDetails() {
    const box = $('paymentDetailsBox');
    const grid = $('paymentMethodGrid');
    if (!box || !grid) return;

    grid.querySelectorAll('.pay-opt-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.pay === paymentMethod);
    });

    const pCfg = config.payments || {};
    const handle = (currentBranch && currentBranch.instapayHandle) || pCfg.instapayHandle || 'makkajuice@instapay';
    const walletNum = (currentBranch && currentBranch.walletNumber) || pCfg.walletNumber || (currentBranch && currentBranch.whatsapp) || '01000783581';

    if (paymentMethod === 'cash') {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }

    box.style.display = 'flex';
    if (paymentMethod === 'instapay') {
      box.innerHTML = `
        <div><strong>${I18n.t('payInstapayTitle')}</strong></div>
        <div class="pay-handle-row">
          <span dir="ltr">${escapeHtml(handle)}</span>
          <button type="button" class="mini-btn green" id="copyPayTargetBtn">${I18n.t('copyHandle')}</button>
        </div>
        <div class="form-field">
          <label for="payRefInput">${I18n.t('paymentRefLabel')}</label>
          <input type="text" id="payRefInput" value="${escapeHtml(paymentRef)}" placeholder="${escapeHtml(I18n.t('paymentRefPh'))}">
        </div>
      `;
    } else if (paymentMethod === 'wallet') {
      box.innerHTML = `
        <div><strong>${I18n.t('payWalletTitle')}</strong></div>
        <div class="pay-handle-row">
          <span dir="ltr">${escapeHtml(walletNum)}</span>
          <button type="button" class="mini-btn green" id="copyPayTargetBtn">${I18n.t('copyHandle')}</button>
        </div>
        <div class="form-field">
          <label for="payRefInput">${I18n.t('paymentRefLabel')}</label>
          <input type="text" id="payRefInput" value="${escapeHtml(paymentRef)}" placeholder="${escapeHtml(I18n.t('paymentRefPh'))}">
        </div>
      `;
    } else if (paymentMethod === 'card') {
      const linkHtml = pCfg.paymobUrl
        ? `<a class="btn-primary" href="${escapeHtml(pCfg.paymobUrl)}" target="_blank" rel="noopener" style="padding:8px 14px;font-size:12.5px">${I18n.t('payCardOnline')}</a>`
        : `<div style="color:var(--brand-green-800);font-weight:700">${I18n.t('payCardPos')}</div>`;
      box.innerHTML = `
        ${linkHtml}
        <div class="form-field">
          <label for="payRefInput">${I18n.t('paymentRefLabel')}</label>
          <input type="text" id="payRefInput" value="${escapeHtml(paymentRef)}" placeholder="${escapeHtml(I18n.t('optionalPh'))}">
        </div>
      `;
    }

    const copyBtn = $('copyPayTargetBtn');
    if (copyBtn) {
      copyBtn.onclick = () => {
        const val = paymentMethod === 'instapay' ? handle : walletNum;
        if (navigator.clipboard) navigator.clipboard.writeText(val).catch(() => {});
        Store.toast(`${I18n.t('copiedToast')} ${val}`, 'success');
      };
    }
    const refIn = $('payRefInput');
    if (refIn) refIn.oninput = (e) => { paymentRef = e.target.value || ''; };
  }

  // ===== Loyalty Wallet (Modal & Checkout Inline) =====
  async function refreshCheckoutLoyalty() {
    const box = $('checkoutLoyaltyBox');
    if (!box) return;
    const lCfg = config.loyalty || {};
    if (lCfg.enabled === false) {
      box.style.display = 'none';
      return;
    }
    const phone = Store.normalizePhone($('custPhone') ? $('custPhone').value : '');
    const cart = Store.getCart(currentBranch.id);
    const { subtotal } = computeCartTotals(cart);
    const earned = Store.calcEarnedPoints(subtotal);

    if (!phone || phone.length < 10) {
      checkoutCustomer = null;
      redeemLoyalty = false;
      box.style.display = 'block';
      box.innerHTML = `
        <div style="font-weight:800;color:var(--brand-green-900)">
          🏆 ${I18n.t('loyaltyEarnHint')} <strong style="color:var(--mango-600)">+${earned} ${I18n.t('pointsWord')}</strong> (${lCfg.cashbackPercent || 5}% ${I18n.t('loyaltyCashbackWord')})
        </div>
        <div style="font-size:11.5px;color:var(--ink-500);margin-top:2px">${I18n.t('loyaltyPhoneHint')}</div>
      `;
      return;
    }

    checkoutCustomer = await Store.lookupCustomerLive(phone);
    const pts = checkoutCustomer ? (checkoutCustomer.points || 0) : 0;
    const egpVal = Store.pointsToEgp(pts);
    const minRedeem = lCfg.minRedeemEgp || 5;
    const canRedeem = egpVal >= minRedeem;
    if (!canRedeem) redeemLoyalty = false;

    const tier = Store.getLoyaltyTier(checkoutCustomer ? checkoutCustomer.totalSpent : 0);
    box.style.display = 'block';
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <strong style="color:var(--brand-green-900)">${I18n.t('loyaltyBalancePrefix')} ${pts} ${I18n.t('pointsWord')} (${formatMoney(egpVal)})</strong>
        <span style="background:${tier.bg};color:${tier.color};padding:2px 9px;border-radius:999px;font-size:11px;font-weight:900">${I18n.getLang() === 'en' ? tier.nameEn : tier.name}</span>
      </div>
      <div style="font-size:11.5px;color:var(--brand-green-700);font-weight:700;margin-top:3px">
        ⭐ ${I18n.t('loyaltyEarnHint')} +${earned} ${I18n.t('pointsWord')}
      </div>
      ${canRedeem ? `
        <label class="loyalty-toggle-row" style="cursor:pointer">
          <span>🎁 ${I18n.t('loyaltyUseCashback')} (-${formatMoney(Math.min(egpVal, subtotal))})</span>
          <input type="checkbox" id="redeemLoyaltyCheck" ${redeemLoyalty ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brand-green-700)">
        </label>
      ` : `<div style="font-size:11px;color:var(--ink-500);margin-top:3px">${I18n.t('loyaltyMinRedeem')}: ${formatMoney(minRedeem)}</div>`}
    `;

    const chk = $('redeemLoyaltyCheck');
    if (chk) {
      chk.onchange = () => {
        redeemLoyalty = chk.checked;
        renderCartSummaryOnly();
      };
    }
    renderCartSummaryOnly();
  }

  async function lookupLoyaltyInModal() {
    const phone = Store.normalizePhone($('loyaltyLookupPhone').value);
    const resBox = $('loyaltyResultBox');
    if (!phone || phone.length < 10) {
      Store.toast(I18n.getLang() === 'en' ? 'Please enter a valid 11-digit mobile number' : 'أدخل رقم موبايل صحيح مكون من 11 رقم', 'warning');
      return;
    }
    const cust = await Store.lookupCustomerLive(phone);
    if (!cust) {
      resBox.innerHTML = `
        <div class="empty-state">
          <strong>${I18n.t('loyaltyWelcomeTitle')}</strong>
          <p>${I18n.t('loyaltyWelcomeSub')}</p>
        </div>
      `;
      return;
    }
    const tier = Store.getLoyaltyTier(cust.totalSpent);
    const egp = Store.pointsToEgp(cust.points);
    resBox.innerHTML = `
      <div class="loyalty-wallet-card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div>
            <strong style="font-size:17px">${escapeHtml(cust.name)}</strong>
            <div style="font-size:12px;color:var(--ink-500)" dir="ltr">${escapeHtml(cust.phone)}</div>
          </div>
          <span style="background:${tier.bg};color:${tier.color};padding:4px 12px;border-radius:999px;font-size:12.5px;font-weight:900">${I18n.getLang() === 'en' ? tier.nameEn : tier.name}</span>
        </div>
        <div class="loyalty-stats-grid">
          <div class="loyalty-stat"><strong>${cust.points}</strong><span>${I18n.t('loyaltyAvailPts')}</span></div>
          <div class="loyalty-stat"><strong>${formatMoney(egp)}</strong><span>${I18n.t('loyaltyCashbackVal')}</span></div>
          <div class="loyalty-stat"><strong>${cust.totalOrders}</strong><span>${I18n.t('loyaltyTotalOrders')}</span></div>
        </div>
        <button type="button" class="btn-primary" id="usePhoneInCartBtn" style="width:100%">${I18n.t('loyaltyUsePhoneBtn')}</button>
      </div>
    `;
    $('usePhoneInCartBtn').onclick = () => {
      if ($('custPhone')) $('custPhone').value = cust.phone;
      if ($('custName') && !$('custName').value) $('custName').value = cust.name;
      closeModal('loyaltyModal');
      openCartDrawer();
      refreshCheckoutLoyalty();
    };
  }

  // ===== Live Order Tracking Modal =====
  function updateTrackBadges() {
    trackedOrderId = Store.getLastOrderId();
    const ord = trackedOrderId ? Store.getOrderById(trackedOrderId) : null;
    const show = !!(ord && ord.status !== 'cancelled');
    if ($('heroTrackOrderBtn')) {
      $('heroTrackOrderBtn').style.display = show ? 'inline-flex' : 'none';
      if (show) $('heroTrackOrderBtn').textContent = `${I18n.t('trackOrderBtn')} (${ord.id})`;
    }
    if ($('openTrackTopBtn')) {
      $('openTrackTopBtn').style.display = show ? 'inline-flex' : 'none';
      if (show && $('topTrackOrderLabel')) $('topTrackOrderLabel').textContent = ord.id;
    }
  }

  async function openTrackModal(orderId, waUrlOptional) {
    const id = orderId || Store.getLastOrderId();
    if (!id) {
      Store.toast(I18n.getLang() === 'en' ? 'No recent order to track' : 'لا يوجد طلب حالي لتتبعه', 'warning');
      return;
    }
    trackedOrderId = id;
    const ord = await Store.fetchOrderLive(id);
    if (!ord) {
      Store.toast(I18n.getLang() === 'en' ? 'Order not found' : 'لم يتم العثور على الطلب', 'warning');
      return;
    }

    const steps = [
      { key: 'new', icon: '📥', label: I18n.t('stepNew') },
      { key: 'preparing', icon: '🍹', label: I18n.t('stepPreparing') },
      { key: 'out_for_delivery', icon: '🛵', label: I18n.t('stepDelivery') },
      { key: 'completed', icon: '✅', label: I18n.t('stepCompleted') }
    ];
    const orderRank = { new: 0, confirmed: 0, preparing: 1, out_for_delivery: 2, completed: 3, cancelled: -1 };
    const curRank = orderRank[ord.status] ?? 0;

    const stepsHtml = steps.map((s, idx) => {
      const cls = curRank < 0 ? '' : (idx < curRank ? 'done' : (idx === curRank ? 'current' : ''));
      return `<div class="track-step ${cls}"><span class="t-ic">${s.icon}</span>${s.label}</div>`;
    }).join('');

    const itemsHtml = (ord.items || []).map(it =>
      `<div class="summary-line"><span>${escapeHtml(I18n.getLang() === 'en' ? I18n.translateFoodName(it.name) : it.name)} ${it.size ? `(${escapeHtml(I18n.sizeName(it.size))})` : ''} ×${it.qty}</span><strong>${formatMoney((Number(it.price) || 0) * (Number(it.qty) || 1))}</strong></div>`
    ).join('');

    const ordBranchObj = config.branches.find(b => b.id === ord.branchId);
    const ordBranchDisp = ordBranchObj ? I18n.branchName(ordBranchObj) : ord.branchName;

    $('trackModalBody').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div>
          <strong style="font-size:18px;color:var(--brand-green-900)">${I18n.t('trackOrderNum')} ${escapeHtml(ord.id)}</strong>
          <div style="font-size:12.5px;color:var(--ink-500)">📍 ${I18n.t('branchPrefix')}${escapeHtml(ordBranchDisp)} · ${new Date(ord.at).toLocaleTimeString(I18n.getLang() === 'en' ? 'en-US' : 'ar-EG', { hour: '2-digit', minute: '2-digit' })}</div>
        </div>
        <span class="status-pill ${ord.status === 'cancelled' ? 'closed' : 'open'}">${ord.status === 'cancelled' ? I18n.t('trackCancelled') : (steps[Math.max(0, curRank)].label)}</span>
      </div>
      <div class="track-steps">${stepsHtml}</div>
      ${ord.loyaltyEarned ? `<div class="upsell-nudge" style="background:var(--brand-green-50);border-color:var(--brand-green-600);color:var(--brand-green-900)">${I18n.t('trackCongratsPts')} <strong>+${ord.loyaltyEarned} ${I18n.t('pointsWord')}</strong></div>` : ''}
      <div class="summary-box">
        ${itemsHtml}
        <div class="summary-line total"><span>${I18n.t('finalTotalLabel')}</span><span>${formatMoney(ord.total)}</span></div>
      </div>
      <div style="font-size:12px;color:var(--ink-500);text-align:center">${I18n.t('trackLiveNote')}</div>
    `;

    const waHref = waUrlOptional || Store.buildWaUrl(
      (ordBranchObj || currentBranch).whatsapp,
      `مرحباً عصير مكة — بخصوص الطلب رقم ${ord.id}`
    );
    $('trackModalFooter').innerHTML = `
      <button type="button" class="mini-btn" id="refreshTrackBtn">${I18n.t('trackRefreshBtn')}</button>
      <a class="btn-wa" href="${escapeHtml(waHref)}" target="_blank" rel="noopener" style="flex:1">${I18n.t('trackWaFollow')}</a>
    `;
    $('refreshTrackBtn').onclick = () => openTrackModal(id, waHref);

    openModal('trackModal');
  }

  // ===== Cart & Checkout =====
  function addToCart(entry) {
    const cart = Store.getCart(currentBranch.id);
    const addonKey = (entry.addons || []).map(a => a.name).sort().join(',');
    const existing = cart.find(c =>
      c.itemId === entry.itemId &&
      c.size === entry.size &&
      (c.notes || '') === (entry.notes || '') &&
      (c.addons || []).map(a => a.name).sort().join(',') === addonKey
    );
    if (existing) existing.qty += entry.qty;
    else cart.push(entry);

    Store.saveCart(currentBranch.id, cart);
    renderCart();
    Store.toast(
      I18n.getLang() === 'en'
        ? `Added "${I18n.translateFoodName(entry.name)}" to cart`
        : `تمت إضافة "${entry.name}" إلى سلة فرع ${currentBranch.name}`,
      'success'
    );
  }

  function showToast(m) { if (window.Store && Store.toast) Store.toast(m); } function getSelectedZone() { return branchZones.find(x => x.id === selectedZoneId) || null; } function loadBranchZones(branchId) { branchZones = []; selectedZoneId = ''; zoneOutOfCoverage = false; let tries = 0; (function attempt() { if (!window.MakkaSupabase || !MakkaSupabase.isConnected() || typeof MakkaSupabase.fetchDeliveryZones !== 'function') { if (tries++ < 25) setTimeout(attempt, 1000); return; } MakkaSupabase.fetchDeliveryZones(branchId, false).then(zones => { branchZones = zones || []; renderDeliveryZoneBox(); renderCart(); }).catch(() => {}); })(); } function ensureZoneBox() { let box = document.getElementById('deliveryZoneBox'); if (box) return box; const anchor = document.getElementById('cartSummaryBox'); if (!anchor || !anchor.parentNode) return null; box = document.createElement('div'); box.id = 'deliveryZoneBox'; box.style.cssText = 'margin:12px 0;padding:12px;border:1px solid #e7e5e4;border-radius:12px;background:#fffdf7'; box.innerHTML = '<label style="display:block;font-weight:800;margin-bottom:6px">🗺️ منطقة التوصيل</label>' + '<input type="search" id="zoneSearchInput" placeholder="🔍 ابحث عن منطقتك..." style="width:100%;padding:9px;border:1px solid #d6d3d1;border-radius:9px;margin-bottom:8px">' + '<select id="zoneSelect" style="width:100%;padding:9px;border:1px solid #d6d3d1;border-radius:9px;margin-bottom:8px"></select>' + '<button type="button" id="zoneGpsBtn" style="width:100%;margin-bottom:8px;padding:9px;border-radius:9px;border:1px solid #d6d3d1;background:#fff;font-weight:700">📍 اقترح منطقتي حسب موقعي (GPS)</button>' + '<div id="zoneMsg" style="font-size:13px"></div>'; anchor.parentNode.insertBefore(box, anchor); document.getElementById('zoneSearchInput').addEventListener('input', () => { fillZoneOptions(); }); const sel = document.getElementById('zoneSelect'); sel.addEventListener('change', () => { if (sel.value === '__out__') { zoneOutOfCoverage = true; selectedZoneId = ''; } else { zoneOutOfCoverage = false; selectedZoneId = sel.value; } renderCart(); }); document.getElementById('zoneGpsBtn').addEventListener('click', suggestZoneByGps); return box; } function fillZoneOptions() { const sel = document.getElementById('zoneSelect'); if (!sel) return; const q = (document.getElementById('zoneSearchInput').value || '').trim(); const fee = typeof currentBranch.deliveryFee === 'number' ? currentBranch.deliveryFee : 0; let html = ''; if (!branchZones.length) { html = '<option value="">رسوم الفرع الحالية: ' + fee + ' ج.م (لا توجد مناطق محددة بعد)</option>'; } else { html = '<option value="">اختر منطقة التوصيل...</option>'; branchZones.filter(z => !q || z.name.indexOf(q) > -1).forEach(z => { html += '<option value="' + z.id + '">' + escapeHtml(z.name) + ' — توصيل ' + z.fee + ' ج.م' + (z.min_order > 0 ? ' (حد أدنى ' + z.min_order + ')' : '') + (z.free_from > 0 ? ' (مجاني من ' + z.free_from + ')' : '') + '</option>'; }); html += '<option value="__out__">منطقة أخرى / خارج التغطية</option>'; } sel.innerHTML = html; sel.value = zoneOutOfCoverage ? '__out__' : selectedZoneId; } function renderDeliveryZoneBox() { const box = ensureZoneBox(); if (!box) return; if (deliveryMode !== 'delivery') { box.style.display = 'none'; return; } box.style.display = ''; const hasZones = branchZones.length > 0; document.getElementById('zoneSearchInput').style.display = hasZones ? '' : 'none'; document.getElementById('zoneGpsBtn').style.display = hasZones ? '' : 'none'; fillZoneOptions(); const msg = document.getElementById('zoneMsg'); const z = getSelectedZone(); const totals = computeCartTotals(Store.getCart(currentBranch.id)); if (zoneOutOfCoverage) { msg.innerHTML = '<div style="color:#b91c1c;font-weight:800">⚠️ منطقتك خارج نطاق التوصيل حاليًا. اختر «استلام من الفرع» أو منطقة مغطاة لإتمام طلب التوصيل.</div>'; } else if (z) { if (z.free_from > 0 && totals.subtotal >= z.free_from) msg.innerHTML = '<div style="color:#15803d;font-weight:800">🎉 التوصيل مجاني: قيمة طلبك بلغت حد التوصيل المجاني لهذه المنطقة (' + z.free_from + ' ج.م).</div>'; else if (z.min_order > 0 && totals.subtotal < z.min_order) msg.innerHTML = '<div style="color:#b45309;font-weight:800">تنبيه: الحد الأدنى لهذه المنطقة ' + z.min_order + ' ج.م وقيمة طلبك الآن ' + totals.subtotal + ' ج.م.</div>'; else msg.innerHTML = '<div style="color:#14532d;font-weight:700">منطقة التوصيل: ' + escapeHtml(z.name) + ' — رسوم التوصيل ' + totals.deliveryFee + ' ج.م</div>'; } else { msg.innerHTML = hasZones ? '<div style="color:#57534e">اختر منطقتك لحساب رسوم التوصيل بدقة.</div>' : ''; } } function suggestZoneByGps() { if (!navigator.geolocation) { showToast('⚠️ متصفحك لا يدعم تحديد الموقع'); return; } if (!branchZones.length) { showToast('لا توجد مناطق محددة لهذا الفرع بعد'); return; } showToast('📍 جارٍ تحديد موقعك...'); navigator.geolocation.getCurrentPosition(pos => { const lat = pos.coords.latitude; const lng = pos.coords.longitude; const withCoords = branchZones.filter(z => typeof z.lat === 'number' && typeof z.lng === 'number'); if (!withCoords.length) { showToast('لا توجد مناطق بإحداثيات محددة لهذا الفرع بعد — اختر منطقتك يدويًا'); return; } const inside = withCoords.filter(z => z.radius_km > 0 && Store.distanceKm(lat, lng, z.lat, z.lng) <= z.radius_km); let best = inside[0] || null; if (!best) { let bd = Infinity; withCoords.forEach(z => { const d = Store.distanceKm(lat, lng, z.lat, z.lng); if (d < bd) { bd = d; best = z; } }); } if (!best) return; const ok = confirm('أقرب منطقة توصيل لموقعك: ' + best.name + ' (رسوم ' + best.fee + ' ج.م). هل تطبّقها على طلبك؟'); if (ok) { selectedZoneId = best.id; zoneOutOfCoverage = false; renderCart(); } }, () => { showToast('تعذر تحديد موقعك — اختر منطقتك يدويًا'); }); } function computeCartTotals(cart) {
    let subtotal = 0;
    let count = 0;
    cart.forEach(it => {
      const addonsSum = (it.addons || []).reduce((s, a) => s + Number(a.price || 0), 0);
      subtotal += (Number(it.unitPrice) + addonsSum) * Number(it.qty);
      count += Number(it.qty);
    });

    let deliveryFee = (deliveryMode === 'delivery' && typeof currentBranch.deliveryFee === 'number')
      ? currentBranch.deliveryFee
      : 0;

    if (deliveryMode === 'delivery') { const _zone = branchZones.find(x => x.id === selectedZoneId); if (_zone) deliveryFee = (_zone.free_from > 0 && subtotal >= _zone.free_from) ? 0 : (Number(_zone.fee) || 0); } let discount = 0;
    if (appliedPromo && subtotal >= (appliedPromo.minOrder || 0)) {
      discount = appliedPromo.type === 'percent'
        ? Math.round(subtotal * (appliedPromo.value / 100))
        : Math.min(subtotal, appliedPromo.value);
    }

    let loyaltyRedeemed = 0;
    if (redeemLoyalty && checkoutCustomer) {
      const availEgp = Store.pointsToEgp(checkoutCustomer.points);
      loyaltyRedeemed = Math.min(availEgp, Math.max(0, subtotal - discount));
    }

    const total = Math.max(0, subtotal + deliveryFee - discount - loyaltyRedeemed);
    return { count, subtotal, deliveryFee, discount, loyaltyRedeemed, total };
  }

  function renderCartSummaryOnly() {
    const cart = Store.getCart(currentBranch.id);
    const { count, subtotal, deliveryFee, discount, loyaltyRedeemed, total } = computeCartTotals(cart);
    $('navCartCount').textContent = count;
    $('fcbCount').textContent = count;
    $('fcbTotal').textContent = formatMoney(total);
    if (!$('cartSummaryBox')) return; setTimeout(renderDeliveryZoneBox, 0);
    $('cartSummaryBox').innerHTML = `
      <div class="summary-line"><span>${I18n.t('subtotalLabel')} (${count})</span><strong>${formatMoney(subtotal)}</strong></div>
      <div class="summary-line"><span>${deliveryMode === 'delivery' ? I18n.t('deliveryLabel') : I18n.t('modePickup')}</span><strong>${deliveryMode === 'delivery' ? formatMoney(deliveryFee) : I18n.t('pickupFree')}</strong></div>
      ${discount > 0 ? `<div class="summary-line" style="color:var(--mango-600)"><span>${I18n.t('discountLabel')} (${escapeHtml(appliedPromo.code)})</span><strong>− ${formatMoney(discount)}</strong></div>` : ''}
      ${loyaltyRedeemed > 0 ? `<div class="summary-line" style="color:var(--brand-green-700)"><span>🏆 ${I18n.t('loyaltyDiscountLabel')}</span><strong>− ${formatMoney(loyaltyRedeemed)}</strong></div>` : ''}
      <div class="summary-line total"><span>${I18n.t('finalTotalLabel')}</span><span>${formatMoney(total)}</span></div>
    `;
  }

  function renderCart() {
    if (!currentBranch) return;
    const cart = Store.getCart(currentBranch.id);
    const { count, subtotal, total } = computeCartTotals(cart);

    $('navCartCount').textContent = count;
    $('fcbCount').textContent = count;
    $('fcbTotal').textContent = formatMoney(total);
    $('floatingCartBar').classList.toggle('visible', count > 0);

    $('modeDeliveryBtn').classList.toggle('active', deliveryMode === 'delivery');
    $('modePickupBtn').classList.toggle('active', deliveryMode === 'pickup');
    $('custAddressWrap').style.display = deliveryMode === 'delivery' ? 'flex' : 'none';

    const listEl = $('cartItemsList');
    if (!cart.length) {
      listEl.innerHTML = `<div class="empty-state"><strong>${I18n.t('cartEmptyTitle')}</strong><p>${I18n.t('cartEmptySub')} ${escapeHtml(I18n.branchName(currentBranch))}</p></div>`;
      $('cartCheckoutFields').style.display = 'none';
      $('cartDrawerFooter').style.display = 'none';
      if ($('smartUpsellWrap')) $('smartUpsellWrap').style.display = 'none';
      return;
    }

    $('cartCheckoutFields').style.display = 'block';
    $('cartDrawerFooter').style.display = 'flex';

    listEl.innerHTML = cart.map((it, idx) => {
      const addonsSum = (it.addons || []).reduce((s, a) => s + Number(a.price || 0), 0);
      const lineTotal = (Number(it.unitPrice) + addonsSum) * Number(it.qty);
      const addonsStr = (it.addons || []).length
        ? (I18n.getLang() === 'en' ? 'Add-ons: ' : 'إضافات: ') + it.addons.map(a => `${a.name} (+${a.price})`).join('، ')
        : '';
      return `
        <div class="cart-row">
          <div class="cart-row-info">
            <strong>${escapeHtml(I18n.getLang() === 'en' ? I18n.translateFoodName(it.name) : it.name)} ${it.size ? `(${escapeHtml(I18n.sizeName(it.size))})` : ''}</strong>
            ${addonsStr ? `<div class="cart-row-sub">${escapeHtml(addonsStr)}</div>` : ''}
            ${it.notes ? `<div class="cart-row-sub">${escapeHtml(it.notes)}</div>` : ''}
            <div class="cart-row-price">${formatMoney(lineTotal)}</div>
          </div>
          <div class="qty-stepper">
            <button type="button" data-cart-dec="${idx}">−</button>
            <span>${it.qty}</span>
            <button type="button" data-cart-inc="${idx}">+</button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-cart-inc]').forEach(btn => {
      btn.onclick = () => {
        const c = Store.getCart(currentBranch.id);
        c[+btn.dataset.cartInc].qty++;
        Store.saveCart(currentBranch.id, c);
        renderCart();
      };
    });
    listEl.querySelectorAll('[data-cart-dec]').forEach(btn => {
      btn.onclick = () => {
        const c = Store.getCart(currentBranch.id);
        const i = +btn.dataset.cartDec;
        c[i].qty--;
        if (c[i].qty < 1) c.splice(i, 1);
        Store.saveCart(currentBranch.id, c);
        renderCart();
      };
    });

    renderSmartUpsells(cart, subtotal);
    renderPaymentDetails();
    renderCartSummaryOnly();
    refreshCheckoutLoyalty();
  }

  function applyPromoCode() {
    const code = ($('promoCodeInput').value || '').trim().toUpperCase();
    const fb = $('promoFeedback');
    if (!code) {
      appliedPromo = null;
      fb.textContent = '';
      renderCart();
      return;
    }
    const found = (config.promos || []).find(p =>
      p.active &&
      p.code.toUpperCase() === code &&
      (!p.branchId || p.branchId === 'all' || p.branchId === currentBranch.id)
    );
    if (!found) {
      appliedPromo = null;
      fb.style.color = 'var(--danger)';
      fb.textContent = I18n.t('promoInvalid');
      renderCart();
      return;
    }
    const cart = Store.getCart(currentBranch.id);
    const { subtotal } = computeCartTotals(cart);
    if (found.minOrder && subtotal < found.minOrder) {
      appliedPromo = null;
      fb.style.color = 'var(--warning)';
      fb.textContent = `${I18n.t('promoMinPrefix')} ${formatMoney(found.minOrder)}`;
      renderCart();
      return;
    }
    appliedPromo = found;
    fb.style.color = 'var(--brand-green-700)';
    fb.textContent = `${I18n.t('promoApplied')} ${I18n.promoTitle(found)}`;
    renderCart();
  }

  function submitOrderViaWhatsApp() {
    const cart = Store.getCart(currentBranch.id);
    if (!cart.length) return;
    const custName = ($('custName').value || '').trim() || 'عميل عصير مكة';
    const custPhone = Store.normalizePhone(($('custPhone').value || '').trim());
    const custAddress = ($('custAddress').value || '').trim(); if (deliveryMode === 'delivery' && branchZones.length) { const _z = getSelectedZone(); if (zoneOutOfCoverage) { Store.toast('⚠️ منطقتك خارج نطاق التوصيل. اختر «استلام من الفرع» أو منطقة مغطاة.'); return; } if (!_z) { Store.toast('⚠️ اختر منطقة التوصيل من قائمة المناطق أولاً'); const _s = document.getElementById('zoneSearchInput'); if (_s) _s.focus(); return; } const _sub = computeCartTotals(cart).subtotal; if (_z.min_order > 0 && _sub < _z.min_order) { Store.toast('⚠️ الحد الأدنى لطلب هذه المنطقة ' + _z.min_order + ' ج.م'); return; } }

    if (deliveryMode === 'delivery' && !custAddress) {
      Store.toast(I18n.getLang() === 'en' ? 'Please enter your delivery address first' : 'من فضلك أدخل عنوان التوصيل أولاً', 'warning');
      $('custAddress').focus();
      return;
    }

    const { subtotal, deliveryFee, discount, loyaltyRedeemed, total } = computeCartTotals(cart);
    const earnedPoints = custPhone.length >= 10 ? Store.calcEarnedPoints(subtotal) : 0;
    // Note: Guest client NEVER writes directly to makka_customers in Supabase (protected by RLS);
    // points are credited in Supabase by Owner / secure RPC upon order confirmation.
    if (custPhone.length >= 10) {
      Store.applyOrderLoyalty(custPhone, custName, currentBranch.id, subtotal, loyaltyRedeemed, false);
    }

    const savedOrder = Store.recordOrder({
      branchId: currentBranch.id,
      branchName: currentBranch.name,
      mode: deliveryMode,
      paymentMethod,
      paymentRef: paymentRef.trim(), deliveryZoneId: deliveryMode === 'delivery' && getSelectedZone() ? getSelectedZone().id : null, deliveryZoneName: deliveryMode === 'delivery' && getSelectedZone() ? getSelectedZone().name : '', deliveryZoneFee: deliveryFee,
      customerName: custName,
      customerPhone: custPhone,
      customerAddress: custAddress,
      items: cart.map(it => ({
        name: it.name,
        size: it.size,
        categoryId: it.categoryId,
        categoryName: it.categoryName,
        price: it.unitPrice,
        qty: it.qty,
        addons: it.addons || [],
        notes: it.notes || ''
      })),
      subtotal,
      deliveryFee,
      discount,
      promoCode: appliedPromo ? appliedPromo.code : '',
      loyaltyRedeemed,
      loyaltyEarned: earnedPoints,
      total
    });

    const payAr = { cash: 'كاش عند الاستلام 💵', instapay: 'إنستا باي ⚡', wallet: 'محفظة إلكترونية 📱', card: 'بطاقة بنكية / Paymob 💳' };
    const lines = [
      `🧃 *طلب جديد — عصير مكة*`,
      `🔖 رقم الطلب: *${savedOrder.id}*`,
      `📍 الفرع: *${currentBranch.name}*`, ...(deliveryMode === 'delivery' && getSelectedZone() ? [`🗺️ منطقة التوصيل: *${getSelectedZone().name}* (رسوم ${deliveryFee} ج.م)`] : []),
      `📦 طريقة الاستلام: *${deliveryMode === 'delivery' ? 'توصيل للمنزل 🚚' : 'استلام من الفرع 🏪'}*`,
      `💳 طريقة الدفع: *${payAr[paymentMethod] || 'كاش'}*`
    ];
    if (paymentRef.trim()) lines.push(`🧾 مرجع الدفع: ${paymentRef.trim()}`);
    lines.push(`👤 الاسم: ${custName}`);
    if (custPhone) lines.push(`📱 الموبايل: ${custPhone}`);
    if (deliveryMode === 'delivery' && custAddress) lines.push(`🏠 العنوان: ${custAddress}`);
    lines.push('', '📋 *تفاصيل الطلب:*');

    cart.forEach((it, i) => {
      const addonsSum = (it.addons || []).reduce((s, a) => s + Number(a.price || 0), 0);
      const lineTotal = (Number(it.unitPrice) + addonsSum) * Number(it.qty);
      lines.push(`${i + 1}. ${it.name}${it.size ? ` (${it.size})` : ''} × ${it.qty} = *${lineTotal} ج.م*`);
      if (it.addons && it.addons.length) lines.push(`   ↳ إضافات: ${it.addons.map(a => a.name).join('، ')}`);
      if (it.notes) lines.push(`   ↳ ملاحظة: ${it.notes}`);
    });

    lines.push('');
    lines.push(`💵 المجموع الفرعي: ${subtotal} ج.م`);
    if (deliveryMode === 'delivery') lines.push(`🚚 رسوم التوصيل: ${deliveryFee} ج.م`);
    if (discount > 0) lines.push(`🎁 خصم (${appliedPromo.code}): -${discount} ج.م`);
    if (loyaltyRedeemed > 0) lines.push(`🏆 كاش باك نقاط الولاء: -${loyaltyRedeemed} ج.م`);
    lines.push(`✅ *الإجمالي المطلوب: ${total} ج.م*`);
    if (earnedPoints > 0) lines.push(`⭐ نقاط الولاء المحتسبة: +${earnedPoints} نقطة (تُعتمد من الفرع)`);

    const waUrl = Store.buildWaUrl(currentBranch.whatsapp, lines.join('\n'));
    Store.saveCart(currentBranch.id, []);
    appliedPromo = null;
    redeemLoyalty = false;
    paymentRef = '';
    renderCart();
    closeCartDrawer();
    updateTrackBadges();
    Store.toast(`تم تسجيل الطلب ${savedOrder.id} بنجاح!`, 'success');
    openTrackModal(savedOrder.id, waUrl);
    window.open(waUrl, '_blank', 'noopener');
  }

  // ===== Branches Grid & Zone Filters =====
  function getUniqueZones() {
    const counts = new Map();
    (config.branches || []).forEach(b => {
      const z = (b.zone || 'أخرى').trim();
      counts.set(z, (counts.get(z) || 0) + 1);
    });
    return Array.from(counts.entries());
  }

  function renderZonePills(containerEl, activeZone, onSelect) {
    if (!containerEl) return;
    const zones = getUniqueZones();
    const total = (config.branches || []).length;
    let html = `
      <button type="button" class="zone-pill ${activeZone === 'all' ? 'active' : ''}" data-zone="all">
        <span>${I18n.t('allZones')}</span>
        <span class="zcnt">${total}</span>
      </button>
    `;
    zones.forEach(([zName, cnt]) => {
      html += `
        <button type="button" class="zone-pill ${activeZone === zName ? 'active' : ''}" data-zone="${escapeHtml(zName)}">
          <span>${escapeHtml(I18n.zoneName(zName))}</span>
          <span class="zcnt">${cnt}</span>
        </button>
      `;
    });
    containerEl.innerHTML = html;
    containerEl.querySelectorAll('.zone-pill').forEach(btn => {
      btn.onclick = () => onSelect(btn.dataset.zone);
    });
  }

  function renderSectionBranches() {
    renderZonePills($('branchesSectionZones'), activeSectionZone, (z) => {
      activeSectionZone = z;
      renderSectionBranches();
    });
    renderBranchesGrid($('branchesGrid'), '', activeSectionZone);
  }

  function renderModalBranches() {
    renderZonePills($('branchModalZones'), activeModalZone, (z) => {
      activeModalZone = z;
      renderModalBranches();
    });
    renderBranchesGrid($('branchModalList'), ($('branchSearchInput') && $('branchSearchInput').value) || '', activeModalZone);
  }

  function renderBranchesGrid(targetEl, filterText, zoneFilter) {
    if (!targetEl) return;
    const q = (filterText || '').trim().toLowerCase();
    const zf = zoneFilter || 'all';
    const list = config.branches.filter(b => {
      if (zf !== 'all' && (b.zone || 'أخرى').trim() !== zf) return false;
      if (!q) return true;
      return b.name.toLowerCase().includes(q) ||
             I18n.branchName(b).toLowerCase().includes(q) ||
             (b.address || '').toLowerCase().includes(q) ||
             (b.zone || '').toLowerCase().includes(q);
    });

    if (!list.length) {
      targetEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><strong>${I18n.t('noResultsTitle')}</strong><p>${I18n.t('noResultsSub')}</p></div>`;
      return;
    }

    targetEl.innerHTML = list.map(b => {
      const st = Store.getBranchStatus(b);
      const tier = getTierMeta(b.priceTier);
      const isSel = currentBranch && currentBranch.id === b.id;
      const dist = userDistances[b.id];
      const mapHref = b.lat && b.lng
        ? `https://www.google.com/maps/search/?api=1&query=${b.lat},${b.lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('عصير مكة ' + b.name)}`;

      return `
        <div class="branch-card ${isSel ? 'selected' : ''}" data-pick-branch="${escapeHtml(b.id)}">
          <div class="branch-card-top">
            <div>
              <h4>${escapeHtml(I18n.branchName(b))} ${isSel ? '✓' : ''}</h4>
              <span style="font-size:12px;color:var(--ink-500);font-weight:700">${escapeHtml(I18n.zoneName(b.zone || ''))}${dist != null ? ` · ${dist.toFixed(1)} km` : ''}</span>
            </div>
            <span class="status-pill ${st.cls}">${st.open ? I18n.t('openNow') : I18n.t('closedNow')}</span>
          </div>
          <p class="branch-card-addr">📍 ${escapeHtml(I18n.branchAddress(b))}</p>
          <div class="branch-card-meta">
            <span class="branch-tier-tag ${b.priceTier === 'sahel' ? 'sahel' : ''}">🏷️ ${escapeHtml(I18n.getLang() === 'en' ? (b.priceTier === 'sahel' ? 'Sahel' : 'Standard') : tier.short)}</span>
            <span class="branch-card-wa">💬 ${escapeHtml(b.whatsapp)}</span>
            ${typeof b.deliveryFee === 'number' ? `<span>🚚 ${b.deliveryFee} ${I18n.t('currencyShort')}</span>` : ''}
          </div>
          <div class="branch-card-actions">
            <button type="button" class="mini-btn green" data-pick-branch="${escapeHtml(b.id)}">${I18n.t('browseMenu')}</button>
            <a class="mini-btn" href="${escapeHtml(mapHref)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${I18n.t('mapBtn')}</a>
            <button type="button" class="mini-btn" data-copy-branch-url="${escapeHtml(b.id)}" onclick="event.stopPropagation()">${I18n.t('copyLink')}</button>
          </div>
        </div>
      `;
    }).join('');

    targetEl.querySelectorAll('[data-pick-branch]').forEach(el => {
      el.onclick = (ev) => {
        ev.stopPropagation();
        const b = config.branches.find(x => x.id === el.dataset.pickBranch);
        if (b) {
          selectBranch(b, true);
          closeModal('branchModal');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      };
    });

    targetEl.querySelectorAll('[data-copy-branch-url]').forEach(btn => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const url = Store.getBranchDirectUrl(btn.dataset.copyBranchUrl);
        if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
        Store.toast(I18n.getLang() === 'en' ? 'Branch link copied!' : 'تم نسخ الرابط المباشر للفرع!', 'success');
      };
    });
  }

  function findNearestBranch() {
    if (!navigator.geolocation) {
      Store.toast('المتصفح لا يدعم تحديد الموقع الجغرافي', 'error');
      return;
    }
    Store.toast('جارٍ تحديد أقرب فرع لموقعك...', 'success');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const withCoords = config.branches.filter(b => typeof b.lat === 'number' && typeof b.lng === 'number' && b.active !== false);
        if (!withCoords.length) return;
        withCoords.forEach(b => {
          userDistances[b.id] = Store.distanceKm(pos.coords.latitude, pos.coords.longitude, b.lat, b.lng);
        });
        withCoords.sort((a, b) => userDistances[a.id] - userDistances[b.id]);
        const nearest = withCoords[0];
        selectBranch(nearest, false);
        Store.toast(`أقرب فرع لك هو فرع ${nearest.name} (${userDistances[nearest.id].toFixed(1)} كم)`, 'success');
        closeModal('branchModal');
      },
      () => Store.toast('تعذّر الوصول لموقعك — يرجى اختيار الفرع يدوياً', 'warning'),
      { timeout: 8000 }
    );
  }

  // ===== Modal & Drawer Helpers =====
  function openModal(id) { $(id).classList.add('open'); document.body.style.overflow = 'hidden'; }
  function closeModal(id) { $(id).classList.remove('open'); document.body.style.overflow = ''; }
  function openCartDrawer() { renderCart(); $('cartDrawer').classList.add('open'); document.body.style.overflow = 'hidden'; }
  function closeCartDrawer() { $('cartDrawer').classList.remove('open'); document.body.style.overflow = ''; }

  // ===== Event Wiring =====
  function wireEvents() {
    $('langToggleBtn').onclick = () => {
      I18n.toggleLang();
      syncLanguageUI();
    };

    $('openBranchModalBtn').onclick = () => { renderModalBranches(); openModal('branchModal'); };
    $('heroChangeBranchBtn').onclick = $('openBranchModalBtn').onclick;
    $('mobileBranchBtn').onclick = $('openBranchModalBtn').onclick;
    $('branchSearchInput').oninput = () => renderModalBranches();

    $('nearestBranchBtn').onclick = findNearestBranch;
    $('nearestBranchBtn2').onclick = findNearestBranch;
    $('modalNearestBtn').onclick = findNearestBranch;

    // Loyalty modal
    const openLoy = () => {
      if ($('custPhone') && $('custPhone').value && !$('loyaltyLookupPhone').value) {
        $('loyaltyLookupPhone').value = $('custPhone').value;
      }
      openModal('loyaltyModal');
      if ($('loyaltyLookupPhone').value.length >= 10) lookupLoyaltyInModal();
    };
    if ($('openLoyaltyTopBtn')) $('openLoyaltyTopBtn').onclick = openLoy;
    if ($('mobileLoyaltyBtn')) $('mobileLoyaltyBtn').onclick = openLoy;
    $('loyaltyLookupBtn').onclick = lookupLoyaltyInModal;

    // Live Order Tracking
    if ($('heroTrackOrderBtn')) $('heroTrackOrderBtn').onclick = () => openTrackModal();
    if ($('openTrackTopBtn')) $('openTrackTopBtn').onclick = () => openTrackModal();

    $('openQrModalBtn').onclick = () => openModal('qrModal');
    $('copyQrLinkBtn').onclick = () => {
      const url = Store.getBranchDirectUrl(currentBranch.id);
      if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
      Store.toast('تم نسخ رابط الفرع المباشر!', 'success');
    };

    $('openCartBtn').onclick = openCartDrawer;
    $('floatingCartBar').onclick = openCartDrawer;
    $('closeCartBtn').onclick = closeCartDrawer;
    $('cartDrawer').onclick = (e) => { if (e.target === $('cartDrawer')) closeCartDrawer(); };

    $('modeDeliveryBtn').onclick = () => { deliveryMode = 'delivery'; renderCart(); };
    $('modePickupBtn').onclick = () => { deliveryMode = 'pickup'; renderCart(); };

    // Electronic payment options
    $('paymentMethodGrid').querySelectorAll('.pay-opt-btn').forEach(btn => {
      btn.onclick = () => {
        paymentMethod = btn.dataset.pay;
        renderPaymentDetails();
      };
    });

    // Live phone loyalty lookup while typing in checkout
    let phoneTimer = null;
    $('custPhone').oninput = () => {
      clearTimeout(phoneTimer);
      phoneTimer = setTimeout(refreshCheckoutLoyalty, 350);
    };

    $('applyPromoBtn').onclick = applyPromoCode;
    $('clearCartBtn').onclick = () => {
      Store.saveCart(currentBranch.id, []);
      appliedPromo = null;
      redeemLoyalty = false;
      renderCart();
      Store.toast('تم إفراغ السلة', 'success');
    };
    $('submitOrderWaBtn').onclick = submitOrderViaWhatsApp;

    // Product modal controls
    $('pmQtyDec').onclick = () => { if (modalQty > 1) { modalQty--; $('pmQtyVal').textContent = modalQty; updateProductModalTotal(); } };
    $('pmQtyInc').onclick = () => { modalQty++; $('pmQtyVal').textContent = modalQty; updateProductModalTotal(); };
    $('pmAddBtn').onclick = () => {
      if (!modalItem || !modalSelectedSize) return;
      const addons = (menuData.quickAddons || [])
        .filter(ad => modalSelectedAddons.has(ad.id))
        .map(ad => ({ name: ad.name, price: Store.getEffectiveAddonPrice(ad, currentBranch) }));
      addToCart({
        itemId: modalItem.item.id,
        name: modalItem.item.name,
        categoryId: modalItem.cat.id,
        categoryName: modalItem.cat.name,
        size: modalSelectedSize.label,
        unitPrice: modalSelectedSize.price,
        addons,
        notes: ($('pmNotes').value || '').trim(),
        qty: modalQty
      });
      closeModal('productModal');
    };

    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.onclick = () => closeModal(btn.dataset.closeModal);
    });
    document.querySelectorAll('.modal-backdrop').forEach(bd => {
      bd.onclick = (e) => { if (e.target === bd) closeModal(bd.id); };
    });

    $('menuSearchInput').oninput = (e) => { searchQuery = e.target.value || ''; renderMenu(); };
    $('quickFilters').querySelectorAll('.qfilter-btn').forEach(btn => {
      btn.onclick = () => {
        activeQuickFilter = btn.dataset.qf;
        $('quickFilters').querySelectorAll('.qfilter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderMenu();
      };
    });

    // Live Sync (Supabase Realtime + Cross-Tab)
    Store.onSync(async (ev) => {
      if (ev && ev.type === 'cloud_status') {
        const lbl = $('footerCloudStatus');
        if (lbl) lbl.textContent = ev.status === 'connected' ? I18n.t('footerCloudOnline') : I18n.t('footerCloudLocal');
        return;
      }
      if (ev && ev.type === 'order_status_updated') {
        const oid = (ev.payload && (ev.payload.id || ev.payload.orderId)) || '';
        const st = (ev.payload && ev.payload.status) || '';
        if (oid && oid === Store.getLastOrderId()) {
          const stAr = { confirmed: 'تم تأكيد طلبك ✅', preparing: 'جاري تحضير طلبك الآن 🍹', out_for_delivery: 'طلبك خرج مع المندوب 🛵', completed: 'تم تسليم طلبك بالهنا والشفا 🎉' };
          if (stAr[st]) {
            Store.toast(`تحديث طلبك ${oid}: ${stAr[st]}`, 'success');
            pushLocalNotification(`عصير مكة — طلب ${oid}`, stAr[st]);
          }
          if ($('trackModal').classList.contains('open')) openTrackModal(oid);
          updateTrackBadges();
        }
        return;
      }

      config = Store.getConfig();
      menuData = await Store.loadMenuData();
      const updatedBranch = config.branches.find(b => b.id === (currentBranch && currentBranch.id)) || config.branches[0];
      selectBranch(updatedBranch, false);
    });
  }

  async function init() {
    setupPwa();
    wireEvents();
    I18n.applyDomLang();
    if ($('langToggleBtn')) $('langToggleBtn').textContent = I18n.getLang() === 'en' ? 'عربي' : 'EN';

    try {
      menuData = await Store.loadMenuData();
      const initial = resolveInitialBranch();
      selectBranch(initial, false);
      updateTrackBadges();

      // Connect to Supabase Realtime asynchronously (zero blocking!)
      Store.initCloud().then((ok) => {
        const lbl = $('footerCloudStatus');
        if (lbl) lbl.textContent = ok ? I18n.t('footerCloudOnline') : I18n.t('footerCloudLocal');
      });
    } catch (err) {
      console.error(err);
      $('menuContainer').innerHTML = `<div class="empty-state"><strong>تعذّر تحميل بيانات المنيو</strong><p>حاول إعادة تحميل الصفحة.</p></div>`;
    }
  }

  init();
})();
