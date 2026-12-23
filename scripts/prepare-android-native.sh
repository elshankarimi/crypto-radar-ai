#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/android/app"
PKG="$APP/src/main/java/com/cryptoradar/ai"
mkdir -p "$PKG"
cp "$ROOT/android-native/RadarNativePlugin.java" "$PKG/"
cp "$ROOT/android-native/TickerOverlayService.java" "$PKG/"
# Configure Google Services plugin for Firebase Cloud Messaging.
ROOT_GRADLE="$ROOT/android/build.gradle"
APP_GRADLE="$APP/build.gradle"
# Keep the installed Android package version aligned with the visible app name.
if [ -f "$APP_GRADLE" ]; then
  APP_VERSION_CODE="${APP_VERSION_CODE:-32000}"
  APP_VERSION_NAME="${APP_VERSION_NAME:-3.20.2}"
  sed -i -E "s/versionCode[[:space:]]+[0-9]+/versionCode ${APP_VERSION_CODE}/" "$APP_GRADLE"
  sed -i -E "s/versionName[[:space:]]+\"[^\"]+\"/versionName \"${APP_VERSION_NAME}\"/" "$APP_GRADLE"
fi
if [ -f "$ROOT_GRADLE" ] && ! grep -q 'com.google.gms:google-services' "$ROOT_GRADLE"; then
  sed -i '/dependencies[[:space:]]*{/a\        classpath "com.google.gms:google-services:4.4.4"' "$ROOT_GRADLE"
fi
if [ -f "$APP_GRADLE" ] && ! grep -q 'com.google.gms.google-services' "$APP_GRADLE"; then
  printf '\napply plugin: "com.google.gms.google-services"\n' >> "$APP_GRADLE"
fi
if [ ! -f "$APP/google-services.json" ]; then
  echo "Missing android/app/google-services.json (configure GOOGLE_SERVICES_JSON GitHub Actions secret)." >&2
  exit 1
fi
MAIN="$PKG/MainActivity.java"
if [ ! -f "$MAIN" ] || ! grep -q 'RadarNativePlugin' "$MAIN"; then
  cat > "$MAIN" <<'JAVA'
package com.cryptoradar.ai;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
public class MainActivity extends BridgeActivity {
  @Override public void onCreate(Bundle savedInstanceState) {
    registerPlugin(RadarNativePlugin.class);
    super.onCreate(savedInstanceState);
  }
}
JAVA
fi
MANIFEST="$APP/src/main/AndroidManifest.xml"
if ! grep -q 'SYSTEM_ALERT_WINDOW' "$MANIFEST"; then
  sed -i 's#<application#<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />\n    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />\n    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />\n    <application#' "$MANIFEST"
fi
if ! grep -q 'TickerOverlayService' "$MANIFEST"; then
  sed -i 's#</application>#<service android:name=".TickerOverlayService" android:exported="false" android:foregroundServiceType="specialUse"><property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="User-enabled floating cryptocurrency price ticker" /></service>\n    </application>#' "$MANIFEST"
fi
