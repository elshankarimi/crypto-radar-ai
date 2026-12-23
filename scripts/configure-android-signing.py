#!/usr/bin/env python3
"""Inject release signing into the Android DSL before AGP locks its model."""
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

source = gradle.read_text()
if not re.search(r"\\bandroid\\s*\\{", source):
    raise SystemExit("Could not locate Android Gradle extension")

# Remove any previous experimental append-only block, making this script idempotent.
marker = "// CRYPTO_RADAR_EXPLICIT_RELEASE_SIGNING"
if marker in source:
    source = source[:source.index(marker)].rstrip() + "\\n"

# Place signingConfigs inside android {}, before buildTypes, while AGP DSL is open.
build_types = re.search(r"(?m)^( *)(buildTypes\\s*\\{)", source)
if not build_types:
    raise SystemExit("Could not locate android.buildTypes")
indent = build_types.group(1)
child = indent + "    "
grandchild = child + "    "
signing_block = (
    f"{indent}signingConfigs {{\\n"
    f"{child}release {{\\n"
    f'{grandchild}storeFile file("crypto-radar-release.jks")\\n'
    f'{grandchild}storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")\\n'
    f'{grandchild}keyAlias System.getenv("ANDROID_KEY_ALIAS")\\n'
    f'{grandchild}keyPassword System.getenv("ANDROID_KEY_PASSWORD")\\n'
    f"{child}}}\\n"
    f"{indent}}}\\n"
)
source = source[:build_types.start()] + signing_block + source[build_types.start():]

# Bind the release build type to the DSL signing config before AGP finalizes it.
release_open = re.search(
    r"(?m)^( *)(buildTypes\\s*\\{\\s*\\n)( *)(release\\s*\\{)",
    source,
)
if not release_open:
    raise SystemExit("Could not locate buildTypes.release block")
release_indent = release_open.group(3) + "    "
insert_at = release_open.end()
source = source[:insert_at] + "\\n" + release_indent + "signingConfig signingConfigs.release" + source[insert_at:]

# Structural assertions prevent another false-positive text-only validation.
if source.count("signingConfigs {") != 1:
    raise SystemExit("Expected exactly one signingConfigs block")
if "signingConfig signingConfigs.release" not in source:
    raise SystemExit("Release build type is not bound to signingConfigs.release")
if "afterEvaluate" in source[source.find(marker):] if marker in source else False:
    raise SystemExit("Unexpected late signing configuration remains")

gradle.write_text(source)
print("Verified: release signingConfigs and buildTypes.release binding are injected inside the Android DSL.")
