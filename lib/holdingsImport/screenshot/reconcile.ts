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

/** `$2715` on a holdings card is `$27.15` after OCR dropped the decimal point. */
export function restoreDroppedMoneyCents(token: string, value: number, context = "") {
  if (!(value > 0) || !Number.isFinite(value)) return value;
  if (/[.,]/.test(token.replace(/[$£€+\-\s]/g, ""))) return value;
  const digits = token.replace(/\D/g, "");
  if (digits.length < 4 || value < 1000) return value;
  const moneyToken = /\$/.test(token) || /\$/.test(context);
  const contextHasDecimals = /\d+\.\d+/.test(context);
  if (!moneyToken && !contextHasDecimals) return value;
  return roundMoney(value / 100);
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

const QUANTITY_RE = /^([+-]?\$?\d[\d,]*(?:\.\d+)?)\s*([KMB])?$/i;

/** Parse a share quantity, including broker shorthand such as 1.00K and a leading minus. */
export function parseHoldingQuantity(raw: string): number | null {
  const trimmed = raw.trim().replace(/^\((.+)\)$/, "-$1");
  const match = trimmed.match(QUANTITY_RE);
  if (!match) return null;
  const value = Number(match[1].replace(/[$£€,\s]/g, ""));
  if (!Number.isFinite(value) || value === 0) return null;
  const suffix = (match[2] ?? "").toUpperCase();
  const scale = suffix === "K" ? 1000 : suffix === "M" ? 1_000_000 : suffix === "B" ? 1_000_000_000 : 1;
  return value * scale;
}

/**
 * Restore a labeled integer share count after OCR dropped the decimal.
 * Mobile cards print market value, not a unit price, so a live quote is used when needed.
 */
export function recoverDroppedShareDecimal(
  shares: number | null,
  marketValue: number | null,
  unitPrice: number | null,
) {
  if (!positive(shares) || !positive(marketValue) || !positive(unitPrice)) return shares && shares > 0 ? shares : null;
  if (!Number.isInteger(shares) || shares < 100) return shares;
  const currentGap = Math.abs(shares * unitPrice - marketValue) / marketValue;
  if (currentGap <= 0.45) return shares;
  if ((shares * unitPrice) / marketValue < 8) return shares;
  const digits = String(Math.trunc(shares));
  let best: number | null = null;
  let bestGap = Infinity;
  for (let places = 1; places < digits.length; places++) {
    const candidate = Number(`${digits.slice(0, -places)}.${digits.slice(-places)}`);
    if (!(candidate > 0) || candidate >= shares) continue;
    const gap = Math.abs(candidate * unitPrice - marketValue) / marketValue;
    if (gap < bestGap) {
      best = candidate;
      bestGap = gap;
    }
  }
  // Quotes can be a few days stale, so keep a wide band as long as the repaired count is clearly closer.
  if (best !== null && currentGap >= 0.8 && bestGap <= 0.55 && bestGap < currentGap / 3) return roundShares(best);
  return shares;
}

/** Repair screenshot rows whose share counts lost a decimal, using stored quotes and market value. */
export function repairImportedShareDecimals<T extends {
  ticker: string;
  shares: number;
  avgCost: number | null;
  marketPrice: number | null;
  marketValue: number | null;
  warnings: string[];
}>(rows: T[], quotes: Record<string, number>): T[] {
  return rows.map(row => {
    const quote = quotes[row.ticker] ?? quotes[row.ticker.toUpperCase()];
    const recovered = recoverDroppedShareDecimal(row.shares, row.marketValue, quote ?? null);
    if (!recovered || recovered === row.shares || !(row.shares > 0)) return row;
    const scale = row.shares / recovered;
    const avgCost = row.avgCost !== null && row.avgCost > 0
      ? roundMoney(row.avgCost * scale)
      : row.avgCost;
    const marketPrice = row.marketValue && recovered > 0
      ? roundMoney(row.marketValue / recovered)
      : row.marketPrice;
    const warning = "Share count restored after OCR dropped a decimal";
    return {
      ...row,
      shares: recovered,
      avgCost,
      marketPrice,
      warnings: row.warnings.includes(warning) ? row.warnings : [...row.warnings, warning],
    };
  });
}

/** Restore a share count when OCR dropped the decimal, using price and total value. */
export function recoverSharesFromPriceValue(shares: number | null, price: number | null, value: number | null) {
  if (!positive(price) || !positive(value)) return shares && shares > 0 ? shares : null;
  const implied = roundShares(value / price);
  if (!(implied > 0) || implied >= 1_000_000) return shares && shares > 0 ? shares : null;
  if (shares && shares > 0 && nearlyEqual(shares * price, value, 0.03)) return shares;
  // A last price copied into the value field makes value/price look like 1 share.
  // Keep a larger quantity that was actually read instead of scaling it down to 1.
  if (shares && shares > 1.05 && nearlyEqual(price, value, 0.08)) return shares;
  if (shares && shares > 0) {
    for (const scale of [10, 100, 1000, 10000, 100000]) {
      const candidate = roundShares(shares / scale);
      if (nearlyEqual(candidate, implied, 0.02) || nearlyEqual(candidate * price, value, 0.03)) return candidate;
    }
    const shareDigits = String(Math.trunc(shares)).replace(".", "");
    const impliedDigits = String(implied).replace(".", "");
    if (Number.isInteger(shares) && shareDigits === impliedDigits) return implied;
    const digits = String(shares).replace(".", "");
    if (digits.length >= 4 && shares > implied * 4) {
      let best: number | null = null;
      let bestGap = Infinity;
      for (let cut = 1; cut < digits.length; cut++) {
        const candidate = Number(`${digits.slice(0, cut)}.${digits.slice(cut)}`);
        const gap = Math.abs(candidate - implied) / Math.max(implied, 1e-6);
        if (candidate > 0 && gap < bestGap) {
          best = candidate;
          bestGap = gap;
        }
      }
      if (best !== null && bestGap <= 0.08) return roundShares(best);
    }
    const shareText = String(shares);
    const rawDigits = shareText.replace(".", "");
    const dot = shareText.indexOf(".");
    if (rawDigits.length >= 4) {
      let best: number | null = null;
      let bestGap = Infinity;
      for (let index = 0; index < rawDigits.length; index++) {
        for (const digit of "0123456789") {
          if (digit === rawDigits[index]) continue;
          const nextDigits = rawDigits.slice(0, index) + digit + rawDigits.slice(index + 1);
          const dotted = dot >= 0 ? Number(`${nextDigits.slice(0, dot)}.${nextDigits.slice(dot)}`) : Number(nextDigits);
          const gap = Math.abs(dotted - implied) / Math.max(implied, 1e-6);
          if (dotted > 0 && gap < bestGap) {
            best = dotted;
            bestGap = gap;
          }
        }
      }
      const currentGap = Math.abs(shares - implied) / Math.max(implied, 1e-6);
      if (best !== null && bestGap <= 0.005 && currentGap > 0.075) return roundShares(best);
    }
  }
  if (!shares || shares <= 0) return implied;
  return shares;
}

/** Restore cents when one amount on the row kept its decimal and later amounts did not. */
export function holdingsNumbersIn(text: string): number[] {
  const source = withoutIndexNumbers(text);
  const matches = [...source.matchAll(/-?\$?\d[\d,]*(?:\.\d+)?(?:\s*[KMB])?%?/gi)];
  const tokens = matches
    .filter(match => !match[0].includes("%") && source[match.index! + match[0].length] !== "%")
    .map(match => match[0]);
  const sawDecimal = tokens.some(token => token.includes("."));
  const bareThousands = tokens.filter((token, index) => index > 0 && !token.includes(".") && !token.includes(",") && !/[KMB]/i.test(token) && Number(token.replace(/[$£€,\s]/g, "")) >= 1000).length;
  const lostDecimals = !sawDecimal && bareThousands >= 2;
  return tokens.flatMap((token, index) => {
    const quantity = parseHoldingQuantity(token);
    if (quantity !== null && /[KMB]/i.test(token)) return quantity > 0 ? [quantity] : [];
    const cleaned = token.replace(/[$£€,\s]/g, "");
    const value = Number(cleaned);
    if (!Number.isFinite(value) || value <= 0) return [];
    const bare = !token.includes(".") && !token.includes(",") && !/[KMB]/i.test(token);
    // 125 is usually shares with a dropped decimal, not $1.25. Only 4+ digit bare amounts lost cents.
    if (bare && value >= 1000 && (sawDecimal || lostDecimals) && (index > 0 || token.includes("$"))) {
      return [restoreDroppedMoneyCents(token, value, source)];
    }
    return [value];
  });
}

/** An average cost must come from a number that was actually read, not from scaling a damaged token. */
export function averageCostSupported(avgCost: number | null, text: string) {
  if (avgCost === null || !(avgCost > 0)) return false;
  return holdingsNumbersIn(text).some(value => Math.abs(value - avgCost) < 0.011 || Math.abs(value / 100 - avgCost) < 0.011);
}

/** Wealthsimple All-time return is unrealized return, including common OCR damage in the header. */
export function screenshotShowsAllTimeReturn(text: string) {
  if (/\ball[\s-]*t(?:ime|ae|rne|me)\b|\balltime\b/i.test(text)) return true;
  // Mobile holdings lists show the all-time gain beside the share count, without that header.
  if (/\btoday'?s?\s+(return|retum|rotum|retrn)\b/i.test(text)) return false;
  const labeledShares = /\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(text);
  // Card layouts often print the gain as +59,445.94, without a dollar sign.
  const signedGain = /[+-]\s*\$?\s*\d[\d,]*(?:\.\d+)?/.test(text) && /[+-]?\d+(?:\.\d+)?\s*%/.test(text);
  return labeledShares && signedGain;
}

function marketValueVariants(value: number) {
  const fixed = value.toFixed(2);
  const [whole, cents] = fixed.split(".");
  const grouped = `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
  const variants = [grouped, fixed, String(value)];
  const dropped = Math.round(value * 100);
  if (dropped >= 1000 && Math.abs(dropped / 100 - value) < 0.001) variants.push(String(dropped));
  return variants;
}

function normalizeReturnText(text: string) {
  return text
    .replace(/[\u2212\u2013]/g, "-")
    .replace(/(\d),(\d{2})(?!\d)/g, "$1.$2");
}

function returnPercentFits(marketValue: number, amount: number, percent: number | null) {
  if (percent === null || !Number.isFinite(percent)) return false;
  const book = marketValue - amount;
  if (!(book > 0)) return false;
  return Math.abs((amount / book) * 100 - percent) <= 0.35;
}

/** A leading `$` is often read as `5`, so `$468.38` can arrive as `5468.38`. */
export function repairAllTimeReturnAmount(amount: number | null, marketValue: number | null, percent: number | null) {
  if (amount === null || !positive(marketValue)) return amount;
  const sign = amount < 0 ? -1 : 1;
  const raw = Math.abs(amount);
  const digits = raw.toFixed(2);
  if (!digits.startsWith("5") || raw < 10) return amount;
  const dropped = Number(digits.slice(1));
  if (!(dropped > 0) || dropped >= raw) return amount;
  const rawFits = returnPercentFits(marketValue, sign * raw, percent);
  const droppedFits = returnPercentFits(marketValue, sign * dropped, percent);
  if (droppedFits && !rawFits) return sign * dropped;
  if (raw > marketValue && dropped < marketValue) return sign * dropped;
  return amount;
}

/** Read the signed all-time dollar return and its percent from one cell or the tail of a holdings row. */
export function parseAllTimeReturnText(text: string) {
  const source = normalizeReturnText(text);
  const percentMatch = source.match(/(?<![A-Za-z.\d])([+-]?\d+(?:\.\d+)?)\s*%/);
  const parsedPercent = percentMatch ? Number(percentMatch[1]) : null;
  let percent = parsedPercent !== null && Number.isFinite(parsedPercent) ? parsedPercent : null;
  const before = percentMatch?.index !== undefined ? source.slice(0, percentMatch.index) : source;
  const money = [...before.matchAll(/([+-])?\s*\$\s*(\d[\d,]*(?:\.\d+)?)|([+-])\s*\$?\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*\.\d+)/g)].pop();
  let amount: number | null = null;
  if (money) {
    const digits = money[2] || money[4] || money[5] || "";
    const value = restoreDroppedMoneyCents(digits, Number(digits.replace(/,/g, "")), source);
    const bareShareCount = Boolean(money[5] && !money[2] && !money[4] && percent === null);
    // A share count after the market value is not an all-time return.
    if (Number.isFinite(value) && !bareShareCount) amount = (money[1] || money[3]) === "-" ? -value : value;
  }
  if (amount !== null && percent !== null && amount !== 0 && percent !== 0 && Math.sign(amount) !== Math.sign(percent)) {
    // A dropped minus is common. Keep the loss when either figure still shows it.
    amount = -Math.abs(amount);
    percent = -Math.abs(percent);
  }
  return { amount, percent };
}

/** All-time return sits after total value. Today's return sits before it and must not be used. */
export function allTimeReturnAfterValue(line: string, marketValue: number | null) {
  if (!positive(marketValue)) return { amount: null, percent: null };
  const source = line.replace(/[\u2212\u2013]/g, "-");
  let at = -1;
  let length = 0;
  for (const variant of marketValueVariants(marketValue)) {
    const index = source.lastIndexOf(variant);
    if (index >= 0 && index >= at) {
      at = index;
      length = variant.length;
    }
  }
  if (at < 0) return { amount: null, percent: null };
  const parsed = parseAllTimeReturnText(source.slice(at + length));
  const repairedAmount = repairAllTimeReturnAmount(parsed.amount, marketValue, parsed.percent);
  let amount = repairedAmount;
  let percent = parsed.percent;
  if (amount !== null && percent !== null && !returnPercentFits(marketValue, amount, percent)) {
    for (const scale of [10, 100, 1000]) {
      const scaled = roundMoney(amount / scale);
      if (returnPercentFits(marketValue, scaled, percent)) {
        amount = scaled;
        break;
      }
    }
  }
  if (amount !== null && parsed.amount !== null && amount !== parsed.amount && percent !== null) {
    const book = marketValue - amount;
    const implied = book > 0 ? (amount / book) * 100 : null;
    if (implied === null || Math.abs(implied - percent) > 0.08) amount = null;
  }
  if (percent !== null && Math.abs(percent) >= 100 && Math.abs(percent) < 1000) {
    const scaled = percent / 100;
    if (amount === null || returnPercentFits(marketValue, amount, scaled) || !returnPercentFits(marketValue, amount, percent)) percent = scaled;
  }
  if (amount !== null && percent !== null && amount !== 0 && percent !== 0 && Math.sign(amount) !== Math.sign(percent)) {
    return { amount: -Math.abs(amount), percent: -Math.abs(percent) };
  }
  return { amount, percent };
}

/**
 * Average price from total value and all-time return.
 * Unrealized return ($) = market value − book cost, so book cost = market value − all-time return.
 */
export function averageCostFromMarketAndReturn(
  shares: number | null,
  marketValue: number | null,
  allTimeReturn: number | null,
  returnPercent: number | null,
  marketPrice: number | null,
) {
  if (!positive(shares) || !positive(marketValue)) return null;
  const bookFromPercent = returnPercent !== null && Number.isFinite(returnPercent) && returnPercent > -95 && returnPercent < 5000
    ? marketValue / (1 + returnPercent / 100)
    : null;
  const bookFromDollars = allTimeReturn !== null && Number.isFinite(allTimeReturn) ? marketValue - allTimeReturn : null;
  const dollarsOk = bookFromDollars !== null && bookFromDollars > 0;
  const percentOk = bookFromPercent !== null && bookFromPercent > 0;
  let book: number | null = null;
  if (allTimeReturn !== null && returnPercent !== null) {
    // Both figures were read. Keep the cost only when they describe the same return.
    if (!dollarsOk || !percentOk || !returnPercentFits(marketValue, allTimeReturn, returnPercent)) return null;
    book = bookFromDollars;
  } else if (dollarsOk) book = bookFromDollars;
  else if (percentOk) book = bookFromPercent;
  if (!book || book <= 0) return null;
  const avg = roundMoney(book / shares);
  if (!(avg > 0)) return null;
  if (positive(marketPrice) && (avg < marketPrice * 0.02 || avg > marketPrice * 50)) return null;
  if (shares > 1.05 && Math.abs(avg - marketValue) / marketValue < 0.02) return null;
  return avg;
}

/** Total value is the dollar amount on the row that sits just before all-time return. */
export function marketValueBeforeAllTimeReturn(line: string) {
  const source = normalizeReturnText(line);
  const marked = [...source.matchAll(/([+-])?\s*\$\s*(\d[\d,]*(?:\.\d+)?)/g)]
    .map(match => ({
      sign: match[1] ?? "",
      value: restoreDroppedMoneyCents(match[0], Number(match[2].replace(/,/g, "")), source),
    }))
    .filter(item => item.value > 0);
  const dollars = marked.map(item => item.value);
  if (dollars.length < 2) return dollars[0] ?? null;
  const last = marked[marked.length - 1];
  const previous = dollars[dollars.length - 2];
  // A signed dollar amount after the total is the gain or loss, even when it is larger than the total.
  if (last.sign && previous > 0) return previous;
  if (last.value < previous) return previous;
  return last.value;
}

/** Pick the all-time return whose dollars and percent agree, preferring a reading that kept its minus sign. */
export function bestAllTimeReturn(lines: string[], marketValue: number | null) {
  if (!positive(marketValue)) return { amount: null, percent: null };
  let best: { amount: number | null; percent: number | null; score: number } | null = null;
  for (const line of lines) {
    const parsed = allTimeReturnAfterValue(line, marketValue);
    if (parsed.amount === null && parsed.percent === null) continue;
    const agrees = parsed.amount !== null && parsed.percent !== null && returnPercentFits(marketValue, parsed.amount, parsed.percent);
    const score = (agrees ? 8 : 0)
      + (parsed.amount !== null && parsed.amount < 0 ? 3 : 0)
      + (parsed.percent !== null && parsed.percent < 0 ? 3 : 0)
      + (parsed.percent !== null ? 2 : 0)
      + (parsed.amount !== null ? 1 : 0);
    if (!best || score > best.score) best = { ...parsed, score };
  }
  return best ? { amount: best.amount, percent: best.percent } : { amount: null, percent: null };
}

/** Derive average price only when quantity, price, and total value already agree. */
export function averageCostFromAllTimeReturn(
  shares: number | null,
  marketPrice: number | null,
  marketValue: number | null,
  line: string,
  cellText = "",
) {
  if (!positive(shares) || !positive(marketValue)) return null;
  const priceAgrees = !positive(marketPrice) || Math.abs(shares * marketPrice - marketValue) / marketValue <= 0.06;
  if (!priceAgrees && marketValueBeforeAllTimeReturn(line) !== marketValue) return null;
  const fromCell = cellText ? parseAllTimeReturnText(cellText) : { amount: null, percent: null };
  const fromLine = allTimeReturnAfterValue(line, marketValue);
  const rawAmount = fromCell.amount ?? fromLine.amount;
  let amount = fromLine.amount ?? repairAllTimeReturnAmount(rawAmount, marketValue, fromCell.percent ?? fromLine.percent);
  let percent = fromCell.percent ?? fromLine.percent;
  if (percent !== null && Math.abs(percent) >= 100 && Math.abs(percent) < 1000) percent = percent / 100;
  if (amount !== null && rawAmount !== null && percent !== null && fromLine.amount === null) {
    const book = marketValue - amount;
    const implied = book > 0 ? (amount / book) * 100 : null;
    if (implied === null || Math.abs(implied - percent) > 0.08) amount = null;
  }
  if (amount !== null && percent !== null && amount !== 0 && percent !== 0 && Math.sign(amount) !== Math.sign(percent)) {
    return averageCostFromMarketAndReturn(shares, marketValue, -Math.abs(amount), -Math.abs(percent), null);
  }
  if (amount === null && percent === null) return null;
  return averageCostFromMarketAndReturn(shares, marketValue, amount, percent, priceAgrees ? marketPrice : null);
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
