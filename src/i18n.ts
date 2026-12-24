export type AppLanguage = "fa" | "en";

const translations: Record<string, string> = {
  "پایانه هوشمند رمزارز":"Intelligent Crypto Terminal",
  "نبض بازار، یک نگاه جلوتر":"Market pulse, one step ahead",
  "اتصال زنده":"Live connection","در حال اتصال":"Connecting","اتصال ناپایدار":"Unstable connection",
  "اشتراک در تلگرام":"Share on Telegram","اشتراک در ایکس":"Share on X","اشتراک در اینستاگرام":"Share on Instagram",
  "اشتراک کل صفحه":"Share entire page","در حال بروزرسانی":"Updating…","رفرش دستی":"Refresh",
  "منوی اصلی برنامه":"Main navigation","نمایش پنج خبر آخر":"Show latest five news items","اخبار":"News",
  "۵ خبر آخر ↗":"Latest 5 ↗","پنج خبر آخر":"Latest five news items","۵ خبر آخر واچ‌لیست":"Latest 5 watchlist news",
  "ترجمه فارسی اخبار در دسترس نیست؛ اتصال را بررسی کن.":"News translation is unavailable; check your connection.",
  "ترجمه خبرها ناموفق بود.":"News translation failed.","در حال ترجمه…":"Translating…",
  "ترجمه فارسی همه خبرها":"Translate all news to Persian","بستن":"Close","مشاهده خبر اصلی ↗":"View original article ↗",
  "جابجایی بخش:":"Reorder section:","با فلش جابه‌جا کن":"Use the arrows to move",
  "انتقال به بالا":"Move up","انتقال به پایین":"Move down","پایان":"Done",
  "نمای کلی":"Overview","تحلیل":"Analysis","بازار":"Market","جریان معاملات":"Trading flow","ابزارها":"Tools",
  "واچ‌لیست":"Watchlist","افزودن توکن از شبکه‌های مختلف":"Add token from multiple networks",
  "نمایشگر شناور قیمت":"Floating price ticker","هشدارهای قیمت":"Price alerts","پشتیبان‌گیری و بازیابی":"Backup & restore",
  "پایانه هوشمند رمزارز":"Intelligent Crypto Terminal","روند قیمت":"Price trend","جستجو":"Search",
  "جستجو…":"Search…","نام، نماد یا آدرس قرارداد توکن…":"Token name, symbol, or contract address…",
  "داده کافی برای نمودار وجود ندارد.":"Not enough data to display the chart.",
  "نمودار شمعی قیمت و حجم":"Candlestick price and volume chart","نمودار خطی قیمت و حجم":"Line price and volume chart",
  "حجم معاملات":"Trading volume","برای اسیلاتورهای دقیق‌تر حداقل ۲۰ کندل معتبر لازم است.":"At least 20 valid candles are required for more accurate oscillators.",
  "صعودی":"Bullish","نزولی":"Bearish","خنثی":"Neutral","حکم ترکیبی اسیلاتورها":"Combined oscillator verdict",
  "اشباع فروش":"Oversold","اشباع خرید":"Overbought","مثبت":"Positive","منفی":"Negative",
  "مومنتوم مثبت":"Positive momentum","مومنتوم منفی":"Negative momentum","متعادل":"Balanced",
  "حجم آخرین کندل ·":"Latest candle volume ·","حجم تعادلی":"Volume balance","شاخص حجم تعادلی":"On-balance volume",
  "حجم خرید":"Buy volume","حجم فروش":"Sell volume","دلار آمریکا":"US dollars","تفکیک در دسترس نیست":"Breakdown unavailable",
  "واگرایی شاخص قدرت نسبی":"RSI divergence","مقایسه نقاط چرخش قیمت و شاخص":"Comparison of price and indicator swing points",
  "ندارد":"None","برف":"Snow","حباب رنگی":"Bubbles","سکه":"Coins","نماد رمزارزها":"Crypto symbols","خاموش":"Off",
  "محدوده بالایی":"Top area","تمام صفحه":"Full screen","افکت:":"Effect:","شفق":"Aurora","اقیانوس ژرف":"Deep ocean",
  "سحابی":"Nebula","کلاسیک":"Classic","مدرن":"Modern","طیفی":"Prism","تم کلی:":"App theme:",
  "رنگ‌بندی:":"Color theme:","تغییر تم کلی؛ حالت فعلی":"Change app theme; current","تغییر رنگ‌بندی؛ حالت فعلی":"Change color theme; current",
  "نسخه فعلی":"Current version","بررسی خودکار نسخه‌های جدید":"Automatically checking for updates",
  "در حال بررسی":"Checking…","بررسی نسخه":"Check for updates","در حال دریافت…":"Downloading…",
  "دریافت و نصب":"Download and install","ادامه نصب":"Continue installation","برنامه به‌روز است":"App is up to date",
  "نسخه جدید":"New version","آماده است.":"is ready.","بخش موردنظر برای تهیه تصویر پیدا نشد.":"The selected section could not be found.",
  "در حال تهیه تصویر با کیفیت از بخش انتخاب‌شده…":"Preparing a high-quality image of the selected section…",
  "تصویر آماده شد؛ مقصد را از منوی اشتراک اندروید انتخاب کن.":"Image ready; choose a destination from Android's share menu.",
  "تصویر برای اشتراک‌گذاری آماده شد.":"Image is ready to share.","تصویر صفحه به‌صورت PNG ذخیره شد.":"Page image saved as PNG.",
  "ساخت یا اشتراک تصویر ناموفق بود:":"Could not create or share image:",
  "ذخیره تنظیمات صدای اعلان ناموفق بود:":"Could not save notification sound settings:",
  "ثبت دستگاه ناموفق بود.":"Device registration failed.","ثبت خودکار و امن اعلان‌های این دستگاه انجام شد.":"Secure notifications were registered for this device.",
  "اعلان جدید":"New notification","اعلان دریافت شد:":"Notification received:",
  "دریافت توکن اعلان از Firebase ناموفق بود:":"Failed to receive notification token from Firebase:",
  "بررسی وضعیت سرور اعلان ناموفق بود:":"Failed to check notification server status:",
  "همگام‌سازی ابری ناموفق بود:":"Cloud sync failed:","بررسی سلامت سرور ناموفق بود":"Server health check failed",
  "همگام‌سازی هشدارها با سرور ناموفق بود:":"Failed to sync alerts with the server:",
  "کندل این دارایی در منبع بازار موجود نیست.":"Candles for this asset are unavailable from the market source.",
  "دریافت کندل ناموفق بود":"Failed to fetch candles","خطای شبکه":"Network error","منبع پاسخ معتبر نداد.":"The source returned an invalid response.",
  "ظرفیت واچ‌لیست تکمیل است؛ حداکثر ۷۰ دارایی می‌توان اضافه کرد.":"Watchlist is full; you can add up to 70 assets.",
  "جست‌وجو در منابع CEX و DEX ناموفق بود.":"Search across CEX and DEX sources failed.",
  "در منابع بررسی‌شده توکنی پیدا نشد.":"No token found in the searched sources.",
  "کندل معتبر دریافت نشد.":"No valid candles were received.","کندل معتبر DEX دریافت نشد.":"No valid DEX candles were received.",
  "هیچ منبع قیمت معتبری پاسخ نداد؛ اتصال اینترنت یا منابع بازار را بررسی کن.":"No reliable price source responded; check your internet connection or market sources.",
  "به‌روزرسانی ناموفق بود":"Update failed","اعلان آزمایشی به Firebase تحویل داده شد؛ نمایش آن به مجوز و تنظیمات اندروید وابسته است.":"Test notification was delivered to Firebase; display depends on Android permissions and settings.",
  "آزمون اعلان ناموفق بود:":"Notification test failed:","مجوز اعلان رد شد؛ آن را از تنظیمات اندروید فعال کن.":"Notification permission was denied; enable it in Android settings.",
  "مجوز تأیید شد؛ در انتظار دریافت توکن Firebase از دستگاه…":"Permission granted; waiting for the Firebase token from the device…",
  "اعلان این محیط پشتیبانی نمی‌شود.":"Notifications are not supported in this environment.",
  "فعال‌سازی اعلان اندروید ناموفق بود":"Could not enable Android notifications",
  "مقدار هشدار باید عددی بزرگ‌تر از صفر باشد.":"Alert value must be a number greater than zero.",
  "در حال ساخت فایل پشتیبان کامل…":"Creating a full backup…",
  "پشتیبان با موفقیت در پوشه Downloads/Crypto Radar AI ذخیره شد.":"Backup saved successfully to Downloads/Crypto Radar AI.",
  "دانلود فایل پشتیبان آغاز شد؛ پوشه Downloads را بررسی کن.":"Backup download started; check your Downloads folder.",
  "ذخیره فایل پشتیبان ناموفق بود.":"Failed to save backup.",
  "ساختار فایل پشتیبان معتبر نیست.":"Backup file structure is invalid.",
  "اطلاعات فعلی واچ‌لیست، هشدارها و تنظیمات با نسخه پشتیبان جایگزین شود؟":"Replace current watchlist, alerts, and settings with the backup?",
  "بازیابی کامل شد؛ برنامه برای بارگذاری همه تنظیمات بازآوری می‌شود…":"Restore completed; the app will reload all settings…",
  "بازیابی فایل ناموفق بود.":"Failed to restore the file.",
  "تمایل صعودی":"Bullish bias","تمایل نزولی":"Bearish bias",
  "تحلیل هوش مصنوعی در دسترس نیست.":"AI analysis is unavailable.",
  "داده زنده داخل برنامه":"Live in-app data","کندل‌های تازه برنامه":"Fresh in-app candles",
  "داده زنده و معتبر کافی برای این دارایی دریافت نشد.":"Not enough reliable live data was received for this asset.",
  "آخرین کندل دریافتی بیش از حد قدیمی است؛ تحلیل متوقف شد تا داده تازه برسد.":"The latest candle is too old; analysis paused until fresh data arrives.",
  "تحلیلگر هوش مصنوعی":"AI Analyst","تحلیل با درخواست من":"Analyze now","در حال تحلیل…":"Analyzing…",
  "نیازمند بررسی":"Needs review","در انتظار داده":"Waiting for data","قدرت شواهد":"Evidence strength",
  "داده تازه بازار:":"Fresh market data:","کندل:":"Candles:","دریافت":"Fetch","آخرین کندل":"Latest candle",
  "عوامل مثبت":"Bullish factors","عوامل منفی":"Bearish factors","محدوده ورود مشروط":"Conditional entry zone",
  "ابطال سناریو":"Scenario invalidation","اهداف احتمالی":"Potential targets","چشم‌انداز چندتایم‌فریمی":"Multi-timeframe outlook",
  "ریسک‌ها":"Risks","سناریوها":"Scenarios","تحلیل AI هنوز آماده نیست.":"AI analysis is not ready yet.",
  "هیچ موتور هوش مصنوعی روی Worker پیکربندی نشده است.":"No AI engine is configured on the Worker.",
  "عملکرد واقعی سیگنال‌های ثبت‌شده":"Actual performance of recorded signals",
  "برای رتبه‌بندی سودآوری، حداقل ۳۰ معامله بسته‌شده لازم است.":"At least 30 closed trades are required to rank profitability.",
  "شناسه شبکه یا قرارداد DEX موجود نیست.":"Network ID or DEX contract is missing.",
  "کندل Binance و منابع جایگزین در دسترس نیستند.":"Binance and fallback candles are unavailable.",
  "حداقل ۶۰ کندل بسته لازم است.":"At least 60 closed candles are required.",
  "تحلیل ترکیبی":"Combined analysis","اولویت: تحلیل ترکیبی":"Priority: Combined analysis",
  "اولویت: LIT":"Priority: LIT","در حال بررسی":"Checking…","خرید":"Buy","فروش":"Sell","انتظار":"Wait",
  "۵ دقیقه":"5 minutes","۱۵ دقیقه":"15 minutes","۱ ساعت":"1 hour","۴ ساعت":"4 hours",
  "روزانه":"Daily","هفتگی":"Weekly","ماهانه":"Monthly",
  "هم‌جهتی صعودی":"Bullish alignment","هم‌جهتی نزولی":"Bearish alignment",
  "بدون تأیید چندتایم‌فریمی":"No multi-timeframe confirmation"
};

const textCache = new WeakMap<Text, string>();
const appliedText = new WeakMap<Text, string>();
const attributeCache = new WeakMap<Element, Map<string, string>>();
const appliedAttributes = new WeakMap<Element, Map<string, string>>();
const attributes = ["placeholder", "title", "aria-label", "aria-description"];

export function translateText(value: string, language: AppLanguage): string {
  if (language === "fa") return value;
  const trimmed = value.trim();
  const translated = translations[trimmed];
  if (!translated) return value;
  const start = value.indexOf(trimmed);
  return value.slice(0, start) + translated + value.slice(start + trimmed.length);
}

export function translateDom(root: HTMLElement, language: AppLanguage): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node as Text;
    let original = textCache.get(text);
    if (original === undefined || (appliedText.has(text) && appliedText.get(text) !== text.data)) {
      original = text.data;
      textCache.set(text, original);
    }
    const next = translateText(original, language);
    if (text.data !== next) text.data = next;
    appliedText.set(text, next);
  }
  const elements = [root, ...Array.from(root.querySelectorAll("*"))];
  for (const element of elements) {
    let cache = attributeCache.get(element);
    if (!cache) { cache = new Map<string, string>(); attributeCache.set(element, cache); }
    let applied = appliedAttributes.get(element);
    if (!applied) { applied = new Map<string, string>(); appliedAttributes.set(element, applied); }
    for (const attribute of attributes) {
      if (!element.hasAttribute(attribute) && !cache.has(attribute)) continue;
      let original = cache.get(attribute);
      const current = element.getAttribute(attribute) ?? "";
      if (original === undefined || (applied.has(attribute) && applied.get(attribute) !== current)) {
        original = current;
        cache.set(attribute, original);
      }
      const next = translateText(original, language);
      if (current !== next) element.setAttribute(attribute, next);
      applied.set(attribute, next);
    }
  }
}
