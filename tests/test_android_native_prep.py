#!/usr/bin/env python3
"""Regression tests for generated Android native project preparation."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from PIL import Image

SOURCE_SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "prepare-android-native.sh"


class AndroidNativePrepTests(unittest.TestCase):
    def test_sets_release_version_and_required_manifest_permissions(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            scripts = root / "scripts"
            scripts.mkdir()
            script = scripts / "prepare-android-native.sh"
            shutil.copy2(SOURCE_SCRIPT, script)

            app = root / "android" / "app"
            manifest_dir = app / "src" / "main"
            manifest_dir.mkdir(parents=True)
            (app / "build.gradle").write_text(
                """plugins {
    id 'com.android.application'
}
android {
    namespace 'com.test'
    defaultConfig {
        applicationId 'com.test'
        versionCode 1
        versionName "1.0"
    }
}
""",
                encoding="utf-8",
            )
            (root / "android" / "build.gradle").write_text(
                """buildscript {
    dependencies {
    }
}
""",
                encoding="utf-8",
            )
            (root / "package.json").write_text('{"version":"3.23.5"}', encoding="utf-8")
            icon_assets = root / "android-assets"
            icon_assets.mkdir()
            fixture_icon = root / "fixture.webp"
            Image.new("RGB", (64, 64), (9, 23, 37)).save(fixture_icon, "WEBP")
            import base64
            (icon_assets / "launcher-icon.webp.b64").write_text(
                base64.b64encode(fixture_icon.read_bytes()).decode("ascii"), encoding="utf-8"
            )
            (app / "google-services.json").write_text("{}", encoding="utf-8")
            (manifest_dir / "AndroidManifest.xml").write_text(
                """<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:allowBackup="true" android:usesCleartextTraffic="true">
    </application>
</manifest>
""",
                encoding="utf-8",
            )
            native = root / "android-native"
            native.mkdir()
            (native / "RadarNativePlugin.java").write_text("// fixture\n", encoding="utf-8")
            (native / "TickerOverlayService.java").write_text("// fixture\n", encoding="utf-8")
            (native / "FcmProofMessagingService.java").write_text("// fixture\n", encoding="utf-8")

            for _ in range(2):
                result = subprocess.run(
                    ["bash", str(script)],
                    cwd=root,
                    text=True,
                    capture_output=True,
                    check=False,
                )
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

            gradle = (app / "build.gradle").read_text(encoding="utf-8")
            self.assertIn("versionCode 32305", gradle)
            self.assertIn('versionName "3.23.5"', gradle)

            manifest = (manifest_dir / "AndroidManifest.xml").read_text(encoding="utf-8")
            for permission in (
                "POST_NOTIFICATIONS",
                "SYSTEM_ALERT_WINDOW",
                "FOREGROUND_SERVICE_SPECIAL_USE",
                "WAKE_LOCK",
            ):
                self.assertIn(permission, manifest)
            self.assertNotIn("REQUEST_INSTALL_PACKAGES", manifest)
            self.assertIn("TickerOverlayService", manifest)
            self.assertIn("FcmProofMessagingService", manifest)
            self.assertIn('tools:node="remove"', manifest)
            self.assertIn("com.google.firebase.MESSAGING_EVENT", manifest)
            self.assertIn('xmlns:tools="http://schemas.android.com/tools"', manifest)
            self.assertIn('android:allowBackup="false"', manifest)
            self.assertIn('android:usesCleartextTraffic="false"', manifest)
            self.assertIn('android:icon="@mipmap/ic_launcher_cr_ai"', manifest)
            self.assertIn('android:roundIcon="@mipmap/ic_launcher_cr_ai_round"', manifest)
            resources = app / "src" / "main" / "res"
            for density in ("mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"):
                self.assertTrue((resources / f"mipmap-{density}" / "ic_launcher_cr_ai.png").is_file())
                self.assertTrue((resources / f"mipmap-{density}" / "ic_launcher_cr_ai_round.png").is_file())
                self.assertFalse((resources / f"mipmap-{density}" / "ic_launcher_cr_ai.webp").exists())
            foreground = resources / "drawable" / "ic_launcher_cr_ai_foreground.png"
            self.assertTrue(foreground.is_file())
            with Image.open(foreground) as icon:
                self.assertEqual(icon.size, (432, 432))
                self.assertEqual(icon.getpixel((0, 0))[3], 0)
                self.assertGreater(icon.getpixel((216, 216))[3], 0)
            adaptive = (resources / "mipmap-anydpi-v26" / "ic_launcher_cr_ai.xml").read_text()
            self.assertIn("@drawable/ic_launcher_cr_ai_foreground", adaptive)

    def test_overlay_service_keeps_cpu_awake_and_updates_by_stable_asset_key(self):
        root = Path(__file__).resolve().parents[1]
        service = (root / "android-native" / "TickerOverlayService.java").read_text(encoding="utf-8")
        self.assertIn("PowerManager.PARTIAL_WAKE_LOCK", service)
        self.assertIn("handler.postDelayed(wakeLockRenewal,8*60_000L)", service)
        self.assertIn("cpuWakeLock.acquire(10*60_000L)", service)
        self.assertIn("stableItemKey(candidate).equals(itemKey)", service)
        self.assertIn("return fetchDirectQuote(item);", service)
        self.assertIn("return fetchDirectCexQuote(item,false)", service)
        self.assertNotIn("allowLocalFallback", service)
        self.assertIn("private JSONObject fetchDirectCexQuote(JSONObject item,boolean includeDexScreener)", service)
        self.assertIn("directDexCexListingState(item)", service)
        self.assertIn("normalizeCoinName(name)", service)
        self.assertIn("fetchDirectCexQuote(item,false)", service)
        self.assertIn("private JSONObject fetchDirectDexQuote(JSONObject item)", service)
        self.assertIn("api.dexscreener.com/latest/dex/tokens/", service)
        self.assertIn("api.bybit.eu", service)
        self.assertIn('c.setRequestProperty("Cache-Control","no-cache, no-store, max-age=0")', service)

    def test_android_display_name_has_no_stale_version_suffix(self):
        config = Path(__file__).resolve().parents[1] / "capacitor.config.ts"
        source = config.read_text(encoding="utf-8")
        self.assertIn('appName:"Crypto Radar AI"', source)
        self.assertNotIn("3.19.0", source)

    def test_market_tickers_scroll_in_opposite_directions_and_ignore_page_swipes(self):
        root = Path(__file__).resolve().parents[1]
        app = (root / "src" / "App.tsx").read_text(encoding="utf-8")
        styles = (root / "src" / "style.css").read_text(encoding="utf-8")
        self.assertIn('className="marketPulseStrip" dir="ltr"', app)
        self.assertIn('offset+=24*', app)
        self.assertIn('className="marketMetricsViewport" dir="ltr"', app)
        self.assertIn('offset-=24*', app)
        self.assertIn('className="marketMetricsShell" data-no-swipe', app)
        self.assertIn("touch-action:pan-x", styles)
        self.assertIn(".marketPulseStrip{direction:ltr!important", styles)
        self.assertIn('className="chartControlRow" data-no-swipe', app)
        self.assertIn(".chartControlRow{display:flex", styles)
        self.assertIn(".ema7Line,.ema30Line,.ema200Line{stroke-width:1.05!important", styles)

    def test_overlay_uses_inline_quote_and_bolds_only_price_and_percent(self):
        root = Path(__file__).resolve().parents[1]
        service = (root / "android-native" / "TickerOverlayService.java").read_text(encoding="utf-8")
        self.assertIn("for(int i=0;i<items.size();i++)", service)
        self.assertNotIn("i+=2", service)
        self.assertIn("OVERLAY_GRADIENTS={{0xFF07111F,0xFF101D30}", service)
        self.assertIn("GradientDrawable.Orientation.TL_BR", service)
        self.assertIn("responsiveTextSize(22f)", service)
        self.assertIn("overlayPriceColor(double change)", service)
        self.assertIn("price.setTextColor(overlayPriceColor(d))", service)
        self.assertIn("getKcexSpotMarkets()", service)
        self.assertIn("top.setLayoutDirection(View.LAYOUT_DIRECTION_LTR)", service)
        self.assertIn("price.setMaxLines(1)", service)
        self.assertIn("price.setHorizontallyScrolling(false)", service)
        self.assertIn("price.setAutoSizeTextTypeUniformWithConfiguration", service)
        self.assertIn("sym.setAutoSizeTextTypeUniformWithConfiguration", service)
        self.assertIn("pct.setAutoSizeTextTypeUniformWithConfiguration", service)
        self.assertIn("dragTouchListener", service)
        self.assertIn("panel.setOnTouchListener(dragTouchListener)", service)
        self.assertIn("sourceButton.setOnTouchListener(dragTouchListener)", service)
        self.assertIn("rowsScroll.setOnTouchListener(rowsDragTouchListener)", service)
        self.assertIn("verticalAtScrollEdge", service)
        self.assertIn("rowsScroll.canScrollVertically(dy>0?-1:1)", service)
        self.assertNotIn("row.setOnTouchListener(dragTouchListener)", service)
        self.assertNotIn("sym.setOnTouchListener(dragTouchListener)", service)
        self.assertNotIn("pct.setOnTouchListener(dragTouchListener)", service)
        self.assertNotIn("price.setOnTouchListener(dragTouchListener)", service)
        self.assertIn("else if(view==sourceButton)showSourceMenu()", service)
        self.assertIn("rowsContainer.measure(View.MeasureSpec.makeMeasureSpec(contentWidth,View.MeasureSpec.EXACTLY)", service)
        self.assertIn("scrollParams.height=Math.min(contentHeight,maxHeight)", service)
        self.assertNotIn("count*68", service)
        self.assertIn("rowsScroll.setVerticalScrollBarEnabled(true)", service)
        self.assertIn("new ScrollView(this)", service)
        self.assertIn("panel.setOnTouchListener(dragTouchListener)", service)
        self.assertIn("cycleOverlayColor()", service)
        self.assertIn("KCEX", service)
        self.assertIn('rareQuote(row==null?Double.NaN:row.optDouble("price",Double.NaN),row==null?0:row.optDouble("rate",0),"KCEX")', service)
        self.assertIn("wss://ws.kkcex.com/websocket", service)
        self.assertIn("ex_single_market", service)
        self.assertIn("ex_last_trade", service)
        self.assertIn("GZIPInputStream", service)
        self.assertIn("Base64.decode", service)
        self.assertNotIn("api.coingecko.com/api/v3/exchanges/kcex/tickers", service)
        self.assertIn('top.addView(price,new LinearLayout.LayoutParams(0,-2,1.0f));', service)
        self.assertIn('sym.setMaxWidth', service)
        self.assertIn('price.setGravity(Gravity.START|Gravity.CENTER_VERTICAL)', service)
        self.assertIn('private boolean isVpnActive()', service)
        self.assertNotIn('WORKER+\"/api/market/quote?', service)
        self.assertIn('top.addView(pct,new LinearLayout.LayoutParams(-2,-2));', service)
        self.assertIn('pct.setTypeface(null,1);', service)
        self.assertIn('price.setTypeface(null,1);', service)
        self.assertIn('sym.setTypeface(null,0);', service)
        self.assertNotIn('sym.setTypeface(null,1);', service)
        self.assertIn('negative?"-":"+"', service)


    def test_overlay_live_heartbeat_uses_freshness_and_distinct_live_offline_colors(self):
        service = (Path(__file__).resolve().parents[1] / "android-native" / "TickerOverlayService.java").read_text(encoding="utf-8")
        self.assertIn("class PulseLineView extends View", service)
        self.assertIn("0xFF61E6D0", service)
        self.assertIn("0xFFFF8294", service)
        self.assertIn("lastLiveDataAt>0", service)
        self.assertIn("lastLiveDataAt=System.currentTimeMillis()", service)
        self.assertIn("postInvalidateDelayed(55L)", service)
        self.assertIn("header.addView(pulseLine", service)

    def test_ai_analysis_prompt_obeys_selected_language(self):
        worker = Path(__file__).resolve().parents[1] / "cloudflare" / "worker.js"
        source = worker.read_text(encoding="utf-8")
        self.assertIn('payload.language === "en" ? "English" : "Persian"', source)
        self.assertIn("Every natural-language value in the JSON response must use", source)
        self.assertIn('if(outputLanguage==="English"&&hasPersianText(a))', source)
        self.assertIn('language: payload.language === "en" ? "en" : "fa"', source)
        self.assertIn('rateLimitGuard(env,request,"ai-analysis:"+symbol+":"+timeframe+":"+(payload.language==="en"?"en":"fa"),1,20', source)
        panel = (Path(__file__).resolve().parents[1] / "src" / "AIAnalystPanel.tsx").read_text(encoding="utf-8")
        app = (Path(__file__).resolve().parents[1] / "src" / "App.tsx").read_text(encoding="utf-8")
        self.assertIn("language:current.language", panel)
        self.assertIn("<AIAnalystPanel language={language}", app)



    def test_updater_accepts_current_repository_release_assets(self):
        root = Path(__file__).resolve().parents[1]
        plugin = (root / "android-native" / "RadarNativePlugin.java").read_text(encoding="utf-8")
        self.assertIn("/elshankarimi/crypto-radar-ai/releases/download/", plugin)
        self.assertNotIn("/elshankarimi/revoker/releases/download/", plugin)
        self.assertIn("releasePath.group(1).equals(releasePath.group(2))", plugin)
        self.assertIn("openReleaseDownload", plugin)
        self.assertNotIn("downloadApk", plugin)
        self.assertNotIn("getApkDownloadStatus", plugin)
        self.assertNotIn("installDownloadedApk", plugin)
        self.assertNotIn("ACTION_MANAGE_UNKNOWN_APP_SOURCES", plugin)
        self.assertNotIn("DownloadManager", plugin)
        self.assertIn("overlayStatus", plugin)

    def test_overlay_survives_app_task_removal_and_recovers_after_service_recreation(self):
        root = Path(__file__).resolve().parents[1]
        service = (root / "android-native" / "TickerOverlayService.java").read_text(encoding="utf-8")
        plugin = (root / "android-native" / "RadarNativePlugin.java").read_text(encoding="utf-8")
        app = (root / "src" / "App.tsx").read_text(encoding="utf-8")
        self.assertIn('putBoolean("enabled",true)', service)
        self.assertIn('getBoolean("enabled",false)', service)
        self.assertIn("onTaskRemoved", service)
        self.assertIn("scheduleRestart()", service)
        self.assertIn("setAndAllowWhileIdle", service)
        self.assertIn("return START_STICKY", service)
        self.assertIn("cancelScheduledRestart", plugin)
        self.assertIn("RadarNative.overlayStatus()", app)
        self.assertIn("name:w.name", app)

    def test_market_pulse_uses_compact_text_and_wraps_long_symbols(self):
        root = Path(__file__).resolve().parents[1]
        styles = (root / "src" / "style.css").read_text(encoding="utf-8")
        self.assertIn(".marketPulseItem .marketPulseSymbol{font-size:8px!important", styles)
        self.assertIn("white-space:normal!important", styles)
        self.assertIn("overflow-wrap:anywhere", styles)
        self.assertIn(".marketPulseItem span:not(.marketPulseSymbol){font-size:9.6px!important}", styles)


    def test_native_fcm_proof_handler_uses_keystore_secret_and_fixed_https_endpoint(self):
        root = Path(__file__).resolve().parents[1]
        service = (root / "android-native" / "FcmProofMessagingService.java").read_text(encoding="utf-8")
        plugin = (root / "android-native" / "RadarNativePlugin.java").read_text(encoding="utf-8")
        app = (root / "src" / "App.tsx").read_text(encoding="utf-8")
        script = (root / "scripts" / "prepare-android-native.sh").read_text(encoding="utf-8")
        self.assertIn("com.google.firebase:firebase-messaging:25.0.1", script)
        self.assertIn("extends MessagingService", service)
        self.assertIn("super.onMessageReceived(message)", service)
        self.assertIn("crypto_radar_device_secret_v1", service)
        self.assertIn("device_secret_enc", service)
        self.assertIn("device_id", service)
        self.assertIn("https://crypto-radar-alerts.love-elshan.workers.dev/api/fcm/ack", service)
        self.assertIn('editor.putString("device_id",deviceId)', plugin)
        self.assertIn('saveEnrollmentCode({code,deviceId})', app)
        self.assertIn('/api/fcm/status', app)

    def test_native_overlay_has_okhttp_dependency_and_silent_channel(self):
        root = Path(__file__).resolve().parents[1]
        script = (root / "scripts" / "prepare-android-native.sh").read_text(encoding="utf-8")
        service = (root / "android-native" / "TickerOverlayService.java").read_text(encoding="utf-8")
        self.assertIn("com.squareup.okhttp3:okhttp:4.12.0", script)
        self.assertNotIn("REQUEST_INSTALL_PACKAGES", script)
        self.assertIn("wss://ws.kkcex.com/websocket", service)
        self.assertIn("radar_overlay_silent_v2", service)
        self.assertIn("setOnlyAlertOnce(true)", service)


if __name__ == "__main__":
    unittest.main(verbosity=2)
