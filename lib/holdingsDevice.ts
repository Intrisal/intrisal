const encoder = new TextEncoder();
const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (value: string) => Uint8Array.from(
  atob(value.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0),
);

export type HoldingsDeviceOffer = { privateKey: CryptoKey; publicKey: string };
export type WrappedHoldingsKey = { iv: string; ciphertext: string };

function validPublicKey(value: string) {
  return /^[A-Za-z0-9_-]{80,200}$/.test(value);
}

async function importPeer(publicKey: string) {
  if (!validPublicKey(publicKey)) throw new Error("Invalid device key.");
  return crypto.subtle.importKey("spki", decode(publicKey), { name: "ECDH", namedCurve: "P-256" }, false, []);
}

async function deviceKey(privateKey: CryptoKey, peerPublicKey: string, usage: "encrypt" | "decrypt") {
  return crypto.subtle.deriveKey(
    { name: "ECDH", public: await importPeer(peerPublicKey) },
    privateKey,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

/** Create a one-time key pair so another browser can wrap this account's holdings key. */
export async function createHoldingsDeviceOffer(): Promise<HoldingsDeviceOffer> {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
  const publicKey = encode(new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey)));
  return { privateKey: pair.privateKey, publicKey };
}

/** Wrap a holdings key for one waiting browser. The wrapped bytes are useless without that browser's private key. */
export async function wrapHoldingsKeyForDevice(peerPublicKey: string, raw: Uint8Array) {
  if (raw.byteLength !== 32) throw new Error("Invalid holdings key.");
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
  const key = await deviceKey(pair.privateKey, peerPublicKey, "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode("intrisal:holdings:device") }, key, raw.slice());
  return {
    desktopPublicKey: encode(new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey))),
    wrappedKey: { iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)) } satisfies WrappedHoldingsKey,
  };
}

/** Open a holdings key that another browser wrapped for this device offer. */
export async function unwrapHoldingsKeyFromDevice(privateKey: CryptoKey, desktopPublicKey: string, wrapped: WrappedHoldingsKey) {
  if (!/^[A-Za-z0-9_-]{16,24}$/.test(wrapped.iv) || !/^[A-Za-z0-9_-]{40,120}$/.test(wrapped.ciphertext)) {
    throw new Error("Invalid wrapped holdings key.");
  }
  const key = await deviceKey(privateKey, desktopPublicKey, "decrypt");
  const raw = new Uint8Array(await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decode(wrapped.iv), additionalData: encoder.encode("intrisal:holdings:device") },
    key,
    decode(wrapped.ciphertext),
  ));
  if (raw.byteLength !== 32) {
    raw.fill(0);
    throw new Error("Invalid holdings key.");
  }
  return raw;
}
