import test from "node:test";
import assert from "node:assert/strict";
import { decryptBackupJson, encryptBackupJson, isEncryptedBackup } from "../src/backup-crypto.ts";

test("encrypted backups round-trip with AES-256-GCM", async () => {
  const original = JSON.stringify({ format: "crypto-radar-ai-backup", version: 3, data: { "cra-watch-v2": [] } });
  const encrypted = await encryptBackupJson(original, "correct horse battery staple");
  const envelope = JSON.parse(encrypted);
  assert.equal(isEncryptedBackup(envelope), true);
  assert.equal(envelope.cipher, "AES-256-GCM");
  assert.equal(await decryptBackupJson(envelope, "correct horse battery staple"), original);
});

test("encrypted backups reject wrong passphrases and tampering", async () => {
  const envelope = JSON.parse(await encryptBackupJson("{\"safe\":true}", "correct horse battery staple"));
  await assert.rejects(() => decryptBackupJson(envelope, "wrong passphrase here"), /گذرواژه اشتباه/);
  envelope.ciphertext = envelope.ciphertext.slice(0, -4) + "AAAA";
  await assert.rejects(() => decryptBackupJson(envelope, "correct horse battery staple"), /گذرواژه اشتباه/);
});

test("encrypted backups enforce passphrase and envelope limits", async () => {
  await assert.rejects(() => encryptBackupJson("{}", "short"), /۱۲ تا ۲۵۶/);
  await assert.rejects(() => decryptBackupJson({ format: "crypto-radar-ai-encrypted-backup", version: 2 }, "long enough passphrase"), /پشتیبانی نمی‌شود/);
});


test("decrypt keeps compatibility with the earlier 310k-iteration encrypted backup format", async () => {
  const plaintext = JSON.stringify({ format: "crypto-radar-ai-backup", version: 3, data: {} });
  const passphrase = "correct horse battery staple";
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext)));
  const base64 = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
  const legacyEnvelope = {
    format: "crypto-radar-ai-encrypted-backup",
    version: 1,
    kdf: "PBKDF2-SHA-256",
    iterations: 310000,
    cipher: "AES-256-GCM",
    salt: base64(salt),
    iv: base64(iv),
    ciphertext: base64(ciphertext)
  };
  assert.equal(await decryptBackupJson(legacyEnvelope, passphrase), plaintext);
});
