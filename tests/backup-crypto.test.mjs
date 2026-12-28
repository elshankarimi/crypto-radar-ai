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
