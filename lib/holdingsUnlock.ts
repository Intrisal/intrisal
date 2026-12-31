import { decryptHoldings, unlockLegacyHoldingsKey } from "@/lib/holdingsCrypto";
import type { HoldingsVault } from "@/lib/holdingsEnvelope";
import { holdingsStorageKey, readLocalHoldings, readPositions } from "@/lib/holdingsWeights";
import type { HoldingPosition } from "@/components/HoldingsSession";

const DB_NAME = "intrisal.holdings.unlock.v1";
const STORE = "keys";

export type RestoredHoldings = {
  ownerId: string;
  vault: HoldingsVault;
  positions: HoldingPosition[];
  saving: false;
};

export type OpenedHoldings = RestoredHoldings | "unavailable" | "legacy";

type AccountVaultResponse = {
  vault?: HoldingsVault | null;
  positions?: HoldingPosition[];
  error?: string;
};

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

type StoredHoldingsKey = CryptoKey | JsonWebKey;

function isHoldingsJwk(value: unknown): value is JsonWebKey {
  return !!value && typeof value === "object" && (value as JsonWebKey).kty === "oct" && typeof (value as JsonWebKey).k === "string";
}

async function importStoredHoldingsKey(value: StoredHoldingsKey) {
  if (value instanceof CryptoKey) return value;
  if (!isHoldingsJwk(value)) return null;
  return crypto.subtle.importKey("jwk", value, "AES-GCM", true, ["encrypt", "decrypt"]);
}

async function readHoldingsUnlock(ownerId: string) {
  try {
    const stored = await withStore<StoredHoldingsKey | undefined>("readonly", store => store.get(ownerId));
    return stored ? await importStoredHoldingsKey(stored) : null;
  } catch {
    return null;
  }
}

async function forgetHoldingsUnlock(ownerId: string) {
  try {
    await withStore("readwrite", store => store.delete(ownerId));
  } catch {
    /* The account vault no longer needs the old browser key. */
  }
}

async function readVault(signal?: AbortSignal) {
  const response = await fetch("/api/holdings/vault", { cache: "no-store", signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Could not load holdings.");
  return await response.json() as AccountVaultResponse;
}

async function writeVault(revision: string | null, positions: HoldingPosition[], signal?: AbortSignal) {
  const response = await fetch("/api/holdings/vault", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ revision, positions }),
    cache: "no-store",
    signal,
  });
  const result = await response.json() as AccountVaultResponse & { vault?: HoldingsVault | null };
  if (response.status === 409) return null;
  if (!response.ok || !result.vault || !result.positions) throw new Error(result.error ?? "Could not save holdings.");
  return { vault: result.vault, positions: result.positions };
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

function opened(ownerId: string, vault: HoldingsVault, positions: HoldingPosition[]): RestoredHoldings {
  return { ownerId, vault, positions, saving: false };
}

async function migrateBrowserVault(ownerId: string, vault: HoldingsVault, signal?: AbortSignal) {
  const savedKey = await readHoldingsUnlock(ownerId);
  if (!savedKey || vault.envelope.version !== 2) return null;
  try {
    const positions = readPositions(await decryptHoldings(savedKey, ownerId, vault.envelope));
    const saved = await writeVault(vault.revision, positions, signal);
    if (!saved) return null;
    await forgetHoldingsUnlock(ownerId);
    return opened(ownerId, saved.vault, saved.positions);
  } catch {
    return null;
  }
}

async function openUnlocked(ownerId: string, signal?: AbortSignal): Promise<OpenedHoldings | null> {
  const storageKey = holdingsStorageKey(ownerId);
  const loaded = await readVault(signal);
  if (signal?.aborted || !loaded) return null;
  const vault = loaded.vault ?? null;
  if (vault && loaded.positions) {
    await forgetHoldingsUnlock(ownerId);
    return opened(ownerId, vault, loaded.positions);
  }
  if (vault) {
    if (vault.envelope.version === 1) return "legacy";
    return await migrateBrowserVault(ownerId, vault, signal) ?? "unavailable";
  }

  const local = readLocalHoldings(storageKey);
  const created = await writeVault(null, local, signal);
  if (signal?.aborted) return null;
  if (created) {
    if (local.length) clearLocalHoldings(storageKey, local);
    else {
      try { localStorage.setItem(storageKey + ".mode", "encrypted"); } catch { /* The vault is saved. */ }
    }
    return opened(ownerId, created.vault, created.positions);
  }

  const latest = await readVault(signal);
  if (!latest?.vault) return "unavailable";
  if (latest.positions) return opened(ownerId, latest.vault, latest.positions);
  if (latest.vault.envelope.version === 1) return "legacy";
  return await migrateBrowserVault(ownerId, latest.vault, signal) ?? "unavailable";
}

/** Open this account's holdings. Create the vault on first use. */
export async function openHoldingsPortfolio(ownerId: string, signal?: AbortSignal): Promise<OpenedHoldings | null> {
  const run = () => openUnlocked(ownerId, signal);
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request("intrisal.holdings." + ownerId, run);
  }
  return run();
}

/** Save an opened holdings portfolio to the account vault. */
export async function saveOpenedHoldings(openedHoldings: Pick<RestoredHoldings, "ownerId" | "vault" | "positions">, positions: HoldingPosition[]): Promise<RestoredHoldings> {
  const saved = await writeVault(openedHoldings.vault.revision, positions);
  if (!saved) throw new Error("Holdings changed on another device. Reload and try again.");
  return { ...openedHoldings, vault: saved.vault, positions: saved.positions, saving: false };
}

/** Reopen holdings when this account is signed in. */
export async function restoreHoldingsUnlock(ownerId: string, signal?: AbortSignal): Promise<RestoredHoldings | null> {
  const openedHoldings = await openHoldingsPortfolio(ownerId, signal);
  return openedHoldings && openedHoldings !== "unavailable" && openedHoldings !== "legacy" ? openedHoldings : null;
}

/** Open a vault saved with the previous password, then store it on the account. */
export async function migrateLegacyHoldings(ownerId: string, secret: string, recovery: boolean): Promise<RestoredHoldings> {
  const loaded = await readVault();
  const vault = loaded?.vault;
  if (!vault || vault.envelope.version !== 1) throw new Error("These holdings do not need the previous password.");
  const key = await unlockLegacyHoldingsKey(vault.envelope, secret, recovery, ownerId);
  const positions = readPositions(await decryptHoldings(key, ownerId, vault.envelope));
  const saved = await writeVault(vault.revision, positions);
  if (!saved) throw new Error("Holdings changed on another device. Reload and try again.");
  await forgetHoldingsUnlock(ownerId);
  return opened(ownerId, saved.vault, saved.positions);
}

/** Return the signed-in account id. */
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
