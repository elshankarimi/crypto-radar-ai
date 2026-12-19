#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/android/app"
PKG="$APP/src/main/java/com/cryptoradar/ai"
mkdir -p "$PKG"
cp "$ROOT/android-native/RadarNativePlugin.java" "$PKG/"
cp "$ROOT/android-native/TickerOverlayService.java" "$PKG/"
MAIN="$PKG/MainActivity.java"
if [ -f "$MAIN" ] && ! grep -q 'RadarNativePlugin' "$MAIN"; then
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
