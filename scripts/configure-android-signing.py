#!/usr/bin/env python3
"""Inject and verify the standard Android release signing configuration."""
from pathlib import Path
import os
import re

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
marker = "// CRYPTO_RADAR_RELEASE_SIGNING_V5"
if marker in source or "cryptoRadarRelease" in source:
    raise SystemExit("Release signing configuration already exists; refusing to duplicate it")

build_match = re.search(r"(?m)^(?P<indent>[ \t]*)buildTypes\s*\{", source)
if not build_match:
    raise SystemExit("Could not locate the generated android.buildTypes block")
indent = build_match.group("indent")
release_match = re.search(r"(?m)^([ \t]*)release\s*\{", source[build_match.end():])
if not release_match:
    raise SystemExit("Could not locate buildTypes.release")

signing_block = (
    f"{indent}{marker}\n"
    f"{indent}signingConfigs {{\n"
    f"{indent}    release {{\n"
    f'        storeFile file("crypto-radar-release.jks")\n'
    f'        storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")\n'
    f'        keyAlias System.getenv("ANDROID_KEY_ALIAS")\n'
    f'        keyPassword System.getenv("ANDROID_KEY_PASSWORD")\n'
    f"{indent}    }}\n"
    f"{indent}}}\n"
)
source = source[:build_match.start()] + signing_block + source[build_match.start():]
build_match = re.search(r"(?m)^(?P<indent>[ \t]*)buildTypes\s*\{", source)
release_start = build_match.end()
release_match = re.search(r"(?m)^([ \t]*)release\s*\{", source[release_start:])
if not release_match:
    raise SystemExit("Could not locate buildTypes.release after signing insertion")
release_open_end = release_start + release_match.end()
release_indent = release_match.group(1)
assignment = f"{release_indent}    signingConfig signingConfigs.release\n"
source = source[:release_open_end] + "\n" + assignment + source[release_open_end:]

verification_task = """
tasks.register("verifyCryptoRadarReleaseSigning") {
    doLast {
        def androidExtension = project.extensions.getByName("android")
        def signing = androidExtension.signingConfigs.getByName("release")
        def releaseType = androidExtension.buildTypes.getByName("release")
        println("CRYPTO_RADAR_RELEASE_CONFIG=" + signing.name)
        println("CRYPTO_RADAR_RELEASE_STORE_FILE=" + signing.storeFile)
        println("CRYPTO_RADAR_RELEASE_STORE_FILE_EXISTS=" + (signing.storeFile != null && signing.storeFile.exists()))
        println("CRYPTO_RADAR_RELEASE_TYPE_CONFIG=" + releaseType.signingConfig?.name)
        if (signing.storeFile == null || !signing.storeFile.exists()) {
            throw new GradleException("Release signing keystore path is not set or does not exist")
        }
        if (releaseType.signingConfig != signing) {
            throw new GradleException("Release build type is not using the release signing config")
        }
    }
}
"""
source = source.rstrip() + "\n\n" + verification_task
checks = (
    marker,
    'release {',
    'storeFile file("crypto-radar-release.jks")',
    'signingConfig signingConfigs.release',
    'verifyCryptoRadarReleaseSigning',
)
if any(item not in source for item in checks):
    raise SystemExit("Release signing configuration verification failed")
if source.count(marker) != 1:
    raise SystemExit("Expected exactly one release signing block")
gradle.write_text(source, encoding="utf-8")
print("Verified: standard release signing config and runtime verification task injected.")
