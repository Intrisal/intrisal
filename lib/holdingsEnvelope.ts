export type Sealed = { iv: string; ciphertext: string };
export type HoldingsEnvelopeV1 = {
  version: 1;
  salt: string;
  wrappedKey: Sealed;
  portfolio: Sealed;
};
export type HoldingsEnvelopeV2 = {
  version: 2;
  portfolio: Sealed;
};
export type HoldingsEnvelopeV3 = {
  version: 3;
  wrappedKey: Sealed;
  portfolio: Sealed;
};
export type HoldingsEnvelope = HoldingsEnvelopeV1 | HoldingsEnvelopeV2 | HoldingsEnvelopeV3;
export type HoldingsVault = { revision: string; envelope: HoldingsEnvelope };
export const vaultBodyLimit = 262144;

export function parseHoldingsEnvelope(value: unknown): HoldingsEnvelope | null {
  if (!value || typeof value !== "object") return null;
  const envelope = value as {
    version?: unknown;
    salt?: unknown;
    wrappedKey?: Partial<Sealed>;
    portfolio?: Partial<Sealed>;
  };
  const base64 = /^[A-Za-z0-9_-]+$/;
  const matches = (value: unknown, min: number, max = min) =>
    typeof value === "string" && value.length >= min && value.length <= max && base64.test(value);
  const sealed = (value: Partial<Sealed> | undefined, min: number, max = min) =>
    matches(value?.iv, 16) && matches(value?.ciphertext, min, max)
      ? { iv: value!.iv!, ciphertext: value!.ciphertext! }
      : null;
  const portfolio = sealed(envelope.portfolio, 24, 250000);
  if (!portfolio) return null;
  if (envelope.version === 2) return { version: 2, portfolio };
  const wrappedKey = sealed(envelope.wrappedKey, 64);
  if (envelope.version === 3 && wrappedKey) return { version: 3, wrappedKey, portfolio };
  if (envelope.version !== 1 || !matches(envelope.salt, 22) || !wrappedKey) return null;
  return {
    version: 1, salt: envelope.salt as string,
    wrappedKey,
    portfolio,
  };
}
