import { createHoldingsKey, decryptHoldings, encryptHoldings, unlockLegacyHoldingsKey } from "@/lib/holdingsCrypto";
import type { HoldingsEnvelope, HoldingsVault } from "@/lib/holdingsEnvelope";
import { serializePortfolio } from "@/lib/holdingsPortfolio";
import { holdingsStorageKey, readLocalHoldings, readPositions } from "@/lib/holdingsWeights";
import type { HoldingPosition } from "@/components/HoldingsSession";

const DB_NAME = "intrisal.holdings.unlock.v1";
const STORE = "keys";

export type RestoredHoldings = {
  ownerId: string;
  key: CryptoKey;
  vault: HoldingsVault;
  positions: HoldingPosition[];
  saving: false;
};

export type OpenedHoldings = RestoredHoldings | "unavailable" | "legacy";

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open holdings key storage."));
  });
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Holdings key storage failed."));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDb();
  try {
    return await requestResult(run(db.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    db.close();
  }
}

/** Keep the per-user holdings key in this browser so signed-in visits reopen holdings automatically. */
export async function rememberHoldingsUnlock(ownerId: string, key: CryptoKey) {
  try {
    await withStore("readwrite", store => store.put(key, ownerId));
  } catch {
    /* The in-memory key still works for this page. */
  }
}

export async function readHoldingsUnlock(ownerId: string) {
  try {
    const key = await withStore("readonly", store => store.get(ownerId));
    return key instanceof CryptoKey ? key : null;
  } catch {
    return null;
  }
}

async function readVault(signal?: AbortSignal) {
  const response = await fetch("/api/holdings/vault", { cache: "no-store", signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Could not load holdings.");
  const body = await response.json() as { vault?: HoldingsVault | null };
  return body.vault ?? null;
}

async function writeVault(revision: string | null, envelope: HoldingsEnvelope, signal?: AbortSignal) {
  const response = await fetch("/api/holdings/vault", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ revision, envelope }),
    cache: "no-store",
    signal,
  });
  const result = await response.json() as { vault?: HoldingsVault | null; error?: string };
  if (response.status === 409) return null;
  if (!response.ok || !result.vault) throw new Error(result.error ?? "Could not save holdings.");
  return result.vault;
}

async function decryptVault(ownerId: string, key: CryptoKey, vault: HoldingsVault) {
  return readPositions(await decryptHoldings(key, ownerId, vault.envelope));
}

function clearLocalHoldings(storageKey: string, expected: HoldingPosition[]) {
  try {
    if (JSON.stringify(readLocalHoldings(storageKey)) !== JSON.stringify(expected)) return;
    for (const suffix of ["", ".USD", ".CAD"]) localStorage.removeItem(storageKey + suffix);
    localStorage.setItem(storageKey + ".mode", "encrypted");
  } catch {
    /* The encrypted copy is already saved. */
  }
}

async function openUnlocked(ownerId: string, signal?: AbortSignal): Promise<OpenedHoldings | null> {
  const storageKey = holdingsStorageKey(ownerId);
  const vault = await readVault(signal);
  if (signal?.aborted) return null;
  const savedKey = await readHoldingsUnlock(ownerId);
  if (vault) {
    if (savedKey) {
      try {
        const positions = await decryptVault(ownerId, savedKey, vault);
        return { ownerId, key: savedKey, vault, positions, saving: false };
      } catch {
        /* A leftover key cannot open this vault. */
      }
    }
    return vault.envelope.version === 1 ? "legacy" : "unavailable";
  }

  const local = readLocalHoldings(storageKey);
  const key = savedKey ?? await createHoldingsKey();
  await rememberHoldingsUnlock(ownerId, key);
  const envelope: HoldingsEnvelope = {
    version: 2,
    portfolio: await encryptHoldings(key, ownerId, serializePortfolio(local)),
  };
  const created = await writeVault(null, envelope, signal);
  if (signal?.aborted) return null;
  if (created) {
    if (local.length) clearLocalHoldings(storageKey, local);
    else {
      try { localStorage.setItem(storageKey + ".mode", "encrypted"); } catch { /* The vault is saved. */ }
    }
    return { ownerId, key, vault: created, positions: local, saving: false };
  }

  const latest = await readVault(signal);
  const latestKey = await readHoldingsUnlock(ownerId);
  if (!latest || !latestKey) return "unavailable";
  try {
    const positions = await decryptVault(ownerId, latestKey, latest);
    return { ownerId, key: latestKey, vault: latest, positions, saving: false };
  } catch {
    return "unavailable";
  }
}

/** Open this account's holdings with the browser-held key. Create the vault on first use. */
export async function openHoldingsPortfolio(ownerId: string, signal?: AbortSignal): Promise<OpenedHoldings | null> {
  const run = () => openUnlocked(ownerId, signal);
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request("intrisal.holdings." + ownerId, run);
  }
  return run();
}

/** Save an opened holdings portfolio with the browser-held key. */
export async function saveOpenedHoldings(opened: RestoredHoldings, positions: HoldingPosition[]): Promise<RestoredHoldings> {
  const envelope: HoldingsEnvelope = {
    version: 2,
    portfolio: await encryptHoldings(opened.key, opened.ownerId, serializePortfolio(positions)),
  };
  const vault = await writeVault(opened.vault.revision, envelope);
  if (!vault) throw new Error("Holdings changed on another device. Reload and try again.");
  return { ...opened, vault, positions, saving: false };
}

/** Replace a browser-only key with a new key another approved browser can receive. */
export async function rotateHoldingsKey(opened: RestoredHoldings): Promise<{ opened: RestoredHoldings; raw: Uint8Array }> {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const envelope: HoldingsEnvelope = {
    version: 2,
    portfolio: await encryptHoldings(key, opened.ownerId, serializePortfolio(opened.positions)),
  };
  const vault = await writeVault(opened.vault.revision, envelope);
  if (!vault) throw new Error("Holdings changed on another device. Reload to see the latest version.");
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  const stored = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  await rememberHoldingsUnlock(opened.ownerId, stored);
  return { opened: { ownerId: opened.ownerId, key: stored, vault, positions: opened.positions, saving: false }, raw };
}

/** Open holdings with a key another browser approved for this device. */
export async function unlockHoldingsWithRawKey(ownerId: string, raw: Uint8Array): Promise<RestoredHoldings> {
  const vault = await readVault();
  if (!vault || vault.envelope.version !== 2) throw new Error("Could not open holdings.");
  const key = await crypto.subtle.importKey("raw", raw.slice(), "AES-GCM", false, ["encrypt", "decrypt"]);
  const positions = await decryptVault(ownerId, key, vault);
  await rememberHoldingsUnlock(ownerId, key);
  return { ownerId, key, vault, positions, saving: false };
}

/** Reopen holdings from the saved browser key when this account is signed in. */
export async function restoreHoldingsUnlock(ownerId: string, signal?: AbortSignal): Promise<RestoredHoldings | null> {
  const opened = await openHoldingsPortfolio(ownerId, signal);
  return opened && opened !== "unavailable" && opened !== "legacy" ? opened : null;
}

/** Open a vault saved with the previous password, then keep that key in this browser. */
export async function migrateLegacyHoldings(ownerId: string, secret: string, recovery: boolean): Promise<RestoredHoldings> {
  const vault = await readVault();
  if (!vault || vault.envelope.version !== 1) throw new Error("These holdings do not need the previous password.");
  const key = await unlockLegacyHoldingsKey(vault.envelope, secret, recovery, ownerId);
  const positions = await decryptVault(ownerId, key, vault);
  await rememberHoldingsUnlock(ownerId, key);
  const envelope: HoldingsEnvelope = {
    version: 2,
    portfolio: await encryptHoldings(key, ownerId, serializePortfolio(positions)),
  };
  const saved = await writeVault(vault.revision, envelope);
  return { ownerId, key, vault: saved ?? vault, positions, saving: false };
}

/** Return the signed-in account id. Holdings keys stay in this browser after sign-out. */
export async function signedInHoldingsOwner() {
  try {
    const response = await fetch("/api/auth/me", { cache: "no-store" });
    if (!response.ok) return response.status === 401 ? null : undefined;
    const body = await response.json() as { user?: { id?: string } | null };
    return body.user?.id ?? null;
  } catch {
    return undefined;
  }
}
