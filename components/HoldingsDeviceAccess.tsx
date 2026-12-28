"use client";

import { useEffect, useState } from "react";
import { createHoldingsDeviceOffer, unwrapHoldingsKeyFromDevice, wrapHoldingsKeyForDevice } from "@/lib/holdingsDevice";
import type { HoldingsVault } from "@/lib/holdingsEnvelope";
import type { HoldingPosition } from "./HoldingsSession";
import { rotateHoldingsKey, unlockHoldingsWithRawKey, type RestoredHoldings } from "@/lib/holdingsUnlock";

type OpenHoldings = {
  ownerId: string;
  key: CryptoKey;
  vault: HoldingsVault;
  positions: HoldingPosition[];
  saving: boolean;
};

type PendingRequest = { id: string; code: string; publicKey: string };

async function readJson(response: Response) {
  const body = await response.json() as { error?: string } & Record<string, unknown>;
  if (!response.ok) throw new Error(body.error ?? "Holdings are unavailable. Try again shortly.");
  return body;
}

export function HoldingsDeviceWait({ ownerId, onOpened }: {
  ownerId: string;
  onOpened: (opened: RestoredHoldings) => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!attempt) return;
    const controller = new AbortController();
    let timer = 0;
    let privateKey: CryptoKey | null = null;
    async function start() {
      setError("");
      setCode("");
      try {
        const offer = await createHoldingsDeviceOffer();
        privateKey = offer.privateKey;
        const response = await fetch("/api/holdings/device", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publicKey: offer.publicKey }),
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 429) throw new Error("Three requests are pending. Wait 10 minutes before requesting another code.");
        const created = await readJson(response);
        if (controller.signal.aborted || typeof created.id !== "string" || typeof created.code !== "string") return;
        setCode(created.code);
        const poll = async () => {
          if (controller.signal.aborted || !privateKey) return;
          try {
            const status = await readJson(await fetch("/api/holdings/device?id=" + encodeURIComponent(created.id as string), {
              cache: "no-store",
              signal: controller.signal,
            }));
            if (status.status === "denied") {
              setError("That request was declined. You can ask again.");
              return;
            }
            if (status.status === "approved" && typeof status.desktopPublicKey === "string"
              && status.wrappedKey && typeof status.wrappedKey === "object") {
              const wrapped = status.wrappedKey as { iv?: unknown; ciphertext?: unknown };
              if (typeof wrapped.iv !== "string" || typeof wrapped.ciphertext !== "string") throw new Error("Could not open holdings.");
              const raw = await unwrapHoldingsKeyFromDevice(privateKey, status.desktopPublicKey, {
                iv: wrapped.iv, ciphertext: wrapped.ciphertext,
              });
              try {
                const opened = await unlockHoldingsWithRawKey(ownerId, raw);
                if (!controller.signal.aborted) onOpened(opened);
              } finally {
                raw.fill(0);
              }
              return;
            }
            timer = window.setTimeout(() => { void poll(); }, 1500);
          } catch (reason) {
            if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not open holdings.");
          }
        };
        void poll();
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not open holdings.");
      }
    }
    void start();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [attempt, onOpened, ownerId]);

  return <DevicePrompt code={code} error={error} requesting={!!attempt} request={() => setAttempt(value => value + 1)} />;
}

export function DevicePrompt({ code, error, requesting, request }: {
  code: string;
  error: string;
  requesting: boolean;
  request: () => void;
}) {
  return <div className="hold-device-wait" role="status">
    <strong>Holdings access</strong>
    <h2>{error ? "Request paused" : code ? "Confirm this browser" : "Unlock your holdings"}</h2>
    {error ? <p role="alert">{error}</p> : <>
      <p>Open Holdings in a browser that already has access. {code ? "Select Allow there only if both codes match." : "Then request a code here to pair this browser."}</p>
      {code && <p className="hold-device-code" aria-label="Holdings approval code">{code}</p>}
    </>}
    {(!code || error) && <button type="button" disabled={requesting && !error} onClick={request}>{error ? "Try again" : requesting ? "Requesting…" : "Request code"}</button>}</div>;
}

export function HoldingsDeviceApprove({ portfolio, onRotated }: {
  portfolio: OpenHoldings;
  onRotated: (opened: RestoredHoldings) => void;
}) {
  const [request, setRequest] = useState<PendingRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    async function poll() {
      try {
        const body = await readJson(await fetch("/api/holdings/device", { cache: "no-store", signal: controller.signal }));
        const requests = Array.isArray(body.requests) ? body.requests as PendingRequest[] : [];
        if (!controller.signal.aborted) setRequest(requests[0] ?? null);
      } catch {
        /* The next poll can show a waiting browser. */
      }
      if (!controller.signal.aborted) timer = window.setTimeout(() => { void poll(); }, 2000);
    }
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [portfolio.ownerId]);

  if (!request) return null;

  async function decide(allow: boolean) {
    if (!request || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!allow) {
        await readJson(await fetch("/api/holdings/device", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: request.id }),
          cache: "no-store",
        }));
        setRequest(null);
        return;
      }
      if (portfolio.saving) throw new Error("Holdings are still saving. Try again in a moment.");
      const rotated = await rotateHoldingsKey({ ...portfolio, saving: false });
      onRotated(rotated.opened);
      try {
        const wrapped = await wrapHoldingsKeyForDevice(request.publicKey, rotated.raw);
        await readJson(await fetch("/api/holdings/device", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: request.id, ...wrapped }),
          cache: "no-store",
        }));
        setRequest(null);
      } finally {
        rotated.raw.fill(0);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not allow that browser.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="hold-device-approve" role="status">
    <div>
      <strong>Another browser wants to open your holdings</strong>
      <p>Allow it only if that screen shows this code.</p>
      <p className="hold-device-code">{request.code}</p>
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="hold-device-actions">
      <button type="button" disabled={busy} onClick={() => { void decide(false); }}>Don&apos;t allow</button>
      <button type="button" className="hold-device-allow" disabled={busy} onClick={() => { void decide(true); }}>
        {busy ? "Allowing…" : "Allow"}
      </button>
    </div>
  </div>;
}

