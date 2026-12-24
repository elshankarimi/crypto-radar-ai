#!/usr/bin/env python3
"""Add deterministic persistent release signing to a generated Capacitor Android project."""
from pathlib import Path
import os

required = (
    "ANDROID_KEYSTORE_PASSWORD",
    "ANDROID_KEY_ALIAS",
    "ANDROID_KEY_PASSWORD",
)
missing = [name for name in required if not os.environ.get(name)]
if missing:
    raise SystemExit("Missing signing environment variables: " + ", ".join(missing))

gradle = Path("android/app/build.gradle")
keystore = Path("android/app/crypto-radar-release.jks")
if not gradle.is_file():
    raise SystemExit("Generated android/app/build.gradle was not found")
if not keystore.is_file() or keystore.stat().st_size == 0:
    raise SystemExit("Decoded release keystore is missing or empty")

source = gradle.read_text(encoding="utf-8")
marker = "// CRYPTO_RADAR_RELEASE_SIGNING_V2"
if marker in source:
    raise SystemExit("Release signing configuration was already injected; refusing to duplicate it")
if "cryptoRadarRelease" in source:
    raise SystemExit("A cryptoRadarRelease signing config already exists; refusing to duplicate it")
if "android {" not in source:
    raise SystemExit("Generated Gradle file does not contain the Android DSL extension")

# Append a second configuration closure. Gradle evaluates it after the generated
# Android extension has created its default build types, avoiding brittle parsing
# and ensuring the signing config exists before it is assigned to release.
block = """
\n
// CRYPTO_RADAR_RELEASE_SIGNING_V2
android {
    signingConfigs {
        create("cryptoRadarRelease") {
            storeFile = file("crypto-radar-release.jks")
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
    buildTypes {
        maybeCreate("release").signingConfig = signingConfigs.getByName("cryptoRadarRelease")
    }
}
"""
gradle.write_text(source.rstrip() + block, encoding="utf-8")

updated = gradle.read_text(encoding="utf-8")
checks = (
    marker,
    'create("cryptoRadarRelease")',
    'storeFile = file("crypto-radar-release.jks")',
    'maybeCreate("release").signingConfig = signingConfigs.getByName("cryptoRadarRelease")',
)
if any(item not in updated for item in checks):
    raise SystemExit("Release signing configuration verification failed")
print("Verified: persistent signing config is declared and assigned to release build type.")
