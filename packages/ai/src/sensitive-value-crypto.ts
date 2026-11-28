import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const LOCAL_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef";

export class SensitiveValueConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SensitiveValueConfigError";
  }
}

export class InvalidSensitiveValueCiphertextError extends Error {
  constructor() {
    super("Invalid encrypted sensitive value");
    this.name = "InvalidSensitiveValueCiphertextError";
  }
}

export class SensitiveValueAuthenticationError extends Error {
  constructor() {
    super("Sensitive value authentication failed");
    this.name = "SensitiveValueAuthenticationError";
  }
}

function encryptionKey(): Buffer {
  // Existing deployments already provision this shared key for encrypted envelopes.
  const configured = process.env.MODEL_CONFIG_ENCRYPTION_KEY;
  const allowLocal = process.env.ALLOW_INSECURE_LOCAL_MODEL_KEY === "true";
  const value =
    configured && (configured !== LOCAL_ENCRYPTION_KEY || allowLocal)
      ? configured
      : LOCAL_ENCRYPTION_KEY;
  if (!configured && !allowLocal) {
    throw new SensitiveValueConfigError("MODEL_CONFIG_ENCRYPTION_KEY is required");
  }
  if (!allowLocal && configured === LOCAL_ENCRYPTION_KEY) {
    throw new SensitiveValueConfigError(
      "The local encryption key must not be used outside local development",
    );
  }
  const key = Buffer.from(value, "utf8");
  if (key.length !== 32) {
    throw new SensitiveValueConfigError("The sensitive value encryption key must be 32 bytes");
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
  const key = encryptionKey();
  let envelope: { version?: number; wrappedDataKey?: string; encryptedKey?: string };
  try {
    envelope = JSON.parse(encrypted) as typeof envelope;
  } catch {
    throw new InvalidSensitiveValueCiphertextError();
  }
  if (
    envelope.version !== 1 ||
    typeof envelope.wrappedDataKey !== "string" ||
    typeof envelope.encryptedKey !== "string"
  ) {
    throw new InvalidSensitiveValueCiphertextError();
  }
  try {
    const dataKey = Buffer.from(decryptWithKey(envelope.wrappedDataKey, key), "base64");
    return decryptWithKey(envelope.encryptedKey, dataKey);
  } catch (error) {
    if (error instanceof InvalidSensitiveValueCiphertextError) {
      throw error;
    }
    throw new SensitiveValueAuthenticationError();
  }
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
    throw new InvalidSensitiveValueCiphertextError();
  }
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivValue, "base64url"));
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function isSensitiveValueConfigError(error: unknown): error is SensitiveValueConfigError {
  return error instanceof SensitiveValueConfigError;
}

export function isSensitiveValueAuthenticationError(
  error: unknown,
): error is SensitiveValueAuthenticationError {
  return error instanceof SensitiveValueAuthenticationError;
}
