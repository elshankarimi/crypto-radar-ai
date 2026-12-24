#!/usr/bin/env python3
"""Inject persistent signing into the generated Capacitor Android buildTypes block."""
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
marker = "// CRYPTO_RADAR_RELEASE_SIGNING_V4"
if marker in source or "cryptoRadarRelease" in source:
    raise SystemExit("Release signing configuration already exists; refusing to duplicate it")

build_match = re.search(r"(?m)^(?P<indent>[ \t]*)buildTypes\s*\{", source)
if not build_match:
    raise SystemExit("Could not locate the generated android.buildTypes block")
indent = build_match.group("indent")
release_match = re.search(r"(?m)^([ \t]*)release\s*\{", source[build_match.end():])
if not release_match:
    raise SystemExit("Could not locate buildTypes.release")

# Declare the signing config inside the original android {} block and before
# buildTypes.release, so AGP sees a fully populated config during variant creation.
signing_block = (
    f"{indent}{marker}\n"
    f"{indent}signingConfigs {{\n"
    f'{indent}    create("cryptoRadarRelease") {{\n'
    f'        setStoreFile(project.file("crypto-radar-release.jks"))\n'
    f'        setStorePassword(System.getenv("ANDROID_KEYSTORE_PASSWORD"))\n'
    f'        setKeyAlias(System.getenv("ANDROID_KEY_ALIAS"))\n'
    f'        setKeyPassword(System.getenv("ANDROID_KEY_PASSWORD"))\n'
    f"{indent}    }}\n"
    f"{indent}}}\n"
)
insert_at = build_match.start()
source = source[:insert_at] + signing_block + source[insert_at:]

# Re-find release block after insertion and attach it explicitly.
build_match = re.search(r"(?m)^(?P<indent>[ \t]*)buildTypes\s*\{", source)
release_start = build_match.end()
release_match = re.search(r"(?m)^([ \t]*)release\s*\{", source[release_start:])
if not release_match:
    raise SystemExit("Could not locate buildTypes.release after signing insertion")
release_open_end = release_start + release_match.end()
release_indent = release_match.group(1)
assignment = f'{release_indent}    signingConfig signingConfigs.getByName("cryptoRadarRelease")\n'
source = source[:release_open_end] + "\n" + assignment + source[release_open_end:]

checks = (
    marker,
    'create("cryptoRadarRelease")',
    'setStoreFile(project.file("crypto-radar-release.jks"))',
    'signingConfig signingConfigs.getByName("cryptoRadarRelease")',
)
if any(item not in source for item in checks):
    raise SystemExit("Release signing configuration verification failed")
if source.count(marker) != 1:
    raise SystemExit("Expected exactly one release signing block")
gradle.write_text(source, encoding="utf-8")
print("Verified: release signing config is declared before buildTypes and attached to release.")
