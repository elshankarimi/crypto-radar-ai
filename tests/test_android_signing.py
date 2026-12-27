#!/usr/bin/env python3
"""Regression tests for the generated Android release-signing Gradle patch."""
from pathlib import Path
import os
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "configure-android-signing.py"
ENV = os.environ | {
    "ANDROID_KEYSTORE_PASSWORD": "test-password",
    "ANDROID_KEY_ALIAS": "test-alias",
    "ANDROID_KEY_PASSWORD": "test-key-password",
}

NORMAL_GRADLE = """apply plugin: 'com.android.application'
android {
    namespace = "com.test"
    defaultConfig {
        applicationId "com.test"
        versionCode 1
        versionName "1.0"
    }
    buildTypes {
        release {
            minifyEnabled true
        }
    }
}
"""

TABBED_GRADLE = """android {
\tdefaultConfig {
\t}
\tbuildTypes {
\t\trelease {
\t\t}
\t}
}
"""

NO_BUILD_TYPES_GRADLE = """android {
    defaultConfig {
        applicationId "com.test"
    }
}
"""


class AndroidSigningTests(unittest.TestCase):
    def run_signing(self, gradle_source: str, runs: int = 1) -> str:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            app = root / "android" / "app"
            app.mkdir(parents=True)
            gradle = app / "build.gradle"
            gradle.write_text(gradle_source, encoding="utf-8")
            (app / "crypto-radar-release.jks").write_bytes(b"test-keystore")
            for _ in range(runs):
                result = subprocess.run(
                    ["python3", str(SCRIPT)],
                    cwd=root,
                    env=ENV,
                    text=True,
                    capture_output=True,
                    check=False,
                )
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            return gradle.read_text(encoding="utf-8")

    def assert_signed_once(self, source: str) -> None:
        self.assertEqual(source.count("signingConfigs {"), 1)
        self.assertEqual(source.count("buildTypes {"), 1)
        self.assertEqual(source.count("signingConfig signingConfigs.release"), 1)
        self.assertIn('storeFile = project.file("crypto-radar-release.jks")', source)
        self.assertIn("signingConfig signingConfigs.release", source)

    def test_standard_capacitor_gradle_and_idempotence(self):
        self.assert_signed_once(self.run_signing(NORMAL_GRADLE, runs=2))

    def test_tab_indentation(self):
        self.assert_signed_once(self.run_signing(TABBED_GRADLE))

    def test_missing_build_types_is_created(self):
        self.assert_signed_once(self.run_signing(NO_BUILD_TYPES_GRADLE))


if __name__ == "__main__":
    unittest.main(verbosity=2)
