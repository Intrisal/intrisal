import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { resolveAuthSecret } from "@/lib/authSecret";
import type { HoldingsEnvelopeV3, Sealed } from "@/lib/holdingsEnvelope";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encode(bytes: Uint8Array) {
  return Buffer.from(bytes).toString("base64url");
}

function decode(value: string) {
  return Buffer.from(value, "base64url");
}

function accountKek(ownerId: string) {
  const secret = resolveAuthSecret();
  if (!secret) throw new Error("Holdings encryption unavailable");
  return Buffer.from(hkdfSync("sha256", secret, "intrisal-holdings-account", ownerId, 32));
}

function seal(key: Buffer, bytes: Uint8Array, aad: string): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
  return { iv: encode(iv), ciphertext: encode(ciphertext) };
}

function unseal(key: Buffer, value: Sealed, aad: string) {
  const packed = decode(value.ciphertext);
  if (packed.length < 17) throw new Error("Invalid holdings ciphertext");
  const decipher = createDecipheriv("aes-256-gcm", key, decode(value.iv));
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(packed.subarray(packed.length - 16));
  return Buffer.concat([decipher.update(packed.subarray(0, packed.length - 16)), decipher.final()]);
}

function pad(json: string) {
  const bytes = encoder.encode(json);
  const block = 16 * 1024;
  const padded = new Uint8Array(Math.ceil(bytes.length / block) * block);
  padded.fill(32);
  padded.set(bytes);
  return padded;
}

/** Encrypt a portfolio with a per-account key that stays on the server. */
export function encryptAccountHoldings(ownerId: string, json: string): HoldingsEnvelopeV3 {
  const dataKey = randomBytes(32);
  try {
    return {
      version: 3,
      wrappedKey: seal(accountKek(ownerId), dataKey, `intrisal:holdings:v3:${ownerId}:key`),
      portfolio: seal(dataKey, pad(json), `intrisal:holdings:v3:${ownerId}:portfolio`),
    };
  } finally {
    dataKey.fill(0);
  }
}

/** Decrypt a portfolio that was saved with the account key. */
export function decryptAccountHoldings(ownerId: string, envelope: HoldingsEnvelopeV3) {
  const dataKey = unseal(accountKek(ownerId), envelope.wrappedKey, `intrisal:holdings:v3:${ownerId}:key`);
  try {
    if (dataKey.length !== 32) throw new Error("Invalid holdings key");
    return decoder.decode(unseal(dataKey, envelope.portfolio, `intrisal:holdings:v3:${ownerId}:portfolio`));
  } finally {
    dataKey.fill(0);
  }
}
