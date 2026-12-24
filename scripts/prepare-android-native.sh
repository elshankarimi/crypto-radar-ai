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
    <path android:fillColor="#030B1B" android:pathData="M0,0h108v108h-108z"/>
    <path android:fillColor="#071D35" android:pathData="M0,0h108v108h-108z"/>
    <path android:fillColor="#00D9FF" android:fillAlpha="0.08" android:pathData="M54,54 L54,7 A47,47 0,0 1,94 31 Z"/>
    <path android:fillColor="#00000000" android:strokeColor="#087EC3" android:strokeAlpha="0.75" android:strokeWidth="2.5" android:pathData="M54,7 A47,47 0,1 1,53.9 7"/>
    <path android:fillColor="#00000000" android:strokeColor="#00D9FF" android:strokeWidth="1.8" android:pathData="M54,14 A40,40 0,1 1,53.9 14"/>
    <path android:fillColor="#00000000" android:strokeColor="#5FEAFF" android:strokeAlpha="0.38" android:strokeWidth="1.2" android:pathData="M54,25 A29,29 0,1 1,53.9 25"/>
    <path android:fillColor="#00000000" android:strokeColor="#28CFFF" android:strokeAlpha="0.55" android:strokeWidth="0.8" android:pathData="M8,54h92 M54,8v92"/>
    <path android:fillColor="#00000000" android:strokeColor="#28CFFF" android:strokeAlpha="0.22" android:strokeWidth="0.7" android:pathData="M20,20L88,88 M88,20L20,88"/>
    <path android:fillColor="#1B9DD8" android:fillAlpha="0.3" android:pathData="M19,36h2v2h-2z M24,31h2v2h-2z M29,35h2v2h-2z M34,29h2v2h-2z M39,34h2v2h-2z M44,28h2v2h-2z M64,29h2v2h-2z M69,34h2v2h-2z M74,29h2v2h-2z M79,35h2v2h-2z M84,31h2v2h-2z"/>
    <path android:fillColor="#087DFF" android:pathData="M20,72h5v13h-5z"/>
    <path android:fillColor="#00A8FF" android:pathData="M29,65h5v20h-5z"/>
    <path android:fillColor="#12D9ED" android:pathData="M38,59h5v26h-5z"/>
    <path android:fillColor="#39E5ED" android:pathData="M47,53h5v32h-5z"/>
    <path android:fillColor="#72F2FF" android:pathData="M56,47h5v38h-5z"/>
    <path android:fillColor="#12D98B" android:pathData="M65,55h5v30h-5z"/>
    <path android:fillColor="#12D98B" android:pathData="M74,43h5v42h-5z"/>
    <path android:fillColor="#FF536B" android:pathData="M83,50h5v35h-5z"/>
    <path android:fillColor="#00000000" android:strokeColor="#FFC247" android:strokeWidth="5.2" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="M14,75 L31,61 L41,65 L54,51 L65,55 L88,27"/>
    <path android:fillColor="#FFF1A0" android:pathData="M78,26 L91,22 L88,36 Z"/>
    <path android:fillColor="#00000000" android:strokeColor="#00D9FF" android:strokeAlpha="0.8" android:strokeWidth="1.4" android:pathData="M14,83 C28,98 79,100 94,82"/>
    <path android:fillColor="#00000000" android:strokeColor="#FFC247" android:strokeAlpha="0.8" android:strokeWidth="1" android:pathData="M18,88 C34,102 75,102 91,87"/>
    <path android:fillColor="#041326" android:strokeColor="#62E9FF" android:strokeWidth="1.6" android:pathData="M21,77a10,10 0,1 0,20 0a10,10 0,1 0,-20 0"/>
    <path android:fillColor="#041326" android:strokeColor="#FFC247" android:strokeWidth="2" android:pathData="M38,76a16,16 0,1 0,32 0a16,16 0,1 0,-32 0"/>
    <path android:fillColor="#041326" android:strokeColor="#62E9FF" android:strokeWidth="1.6" android:pathData="M67,77a10,10 0,1 0,20 0a10,10 0,1 0,-20 0"/>
    <path android:fillColor="#FFC247" android:pathData="M54,65 L60,76 L54,87 L48,76 Z"/>
    <path android:fillColor="#FFF1A0" android:pathData="M54,68 L58,76 L54,80 L50,76 Z"/>
    <path android:fillColor="#62DFFF" android:pathData="M31,70 L36,77 L31,84 L26,77 Z"/>
    <path android:fillColor="#7E8FFF" android:pathData="M31,74 L36,77 L31,80 L26,77 Z"/>
    <path android:fillColor="#00D9FF" android:pathData="M72,73h10v2h-10z M72,78h10v2h-10z"/>
    <path android:fillColor="#A76BFF" android:pathData="M72,81h10v2h-10z"/>
    <path android:fillColor="#E9FCFF" android:pathData="M54,49a5,5 0,1 0,0 10a5,5 0,1 0,0 -10"/>
</vector>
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
