import {
  decryptSensitiveValue,
  encryptSensitiveValue,
  isSensitiveValueConfigError,
} from "./sensitive-value-crypto";

export function encryptApiKey(apiKey: string): string {
  return encryptSensitiveValue(apiKey);
}

export function decryptApiKey(encrypted: string): string {
  try {
    return decryptSensitiveValue(encrypted);
  } catch (error) {
    if (isSensitiveValueConfigError(error)) {
      throw error;
    }
    throw new Error("Invalid encrypted model key");
  }
}

export function maskApiKey(apiKey: string): string {
  return apiKey.length >= 8 ? `****${apiKey.slice(-4)}` : "****";
}
