/** Repair holdings numbers after OCR drops decimals or a column is read out of order. */

const SCALES = [1, 10, 100, 1000] as const;

export type HoldingNumbers = {
  shares: number | null;
  avgCost: number | null;
  marketPrice: number | null;
  marketValue: number | null;
  bookValue: number | null;
};

function positive(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value) && value > 0;
}

function nearlyEqual(left: number, right: number, tolerance = 0.025) {
  if (!positive(left) || !positive(right)) return false;
  return Math.abs(left - right) / Math.max(left, right) <= tolerance;
}

function roundShares(value: number) {
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  return Math.abs(rounded - Math.round(rounded)) < 1e-6 ? Math.round(rounded) : rounded;
}

function roundMoney(value: number) {
  return Math.round(value * 10_000) / 10_000;
}

function scaleToward(value: number, reference: number) {
  if (!positive(value) || !positive(reference)) return value;
  if (value <= reference * 8) return value;
  for (const scale of [10, 100, 1000]) {
    const candidate = value / scale;
    if (candidate >= reference * 0.2 && candidate <= reference * 4) return roundMoney(candidate);
  }
  return value;
}

function fitProduct(shares: number, price: number, value: number) {
  let best: { shares: number; price: number; value: number; repairs: number; moneyRepairs: number } | null = null;
  for (const shareScale of SCALES) {
    for (const priceScale of SCALES) {
      for (const valueScale of SCALES) {
        const nextShares = shares / shareScale;
        const nextPrice = price / priceScale;
        const nextValue = value / valueScale;
        if (!nearlyEqual(nextShares * nextPrice, nextValue)) continue;
        const moneyRepairs = (priceScale > 1 ? 1 : 0) + (valueScale > 1 ? 1 : 0);
        const repairs = moneyRepairs + (shareScale > 1 ? 1 : 0);
        if (!best || moneyRepairs < best.moneyRepairs || (moneyRepairs === best.moneyRepairs && repairs < best.repairs)) {
          best = { shares: nextShares, price: nextPrice, value: nextValue, repairs, moneyRepairs };
        }
      }
    }
  }
  return best;
}

/** Choose the share, price, and value reading whose product matches. */
export function reconcileHoldingNumbers(input: HoldingNumbers): HoldingNumbers {
  let shares = positive(input.shares) ? input.shares : null;
  let avgCost = positive(input.avgCost) ? input.avgCost : null;
  let marketPrice = positive(input.marketPrice) ? input.marketPrice : null;
  let marketValue = positive(input.marketValue) ? input.marketValue : null;
  let bookValue = positive(input.bookValue) ? input.bookValue : null;

  const productAlreadyFits = Boolean(shares && marketPrice && marketValue && nearlyEqual(shares * marketPrice, marketValue, 0.08));
  if (!productAlreadyFits && avgCost && marketPrice) {
    marketPrice = scaleToward(marketPrice, avgCost);
    avgCost = scaleToward(avgCost, marketPrice);
  }

  if (shares && marketPrice && marketValue) {
    const fitted = fitProduct(shares, marketPrice, marketValue);
    if (fitted) {
      shares = fitted.shares;
      marketPrice = fitted.price;
      marketValue = fitted.value;
    }
  }

  if (!shares && marketPrice && marketValue) {
    for (const priceScale of SCALES) {
      for (const valueScale of SCALES) {
        const price = marketPrice / priceScale;
        const value = marketValue / valueScale;
        const candidate = value / price;
        if (candidate > 0 && candidate < 1_000_000 && nearlyEqual(candidate * price, value, 0.001)) {
          const repairs = (priceScale > 1 ? 1 : 0) + (valueScale > 1 ? 1 : 0);
          if (repairs === 0 || (avgCost && nearlyEqual(price, avgCost, 0.35))) {
            shares = roundShares(candidate);
            marketPrice = roundMoney(price);
            marketValue = roundMoney(value);
            break;
          }
        }
      }
      if (shares) break;
    }
    if (!shares) shares = roundShares(marketValue / marketPrice);
  }

  if (avgCost && shares && bookValue) {
    const fitted = fitProduct(shares, avgCost, bookValue);
    if (fitted) {
      shares = fitted.shares;
      avgCost = fitted.price;
      bookValue = fitted.value;
    }
  } else if (!avgCost && shares && bookValue && marketPrice) {
    const perShare = bookValue / shares;
    if (nearlyEqual(perShare, marketPrice, 0.5) || perShare < marketPrice * 4) {
      avgCost = roundMoney(perShare);
    } else {
      for (const scale of [10, 100, 1000]) {
        const candidate = bookValue / scale / shares;
        if (candidate > 0 && candidate < marketPrice * 4) {
          bookValue = roundMoney(bookValue / scale);
          avgCost = roundMoney(candidate);
          break;
        }
      }
    }
  }

  return {
    shares: shares ? roundShares(shares) : null,
    avgCost: avgCost ? roundMoney(avgCost) : null,
    marketPrice: marketPrice ? roundMoney(marketPrice) : null,
    marketValue: marketValue ? roundMoney(marketValue) : null,
    bookValue: bookValue ? roundMoney(bookValue) : null,
  };
}

function looksLikePositionTotal(value: number, shares: number, unit: number) {
  if (!positive(value) || !positive(shares) || !positive(unit)) return false;
  const perShare = value / shares;
  return value > unit * 3 && perShare > unit * 0.45 && perShare < unit * 2.2;
}

function averageNear(numbers: number[], price: number, used: Set<number>, shares: number | null) {
  let best: number | null = null;
  for (const value of numbers) {
    if (used.has(value)) continue;
    // A book or market total is not an average cost, even after dropping zeros.
    if (shares && looksLikePositionTotal(value, shares, price)) continue;
    const scales = value > price * 8 ? SCALES : [1];
    for (const scale of scales) {
      const candidate = value / scale;
      if (candidate < price * 0.2 || candidate > price * 4) continue;
      if (shares && looksLikePositionTotal(value, shares, price)) continue;
      if (best === null || Math.abs(candidate - price) < Math.abs(best - price)) best = roundMoney(candidate);
    }
  }
  return best;
}

function priceLooksContradicted(numbers: number[], price: number, used: Set<number>) {
  return numbers.some(value => {
    if (used.has(value)) return false;
    const fractional = Math.abs(value - Math.round(value)) > 1e-6;
    if (fractional && (price > value * 4 || price < value * 0.25)) return true;
    return value > price * 4 && value < price * 40;
  });
}

/** Find shares, price, and market value inside an unlabeled list of OCR numbers. */
export function inferSharesPriceValue(numbers: number[]): HoldingNumbers {
  const values = numbers.filter(value => Number.isFinite(value) && value > 0);
  let best: HoldingNumbers | null = null;
  let bestScore = Infinity;
  for (let i = 0; i < values.length; i++) {
    for (let j = 0; j < values.length; j++) {
      if (i === j) continue;
      for (let k = 0; k < values.length; k++) {
        if (k === i || k === j) continue;
        const fitted = fitProduct(values[i], values[j], values[k]);
        if (!fitted) continue;
        const used = new Set([values[i], values[j], values[k]]);
        const otherTotal = values.find(value => !used.has(value) && looksLikePositionTotal(value, fitted.shares, fitted.price)) ?? null;
        const avg = otherTotal
          ? fitted.price
          : averageNear(values, fitted.price, used, fitted.shares);
        const contradicted = priceLooksContradicted(values, fitted.price, used) ? 8 : 0;
        const first = values[0] ?? 0;
        const firstShare = [1, 10, 100].some(scale => Math.abs(first / scale - fitted.shares) / Math.max(fitted.shares, 1e-6) < 0.02) ? 0 : 20;
        const score = fitted.repairs + contradicted + firstShare + (avg === null ? 2 : Math.abs(avg - fitted.price) / fitted.price) - (otherTotal ? 1 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = otherTotal
            ? {
              shares: fitted.shares,
              avgCost: fitted.price,
              marketPrice: roundMoney(otherTotal / fitted.shares),
              marketValue: otherTotal,
              bookValue: fitted.value,
            }
            : {
              shares: fitted.shares,
              avgCost: avg,
              marketPrice: fitted.price,
              marketValue: fitted.value,
              bookValue: null,
            };
        }
      }
    }
  }
  if (best) return reconcileHoldingNumbers(best);

  for (let i = 0; i < values.length; i++) {
    for (let j = 0; j < values.length; j++) {
      if (i === j || values[j] < values[i]) continue;
      const shares = values[j] / values[i];
      if (!(shares > 0) || shares >= 1_000_000) continue;
      const rounded = Math.round(shares * 100) / 100;
      if (Math.abs(shares - rounded) > 0.001 && Math.abs(shares - Math.round(shares)) > 0.02) continue;
      const avg = averageNear(values, values[i], new Set([values[i], values[j]]), roundShares(shares));
      if (avg === null || Math.abs(avg - values[i]) / values[i] > 0.2) continue;
      return reconcileHoldingNumbers({
        shares: roundShares(shares),
        avgCost: avg,
        marketPrice: values[i],
        marketValue: values[j],
        bookValue: null,
      });
    }
  }

  return {
    shares: null,
    avgCost: null,
    marketPrice: null,
    marketValue: null,
    bookValue: null,
  };
}

function withoutIndexNumbers(text: string) {
  return text
    .replace(/\bS\s*&\s*P\s*\d{2,4}\b/gi, " ")
    .replace(/\b(?:NASDAQ|RUSSELL|TSX|DOW)\s*\d{2,4}\b/gi, " ");
}

/** Restore cents when one amount on the row kept its decimal and later amounts did not. */
export function holdingsNumbersIn(text: string): number[] {
  const source = withoutIndexNumbers(text);
  const matches = [...source.matchAll(/-?\$?\d[\d,]*(?:\.\d+)?%?/g)];
  const tokens = matches
    .filter(match => !match[0].includes("%") && source[match.index! + match[0].length] !== "%")
    .map(match => match[0]);
  const sawDecimal = tokens.some(token => token.includes("."));
  const bareThousands = tokens.filter((token, index) => index > 0 && !token.includes(".") && !token.includes(",") && Number(token.replace(/[$£€,\s]/g, "")) >= 1000).length;
  const lostDecimals = !sawDecimal && bareThousands >= 2;
  return tokens.flatMap((token, index) => {
    const cleaned = token.replace(/[$£€,\s]/g, "");
    const value = Number(cleaned);
    if (!Number.isFinite(value) || value <= 0) return [];
    const bare = !token.includes(".") && !token.includes(",");
    // 125 is usually shares with a dropped decimal, not $1.25. Only 4+ digit bare amounts lost cents.
    if (index > 0 && bare && value >= 1000 && (sawDecimal || lostDecimals)) return [value / 100];
    return [value];
  });
}

/** An average cost must come from a number that was actually read, not from scaling a damaged token. */
export function averageCostSupported(avgCost: number | null, text: string) {
  if (avgCost === null || !(avgCost > 0)) return false;
  return holdingsNumbersIn(text).some(value => Math.abs(value - avgCost) < 0.011 || Math.abs(value / 100 - avgCost) < 0.011);
}

/** True when quantity is off by about 10x, 100x, or 1000x, which usually means a dropped decimal. */
export function sharesLookDecimalShifted(shares: number | null, price: number | null, value: number | null) {
  if (!positive(shares) || !positive(price) || !positive(value)) return false;
  const ratio = (shares * price) / value;
  return [0.001, 0.01, 0.1, 10, 100, 1000].some(scale => Math.abs(ratio - scale) / scale <= 0.04);
}

export function holdingNumbersAgree(row: { shares: number; marketPrice: number | null; marketValue: number | null }) {
  if (!positive(row.shares) || !positive(row.marketPrice) || !positive(row.marketValue)) return false;
  return nearlyEqual(row.shares * row.marketPrice, row.marketValue);
}
