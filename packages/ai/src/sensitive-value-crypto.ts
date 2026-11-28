import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const LOCAL_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef";

function encryptionKey(): Buffer {
  // Existing deployments already provision this shared key for encrypted envelopes.
  const configured = process.env.MODEL_CONFIG_ENCRYPTION_KEY;
  const allowLocal = process.env.ALLOW_INSECURE_LOCAL_MODEL_KEY === "true";
  const value =
    configured && (configured !== LOCAL_ENCRYPTION_KEY || allowLocal)
      ? configured
      : LOCAL_ENCRYPTION_KEY;
  if (!configured && !allowLocal) {
    throw new Error("SENSITIVE_VALUE_ENCRYPTION_KEY or MODEL_CONFIG_ENCRYPTION_KEY is required");
  }
  if (!allowLocal && configured === LOCAL_ENCRYPTION_KEY) {
    throw new Error("The local encryption key must not be used outside local development");
  }
  const key = Buffer.from(value, "utf8");
  if (key.length !== 32) {
    throw new Error("The sensitive value encryption key must be 32 bytes");
  }
  return key;
}

export function encryptSensitiveValue(value: string): string {
  const dataKey = randomBytes(32);
  const encryptedKey = encryptWithKey(value, dataKey);
  const wrappedDataKey = encryptWithKey(dataKey.toString("base64"), encryptionKey());
  return JSON.stringify({ version: 1, wrappedDataKey, encryptedKey });
}

export function decryptSensitiveValue(encrypted: string): string {
  let envelope: { version?: number; wrappedDataKey?: string; encryptedKey?: string };
  try {
    envelope = JSON.parse(encrypted) as typeof envelope;
  } catch {
    throw new Error("Invalid encrypted sensitive value");
  }
  if (envelope.version !== 1 || !envelope.wrappedDataKey || !envelope.encryptedKey) {
    throw new Error("Invalid encrypted sensitive value");
  }
  const dataKey = Buffer.from(decryptWithKey(envelope.wrappedDataKey, encryptionKey()), "base64");
  return decryptWithKey(envelope.encryptedKey, dataKey);
}

function encryptWithKey(value: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
}

function decryptWithKey(encrypted: string, key: Buffer): string {
  const [ivValue, tagValue, ciphertextValue] = encrypted.split(".");
  if (!ivValue || !tagValue || !ciphertextValue) {
    throw new Error("Invalid encrypted sensitive value");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivValue, "base64url"));
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
