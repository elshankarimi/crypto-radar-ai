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
  "بدون تأیید چندتایم‌فریمی":"No multi-timeframe confirmation",
  "پشتیبان‌گیری و بازیابی اطلاعات":"Backup and restore",
  "دریافت نسخه پشتیبان":"Create backup","بازیابی از فایل JSON":"Restore from JSON file","به‌روزرسانی برنامه":"App update",
  "زنده":"Live","در انتظار اتصال":"Waiting for connection","۲۴ ساعت":"24 hours","قیمت در دسترس نیست":"Price unavailable",
  "نزدیک خرید · نزدیک حمایت":"Near buy zone · near support","نزدیک فروش · نزدیک مقاومت":"Near sell zone · near resistance",
  "تمایل به خرید · تأیید نشده":"Bullish bias · unconfirmed","تمایل به فروش · تأیید نشده":"Bearish bias · unconfirmed",
  "انتظار · سیگنال واضح نیست":"Wait · no clear signal","در انتظار داده کافی برای پیشنهاد معاملاتی":"Waiting for enough data for a trade suggestion",
  "نوع نمودار":"Chart type","نمودار شمعی":"Candlestick","نمودار خطی":"Line chart","بیشترین ۲۴ساعت":"24h high",
  "بیشترین بازه نمودار":"Chart-period high","کمترین ۲۴ساعت":"24h low","کمترین بازه نمودار":"Chart-period low",
  "حجم ۲۴ساعت":"24h volume","حجم کندل‌های نمایش‌داده‌شده":"Displayed candle volume",
  "جستجو در واچ‌لیست یا بازار…":"Search watchlist or market…","در حال جست‌وجو…":"Searching…",
  "جست‌وجوی بازار جهانی و صرافی‌ها":"Search global markets and exchanges","انتخاب صرافی و جفت معاملاتی":"Select exchange and trading pair",
  "افزودن از این صرافی":"Add from this exchange","نتایج بازار جهانی":"Global market results","رتبه":"Rank",
  "تغییر ۲۴ساعته":"24h change","افزودن به واچ‌لیست":"Add to watchlist","چینش تغییر ۲۴ساعته":"Sort by 24h change",
  "ترتیب دستی":"Manual order","مثبت‌ترها اول":"Top gainers first","منفی‌ترها اول":"Top losers first",
  "بالا بردن":"Move higher","پایین آوردن":"Move lower","تنظیم هشدار قیمت":"Configure price alert",
  "اسیلاتورها ·":"Oscillators ·","محاسبه مستقل ·":"Independent calculation ·","حجم غیرعادی واچ‌لیست":"Unusual watchlist volume",
  "مورد غیرعادی":"Anomaly","متمرکز":"Centralized","غیرمتمرکز":"Decentralized","حجم در دسترس نیست":"Volume unavailable",
  "حجم غیرعادی نسبت به میانگین ۳۰ روزه":"Unusual volume vs. 30-day average","تفکیک خرید/فروش در دسترس نیست":"Buy/sell breakdown unavailable",
  "تعداد خرید":"Buy count","تعداد فروش":"Sell count","تفکیک خرید/فروش بازار غیرمتمرکز در دسترس نیست":"DEX buy/sell breakdown unavailable",
  "برابر میانگین ۳۰ روزه ·":"vs. 30-day average ·","تغییر ۲۴ساعت":"24h change","نقدینگی":"Liquidity",
  "در داده‌های چندمنبعیِ موجود، حجم غیرعادی تأیید نشد.":"No unusual volume was confirmed in the available multi-source data.",
  "در حال دریافت حجم از چند صرافی…":"Fetching volume from multiple exchanges…",
  "داده معتبر کافی از چند منبع در دسترس نیست؛ این وضعیت به معنی نبود حجم غیرعادی نیست.":"Not enough reliable multi-source data is available; this does not mean unusual volume is absent.",
  "نزدیک‌ترین آنلاک‌های واچ‌لیست · ۱۸۰ روز آینده":"Upcoming watchlist unlocks · next 180 days",
  "رویداد":"Event","بروزرسانی":"Refresh","آخرین بروزرسانی:":"Last updated:","تاریخ":"Date","مقدار":"Amount","توکن · ارزش":"Token · value",
  "نامشخص":"Unknown","سهم عرضه":"Supply share","در حال بررسی مرحله‌ای واچ‌لیست؛ هر نوبت ۱۵ دارایی بررسی می‌شود…":"Scanning the watchlist in batches of 15 assets…",
  "حکم نهایی ·":"Final verdict ·","نتیجه فعلی":"Current result","داده کافی نیست":"Insufficient data","سیگنال پیش‌نگر":"Forward-looking signal",
  "هشدار صعودی":"Bullish alert","هشدار نزولی":"Bearish alert","قدرت شواهد پیش‌نگر":"Forward-looking evidence strength",
  "عملکرد تاریخی":"Historical performance","٪ برد":"Win rate %","نمونه ناکافی":"Insufficient sample",
  "امتیاز تعدیل‌شده":"Adjusted score","امتیاز پایه":"Base score","حمایت تقریبی · ۶۰ کندل":"Approx. support · 60 candles",
  "مقاومت تقریبی · ۶۰ کندل":"Approx. resistance · 60 candles","حکم تایم‌فریم‌های نزدیک":"Nearby timeframe verdict",
  "۱ ساعته":"1 hour","۴ ساعته":"4 hours","انتظار":"Wait","در حال به‌روزرسانی تحلیل تایم‌فریم‌ها…":"Updating timeframe analysis…",
  "تحلیل مستقل هر تایم‌فریم بر اساس ۱۲۰ کندل اخیر":"Independent timeframe analysis based on the latest 120 candles",
  "در انتظار داده کافی.":"Waiting for sufficient data.","تمایل صعودی؛ ورود فقط پس از تأیید و با حدضرر.":"Bullish bias; enter only after confirmation and with a stop-loss.",
  "تمایل نزولی؛ از تعقیب حرکت پرهیز شود.":"Bearish bias; avoid chasing the move.","سیگنال‌ها هم‌جهت نیستند؛ فعلاً انتظار.":"Signals are not aligned; wait for now.",
  "جریان واقعی معاملات · تجمیع چهار صرافی":"Real trading flow · aggregated from four exchanges",
  "خرید / فروش ·":"Buy / sell ·","داده دریافت شد":"Data received","در انتظار داده معتبر":"Waiting for valid data",
  "تفکیک خرید ناموجود":"Buy breakdown unavailable","تفکیک فروش ناموجود":"Sell breakdown unavailable",
  "حجم کل:":"Total volume:","سهم خرید:":"Buy share:","خالص Binance:":"Binance net flow:",
  "تفکیک جهت خرید/فروش موجود نیست":"Buy/sell direction breakdown unavailable","حجم کل تجمیعی:":"Total aggregated volume:",
  "حجم کل تجمیعی · تفکیک خرید/فروش:":"Total aggregated volume · buy/sell breakdown:",
  "آمار تجمیعی هفتگی DEX در منبع عمومی موجود نیست.":"Weekly aggregated DEX statistics are unavailable from the public source.",
  "داده این بازه در دسترس نیست.":"Data for this period is unavailable.","ریسک قرارداد ·":"Contract risk ·",
  "بررسی امنیت قرارداد":"Contract security check","ارزیابی قرارداد و مجوزهای توکن":"Contract and token permissions assessment",
  "در حال دریافت گزارش امنیتی…":"Fetching security report…","افزودن توکن از شبکه‌های مختلف":"Add tokens from multiple networks",
  "نتایج جست‌وجو":"Search results","بستن نتایج":"Close results","در حال بررسی منابع CEX و DEX…":"Searching CEX and DEX sources…",
  "منابع متمرکز":"Centralized sources","افزودن این جفت":"Add this pair","منابع غیرمتمرکز":"Decentralized sources",
  "شبکه:":"Network:","افزودن به DEX":"Add to DEX","قرارداد:":"Contract:","نتیجه‌ای پیدا نشد.":"No results found.",
  "رتبه‌بندی جهانی بازار":"Global market rankings","دارایی دریافت‌شده":"Assets loaded","بستن فهرست":"Close list",
  "نمایش فهرست":"Show list","پاک‌کردن فهرست":"Clear list","کلید آزمایشی API کوین‌گکو (اختیاری)":"CoinGecko demo API key (optional)",
  "دریافت ۲۵۰ توکن برتر":"Load top 250 tokens","دریافت ۲۵۰ رتبه بعدی":"Load next 250 ranks",
  "مرتب‌سازی رتبه‌بندی":"Sort rankings","بیشترین رشد ۲۴ساعته":"Top 24h gainers","بیشترین افت ۲۴ساعته":"Top 24h losers",
  "بیشترین حجم ۲۴ساعته":"Highest 24h volume","جست‌وجوی نماد، نام یا آدرس قرارداد…":"Search symbol, name, or contract address…",
  "نتایج جست‌وجوی رتبه‌بندی":"Ranking search results","صفحه قبل":"Previous page","صفحه بعد":"Next page",
  "هنوز داده‌ای دریافت نشده":"No data received yet","در حال دریافت ۲۵۰ دارایی برتر…":"Loading the top 250 assets…",
  "فهرست بازار دریافت نشده؛ دوباره تلاش کن.":"Market list was not loaded; try again.","افزودن سریع":"Quick add",
  "جفت معاملاتی فعال پیدا نشد.":"No active trading pair found.","جست‌وجوی جفت‌های CEX ناموفق بود.":"CEX pair search failed.",
  "انتخاب صرافی":"Select exchange","تعداد توکن":"Token count","شفافیت":"Opacity","اندازه پنجره":"Window size",
  "عرض پنجره":"Window width","انتخاب دارایی‌های نمایشگر":"Select ticker assets","اعلان خودکار":"Automatic alerts",
  "فاصله اعلان خودکار":"Automatic alert interval","هر ۱ ساعت":"Every 1 hour","هر ۳ ساعت":"Every 3 hours",
  "هر ۵ ساعت":"Every 5 hours","هر ۱۲ ساعت":"Every 12 hours","انتخاب توکن‌های اعلان خودکار":"Select automatic alert tokens",
  "بازه":"Range","فعال‌سازی پنجره شناور ناموفق بود":"Failed to enable floating ticker","در حال اجرا…":"Running…",
  "شروع نمایشگر شناور":"Start floating ticker","توقف نمایشگر":"Stop ticker","نمایشگر فعال است":"Ticker is active",
  "آماده اجرا":"Ready","فقط در APK اندروید فعال می‌شود":"Available only in the Android APK",
  "در حال درخواست…":"Requesting…","اعلان‌ها فعال‌اند":"Notifications are enabled","فعال‌سازی اعلان‌ها":"Enable notifications",
  "قیمت دلاری":"Price in USD","درصد تغییر ۲۴ساعته":"24h change (%)","بالاتر از":"Above","پایین‌تر از":"Below",
  "مثلاً 1.25":"e.g. 1.25","مثلاً 5":"e.g. 5","ثبت هشدار":"Save alert",
  "ارسال اعلان خبرهای مهم واچ‌لیست در پس‌زمینه":"Send important watchlist news alerts in the background",
  "صدای اعلان":"Notification sound","لرزش اعلان":"Notification vibration","قیمت":"Price","فعال":"Enabled","غیرفعال":"Disabled",
  "انتخاب توکن‌ها":"Select tokens","هشدار":"Alert","اعلان پس‌زمینه پس از همگام‌سازی موفق با سرور فعال می‌شود.":"Background notifications activate after successful server sync.",
  "نسخه 3.20.13":"Version 3.20.13"
  ,"مدل ابری پاسخ نداد؛ نتیجه فقط با داده تازه‌ای که همین حالا دریافت شد و محاسبات کمی داخل برنامه ساخته شده است.":"The cloud model did not respond; this result was generated only from freshly fetched data and in-app quantitative calculations."
  ,"سهمیه رایگان روزانه Cloudflare تمام شده است.":"Cloudflare's daily free quota has been exhausted."
  ,"جزئیات سرویس:":"Service details:"
  ,"سرویس‌های هوش مصنوعی":"AI services"
  ,"دریافت داده زنده بازار ناموفق بود؛ برای جلوگیری از تحلیل با اطلاعات قدیمی، نتیجه قبلی یا محلی تولید نشد.":"Live market data could not be fetched; no stale or local result was generated."
  ,"قدیمی است":"Stale"
  ,"داده بازار تازه نیست":"Market data is not fresh"
  ,"تحلیل با درخواست من":"Analyze on request"
  ,"در انتظار داده":"Waiting for data"
  ,"قدرت شواهد":"Evidence strength"
  ,"آخرین کندل":"Latest candle"
  ,"محدوده ورود مشروط":"Conditional entry zone"
  ,"ابطال سناریو":"Scenario invalidation"
  ,"اهداف احتمالی":"Potential targets"
  ,"برد تاریخی":"Historical win rate"
  ,"آمار برد معتبر: نمونه ناکافی":"Valid win-rate statistics: insufficient sample"
  ,"قدرت شواهد احتمال سود نیست؛ نرخ برد تاریخی نیز تضمین‌کننده نتیجه بعدی نیست.":"Evidence strength is not the probability of profit; historical win rate does not guarantee future results."
  ,"در حال ارزیابی ساختار بازار، نقدینگی، مومنتوم پیش‌نگر و هم‌جهتی تایم‌فریم‌ها…":"Evaluating market structure, liquidity, forward momentum, and timeframe alignment…"
  ,"تحلیل پیش‌نگر بر پایه شواهد؛ قدرت شواهد احتمال برد نیست و سود تضمین نمی‌شود.":"Evidence-based forward analysis; evidence strength is not win probability and profit is not guaranteed."
  ,"شناسه شبکه یا قرارداد DEX موجود نیست.":"Network ID or DEX contract is missing."
  ,"کندل کافی در منابع جایگزین موجود نیست.":"Not enough candles are available from fallback sources."
  ,"معامله · برد":"Trades · wins"
  ,"میانگین خالص":"Average net"
  ,"ساختار صعودی":"Bullish structure"
  ,"ساختار نزولی":"Bearish structure"
  ,"ساختار خنثی":"Neutral structure"
  ,"و شکست ساختار هم‌جهت تأیید شده‌اند.":"and aligned break of structure have been confirmed."
  ,"نشانه اولیه دیده شده؛ منتظر تأیید بمان.":"An early signal is visible; wait for confirmation."
  ,"شرایط ورود معتبر شکل نگرفته است.":"Valid entry conditions have not formed."
  ,"پس‌آزمایی walk-forward روی ۳۰٪ پایانی داده · هزینه تخمینی رفت‌وبرگشت ۰.۱۵٪":"Walk-forward backtest on the final 30% of data · estimated round-trip cost 0.15%"
  ,"اولویت آماری فعلی: LIT":"Current statistical priority: LIT"
  ,"اولویت آماری فعلی: تحلیل ترکیبی":"Current statistical priority: Combined analysis"
  ,"برنده قابل اتکا مشخص نیست؛ حداقل ۳۰ معامله سودده لازم است.":"No reliable winner identified; at least 30 profitable trades are required."
  ,"داده کافی یا ساختار معتبر در دسترس نیست.":"Insufficient data or no valid structure is available."
  ,"هم‌جهتی تحلیل تکنیکال و LIT":"Technical analysis and LIT alignment"
  ,"تعارض تحلیل تکنیکال و LIT · فعلاً انتظار":"Technical analysis and LIT conflict · wait for now"
  ,"برای جمع‌بندی ترکیبی، هر دو موتور باید جهت معتبر داشته باشند":"Both engines must have a valid direction for a combined conclusion"
  ,"در حال تحلیل":"Analyzing"
  ,"هم‌جهتی صعودی":"Bullish alignment"
  ,"هم‌جهتی نزولی":"Bearish alignment"
  ,"بدون تأیید چندتایم‌فریمی":"No multi-timeframe confirmation"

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
