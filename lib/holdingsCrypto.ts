import type { HoldingsEnvelope, Sealed } from "./holdingsEnvelope";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (value: string) => Uint8Array.from(
  atob(value.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0),
);

async function passphraseKey(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const input = await crypto.subtle.importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    input, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

function settings(ownerId: string, purpose: string, iv: Uint8Array<ArrayBuffer>) {
  return { name: "AES-GCM", iv, additionalData: encoder.encode(`intrisal:holdings:v1:${ownerId}:${purpose}`) };
}

async function seal(key: CryptoKey, bytes: Uint8Array<ArrayBuffer>, ownerId: string, purpose: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(settings(ownerId, purpose, iv), key, bytes);
  return { iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)) };
}

function unseal(key: CryptoKey, value: Sealed, ownerId: string, purpose: string) {
  return crypto.subtle.decrypt(settings(ownerId, purpose, decode(value.iv)), key, decode(value.ciphertext));
}

function importKey(bytes: BufferSource) {
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function prepareHoldingsKey(passphrase: string, ownerId: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  try {
    const recoveryKey = encode(bytes);
    const wrappingKey = await passphraseKey(passphrase, salt);
    const wrappedKey = await seal(wrappingKey, bytes, ownerId, "key");
    return { key: await importKey(bytes), recoveryKey, salt: encode(salt), wrappedKey };
  } finally {
    bytes.fill(0);
  }
}

export async function unlockHoldingsKey(envelope: HoldingsEnvelope, secret: string, recovery: boolean, ownerId: string) {
  const bytes = recovery
    ? decode(secret.trim())
    : new Uint8Array(await unseal(await passphraseKey(secret, decode(envelope.salt)), envelope.wrappedKey, ownerId, "key"));
  try {
    if (bytes.length !== 32) throw new Error("Invalid key");
    return await importKey(bytes);
  } finally {
    bytes.fill(0);
  }
}

export function encryptHoldings(key: CryptoKey, ownerId: string, json: string) {
  // Pad common portfolio sizes to the same length before encrypting.
  const bytes = encoder.encode(json);
  const block = 16 * 1024;
  const padded = new Uint8Array(Math.ceil(bytes.length / block) * block);
  padded.fill(32);
  padded.set(bytes);
  return seal(key, padded, ownerId, "portfolio");
}

export async function decryptHoldings(key: CryptoKey, ownerId: string, envelope: HoldingsEnvelope) {
  return decoder.decode(await unseal(key, envelope.portfolio, ownerId, "portfolio"));
}
