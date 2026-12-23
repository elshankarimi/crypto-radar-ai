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
    child = find_block(body, re.escape(child_name) + r"\s*\{", child_name)
    replacement = "        " + child_name + " {\n" + child_body + "\n        }"
    if child is None:
        return text[:closing] + "\n" + replacement + "\n" + text[closing:]
    start, _, end = child
    absolute_start = opening + 1 + start
    absolute_end = opening + 1 + end + 1
    return text[:absolute_start] + replacement + text[absolute_end:]

android = find_block(source, r"android\s*\{", "android")
if android is None:
    raise SystemExit("Could not locate Android Gradle configuration")

# Configure a dedicated release signing config inside android.signingConfigs.
android_block = find_block(source, r"android\s*\{", "android")
if android_block is None:
    raise SystemExit("Could not locate Android Gradle configuration")

_, android_open, android_close = android_block
signing_block = find_block(source, r"signingConfigs\s*\{", "signingConfigs")
release_signing = """        release {
            storeFile rootProject.file("app/crypto-radar-release.jks")
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }"""

if signing_block is None:
    source = source[:android_close] + """
    signingConfigs {
""" + release_signing + """
    }
""" + source[android_close:]
else:
    _, signing_open, signing_close = signing_block
    inner = source[signing_open + 1:signing_close]
    release_block = find_block(inner, r"release\s*\{", "release signing config")
    if release_block is None:
        source = source[:signing_close] + "\n" + release_signing + "\n" + source[signing_close:]
    else:
        rel_start, _, rel_end = release_block
        abs_start = signing_open + 1 + rel_start
        abs_end = signing_open + 1 + rel_end + 1
        source = source[:abs_start] + release_signing.strip() + source[abs_end:]

# Only the release build type uses the persistent key.
build_types = find_block(source, r"buildTypes\s*\{", "buildTypes")
if build_types is None:
    raise SystemExit("Could not locate buildTypes in Android Gradle configuration")
_, types_open, types_close = build_types
types_inner = source[types_open + 1:types_close]
release_type = find_block(types_inner, r"release\s*\{", "release build type")
release_type_body = "            signingConfig signingConfigs.release"
if release_type is None:
    source = source[:types_close] + """
        release {
""" + release_type_body + """
        }
""" + source[types_close:]
else:
    rel_start, rel_open, rel_close = release_type
    absolute_open = types_open + 1 + rel_open
    absolute_close = types_open + 1 + rel_close
    body = source[absolute_open + 1:absolute_close]
    if re.search(r"signingConfig\s+", body):
        body = re.sub(r"signingConfig\s+signingConfigs\.\w+", release_type_body.strip(), body)
    else:
        body += "\n" + release_type_body + "\n"
    source = source[:absolute_open + 1] + body + source[absolute_close:]

gradle.write_text(source)
print("Persistent release signing configured for the release build type.")
