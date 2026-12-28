/**
 * Makka Juice Alexandria — Customer Menu Controller
 * Handles branch switching, GPS nearest branch, dynamic per-branch pricing & stock,
 * product customization with toppings, promo codes, cart drawer, and WhatsApp order dispatch.
 */
(function () {
  const Store = window.MakkaStore;
  const SWEET_CATS = new Set(['kunafa', 'boxes', 'desserts', 'hot-desserts', 'icecream']);

  let config = Store.getConfig();
  let menuData = null;
  let currentBranch = null;
  let activeCategory = 'all';
  let activeQuickFilter = 'all';
  let searchQuery = '';
  let activeSectionZone = 'all';
  let activeModalZone = 'all';
  let deliveryMode = 'delivery';
  let appliedPromo = null;
  let userDistances = {}; // branchId -> km

  // Product modal state
  let modalItem = null;
  let modalSelectedSize = null;
  let modalSelectedAddons = new Set();
  let modalQty = 1;

  // DOM refs
  const $ = (id) => document.getElementById(id);

  function getTierMeta(tierId) {
    if (!menuData || !menuData.priceTiers) return { name: 'أسعار الإسكندرية', short: 'الإسكندرية' };
    return menuData.priceTiers.find(t => t.id === tierId) || menuData.priceTiers[0];
  }

  function formatMoney(n) {
    const val = Number(n) || 0;
    return (Number.isInteger(val) ? val : val.toFixed(1)) + ' ج.م';
  }

  const ASSET_VER = '2026.3';
  function imgSrc(p) {
    if (!p) return '';
    return p.includes('?') ? p : (p + '?v=' + ASSET_VER);
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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
    currentBranch = branch;
    appliedPromo = null;
    if ($('promoCodeInput')) $('promoCodeInput').value = '';
    if ($('promoFeedback')) $('promoFeedback').textContent = '';

    try { localStorage.setItem(Store.KEYS.SELECTED_BRANCH, branch.id); } catch (e) {}

    // Update URL query cleanly without reload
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
      const tier = getTierMeta(branch.priceTier);
      Store.toast(`تم التبديل إلى فرع ${branch.name} (${tier.short})`, 'success');
    }
  }

  function updateBranchUI() {
    const b = currentBranch;
    const tier = getTierMeta(b.priceTier);
    const st = Store.getBranchStatus(b);
    const waHref = Store.buildWaUrl(b.whatsapp, `مرحباً عصير مكة — فرع ${b.name} 🧃\nأريد الاستفسار عن المنيو والطلب.`);

    $('navBranchName').textContent = 'فرع ' + b.name;
    $('navTierTag').textContent = tier.short;
    $('navTierTag').className = 'branch-tier-tag' + (b.priceTier === 'sahel' ? ' sahel' : '');
    $('navBranchDot').style.background = st.open ? 'var(--brand-green-500)' : 'var(--danger)';

    $('heroBranchTitle').textContent = 'فرع ' + b.name + (b.zone ? ' — ' + b.zone : '');
    $('heroBranchStatus').className = 'status-pill ' + st.cls;
    $('heroBranchStatus').textContent = st.text;
    $('heroBranchAddr').textContent = b.address || '';
    $('heroPriceTierLabel').textContent = '🏷️ ' + tier.badge;
    $('heroDeliveryFee').textContent = typeof b.deliveryFee === 'number'
      ? `🚚 التوصيل: ${b.deliveryFee} ج.م`
      : '🚚 التوصيل حسب المنطقة';

    $('heroWaNum').textContent = b.whatsapp || config.hotline;
    $('heroWaBtn').href = waHref;
    $('mobileWaBtn').href = waHref;

    $('featuredBranchLabel').textContent = 'فرع ' + b.name;
    $('menuActiveTierHint').textContent = `الأسعار المعروضة: ${tier.name} · واتساب الفرع: ${b.whatsapp}`;
    $('cartBranchSubtitle').textContent = `فرع ${b.name} · واتساب ${b.whatsapp}`;
    $('fcbBranchHint').textContent = 'سلة فرع ' + b.name;

    // QR Modal content
    const directUrl = Store.getBranchDirectUrl(b.id);
    $('qrBranchLabel').textContent = 'فرع ' + b.name;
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
            <strong>🎁 ${escapeHtml(p.title)}</strong>
            <p>${escapeHtml(p.description)}</p>
          </div>
          <button type="button" class="promo-code-btn" data-copy-promo="${escapeHtml(p.code)}">
            ${escapeHtml(p.code)}
          </button>
        </div>
      `);
    });

    (b.offers || []).forEach(of => {
      const title = typeof of === 'string' ? of : of.title;
      const text = typeof of === 'string' ? '' : (of.text || '');
      cards.push(`
        <div class="promo-card branch-offer">
          <div>
            <strong>🌿 ${escapeHtml(title)}</strong>
            ${text ? `<p>${escapeHtml(text)}</p>` : ''}
          </div>
          <span class="branch-tier-tag">عرض الفرع</span>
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
        Store.toast(`تم نسخ كود الخصم ${code} — استخدمه في السلة!`, 'success');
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
            <span class="featured-tag">⭐ الأكثر طلباً</span>
          </div>
          <div class="featured-body">
            <span class="featured-cat">${cat.icon} ${escapeHtml(cat.name)}</span>
            <h3 class="featured-title">${escapeHtml(item.name)}</h3>
            <div class="featured-foot">
              <div class="price-start"><small>يبدأ من </small>${formatMoney(minPrice)}</div>
              <button type="button" class="btn-add-quick" data-quick-add="${escapeHtml(item.id)}" data-size="${escapeHtml(firstSize)}" data-price="${minPrice}">
                + أضف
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
        <span>✨ الكل</span>
        <span class="cnt">${totalCount}</span>
      </button>
    `;
    menuData.categories.forEach(cat => {
      html += `
        <button type="button" class="cat-pill ${activeCategory === cat.id ? 'active' : ''}" data-cat="${escapeHtml(cat.id)}">
          <span>${cat.icon} ${escapeHtml(cat.name)}</span>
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
        if (q && !it.name.toLowerCase().includes(q) && !cat.name.toLowerCase().includes(q)) return false;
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
            <span>${escapeHtml(lbl)}</span>
            <strong>${pr} ج</strong>
          </button>
        `).join('');

        return `
          <article class="product-card ${available ? '' : 'unavailable'}" data-item-card="${escapeHtml(it.id)}">
            <div class="product-media" data-open-item="${escapeHtml(it.id)}">
              <img src="${escapeHtml(imgSrc(it.image) || fbImg)}" data-fb="${fbImg}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=this.dataset.fb" alt="${escapeHtml(it.name)}" loading="lazy" decoding="async">
              <div class="prod-badges">
                ${it.featured ? '<span class="prod-badge-star">⭐ مميز</span>' : '<span></span>'}
                ${!available ? '<span class="prod-badge-soldout">غير متوفر مؤقتاً</span>' : '<span class="prod-badge-info">👁️ المكونات</span>'}
              </div>
            </div>
            <div class="product-body">
              <div class="product-title-row">
                <h4 class="product-name" data-open-item="${escapeHtml(it.id)}" style="cursor:pointer">${escapeHtml(it.name)}</h4>
              </div>
              <div class="product-sizes">${sizeChipsHtml}</div>
              <div class="product-footer">
                <div class="active-price-display" data-card-price>${formatMoney(defaultEntry[1])} <small>/ ${escapeHtml(defaultEntry[0])}</small></div>
                <div class="prod-cta-group">
                  <button type="button" class="btn-customize" data-open-item="${escapeHtml(it.id)}" ${!available ? 'disabled' : ''}>
                    تخصيص
                  </button>
                  <button type="button" class="btn-add-quick" data-card-add="${escapeHtml(it.id)}" data-size="${escapeHtml(defaultEntry[0])}" data-price="${defaultEntry[1]}" ${!available ? 'disabled' : ''}>
                    + أضف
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
                <h3>${escapeHtml(cat.name)}</h3>
                <span>${escapeHtml(cat.description || '')}</span>
              </div>
            </div>
            <span class="cat-count-badge">${filtered.length} صنف</span>
          </div>
          <div class="products-grid">${cardsHtml}</div>
        </div>
      `);
    });

    $('menuResultCount').textContent = `عرض ${totalShown} صنف في فرع ${currentBranch.name}`;
    container.innerHTML = sectionsHtml.length
      ? sectionsHtml.join('')
      : `<div class="empty-state"><strong>لم نجد أصنافاً مطابقة لبحثك</strong><p>جرّب كلمة بحث أخرى أو اختر "الكل" من الأقسام.</p></div>`;

    bindItemActions(container);
  }

  function bindItemActions(root) {
    // Size toggle on card
    root.querySelectorAll('.size-chip').forEach(chip => {
      chip.onclick = () => {
        const card = chip.closest('.product-card');
        card.querySelectorAll('.size-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const sz = chip.dataset.selectSize;
        const pr = Number(chip.dataset.price);
        const priceEl = card.querySelector('[data-card-price]');
        if (priceEl) priceEl.innerHTML = `${formatMoney(pr)} <small>/ ${escapeHtml(sz)}</small>`;
        const addBtn = card.querySelector('[data-card-add]');
        if (addBtn) {
          addBtn.dataset.size = sz;
          addBtn.dataset.price = pr;
        }
      };
    });

    // Quick add buttons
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

    // Open product customizer modal
    root.querySelectorAll('[data-open-item]').forEach(el => {
      el.onclick = () => {
        const found = findItemById(el.dataset.openItem);
        if (!found) return;
        if (!Store.isItemAvailable(currentBranch.id, found.item.id)) {
          Store.toast('هذا الصنف غير متوفر مؤقتاً في هذا الفرع', 'warning');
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

    $('pmTitle').textContent = item.name;
    const pmImg = $('pmImg');
    pmImg.referrerPolicy = 'no-referrer';
    pmImg.onerror = () => { pmImg.onerror = null; pmImg.src = imgSrc(item.fallbackImage || cat.image); };
    pmImg.src = imgSrc(item.image || item.fallbackImage || cat.image);
    pmImg.alt = item.name;

    $('pmCatBadge').textContent = `${cat.icon} ${cat.name}`;
    $('pmDesc').textContent = item.description || cat.description || 'محضّر طازجاً يومياً في عصير مكة بمكونات طبيعية 100%.';
    const ings = Array.isArray(item.ingredients) && item.ingredients.length
      ? item.ingredients
      : [item.name, 'مكونات طبيعية طازجة 100%'];
    $('pmIngredientsList').innerHTML = ings.map(ing =>
      `<span class="pm-ing-pill">✓ ${escapeHtml(ing)}</span>`
    ).join('');

    $('pmNotes').value = '';
    $('pmQtyVal').textContent = '1';

    // Render sizes
    $('pmSizes').innerHTML = entries.map(([lbl, pr], i) => `
      <button type="button" class="size-opt-card ${i === 0 ? 'active' : ''}" data-pm-size="${escapeHtml(lbl)}" data-pm-price="${pr}">
        <span>${escapeHtml(lbl)}</span>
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

    // Render quick toppings (hide toppings if item itself is in addons)
    const addonsWrap = $('pmAddonsWrap');
    if (cat.id === 'addons' || !menuData.quickAddons || !menuData.quickAddons.length) {
      addonsWrap.style.display = 'none';
    } else {
      addonsWrap.style.display = 'block';
      $('pmAddons').innerHTML = menuData.quickAddons.map(ad => {
        const p = Store.getEffectiveAddonPrice(ad, currentBranch);
        return `
          <button type="button" class="addon-chip" data-addon-id="${escapeHtml(ad.id)}">
            <span>${escapeHtml(ad.name)}</span>
            <small>+${p} ج</small>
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
    Store.toast(`تمت إضافة "${entry.name}" إلى سلة فرع ${currentBranch.name}`, 'success');
  }

  function computeCartTotals(cart) {
    let subtotal = 0;
    let count = 0;
    cart.forEach(it => {
      const addonsSum = (it.addons || []).reduce((s, a) => s + Number(a.price || 0), 0);
      subtotal += (Number(it.unitPrice) + addonsSum) * Number(it.qty);
      count += Number(it.qty);
    });

    const deliveryFee = (deliveryMode === 'delivery' && typeof currentBranch.deliveryFee === 'number')
      ? currentBranch.deliveryFee
      : 0;

    let discount = 0;
    if (appliedPromo && subtotal >= (appliedPromo.minOrder || 0)) {
      discount = appliedPromo.type === 'percent'
        ? Math.round(subtotal * (appliedPromo.value / 100))
        : Math.min(subtotal, appliedPromo.value);
    }

    const total = Math.max(0, subtotal + deliveryFee - discount);
    return { count, subtotal, deliveryFee, discount, total };
  }

  function renderCart() {
    if (!currentBranch) return;
    const cart = Store.getCart(currentBranch.id);
    const { count, subtotal, deliveryFee, discount, total } = computeCartTotals(cart);

    $('navCartCount').textContent = count;
    $('fcbCount').textContent = count;
    $('fcbTotal').textContent = formatMoney(total);
    $('floatingCartBar').classList.toggle('visible', count > 0);

    $('modeDeliveryBtn').classList.toggle('active', deliveryMode === 'delivery');
    $('modePickupBtn').classList.toggle('active', deliveryMode === 'pickup');
    $('custAddressWrap').style.display = deliveryMode === 'delivery' ? 'flex' : 'none';

    const listEl = $('cartItemsList');
    if (!cart.length) {
      listEl.innerHTML = `<div class="empty-state"><strong>السلة فارغة حالياً</strong><p>أضف عصائرك وحلوياتك المفضلة من منيو فرع ${escapeHtml(currentBranch.name)}</p></div>`;
      $('cartCheckoutFields').style.display = 'none';
      $('cartDrawerFooter').style.display = 'none';
      return;
    }

    $('cartCheckoutFields').style.display = 'block';
    $('cartDrawerFooter').style.display = 'flex';

    listEl.innerHTML = cart.map((it, idx) => {
      const addonsSum = (it.addons || []).reduce((s, a) => s + Number(a.price || 0), 0);
      const lineTotal = (Number(it.unitPrice) + addonsSum) * Number(it.qty);
      const addonsStr = (it.addons || []).length
        ? 'إضافات: ' + it.addons.map(a => `${a.name} (+${a.price} ج)`).join('، ')
        : '';
      return `
        <div class="cart-row">
          <div class="cart-row-info">
            <strong>${escapeHtml(it.name)} ${it.size ? `(${escapeHtml(it.size)})` : ''}</strong>
            ${addonsStr ? `<div class="cart-row-sub">${escapeHtml(addonsStr)}</div>` : ''}
            ${it.notes ? `<div class="cart-row-sub">ملاحظة: ${escapeHtml(it.notes)}</div>` : ''}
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

    $('cartSummaryBox').innerHTML = `
      <div class="summary-line"><span>المجموع الفرعي (${count} صنف)</span><strong>${formatMoney(subtotal)}</strong></div>
      <div class="summary-line"><span>${deliveryMode === 'delivery' ? 'رسوم التوصيل' : 'استلام من الفرع'}</span><strong>${deliveryMode === 'delivery' ? formatMoney(deliveryFee) : 'مجاناً'}</strong></div>
      ${discount > 0 ? `<div class="summary-line" style="color:var(--mango-600)"><span>خصم (${escapeHtml(appliedPromo.code)})</span><strong>− ${formatMoney(discount)}</strong></div>` : ''}
      <div class="summary-line total"><span>الإجمالي النهائي</span><span>${formatMoney(total)}</span></div>
    `;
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
      fb.textContent = '❌ كود الخصم غير صالح أو غير متاح لهذا الفرع.';
      renderCart();
      return;
    }
    const cart = Store.getCart(currentBranch.id);
    const { subtotal } = computeCartTotals(cart);
    if (found.minOrder && subtotal < found.minOrder) {
      appliedPromo = null;
      fb.style.color = 'var(--warning)';
      fb.textContent = `⚠️ الحد الأدنى لاستخدام هذا الكود هو ${found.minOrder} ج.م.`;
      renderCart();
      return;
    }
    appliedPromo = found;
    fb.style.color = 'var(--brand-green-700)';
    fb.textContent = `✅ تم تطبيق الخصم: ${found.title}`;
    renderCart();
  }

  function submitOrderViaWhatsApp() {
    const cart = Store.getCart(currentBranch.id);
    if (!cart.length) return;
    const custName = ($('custName').value || '').trim() || 'عميل عصير مكة';
    const custPhone = ($('custPhone').value || '').trim();
    const custAddress = ($('custAddress').value || '').trim();

    if (deliveryMode === 'delivery' && !custAddress) {
      Store.toast('من فضلك أدخل عنوان التوصيل أولاً', 'warning');
      $('custAddress').focus();
      return;
    }

    const { subtotal, deliveryFee, discount, total } = computeCartTotals(cart);
    const savedOrder = Store.recordOrder({
      branchId: currentBranch.id,
      branchName: currentBranch.name,
      mode: deliveryMode,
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
      total
    });

    const lines = [
      `🧃 *طلب جديد — عصير مكة*`,
      `🔖 رقم الطلب: *${savedOrder.id}*`,
      `📍 الفرع: *${currentBranch.name}*`,
      `📦 طريقة الاستلام: *${deliveryMode === 'delivery' ? 'توصيل للمنزل 🚚' : 'استلام من الفرع 🏪'}*`,
      `👤 الاسم: ${custName}`
    ];
    if (custPhone) lines.push(`📱 الموبايل: ${custPhone}`);
    if (deliveryMode === 'delivery' && custAddress) lines.push(`🏠 العنوان: ${custAddress}`);
    lines.push('', '📋 *تفاصيل الطلب:*');

    cart.forEach((it, i) => {
      const addonsSum = (it.addons || []).reduce((s, a) => s + Number(a.price || 0), 0);
      const lineTotal = (Number(it.unitPrice) + addonsSum) * Number(it.qty);
      lines.push(`${i + 1}. ${it.name}${it.size ? ` (${it.size})` : ''} × ${it.qty} = *${lineTotal} ج.م*`);
      if (it.addons && it.addons.length) {
        lines.push(`   ↳ إضافات: ${it.addons.map(a => a.name).join('، ')}`);
      }
      if (it.notes) lines.push(`   ↳ ملاحظة: ${it.notes}`);
    });

    lines.push('');
    lines.push(`💵 المجموع الفرعي: ${subtotal} ج.م`);
    if (deliveryMode === 'delivery') lines.push(`🚚 رسوم التوصيل: ${deliveryFee} ج.م`);
    if (discount > 0) lines.push(`🎁 خصم (${appliedPromo.code}): -${discount} ج.م`);
    lines.push(`✅ *الإجمالي المطلوب: ${total} ج.م*`);

    const waUrl = Store.buildWaUrl(currentBranch.whatsapp, lines.join('\n'));
    Store.saveCart(currentBranch.id, []);
    appliedPromo = null;
    renderCart();
    closeCartDrawer();
    Store.toast(`تم تسجيل الطلب ${savedOrder.id} وتحويلك لواتساب فرع ${currentBranch.name}`, 'success');
    window.open(waUrl, '_blank', 'noopener');
  }

  // ===== Branches Grid (Main Section & Modal) =====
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
        <span>🗺️ الكل</span>
        <span class="zcnt">${total}</span>
      </button>
    `;
    zones.forEach(([zName, cnt]) => {
      html += `
        <button type="button" class="zone-pill ${activeZone === zName ? 'active' : ''}" data-zone="${escapeHtml(zName)}">
          <span>${escapeHtml(zName)}</span>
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
             (b.address || '').toLowerCase().includes(q) ||
             (b.zone || '').toLowerCase().includes(q);
    });

    if (!list.length) {
      targetEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><strong>لا توجد فروع مطابقة</strong><p>جرّب اختيار "الكل" أو البحث باسم منطقة أخرى.</p></div>`;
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
              <h4>${escapeHtml(b.name)} ${isSel ? '✓' : ''}</h4>
              <span style="font-size:12px;color:var(--ink-500);font-weight:700">${escapeHtml(b.zone || '')}${dist != null ? ` · يبعد ${dist.toFixed(1)} كم` : ''}</span>
            </div>
            <span class="status-pill ${st.cls}">${st.open ? 'مفتوح' : 'مغلق'}</span>
          </div>
          <p class="branch-card-addr">📍 ${escapeHtml(b.address || '')}</p>
          <div class="branch-card-meta">
            <span class="branch-tier-tag ${b.priceTier === 'sahel' ? 'sahel' : ''}">🏷️ ${escapeHtml(tier.short)}</span>
            <span class="branch-card-wa">💬 ${escapeHtml(b.whatsapp)}</span>
            ${typeof b.deliveryFee === 'number' ? `<span>🚚 ${b.deliveryFee} ج</span>` : ''}
          </div>
          <div class="branch-card-actions">
            <button type="button" class="mini-btn green" data-pick-branch="${escapeHtml(b.id)}">تصفح المنيو</button>
            <a class="mini-btn" href="${escapeHtml(mapHref)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">🗺️ الخريطة</a>
            <button type="button" class="mini-btn" data-copy-branch-url="${escapeHtml(b.id)}" onclick="event.stopPropagation()">🔗 نسخ الرابط</button>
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
        Store.toast('تم نسخ الرابط المباشر للفرع!', 'success');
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
        if (!withCoords.length) {
          Store.toast('لا توجد إحداثيات مضافة للفروع بعد', 'warning');
          return;
        }
        withCoords.forEach(b => {
          userDistances[b.id] = Store.distanceKm(pos.coords.latitude, pos.coords.longitude, b.lat, b.lng);
        });
        withCoords.sort((a, b) => userDistances[a.id] - userDistances[b.id]);
        const nearest = withCoords[0];
        selectBranch(nearest, false);
        Store.toast(`أقرب فرع لك هو فرع ${nearest.name} (${userDistances[nearest.id].toFixed(1)} كم)`, 'success');
        closeModal('branchModal');
      },
      () => {
        Store.toast('تعذّر الوصول لموقعك — يرجى اختيار الفرع يدوياً', 'warning');
      },
      { timeout: 8000 }
    );
  }

  // ===== Modal & Drawer Helpers =====
  function openModal(id) {
    $(id).classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeModal(id) {
    $(id).classList.remove('open');
    document.body.style.overflow = '';
  }
  function openCartDrawer() {
    renderCart();
    $('cartDrawer').classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeCartDrawer() {
    $('cartDrawer').classList.remove('open');
    document.body.style.overflow = '';
  }

  // ===== Event Wiring =====
  function wireEvents() {
    $('openBranchModalBtn').onclick = () => {
      renderModalBranches();
      openModal('branchModal');
    };
    $('heroChangeBranchBtn').onclick = $('openBranchModalBtn').onclick;
    $('mobileBranchBtn').onclick = $('openBranchModalBtn').onclick;

    $('branchSearchInput').oninput = () => renderModalBranches();

    $('nearestBranchBtn').onclick = findNearestBranch;
    $('nearestBranchBtn2').onclick = findNearestBranch;
    $('modalNearestBtn').onclick = findNearestBranch;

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
    $('applyPromoBtn').onclick = applyPromoCode;
    $('clearCartBtn').onclick = () => {
      Store.saveCart(currentBranch.id, []);
      appliedPromo = null;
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

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.onclick = () => closeModal(btn.dataset.closeModal);
    });
    document.querySelectorAll('.modal-backdrop').forEach(bd => {
      bd.onclick = (e) => { if (e.target === bd) closeModal(bd.id); };
    });

    // Search & quick filters
    $('menuSearchInput').oninput = (e) => {
      searchQuery = e.target.value || '';
      renderMenu();
    };
    $('quickFilters').querySelectorAll('.qfilter-btn').forEach(btn => {
      btn.onclick = () => {
        activeQuickFilter = btn.dataset.qf;
        $('quickFilters').querySelectorAll('.qfilter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderMenu();
      };
    });

    // Live sync whenever Owner updates prices/branches/stock/offers in Dashboard!
    Store.onSync(async () => {
      config = Store.getConfig();
      menuData = await Store.loadMenuData();
      const updatedBranch = config.branches.find(b => b.id === (currentBranch && currentBranch.id)) || config.branches[0];
      selectBranch(updatedBranch, false);
    });
  }

  // ===== Bootstrap =====
  async function init() {
    wireEvents();
    try {
      menuData = await Store.loadMenuData();
      const initial = resolveInitialBranch();
      selectBranch(initial, false);
    } catch (err) {
      console.error(err);
      $('menuContainer').innerHTML = `<div class="empty-state"><strong>تعذّر تحميل بيانات المنيو</strong><p>تأكد من وجود الملف data/menu-data.json وحاول إعادة تحميل الصفحة.</p></div>`;
    }
  }

  init();
})();
