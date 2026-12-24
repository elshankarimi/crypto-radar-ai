#!/usr/bin/env python3
"""Add persistent release signing to a generated Capacitor Android project."""
from pathlib import Path
import os

required = ("ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD")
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
marker = "// CRYPTO_RADAR_RELEASE_SIGNING_V3"
if marker in source or "cryptoRadarRelease" in source:
    raise SystemExit("Release signing configuration already exists; refusing to duplicate it")
if "android {" not in source:
    raise SystemExit("Generated Gradle file does not contain the Android DSL extension")

# Use explicit Android SigningConfig setters rather than Groovy dynamic-property
# assignment. This guarantees the keystore File is stored on the config object.
block = """
\n
// CRYPTO_RADAR_RELEASE_SIGNING_V3
android {
    signingConfigs {
        create("cryptoRadarRelease") {
            setStoreFile(project.file("crypto-radar-release.jks"))
            setStorePassword(System.getenv("ANDROID_KEYSTORE_PASSWORD"))
            setKeyAlias(System.getenv("ANDROID_KEY_ALIAS"))
            setKeyPassword(System.getenv("ANDROID_KEY_PASSWORD"))
        }
    }
    buildTypes {
        maybeCreate("release").setSigningConfig(signingConfigs.getByName("cryptoRadarRelease"))
    }
}
"""
gradle.write_text(source.rstrip() + block, encoding="utf-8")
updated = gradle.read_text(encoding="utf-8")
checks = (
    marker,
    'create("cryptoRadarRelease")',
    'setStoreFile(project.file("crypto-radar-release.jks"))',
    'maybeCreate("release").setSigningConfig(signingConfigs.getByName("cryptoRadarRelease"))',
)
if any(item not in updated for item in checks):
    raise SystemExit("Release signing configuration verification failed")
print("Verified: release signing config explicitly sets keystore, passwords, alias and release build type.")
