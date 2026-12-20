# Crypto Radar AI — مرحله بعدی (Android native)

## 1) VPN-aware connectivity
- پیاده‌سازی شده: تشخیص وضعیت شبکه/VPN با Android ConnectivityManager و NetworkCapabilities (TRANSPORT_VPN) و نمایش وضعیت در هدر اپ.
- نمایش وضعیت VPN و وضعیت واقعی دسترسی به API؛ عدم ادعای اینکه خود برنامه VPN را کنترل می‌کند.
- درخواست‌ها از مسیر پیش‌فرض سیستم عبور می‌کنند؛ برنامه نباید VPN را دور بزند یا تونل جایگزین بسازد.
- تست‌های لازم: بدون VPN، VPN روشن، تغییر سرور VPN، قطع/وصل شبکه، captive portal و محدودیت منطقه‌ای سرویس‌ها.
- WebSocket و REST باید health-check، timeout، backoff و fallback داشته باشند. VPN روشن لزوماً به معنی دسترسی به Binance/CoinGecko نیست.

## 2) Background alerts / offline
- پیاده‌سازی کد سمت اپ و Worker: اعلان هنگام خاموش بودن صفحه و بسته بودن UI با FCM push از backend پایش قیمت/قواعد؛ فعال‌سازی نهایی منوط به استقرار Worker و تنظیم Firebase/OpenAI secrets است.
- WorkManager برای همگام‌سازی و پردازش‌های دوره‌ای کم‌تواتر؛ Android background limits اجازه polling دائمی تضمین‌شده نمی‌دهند.
- در نبود اینترنت، قیمت جدید قابل دریافت نیست. فقط آخرین قیمت ذخیره‌شده و هشدارهای قبلاً دریافت‌شده نمایش داده می‌شوند.
- اگر کاربر بخواهد پایش مستقل از سرور باشد، foreground service با اعلان دائمی و مصرف باتری/محدودیت‌های OEM لازم است؛ انتخاب آگاهانه کاربر و سیاست‌های اندروید باید رعایت شود.
- FCM نیازمند backend، کلیدهای امن، ثبت device token، رضایت کاربر و قواعد سمت سرور است؛ هیچ secret در APK یا مخزن قرار نگیرد.

## 3) Floating multi-token ticker
- پیاده‌سازی Android overlay با TYPE_APPLICATION_OVERLAY و مجوز ACTION_MANAGE_OVERLAY_PERMISSION.
- نمایش حداقل 10 توکن انتخابی، قیمت، درصد 24h، زمان آخرین به‌روزرسانی، drag/move، collapse/close.
- درخواست مجوز شفاف و اختیاری؛ بدون مجوز overlay اپ همچنان کامل کار کند.
- یک foreground service کنترل‌شده برای refresh؛ محدودیت نرخ و مصرف باتری. نمایش داده stale در حالت offline با برچسب زمان.
- رعایت Google Play policy و محدودیت‌های HyperOS/MIUI؛ ممکن است کاربر نیازمند مجوز نمایش پنجره شناور و autostart باشد.

## 4) Learning from outcomes and documented trader methods
- هر سیگنال با زمان، دارایی، شبکه، تایم‌فریم، شرایط بازار، entry/stop/target و نسخه استراتژی ثبت شود.
- نتایج با داده‌های آینده و قواعد محافظه‌کارانه OHLCV محاسبه شود؛ اگر stop و target در یک کندل هر دو لمس شوند، stop مقدم فرض شود.
- گزارش win rate، expectancy، profit factor، max drawdown، میانگین بازده و نمونه‌تعداد؛ تفکیک به تایم‌فریم و رژیم بازار.
- داده آموزشی فقط از معاملات ثبت‌شده/داده مجاز و منابع مستند با انتساب و شرایط استفاده روشن؛ نه ادعای دسترسی به معاملات خصوصی تریدرها.
- جلوگیری از look-ahead bias و survivorship bias؛ train/test زمانی، walk-forward و کارمزد/لغزش در بک‌تست.
- وزن‌دهی به الگوها فقط پس از حداقل نمونه کافی (فعلاً 30 نمونه) و نمایش تعداد نمونه و عدم‌قطعیت.
- این ماژول تحلیل و آموزش است، نه توصیه مالی یا تضمین سود.

## Release gates
1. ساخت و تست pluginهای native در Android 16 و HyperOS روی دستگاه واقعی، به‌ویژه ماندگاری foreground service پس از خروج از اپ.
2. تست شبکه با/بدون VPN و بررسی endpoint availability در محل کاربر.
3. تست FCM در حالت صفحه خاموش، app swiped-away، Doze و battery optimization.
4. تست overlay permission و سازگاری با Android 16.
5. تست unit/integration برای ارزیابی سیگنال و backtest.
6. بررسی حریم خصوصی، مجوزها، battery use، dependency audit و امضای release امن.
