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

def block(text, pattern, description):
    match = re.search(pattern, text)
    if not match:
        raise SystemExit("Could not locate " + description)
    opening = text.find("{", match.start())
    depth = 0
    quote = None
    escaped = False
    for i in range(opening, len(text)):
        ch = text[i]
        if quote:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == quote:
                quote = None
            continue
        if ch in ("'", '"'):
            quote = ch
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return match.start(), opening, i
    raise SystemExit("Unbalanced " + description)

a_start, a_open, a_close = block(source, r"\bandroid\s*\{", "android block")
android_body = source[a_open + 1:a_close]
release_signing = """    release {
        storeFile = new File(projectDir, "crypto-radar-release.jks")
        storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
        keyAlias System.getenv("ANDROID_KEY_ALIAS")
        keyPassword System.getenv("ANDROID_KEY_PASSWORD")
    }"""

# Ensure signingConfigs is declared before buildTypes. Gradle evaluates these
# DSL blocks in source order, so a later signingConfigs block is too late.
signing_match = re.search(r"\bsigningConfigs\s*\{", android_body)
signing_contents = ""
if signing_match:
    _, s_open, s_close = block(android_body, r"\bsigningConfigs\s*\{", "android.signingConfigs")
    signing_contents = android_body[s_open + 1:s_close]
    android_body = android_body[:signing_match.start()] + android_body[s_close + 1:]

existing = re.search(r"\brelease\s*\{", signing_contents)
if existing:
    _, r_open, r_close = block(signing_contents, r"\brelease\s*\{", "release signing config")
    signing_contents = signing_contents[:existing.start()] + release_signing + signing_contents[r_close + 1:]
else:
    signing_contents += "\n" + release_signing + "\n"

bt_match = re.search(r"\bbuildTypes\s*\{", android_body)
if not bt_match:
    raise SystemExit("Could not locate android.buildTypes")
android_body = (
    android_body[:bt_match.start()]
    + "    signingConfigs {\n" + signing_contents + "\n    }\n\n    "
    + android_body[bt_match.start():]
)

bt_match = re.search(r"\bbuildTypes\s*\{", android_body)
if not bt_match:
    raise SystemExit("Could not locate android.buildTypes")
_, bt_open, bt_close = block(android_body, r"\bbuildTypes\s*\{", "android.buildTypes")
bt_body = android_body[bt_open + 1:bt_close]
rt_match = re.search(r"\brelease\s*\{", bt_body)
if rt_match:
    _, rt_open, rt_close = block(bt_body, r"\brelease\s*\{", "release build type")
    release_body = bt_body[rt_open + 1:rt_close]
    release_body = re.sub(r"signingConfig\s+signingConfigs\.\w+", "", release_body)
    release_body += "\n            signingConfig signingConfigs.release\n        "
    bt_body = bt_body[:rt_open + 1] + release_body + bt_body[rt_close:]
else:
    bt_body += "\n        release {\n            signingConfig signingConfigs.release\n        }\n"

android_body = android_body[:bt_open + 1] + bt_body + android_body[bt_close:]
source = source[:a_open + 1] + android_body + source[a_close:]

_, check_open, check_close = block(source, r"\bandroid\s*\{", "android block")
checked = source[check_open + 1:check_close]
if not re.search(r"signingConfigs\s*\{[\s\S]*?\brelease\s*\{", checked):
    raise SystemExit("Release signing config was not created inside android.signingConfigs")
if not re.search(r"buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?signingConfig\s+signingConfigs\.release", checked):
    raise SystemExit("Release build type is not linked to android.signingConfigs.release")

gradle.write_text(source)

keystore = Path("android/app/crypto-radar-release.jks")
if not keystore.is_file() or keystore.stat().st_size == 0:
    raise SystemExit("Decoded release keystore is missing or empty at android/app/crypto-radar-release.jks")

if 'storeFile = new File(projectDir, "crypto-radar-release.jks")' not in source:
    raise SystemExit("Release signing config does not use the explicit app module keystore path")

print("Verified: release keystore exists and android.signingConfigs.release uses the explicit app module path.")
