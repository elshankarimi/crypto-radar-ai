#!/usr/bin/env python3
"""Configure the generated Capacitor Android app to use the persistent release key."""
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
signing_match = re.search(r"\\bsigningConfigs\\s*\\{", source)
if not signing_match:
    android_match = re.search(r"\\bandroid\\s*\\{", source)
    if not android_match:
        raise SystemExit("Could not locate Android Gradle configuration")
    insert_at = android_match.end()
    source = source[:insert_at] + """
    signingConfigs {
        release {
            storeFile file("crypto-radar-release.jks")
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
""" + source[insert_at:]
else:
    # Capacitor's generated Gradle file already defines a debug signing config.
    # Add the release config inside that existing container, not beside it.
    open_brace = source.find("{", signing_match.start())
    depth = 1
    close_brace = -1
    for i in range(open_brace + 1, len(source)):
        if source[i] == "{":
            depth += 1
        elif source[i] == "}":
            depth -= 1
            if depth == 0:
                close_brace = i
                break
    if close_brace < 0:
        raise SystemExit("Unbalanced signingConfigs block")
    block = source[open_brace + 1:close_brace]
    release_match = re.search(r"\\brelease\\s*\\{", block)
    release_config = """
        release {
            storeFile file("crypto-radar-release.jks")
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
"""
    if not release_match:
        source = source[:close_brace] + release_config + source[close_brace:]
    else:
        # Replace any incomplete release block so the keystore is always explicit.
        start = open_brace + 1 + release_match.start()
        brace = source.find("{", start)
        depth = 1
        end = -1
        for i in range(brace + 1, len(source)):
            if source[i] == "{":
                depth += 1
            elif source[i] == "}":
                depth -= 1
                if depth == 0:
                    end = i + 1
                    break
        if end < 0:
            raise SystemExit("Unbalanced release signing config")
        source = source[:start] + release_config.strip() + source[end:]

build_types = re.search(r"\\bbuildTypes\\s*\\{", source)
if not build_types:
    raise SystemExit("Could not locate buildTypes in Android Gradle configuration")
open_brace = source.find("{", build_types.start())
depth = 1
close_brace = -1
for i in range(open_brace + 1, len(source)):
    if source[i] == "{":
        depth += 1
    elif source[i] == "}":
        depth -= 1
        if depth == 0:
            close_brace = i
            break
if close_brace < 0:
    raise SystemExit("Unbalanced buildTypes block")
block = source[open_brace + 1:close_brace]
debug_match = re.search(r"\\bdebug\\s*\\{", block)
if debug_match:
    start = open_brace + 1 + debug_match.start()
    brace = source.find("{", start)
    depth = 1
    end = -1
    for i in range(brace + 1, len(source)):
        if source[i] == "{":
            depth += 1
        elif source[i] == "}":
            depth -= 1
            if depth == 0:
                end = i + 1
                break
    if end < 0:
        raise SystemExit("Unbalanced debug build type")
    debug_block = source[start:end]
    if "signingConfig" in debug_block:
        debug_block = re.sub(r"signingConfig\\s+signingConfigs\\.\\w+", "signingConfig signingConfigs.release", debug_block)
    else:
        debug_block = debug_block[:-1] + "\\n            signingConfig signingConfigs.release\\n        }"
    source = source[:start] + debug_block + source[end:]
else:
    source = source[:close_brace] + """
        debug {
            signingConfig signingConfigs.release
        }
""" + source[close_brace:]

gradle.write_text(source)
print("Persistent release signing configured.")
