#!/usr/bin/env python3
"""Configure release signing for the generated Capacitor Android module."""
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
if not re.search(r"\bandroid\s*\{", source):
    raise SystemExit("Could not locate Android Gradle extension")
if not re.search(r"\bbuildTypes\s*\{[\s\S]*?\brelease\s*\{", source):
    raise SystemExit("Could not locate android.buildTypes.release")

# Configure the actual AGP SigningConfig object after Android DSL evaluation.
marker = "// CRYPTO_RADAR_EXPLICIT_RELEASE_SIGNING"
if marker in source:
    source = source[:source.index(marker)].rstrip()

source += '''

// CRYPTO_RADAR_EXPLICIT_RELEASE_SIGNING
afterEvaluate {
    def releaseSigning = android.signingConfigs.findByName("release")
    if (releaseSigning == null) {
        releaseSigning = android.signingConfigs.create("release")
    }

    releaseSigning.storeFile = project.file("crypto-radar-release.jks")
    releaseSigning.storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
    releaseSigning.keyAlias = System.getenv("ANDROID_KEY_ALIAS")
    releaseSigning.keyPassword = System.getenv("ANDROID_KEY_PASSWORD")

    def releaseType = android.buildTypes.getByName("release")
    releaseType.signingConfig = releaseSigning

    if (releaseSigning.storeFile == null) {
        throw new GradleException("Crypto Radar release signing: Gradle storeFile is null")
    }
    if (!releaseSigning.storeFile.isFile()) {
        throw new GradleException("Crypto Radar release signing: keystore file does not exist: " + releaseSigning.storeFile.absolutePath)
    }
    if (!releaseSigning.storePassword || !releaseSigning.keyAlias || !releaseSigning.keyPassword) {
        throw new GradleException("Crypto Radar release signing: one or more signing credentials are empty")
    }
    println("CRYPTO_RADAR_SIGNING_CHECK: release signing config is bound; keystore exists; alias and credentials are present.")
}
'''
gradle.write_text(source)
print("Verified: keystore exists and explicit afterEvaluate signing configuration was installed.")
