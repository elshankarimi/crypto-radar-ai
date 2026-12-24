#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/android/app"
PKG="$APP/src/main/java/com/cryptoradar/ai"
mkdir -p "$PKG"
cp "$ROOT/android-native/RadarNativePlugin.java" "$PKG/"
cp "$ROOT/android-native/TickerOverlayService.java" "$PKG/"
# Install the Crypto Radar AI market-radar adaptive launcher icon.
RES="$APP/src/main/res"
mkdir -p "$RES/drawable" "$RES/mipmap-anydpi-v26" "$RES/values"
cat > "$RES/drawable/ic_launcher_foreground.xml" <<'XML'
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#041326" android:pathData="M0,0h108v108h-108z"/>
    <path android:fillColor="#00000000" android:strokeColor="#087ec3" android:strokeAlpha="0.85" android:strokeWidth="3" android:pathData="M54,5 A49,49 0,1 1,53.9 5"/>
    <path android:fillColor="#00000000" android:strokeColor="#00d9ff" android:strokeWidth="2" android:pathData="M54,13 A41,41 0,1 1,53.9 13"/>
    <path android:fillColor="#00000000" android:strokeColor="#5feaff" android:strokeAlpha="0.35" android:strokeWidth="1.5" android:pathData="M54,25 A29,29 0,1 1,53.9 25"/>
    <path android:fillColor="#00d9ff" android:fillAlpha="0.16" android:pathData="M54,54 L54,7 A47,47 0,0 1,94 31 Z"/>
    <path android:fillColor="#087dff" android:pathData="M16,84h11v-18h-11z"/>
    <path android:fillColor="#00a8ff" android:pathData="M31,84h11v-30h-11z"/>
    <path android:fillColor="#12d9ed" android:pathData="M46,84h11v-43h-11z"/>
    <path android:fillColor="#39e5ed" android:pathData="M61,84h11v-54h-11z"/>
    <path android:fillColor="#00000000" android:strokeColor="#ffc247" android:strokeWidth="5.5" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="M12,73 L33,57 L45,62 L62,43 L74,47 L91,22"/>
    <path android:fillColor="#00000000" android:strokeColor="#fff1a0" android:strokeWidth="4.5" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="M81,23 L92,20 L90,32"/>
    <path android:fillColor="#e9fcff" android:pathData="M54,49a5,5 0,1 0,0 10a5,5 0,1 0,0 -10"/>
</vector>
cat > "$RES/values/ic_launcher_background.xml" <<'XML'
<resources><color name="ic_launcher_background">#091725</color></resources>
XML
cat > "$RES/mipmap-anydpi-v26/ic_launcher.xml" <<'XML'
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
XML
cat > "$RES/mipmap-anydpi-v26/ic_launcher_round.xml" <<'XML'
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
XML
# Configure Google Services plugin for Firebase Cloud Messaging.
ROOT_GRADLE="$ROOT/android/build.gradle"
APP_GRADLE="$APP/build.gradle"
# Derive Android version metadata from package.json (single source of truth).
python3 - "$ROOT" "$APP_GRADLE" <<'PY'
import json, re, sys
from pathlib import Path
root, gradle_path = Path(sys.argv[1]), Path(sys.argv[2])
version = json.loads((root / "package.json").read_text(encoding="utf-8"))["version"]
match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)", str(version))
if not match:
    raise SystemExit("package.json version must be semantic MAJOR.MINOR.PATCH")
major, minor, patch = map(int, match.groups())
version_code = major * 10000 + minor * 100 + patch
if version_code <= 32302:
    raise SystemExit("Android versionCode must be greater than the previous 3.23.0 release")
source = gradle_path.read_text(encoding="utf-8")
source, code_count = re.subn(r"(?m)^(\s*versionCode\s+)\d+\s*$", lambda m: m.group(1) + str(version_code), source)
name_pattern = r"""(?m)^(\s*versionName\s+)(["'])([^"']*)(["'])\s*$"""
source, name_count = re.subn(name_pattern, lambda m: m.group(1) + m.group(2) + version + m.group(4), source)
if code_count != 1 or name_count != 1:
    raise SystemExit(f"Expected one versionCode and versionName in generated Gradle file; found {code_count} and {name_count}")
if f"versionCode {version_code}" not in source or f'versionName "{version}"' not in source:
    raise SystemExit("Android Gradle version metadata did not match package.json")
gradle_path.write_text(source, encoding="utf-8")
print(f"Android package version synchronized: {version} (versionCode {version_code})")
PY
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
if ! grep -q 'REQUEST_INSTALL_PACKAGES' "$MANIFEST"; then
  sed -i 's#<application#<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n    <application#' "$MANIFEST"
fi
if ! grep -q 'POST_NOTIFICATIONS' "$MANIFEST"; then
  sed -i 's#<application#<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n    <application#' "$MANIFEST"
fi
if ! grep -q 'SYSTEM_ALERT_WINDOW' "$MANIFEST"; then
  sed -i 's#<application#<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />\n    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />\n    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />\n    <application#' "$MANIFEST"
fi
# Keep Android OS backups disabled; user-managed JSON backup remains available in-app.
if grep -q 'android:allowBackup=' "$MANIFEST"; then
  sed -i -E 's/android:allowBackup="[^"]*"/android:allowBackup="false"/' "$MANIFEST"
else
  sed -i 's#<application#<application android:allowBackup="false"#' "$MANIFEST"
fi
if grep -q 'android:usesCleartextTraffic=' "$MANIFEST"; then
  sed -i -E 's/android:usesCleartextTraffic="[^"]*"/android:usesCleartextTraffic="false"/' "$MANIFEST"
else
  sed -i 's#<application#<application android:usesCleartextTraffic="false"#' "$MANIFEST"
fi
if ! grep -q 'TickerOverlayService' "$MANIFEST"; then
  sed -i 's#</application>#<service android:name=".TickerOverlayService" android:exported="false" android:foregroundServiceType="specialUse"><property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="User-enabled floating cryptocurrency price ticker" /></service>\n    </application>#' "$MANIFEST"
fi
