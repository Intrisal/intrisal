import { decryptHoldings } from "@/lib/holdingsCrypto";
import type { HoldingsVault } from "@/lib/holdingsEnvelope";
import { readPositions } from "@/lib/holdingsWeights";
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

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open holdings unlock storage."));
  });
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Holdings unlock storage failed."));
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

/** Keep the unlocked holdings key for this signed-in browser until lock or sign-out. */
export async function rememberHoldingsUnlock(ownerId: string, key: CryptoKey) {
  try {
    await withStore("readwrite", store => store.put(key, ownerId));
  } catch {
    /* The in-memory unlock still works for this page. */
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

export async function forgetHoldingsUnlock(ownerId?: string) {
  try {
    if (ownerId) await withStore("readwrite", store => store.delete(ownerId));
    else await withStore("readwrite", store => store.clear());
  } catch {
    /* A missing store is already locked. */
  }
}

async function readVault(signal?: AbortSignal) {
  const response = await fetch("/api/holdings/vault", { cache: "no-store", signal });
  if (!response.ok) return null;
  const body = await response.json() as { vault?: HoldingsVault | null };
  return body.vault ?? null;
}

/** Reopen holdings from the saved unlock key when this browser is still signed in. */
export async function restoreHoldingsUnlock(ownerId: string, signal?: AbortSignal): Promise<RestoredHoldings | null> {
  const key = await readHoldingsUnlock(ownerId);
  if (!key) return null;
  try {
    const vault = await readVault(signal);
    if (!vault) {
      await forgetHoldingsUnlock(ownerId);
      return null;
    }
    const positions = readPositions(await decryptHoldings(key, ownerId, vault.envelope));
    if (!(await readHoldingsUnlock(ownerId))) return null;
    return { ownerId, key, vault, positions, saving: false };
  } catch {
    if (!signal?.aborted) await forgetHoldingsUnlock(ownerId);
    return null;
  }
}

/** Drop a saved unlock when the account session is gone. */
export async function forgetHoldingsUnlockIfSignedOut() {
  try {
    const response = await fetch("/api/auth/me", { cache: "no-store" });
    if (response.status === 401) {
      await forgetHoldingsUnlock();
      return null;
    }
    if (!response.ok) return undefined;
    const body = await response.json() as { user?: { id?: string } | null };
    if (!body.user?.id) {
      await forgetHoldingsUnlock();
      return null;
    }
    return body.user.id;
  } catch {
    return undefined;
  }
}
