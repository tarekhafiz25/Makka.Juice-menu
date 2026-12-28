/**
 * Makka Juice — Bilingual Engine (Arabic RTL / English LTR)
 * Covers full UI chrome, regions, categories, sizes, payment methods,
 * loyalty tiers, order tracking, and smart English translations for menu items.
 */
(function (global) {
  const LS_LANG = 'makka_v3_lang';
  let currentLang = 'ar';
  try {
    const saved = localStorage.getItem(LS_LANG);
    if (saved === 'en' || saved === 'ar') currentLang = saved;
  } catch (e) {}

  const DICT = {
    ar: {
      brand: 'عصير مكة',
      brandSub: 'Makka Juice',
      utilityRegions: '🌿 عصائر طبيعية 100% — الإسكندرية · القاهرة والجيزة · الدلتا · الساحل الشمالي',
      hotlineLabel: '📞 الخط الساخن:',
      ownerPanel: '👑 لوحة المالك',
      chooseBranch: 'اختر الفرع...',
      branchPrefix: 'فرع ',
      qrBtn: 'QR الفرع',
      cartBtn: 'السلة',
      heroSubtitle: 'أطعم عصائر طبيعية 100% وميكسات حصرية وحلويات طازجة يومياً. اختار فرعك في الإسكندرية أو القاهرة والجيزة أو الدلتا والساحل لتظهر أسعاره الخاصة ورقم الواتساب المباشر.',
      orderWa: '💬 اطلب واتساب:',
      changeBranch: '📍 تغيير الفرع',
      nearestBranch: '🧭 أقرب فرع إليّ',
      bestSellersTitle: '⭐ الأكثر طلباً في عصير مكة',
      bestSellersSub: 'اختيارات عملائنا المفضلة بأسعار',
      searchPlaceholder: 'ابحث عن عصير، كنافة دبي، مانجو، قشطوطة، بوريو...',
      qfAll: 'الكل',
      qfFeatured: '⭐ الأكثر طلباً',
      qfBudget: '💚 أقل من 40 ج',
      qfDrinks: '🥤 مشروبات',
      qfSweets: '🍮 حلويات',
      allCats: '✨ الكل',
      itemsCountSuffix: 'صنف',
      startsFrom: 'يبدأ من ',
      addQuick: '+ أضف',
      customize: 'تخصيص',
      ingredientsBadge: '👁️ المكونات',
      featuredBadge: '⭐ مميز',
      soldOut: 'غير متوفر مؤقتاً',
      branchesTitle: '📍 فروع عصير مكة في مصر',
      branchesSub: 'الإسكندرية · القاهرة والجيزة · الدلتا · الساحل الشمالي — لكل فرع أسعاره الخاصة ورقم واتساب مباشر',
      gpsBtn: '🧭 تحديد أقرب فرع بالـ GPS',
      browseMenu: 'تصفح المنيو',
      mapBtn: '🗺️ الخريطة',
      copyLink: '🔗 نسخ الرابط',
      openNow: 'مفتوح',
      closedNow: 'مغلق',
      open24h: 'مفتوح 24 ساعة',
      deliveryFeePrefix: '🚚 التوصيل:',
      deliveryByArea: '🚚 التوصيل حسب المنطقة',
      currency: 'ج.م',
      currencyShort: 'ج',
      navHome: 'الرئيسية',
      navMenu: 'المنيو',
      navBranches: 'الفروع',
      navLoyalty: 'نقاطي',
      navWa: 'واتساب',
      checkoutCta: 'إتمام الطلب ←',
      cartTitle: '🧺 سلة الطلبات',
      cartEmptyTitle: 'السلة فارغة حالياً',
      cartEmptySub: 'أضف عصائرك وحلوياتك المفضلة من منيو',
      deliveryMethodTitle: 'طريقة الاستلام',
      modeDelivery: '🚚 توصيل للعنوان',
      modePickup: '🏪 استلام من الفرع',
      nameLabel: 'الاسم',
      namePh: 'اكتب اسمك',
      phoneLabel: 'رقم الموبايل (لحفظ نقاط الكاش باك)',
      addressLabel: 'عنوان التوصيل بالتفصيل',
      addressPh: 'الشارع، رقم العمارة، الدور، علامة مميزة...',
      promoLabel: 'كود الخصم (اختياري)',
      applyBtn: 'تطبيق',
      clearCart: '🗑️ إفراغ',
      sendOrderWa: '💬 تأكيد وإرسال الطلب',
      subtotalLabel: 'المجموع الفرعي',
      deliveryLabel: 'رسوم التوصيل',
      pickupFree: 'مجاناً',
      discountLabel: 'خصم',
      loyaltyDiscountLabel: 'خصم نقاط الولاء',
      finalTotalLabel: 'الإجمالي النهائي',
      paymentTitle: 'طريقة الدفع',
      payCash: '💵 عند الاستلام',
      payInstapay: '⚡ إنستا باي',
      payWallet: '📱 محفظة إلكترونية',
      payCard: '💳 كارت / Paymob',
      copyHandle: '📋 نسخ',
      paymentRefLabel: 'رقم مرجع التحويل / آخر 4 أرقام (اختياري)',
      paymentRefPh: 'مثال: مرجع إنستا باي أو رقم المحفظة المحوّل منها',
      upsellTitle: '✨ كمّل طلبك بطعم أحلى',
      upsellAddonsTitle: '⚡ إضافات سريعة بنقرة واحدة',
      loyaltyBannerTitle: '🏆 محفظة ولاء عصير مكة',
      loyaltyUseCashback: 'استخدام رصيد الكاش باك',
      loyaltyEarnHint: 'ستكسب من هذا الطلب:',
      pointsWord: 'نقطة',
      trackOrderBtn: '📦 تتبع طلبك المباشر',
      trackTitle: '📦 تتبع حالة الطلب لحظياً',
      stepNew: 'تم الاستلام',
      stepPreparing: 'جاري التحضير',
      stepDelivery: 'خرج للتوصيل',
      stepCompleted: 'تم التسليم',
      ingredientsHead: '🌿 مكونات المنتج',
      chooseSize: 'اختر الحجم',
      required: 'إجباري',
      addonsTitle: 'إضافات لذيذة (اختياري)',
      addonsSub: 'اختر ما تحب',
      notesLabel: 'ملاحظات خاصة (اختياري)',
      notesPh: 'مثال: سكر خفيف، ثلج زيادة، بدون قشطة...',
      addToCartBtn: 'إضافة للسلة',
      pwaInstallTitle: 'ثبّت تطبيق عصير مكة على موبايلك',
      pwaInstallSub: 'طلب أسرع بضغطة واحدة وإشعارات فورية بالعروض وحالة طلبك',
      pwaInstallBtn: '📲 تثبيت التطبيق',
      pwaNotifyBtn: '🔔 تفعيل الإشعارات',
      allZones: '🗺️ الكل',
      branchModalTitle: '📍 اختر أقرب فرع لك',
      branchSearchPh: 'ابحث باسم الفرع أو المنطقة (سموحة، العباسية، فيصل، الشيخ زايد، الساحل...)',
      showingPrefix: 'عرض',
      inBranch: 'في فرع',
      noResultsTitle: 'لم نجد أصنافاً مطابقة لبحثك',
      noResultsSub: 'جرّب كلمة بحث أخرى أو اختر "الكل" من الأقسام.'
    },
    en: {
      brand: 'Makka Juice',
      brandSub: 'Fresh Natural Juices',
      utilityRegions: '🌿 100% Natural Juices — Alexandria · Cairo & Giza · Delta · North Coast',
      hotlineLabel: '📞 Hotline:',
      ownerPanel: '👑 Owner Panel',
      chooseBranch: 'Choose Branch...',
      branchPrefix: 'Branch: ',
      qrBtn: 'Branch QR',
      cartBtn: 'Cart',
      heroSubtitle: '100% fresh natural juices, signature fruit mixes, Dubai Kunafa & cold desserts daily. Pick your nearest branch across Alexandria, Cairo, Giza, Delta & North Coast for live prices & instant ordering.',
      orderWa: '💬 WhatsApp:',
      changeBranch: '📍 Switch Branch',
      nearestBranch: '🧭 Nearest Branch',
      bestSellersTitle: '⭐ Makka Best Sellers',
      bestSellersSub: 'Customer favorites priced for',
      searchPlaceholder: 'Search mango, Dubai kunafa, smoothie, avocado, borio...',
      qfAll: 'All',
      qfFeatured: '⭐ Best Sellers',
      qfBudget: '💚 Under 40 EGP',
      qfDrinks: '🥤 Drinks',
      qfSweets: '🍮 Desserts',
      allCats: '✨ All',
      itemsCountSuffix: 'items',
      startsFrom: 'From ',
      addQuick: '+ Add',
      customize: 'Customize',
      ingredientsBadge: '👁️ Ingredients',
      featuredBadge: '⭐ Popular',
      soldOut: 'Temporarily Sold Out',
      branchesTitle: '📍 Makka Juice Branches in Egypt',
      branchesSub: 'Alexandria · Cairo & Giza · Delta · North Coast — per-branch pricing & direct WhatsApp',
      gpsBtn: '🧭 Find Nearest via GPS',
      browseMenu: 'Browse Menu',
      mapBtn: '🗺️ Map',
      copyLink: '🔗 Copy Link',
      openNow: 'Open',
      closedNow: 'Closed',
      open24h: 'Open 24 Hours',
      deliveryFeePrefix: '🚚 Delivery:',
      deliveryByArea: '🚚 Delivery by area',
      currency: 'EGP',
      currencyShort: 'EGP',
      navHome: 'Home',
      navMenu: 'Menu',
      navBranches: 'Branches',
      navLoyalty: 'Points',
      navWa: 'WhatsApp',
      checkoutCta: 'Checkout →',
      cartTitle: '🧺 Your Cart',
      cartEmptyTitle: 'Your cart is empty',
      cartEmptySub: 'Add your favorite fresh juices & desserts from',
      deliveryMethodTitle: 'Order Type',
      modeDelivery: '🚚 Home Delivery',
      modePickup: '🏪 Branch Pickup',
      nameLabel: 'Full Name',
      namePh: 'Enter your name',
      phoneLabel: 'Mobile Number (for Cashback Points)',
      addressLabel: 'Delivery Address',
      addressPh: 'Street, building, floor, landmark...',
      promoLabel: 'Promo Code (optional)',
      applyBtn: 'Apply',
      clearCart: '🗑️ Clear',
      sendOrderWa: '💬 Place Order & Send WhatsApp',
      subtotalLabel: 'Subtotal',
      deliveryLabel: 'Delivery Fee',
      pickupFree: 'Free',
      discountLabel: 'Promo Discount',
      loyaltyDiscountLabel: 'Loyalty Cashback',
      finalTotalLabel: 'Total Due',
      paymentTitle: 'Payment Method',
      payCash: '💵 Cash on Delivery',
      payInstapay: '⚡ InstaPay',
      payWallet: '📱 E-Wallet',
      payCard: '💳 Card / Paymob',
      copyHandle: '📋 Copy',
      paymentRefLabel: 'Transfer Ref / Last 4 Digits (optional)',
      paymentRefPh: 'e.g. InstaPay reference or sender mobile',
      upsellTitle: '✨ Complete Your Order',
      upsellAddonsTitle: '⚡ 1-Tap Extra Toppings',
      loyaltyBannerTitle: '🏆 Makka Loyalty Wallet',
      loyaltyUseCashback: 'Redeem Cashback Balance',
      loyaltyEarnHint: 'You will earn from this order:',
      pointsWord: 'pts',
      trackOrderBtn: '📦 Track Live Order',
      trackTitle: '📦 Live Order Status Tracker',
      stepNew: 'Received',
      stepPreparing: 'Preparing',
      stepDelivery: 'On the Way',
      stepCompleted: 'Delivered',
      ingredientsHead: '🌿 Ingredients',
      chooseSize: 'Choose Size',
      required: 'Required',
      addonsTitle: 'Delicious Toppings (Optional)',
      addonsSub: 'Customize your cup',
      notesLabel: 'Special Notes (Optional)',
      notesPh: 'e.g. less sugar, extra ice, no cream...',
      addToCartBtn: 'Add to Cart',
      pwaInstallTitle: 'Install Makka Juice App',
      pwaInstallSub: '1-tap faster ordering + instant push alerts for offers & live order status',
      pwaInstallBtn: '📲 Install App',
      pwaNotifyBtn: '🔔 Enable Alerts',
      allZones: '🗺️ All',
      branchModalTitle: '📍 Select Your Nearest Branch',
      branchSearchPh: 'Search branch or city (Smouha, Abbasseya, Faisal, Sheikh Zayed, Sahel...)',
      showingPrefix: 'Showing',
      inBranch: 'at',
      noResultsTitle: 'No matching items found',
      noResultsSub: 'Try another keyword or choose "All" categories.'
    }
  };

  const CAT_EN = {
    fresh: 'Fresh Natural Juices',
    mixes: 'Signature Fruit Mixes',
    kunafa: 'Dubai Kunafa',
    nuts: 'Nuts & Avocado',
    smoothies: 'Makka Smoothies',
    milkshakes: 'Milkshakes',
    yogurt: 'Fruit Yogurt',
    chocolate: 'Chocolate Drinks',
    borio: 'Borio & Oreo',
    qasab: 'Sugarcane & Mixes',
    classics: 'Egyptian Classics',
    veggies: 'Detox & Refreshers',
    specials: 'Makka Specials (New × New)',
    desserts: 'Cold Desserts & Qashtouta',
    'hot-desserts': 'Hot Desserts & Om Ali',
    boxes: 'Fruit Boxes, Waffles & Freska',
    icecream: 'Ice Cream',
    hot: 'Hot Drinks',
    coffee: 'Coffee & Frappe',
    soda: 'Soda & Mojitos',
    addons: 'Extra Toppings & Add-ons'
  };

  const ZONE_EN = {
    'الإسكندرية': 'Alexandria',
    'القاهرة والجيزة': 'Cairo & Giza',
    'الدلتا': 'Delta',
    'الساحل الشمالي': 'North Coast',
    'البحيرة': 'Beheira'
  };

  const SIZE_EN = {
    'ربل': 'Small',
    'شوب': 'Cup',
    'شبح': 'Large',
    'زجاجة': 'Bottle',
    'لتر': '1 Liter',
    'طبق': 'Plate',
    'طاجن': 'Casserole',
    'علبة': 'Box',
    'صغير': 'Small',
    'وسط': 'Medium',
    'كبير': 'Large',
    'عادي': 'Regular',
    'سبيشيال': 'Special',
    'السعر': 'Regular'
  };

  const BRANCH_EN = {
    smouha1: 'Smouha 1',
    smouha2: 'Smouha 2',
    sporting: 'Sporting',
    shatby: 'El Shatby',
    miami: 'Miami',
    downtown: 'Downtown Alex',
    maamoura: 'Maamoura Beach',
    'camp-cesar': 'Camp Cesar',
    agami: 'Agami Bitash',
    abbasseya: 'Abbasseya (Cairo)',
    'salam-cairo': 'El Salam City (Cairo)',
    'faisal-taawon': 'Faisal - El Taawon (Giza)',
    'faisal-mansheya': 'Faisal - Mansheya (Giza)',
    'sheikh-zayed': 'Sheikh Zayed',
    'october-acu': '6th of October (ACU)',
    damanhur: 'Damanhur',
    tanta: 'Tanta',
    'north-coast': 'North Coast (Sahel)'
  };

  const WORD_MAP = [
    ['كنافة دبي', 'Dubai Kunafa'],
    ['مانجوقطع', 'Mango Chunks'],
    ['مانجو قطع', 'Mango Chunks'],
    ['مانجو', 'Mango'],
    ['فراولة', 'Strawberry'],
    ['موز', 'Banana'],
    ['جوافة', 'Guava'],
    ['برتقال', 'Orange'],
    ['يوسفي', 'Tangerine'],
    ['كنتالوب', 'Cantaloupe'],
    ['بطيخ', 'Watermelon'],
    ['مشمش', 'Apricot'],
    ['خوخ', 'Peach'],
    ['أناناس', 'Pineapple'],
    ['اناناس', 'Pineapple'],
    ['كيوي', 'Kiwi'],
    ['رمان', 'Pomegranate'],
    ['تفاح', 'Apple'],
    ['ليمون نعناع', 'Lemon Mint'],
    ['ليمون', 'Lemon'],
    ['نعناع', 'Mint'],
    ['افوكادو', 'Avocado'],
    ['أفوكادو', 'Avocado'],
    ['مكسرات', 'Nuts'],
    ['عسل', 'Honey'],
    ['قشطة', 'Cream'],
    ['قشطوطة', 'Qashtouta'],
    ['فخفخينة', 'Fakhfakhina'],
    ['سوبيا', 'Sobia'],
    ['قصب', 'Sugarcane'],
    ['تمر هندي', 'Tamarind'],
    ['كركديه', 'Hibiscus'],
    ['خروب', 'Carob'],
    ['دوم', 'Doum'],
    ['عناب', 'Enab'],
    ['بلح', 'Dates'],
    ['لبن', 'Milk'],
    ['حليب', 'Milk'],
    ['زبادي', 'Yogurt'],
    ['ايس كريم', 'Ice Cream'],
    ['آيس كريم', 'Ice Cream'],
    ['ايس', 'Ice Cream'],
    ['بوريو', 'Borio'],
    ['اوريو', 'Oreo'],
    ['لوتس', 'Lotus'],
    ['نوتيلا', 'Nutella'],
    ['بستاشيو', 'Pistachio'],
    ['فستق', 'Pistachio'],
    ['شوكولاتة', 'Chocolate'],
    ['شكولاتة', 'Chocolate'],
    ['سنيكرز', 'Snickers'],
    ['كيت كات', 'KitKat'],
    ['توت', 'Berry'],
    ['بلوبيري', 'Blueberry'],
    ['بلو بيري', 'Blueberry'],
    ['بلوسكاي', 'Blue Sky'],
    ['ام علي', 'Om Ali'],
    ['أم علي', 'Om Ali'],
    ['رز بلبن', 'Rice Pudding'],
    ['وافل', 'Waffle'],
    ['فريسكا', 'Freska'],
    ['كراميل', 'Caramel'],
    ['نسكافية', 'Nescafe'],
    ['سوداني', 'Peanut'],
    ['جرجير', 'Arugula'],
    ['قطع', 'Chunks'],
    ['سادة', 'Classic'],
    ['ميكس', 'Mix'],
    ['الامبراطور', 'El Emperor'],
    ['سوبر', 'Super'],
    ['بابل جم', 'Bubblegum'],
    ['غزل البنات', 'Cotton Candy'],
    ['كولا', 'Cola'],
    ['هوهوز', 'Hohos'],
    ['توينكز', 'Twinkies'],
    ['تريليتشا', 'Tres Leches'],
    ['كريمة', 'Whipped Cream']
  ];

  function translateFoodName(arText) {
    if (currentLang === 'ar' || !arText) return arText;
    let out = String(arText);
    WORD_MAP.forEach(([ar, en]) => {
      if (out.includes(ar)) out = out.split(ar).join(en + ' ');
    });
    out = out.replace(/\s+/g, ' ').trim();
    // If mostly Arabic still remains, keep bilingual "EN / AR" clean
    return out;
  }

  function t(key) {
    return (DICT[currentLang] && DICT[currentLang][key]) || DICT.ar[key] || key;
  }

  function catName(cat) {
    if (!cat) return '';
    return currentLang === 'en' ? (CAT_EN[cat.id] || cat.name) : cat.name;
  }

  function zoneName(z) {
    if (!z) return '';
    return currentLang === 'en' ? (ZONE_EN[z] || z) : z;
  }

  function sizeName(sz) {
    if (!sz) return '';
    return currentLang === 'en' ? (SIZE_EN[sz] || sz) : sz;
  }

  function branchName(b) {
    if (!b) return '';
    return currentLang === 'en' ? (BRANCH_EN[b.id] || b.name) : b.name;
  }

  function itemName(it) {
    if (!it) return '';
    if (currentLang === 'ar') return it.name;
    return it.nameEn || translateFoodName(it.name);
  }

  function getLang() {
    return currentLang;
  }

  function applyDomLang() {
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'en' ? 'ltr' : 'rtl';
    document.querySelectorAll('[data-i18n]').forEach(el => {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-ph]').forEach(el => {
      el.placeholder = t(el.dataset.i18nPh);
    });
  }

  function setLang(next) {
    currentLang = next === 'en' ? 'en' : 'ar';
    try { localStorage.setItem(LS_LANG, currentLang); } catch (e) {}
    applyDomLang();
  }

  function toggleLang() {
    setLang(currentLang === 'ar' ? 'en' : 'ar');
    return currentLang;
  }

  global.MakkaI18n = {
    getLang,
    setLang,
    toggleLang,
    applyDomLang,
    t,
    catName,
    zoneName,
    sizeName,
    branchName,
    itemName,
    translateFoodName
  };
})(window);
