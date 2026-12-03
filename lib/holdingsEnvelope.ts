export type Sealed = { iv: string; ciphertext: string };
export type HoldingsEnvelope = {
  version: 1;
  salt: string;
  wrappedKey: Sealed;
  portfolio: Sealed;
};
export type HoldingsVault = { revision: string; envelope: HoldingsEnvelope };
export const vaultBodyLimit = 262144;

export function parseHoldingsEnvelope(value: unknown): HoldingsEnvelope | null {
  if (!value || typeof value !== "object") return null;
  const envelope = value as Partial<HoldingsEnvelope>;
  const base64 = /^[A-Za-z0-9_-]+$/;
  const matches = (value: unknown, min: number, max = min) =>
    typeof value === "string" && value.length >= min && value.length <= max && base64.test(value);
  if (envelope.version !== 1 || !matches(envelope.salt, 22) ||
      !matches(envelope.wrappedKey?.iv, 16) || !matches(envelope.wrappedKey?.ciphertext, 64) ||
      !matches(envelope.portfolio?.iv, 16) || !matches(envelope.portfolio?.ciphertext, 24, 250000)) return null;
  return {
    version: 1, salt: envelope.salt!,
    wrappedKey: { iv: envelope.wrappedKey!.iv, ciphertext: envelope.wrappedKey!.ciphertext },
    portfolio: { iv: envelope.portfolio!.iv, ciphertext: envelope.portfolio!.ciphertext },
  };
}
