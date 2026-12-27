#!/usr/bin/env python3
"""Configure persistent release signing in the generated Capacitor Android DSL."""
# Keep the explicit, idempotent signing block used by the APK verification workflow.
# Preserve the tested explicit signing block across the current development-branch merge.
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


def matching_brace(text: str, opening: int) -> int:
    """Return the matching closing brace, ignoring braces in comments and strings."""
    depth = 0
    i = opening
    quote = None
    triple = False
    line_comment = False
    block_comment = False
    while i < len(text):
        ch = text[i]
        nxt = text[i + 1] if i + 1 < len(text) else ""
        if line_comment:
            if ch == "\n":
                line_comment = False
            i += 1
            continue
        if block_comment:
            if ch == "*" and nxt == "/":
                block_comment = False
                i += 2
            else:
                i += 1
            continue
        if quote:
            if ch == "\\":
                i += 2
                continue
            if triple:
                if text.startswith(quote * 3, i):
                    quote = None
                    triple = False
                    i += 3
                else:
                    i += 1
                continue
            if ch == quote:
                quote = None
            i += 1
            continue
        if ch == "/" and nxt == "/":
            line_comment = True
            i += 2
            continue
        if ch == "/" and nxt == "*":
            block_comment = True
            i += 2
            continue
        if ch in ("'", '"'):
            quote = ch
            triple = text.startswith(ch * 3, i)
            i += 3 if triple else 1
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise SystemExit("Unbalanced Gradle braces while locating Android DSL block")


source = gradle.read_text(encoding="utf-8")
marker = "// CRYPTO_RADAR_EXPLICIT_RELEASE_SIGNING"
if marker in source:
    marker_at = source.rfind("\n", 0, source.index(marker)) + 1
    signing_open_match = re.search(r"\bsigningConfigs\s*\{", source[marker_at:])
    if not signing_open_match:
        raise SystemExit("Found signing marker without its signingConfigs block")
    signing_open = marker_at + signing_open_match.end() - 1
    signing_close = matching_brace(source, signing_open)
    line_end = source.find("\n", signing_close)
    source = source[:marker_at] + source[line_end + 1 if line_end >= 0 else signing_close + 1:]

android_match = re.search(r"\bandroid\s*\{", source)
if not android_match:
    raise SystemExit("Could not locate the Android Gradle extension in android/app/build.gradle")
android_open = source.index("{", android_match.start())
android_close = matching_brace(source, android_open)
android_body = source[android_open + 1:android_close]

# Find buildTypes without assuming spaces-only indentation or a particular line layout.
build_types = re.search(r"\bbuildTypes\s*\{", android_body)
if not build_types:
    # Some generated DSL variants omit the block; create the minimal release block.
    source = source[:android_close] + "\n    buildTypes {\n        release {\n        }\n    }\n" + source[android_close:]
    android_body = source[android_open + 1:android_close + len("\n    buildTypes {\n        release {\n        }\n    }\n")]
    build_types = re.search(r"\bbuildTypes\s*\{", android_body)
if not build_types:
    raise SystemExit("Could not create or locate android.buildTypes; generated Gradle DSL is unsupported")

build_types_open = android_open + 1 + android_body.index("{", build_types.start())
build_types_close = matching_brace(source, build_types_open)
build_types_body = source[build_types_open + 1:build_types_close]
release_match = re.search(r"\brelease\s*\{", build_types_body)
if not release_match:
    source = source[:build_types_close] + "\n        release {\n        }\n" + source[build_types_close:]
    build_types_body = source[build_types_open + 1:build_types_close + len("\n        release {\n        }\n")]
    release_match = re.search(r"\brelease\s*\{", build_types_body)
if not release_match:
    raise SystemExit("Could not create or locate buildTypes.release block")

android_body = source[android_open + 1:matching_brace(source, android_open)]
existing_signing = re.search(r"\bsigningConfigs\s*\{", android_body)
if existing_signing:
    raise SystemExit("An existing signingConfigs block was found; refusing to create a duplicate. Review it manually.")
indent_match = re.search(r"(?m)^([\t ]*)buildTypes\s*\{", android_body)
indent = indent_match.group(1) if indent_match else "    "
child = indent + "    "
grandchild = child + "    "
signing_block = (
    f"{indent}{marker}\n"
    f"{indent}signingConfigs {{\n"
    f"{child}release {{\n"
    f'{grandchild}storeFile = project.file("crypto-radar-release.jks")\n'
    f'{grandchild}storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")\n'
    f'{grandchild}keyAlias System.getenv("ANDROID_KEY_ALIAS")\n'
    f'{grandchild}keyPassword System.getenv("ANDROID_KEY_PASSWORD")\n'
    f"{child}}}\n"
    f"{indent}}}\n"
)
build_types_abs = android_open + 1 + build_types.start()
line_start = source.rfind("\n", 0, build_types_abs) + 1
prefix = source[line_start:build_types_abs]
if prefix.strip():
    insert_at = build_types_abs
    signing_block = "\n" + signing_block
else:
    insert_at = line_start
source = source[:insert_at] + signing_block + source[insert_at:]

# Re-find release block after insertion and bind it to the signing config.
android_match = re.search(r"\bandroid\s*\{", source)
android_open = source.index("{", android_match.start())
android_close = matching_brace(source, android_open)
android_body = source[android_open + 1:android_close]
build_types = re.search(r"\bbuildTypes\s*\{", android_body)
build_types_open = android_open + 1 + android_body.index("{", build_types.start())
build_types_close = matching_brace(source, build_types_open)
build_types_body = source[build_types_open + 1:build_types_close]
release_match = re.search(r"\brelease\s*\{", build_types_body)
release_open = build_types_open + 1 + build_types_body.index("{", release_match.start())
release_close = matching_brace(source, release_open)
release_body = source[release_open + 1:release_close]

signing_line = "signingConfig signingConfigs.release"
if re.search(r"(?m)^[\t ]*signingConfig\s+", release_body):
    release_body = re.sub(r"(?m)^([\t ]*)signingConfig\s+[^\n]*", r"\1" + signing_line, release_body, count=1)
else:
    release_body = "\n            " + signing_line + release_body
source = source[:release_open + 1] + release_body + source[release_close:]

if source.count(marker) != 1 or source.count("signingConfigs {") != 1:
    raise SystemExit("Signing configuration validation failed: expected exactly one generated signing block")
if 'storeFile = project.file("crypto-radar-release.jks")' not in source:
    raise SystemExit("Release keystore path was not assigned explicitly")
if signing_line not in source:
    raise SystemExit("Release build type is not bound to signingConfigs.release")

gradle.write_text(source, encoding="utf-8")
print("Verified: release signing config is inside android {} and buildTypes.release uses it.")
