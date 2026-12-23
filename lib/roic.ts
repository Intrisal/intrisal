/** ROIC as a fraction. Losses receive no hypothetical tax benefit.
 * A positive operating result still needs a meaningful effective tax rate.
 * This convention is independent of the EV/NOPAT valuation calculation.
 */
export function operatingReturn(operating: number, pretax: number | null, tax: number | null, capital: number) {
  if (!Number.isFinite(operating) || !Number.isFinite(capital) || capital <= 0) return null;
  if (operating <= 0) return operating / capital;
  if (pretax == null || !Number.isFinite(pretax) || pretax <= 0 || tax == null || !Number.isFinite(tax)) return null;
  const rate = Math.max(0, Math.min(.5, tax / pretax));
  return operating * (1 - rate) / capital;
}
