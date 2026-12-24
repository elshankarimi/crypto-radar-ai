#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/android/app"
PKG="$APP/src/main/java/com/cryptoradar/ai"
mkdir -p "$PKG"
cp "$ROOT/android-native/RadarNativePlugin.java" "$PKG/"
cp "$ROOT/android-native/TickerOverlayService.java" "$PKG/"
# Install the exact supplied Crypto Radar AI launcher artwork in all Android launcher densities.
RES="$APP/src/main/res"
mkdir -p "$RES/drawable" "$RES/drawable-nodpi" "$RES/mipmap-mdpi" "$RES/mipmap-hdpi" "$RES/mipmap-xhdpi" "$RES/mipmap-xxhdpi" "$RES/mipmap-xxxhdpi" "$RES/mipmap-anydpi-v26" "$RES/values"
ICON_B64="$ROOT/android-assets/launcher-icon.webp.b64"
test -s "$ICON_B64"
TMP_ICON="$(mktemp --suffix=.webp)"
trap 'rm -f "$TMP_ICON"' EXIT
base64 --decode "$ICON_B64" > "$TMP_ICON"
test -s "$TMP_ICON"
for density in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
  rm -f "$RES/mipmap-$density/ic_launcher.png" "$RES/mipmap-$density/ic_launcher_round.png"
  cp "$TMP_ICON" "$RES/mipmap-$density/ic_launcher.webp"
  cp "$TMP_ICON" "$RES/mipmap-$density/ic_launcher_round.webp"
done
cp "$TMP_ICON" "$RES/drawable-nodpi/ic_launcher_art.webp"
cat > "$RES/drawable/ic_launcher_foreground.xml" <<'XML'
<bitmap xmlns:android="http://schemas.android.com/apk/res/android" android:src="@drawable/ic_launcher_art" android:gravity="fill"/>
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
# Explicitly bind the installed Android application and round launcher icons.
python3 - "$MANIFEST" <<'PYICON'
import re, sys
from pathlib import Path
path = Path(sys.argv[1])
source = path.read_text(encoding="utf-8")
match = re.search(r"<application\\b[^>]*>", source)
if not match: raise SystemExit("AndroidManifest.xml has no application element")
tag = match.group(0)
for attr, value in (("icon", "@mipmap/ic_launcher"), ("roundIcon", "@mipmap/ic_launcher_round")):
    pattern = "android:" + attr + "=\"[^\"]*\""
    replacement = "android:" + attr + "=\"" + value + "\""
    if re.search(pattern, tag): tag = re.sub(pattern, replacement, tag, count=1)
    else: tag = tag[:-1] + " " + replacement + ">"
source = source[:match.start()] + tag + source[match.end():]
path.write_text(source, encoding="utf-8")
if "android:icon=\"@mipmap/ic_launcher\"" not in tag or "android:roundIcon=\"@mipmap/ic_launcher_round\"" not in tag: raise SystemExit("Launcher icon references were not applied")
print("Verified explicit launcher icon and roundIcon manifest references")
PYICON
