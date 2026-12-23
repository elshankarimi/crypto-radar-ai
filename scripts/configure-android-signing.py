#!/usr/bin/env python3
"""Configure the generated Capacitor Android app to use the repository release key."""
from pathlib import Path
import re
import os

required = ("ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD")
missing = [name for name in required if not os.environ.get(name)]
if missing:
    raise SystemExit("Missing signing environment variables: " + ", ".join(missing))

gradle = Path("android/app/build.gradle")
if not gradle.is_file():
    raise SystemExit("Generated android/app/build.gradle was not found")

source = gradle.read_text()
if "signingConfigs {" not in source:
    block = """
    signingConfigs {
        release {
            storeFile file("crypto-radar-release.jks")
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
"""
    match = re.search(r"\bandroid\s*\{", source)
    if not match:
        raise SystemExit("Could not locate the Android Gradle configuration block")
    pos = match.end()
    source = source[:pos] + block + source[pos:]

if "debug { signingConfig signingConfigs.release }" not in source:
    match = re.search(r"\bbuildTypes\s*\{", source)
    if not match:
        raise SystemExit("Could not locate buildTypes in Android Gradle configuration")
    pos = match.end()
    source = source[:pos] + "\n        debug { signingConfig signingConfigs.release }" + source[pos:]

gradle.write_text(source)
print("Persistent signing configured; keystore contents and credentials were not printed.")
