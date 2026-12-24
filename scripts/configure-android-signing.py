#!/usr/bin/env python3
"""Configure Android release signing during AGP's DSL finalization phase."""
from pathlib import Path
import os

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
marker = "// CRYPTO_RADAR_RELEASE_SIGNING_V6"
if marker in source or "verifyCryptoRadarReleaseSigning" in source:
    raise SystemExit("Release signing configuration already exists; refusing to duplicate it")

block = """
\n
// CRYPTO_RADAR_RELEASE_SIGNING_V6
androidComponents {
    finalizeDsl { dsl ->
        def signing = dsl.signingConfigs.maybeCreate("release")
        signing.storeFile = project.file("crypto-radar-release.jks")
        signing.storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
        signing.keyAlias = System.getenv("ANDROID_KEY_ALIAS")
        signing.keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
        dsl.buildTypes.getByName("release").signingConfig = signing
    }
}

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
        if (!signing.storePassword || !signing.keyAlias || !signing.keyPassword) {
            throw new GradleException("Release signing credentials are not available to this Gradle invocation")
        }
        if (releaseType.signingConfig != signing) {
            throw new GradleException("Release build type is not using the release signing config")
        }
    }
}
"""
source = source.rstrip() + block
checks = (marker, "finalizeDsl { dsl ->", 'dsl.signingConfigs.maybeCreate("release")',
          'dsl.buildTypes.getByName("release").signingConfig = signing',
          'tasks.register("verifyCryptoRadarReleaseSigning")')
if any(item not in source for item in checks):
    raise SystemExit("AGP finalizeDsl signing configuration verification failed")
if source.count(marker) != 1:
    raise SystemExit("Expected exactly one release signing block")
gradle.write_text(source, encoding="utf-8")
print("Verified: release signing is configured in Android Gradle finalizeDsl before variant creation.")
