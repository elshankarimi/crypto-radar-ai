const ITERATIONS = 600000;
const MIN_PASSPHRASE_LENGTH = 12;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length > 12000000) throw new Error("فایل رمزگذاری‌شده معتبر نیست.");
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations = ITERATIONS): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: asArrayBuffer(salt), iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export function isEncryptedBackup(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && (value as Record<string, unknown>).format === "crypto-radar-ai-encrypted-backup";
}

export async function encryptBackupJson(plaintext: string, passphrase: string): Promise<string> {
  if (typeof passphrase !== "string" || passphrase.length < MIN_PASSPHRASE_LENGTH || passphrase.length > 256) {
    throw new Error("گذرواژه پشتیبان باید بین ۱۲ تا ۲۵۶ نویسه باشد.");
  }
  if (encoder.encode(plaintext).byteLength > 5 * 1024 * 1024) throw new Error("حجم داده پشتیبان بیش از حد مجاز است.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: asArrayBuffer(iv), tagLength: 128 }, key, asArrayBuffer(encoder.encode(plaintext))));
  return JSON.stringify({
    format: "crypto-radar-ai-encrypted-backup",
    version: 1,
    kdf: "PBKDF2-SHA-256",
    iterations: ITERATIONS,
    cipher: "AES-256-GCM",
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(ciphertext)
  }, null, 2);
}

export async function decryptBackupJson(envelope: unknown, passphrase: string): Promise<string> {
  if (typeof passphrase !== "string" || passphrase.length < MIN_PASSPHRASE_LENGTH || passphrase.length > 256) {
    throw new Error("گذرواژه پشتیبان نامعتبر است.");
  }
  if (!isEncryptedBackup(envelope)) throw new Error("ساختار فایل رمزگذاری‌شده معتبر نیست.");
  const item = envelope as Record<string, unknown>;
  if (item.version !== 1 || item.kdf !== "PBKDF2-SHA-256" || typeof item.iterations !== "number" || item.iterations < 310000 || item.iterations > 1000000 || item.cipher !== "AES-256-GCM"
    || typeof item.salt !== "string" || typeof item.iv !== "string" || typeof item.ciphertext !== "string") {
    throw new Error("نسخه یا الگوریتم فایل پشتیبان پشتیبانی نمی‌شود.");
  }
  const salt = fromBase64(item.salt), iv = fromBase64(item.iv), ciphertext = fromBase64(item.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16 || ciphertext.length > 6 * 1024 * 1024) {
    throw new Error("اندازه داده رمزگذاری‌شده معتبر نیست.");
  }
  try {
    const key = await deriveKey(passphrase, salt, Number(item.iterations));
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: asArrayBuffer(iv), tagLength: 128 }, key, asArrayBuffer(ciphertext));
    if (plaintext.byteLength > 5 * 1024 * 1024) throw new Error("backup too large");
    return decoder.decode(plaintext);
  } catch {
    throw new Error("گذرواژه اشتباه است یا فایل پشتیبان دستکاری/خراب شده است.");
  }
}
