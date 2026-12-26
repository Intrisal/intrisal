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
export type HoldingsEnvelope = HoldingsEnvelopeV1 | HoldingsEnvelopeV2;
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
  if (!matches(envelope.portfolio?.iv, 16) || !matches(envelope.portfolio?.ciphertext, 24, 250000)) return null;
  const portfolio = { iv: envelope.portfolio!.iv!, ciphertext: envelope.portfolio!.ciphertext! };
  if (envelope.version === 2) return { version: 2, portfolio };
  if (envelope.version !== 1 || !matches(envelope.salt, 22) ||
      !matches(envelope.wrappedKey?.iv, 16) || !matches(envelope.wrappedKey?.ciphertext, 64)) return null;
  return {
    version: 1, salt: envelope.salt as string,
    wrappedKey: { iv: envelope.wrappedKey!.iv!, ciphertext: envelope.wrappedKey!.ciphertext! },
    portfolio,
  };
}
