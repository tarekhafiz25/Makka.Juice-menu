// ===== إعدادات عصير مكة — قابلة للتعديل =====
// لكل فرع: whatsapp خاص به، وساعات عمل (open/close بصيغة 24 ساعة مثل "10:00")،
// وإحداثيات اختيارية lat/lng لحساب أقرب فرع، ورسوم توصيل deliveryFee، وعروض offers.
// اترك القيم null كما هي إن لم تُحدد بعد — ستظهر "بانتظار التحديث" في الواجهة.
// الرقم الحالي موحّد لكل الفروع مؤقتاً: 01000783581 — عدّله لكل فرع على حدة.
window.MAKKA_CONFIG = {
  brand: "عصير مكة",
  brandEn: "Makka Juice Alexandria",
  hotline: "17370",
  facebook: "https://www.facebook.com/Makka.Juice",
  logoUrl: "https://graph.facebook.com/Makka.Juice/picture?type=large",
  branches: [
    { id: "smouha1", name: "سموحة1", address: "شارع الطيار محمود شكري", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "smouha2", name: "سموحة2", address: "شارع أدمون فرمون أمام مدارس مصطفى النجار", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "sporting", name: "سبورتنج", address: "شارع الدلتا أمام ترام سبورتنج", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "shatby", name: "الشاطبي", address: "أمام مسرح بيرم التونسي", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "miami", name: "ميامي", address: "7 شارع اسكندر ابراهيم", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "downtown", name: "الداون تاون", address: "بجوار فتح الله ماركت", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "maamoura", name: "المعمورة الشاطئ", address: "شارع النصر عمارة بورتو المعمورة", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "camp-cesar", name: "كامب شيزار", address: "21 شارع أحمد قمحه أمام كلية هندسة", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "agami", name: "العجمي البيطاش", address: "بعد بنك مصر بجوار قطونيل", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "damanhur", name: "دمنهور", address: "شارع الراهبات أمام مساكن المحافظ", whatsapp: "01000783581", priceRegion: "alexandria", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] },
    { id: "north-coast", name: "الساحل الشمالي", address: "قرية سيدي كرير القوات المسلحة مارسيليا بيتش3", whatsapp: "01000783581", priceRegion: "sahel", lat: null, lng: null, deliveryFee: null, open: null, close: null, offers: [] }
  ]
};
