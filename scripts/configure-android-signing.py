#!/usr/bin/env python3
"""Configure the generated Capacitor Android app for a signed release APK."""
from pathlib import Path
import os
import re

required = ("ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD")
missing = [name for name in required if not os.environ.get(name)]
if missing:
    raise SystemExit("Missing signing environment variables: " + ", ".join(missing))

gradle = Path("android/app/build.gradle")
if not gradle.is_file():
    raise SystemExit("Generated android/app/build.gradle was not found")

source = gradle.read_text()

def find_block(text, pattern, description):
    match = re.search(pattern, text)
    if not match:
        return None
    opening = text.find("{", match.start())
    depth = 1
    for pos in range(opening + 1, len(text)):
        if text[pos] == "{":
            depth += 1
        elif text[pos] == "}":
            depth -= 1
            if depth == 0:
                return match.start(), opening, pos
    raise SystemExit("Unbalanced " + description + " block")

def replace_or_add_block(text, parent_pattern, child_name, child_body, description):
    parent = find_block(text, parent_pattern, description)
    if parent is None:
        raise SystemExit("Could not locate " + description + " in Android Gradle configuration")
    _, opening, closing = parent
    body = text[opening + 1:closing]
    child = find_block(body, r"\\b" + re.escape(child_name) + r"\\s*\\{", child_name)
    replacement = "        " + child_name + " {\n" + child_body + "\n        }"
    if child is None:
        return text[:closing] + "\n" + replacement + "\n" + text[closing:]
    start, _, end = child
    absolute_start = opening + 1 + start
    absolute_end = opening + 1 + end + 1
    return text[:absolute_start] + replacement + text[absolute_end:]

android = find_block(source, r"\\bandroid\\s*\\{", "android")
if android is None:
    raise SystemExit("Could not locate Android Gradle configuration")

signing = find_block(source, r"\\bsigningConfigs\\s*\\{", "signingConfigs")
release_signing = """            storeFile rootProject.file("app/crypto-radar-release.jks")
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")"""
if signing is None:
    _, android_open, android_close = android
    source = source[:android_close] + """
    signingConfigs {
        release {
""" + release_signing + """
        }
    }
""" + source[android_close:]
else:
    source = replace_or_add_block(
        source, r"\\bsigningConfigs\\s*\\{", "release",
        release_signing, "signingConfigs"
    )

source = replace_or_add_block(
    source, r"\\bbuildTypes\\s*\\{", "release",
    "            signingConfig signingConfigs.release",
    "buildTypes"
)

gradle.write_text(source)
print("Persistent release signing configured for the release build type.")
