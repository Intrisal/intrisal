import { displayCompanyName, normalizeTicker } from "@/lib/market";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function possessive(name: string) {
  return /s$/i.test(name) ? name + "'" : name + "'s";
}

const ADVERBS =
  /^(?:also|still|now|currently|primarily|mainly|often|typically|generally|already|only|just|even|then|next|further|thereafter|previously|recently|actively|largely|broadly|respectively)$/i;

const MODALS = /^(?:will|can|may|might|must|should|would|could|shall|to)$/i;

/** Past / invariant forms that must not gain a trailing "s". */
const INVARIANT_VERBS = new Set([
  "had", "has", "have", "was", "were", "is", "are", "be", "been", "being",
  "did", "does", "do", "began", "begun", "made", "sold", "built", "grew",
  "became", "took", "came", "went", "found", "left", "kept", "held", "led",
  "paid", "said", "got", "put", "set", "let", "cut", "hit", "ran", "won",
  "lost", "spent", "meant", "felt", "dealt", "bought", "brought", "thought",
  "caught", "taught", "sought", "fought", "saw", "known", "owned", "operated",
  "provided", "offered", "served", "designed", "developed", "created",
  "generated", "delivered", "enabled", "helped", "connected", "supported",
  "continued", "intended", "aimed", "expanded", "launched", "acquired",
  "incorporated", "founded", "focused", "leveraged", "pioneered",
  "cannot", "can", "could", "will", "would", "may", "might", "must", "shall",
]);

const IRREGULAR_PRESENT: Record<string, string> = {
  are: "is",
  have: "has",
  do: "does",
  go: "goes",
  were: "was",
  sell: "sells",
  design: "designs",
  manufacture: "manufactures",
  operate: "operates",
  provide: "provides",
  offer: "offers",
  serve: "serves",
  seek: "seeks",
  focus: "focuses",
  develop: "develops",
  create: "creates",
  build: "builds",
  make: "makes",
  own: "owns",
  manage: "manages",
  invest: "invests",
  generate: "generates",
  deliver: "delivers",
  enable: "enables",
  help: "helps",
  connect: "connects",
  support: "supports",
  continue: "continues",
  aim: "aims",
  intend: "intends",
  include: "includes",
  invent: "invents",
  produce: "produces",
  market: "markets",
  distill: "distills",
  bottle: "bottles",
  import: "imports",
  export: "exports",
  share: "shares",
  live: "lives",
  resume: "resumes",
};

function matchCase(source: string, replacement: string) {
  if (!source) return replacement;
  if (source === source.toUpperCase()) return replacement.toUpperCase();
  if (source[0] === source[0]?.toUpperCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function conjugateVerb(verb: string) {
  const lower = verb.toLowerCase();
  if (lower === "do") return matchCase(verb, "does");
  if (INVARIANT_VERBS.has(lower) && lower !== "do") return matchCase(verb, lower);
  if (IRREGULAR_PRESENT[lower]) return matchCase(verb, IRREGULAR_PRESENT[lower]);
  if (/[sxz]$/i.test(lower) || /(?:sh|ch)$/i.test(lower) || /ies$/i.test(lower)) return verb;
  if (/(?:s|ss|sh|ch|x|z|o)$/i.test(lower)) return verb + "es";
  if (/[bcdfghjklmnpqrstvwxz]y$/i.test(lower)) return verb.slice(0, -1) + "ies";
  return verb + "s";
}

function looksLikeVerb(word: string) {
  const lower = word.toLowerCase();
  if (MODALS.test(lower) || ADVERBS.test(lower)) return false;
  if (/^(?:the|a|an|its|their|his|her|this|that|these|those|other|such|all|any|each|every|more|most|many|some|several|both|new|global|first|only)$/i.test(lower)) {
    return false;
  }
  return true;
}

function nameVariants(ticker: string, rawName: string | null | undefined, displayName: string) {
  const variants = new Set<string>();
  const add = (value?: string | null) => {
    const trimmed = value?.replace(/\s+/g, " ").trim();
    if (!trimmed || trimmed.length < 2) return;
    if (/^(?:incorporated|corporation|company|limited|inc|corp|ltd|co|plc)$/i.test(trimmed)) return;
    variants.add(trimmed);
    variants.add(trimmed.replace(/,/g, ""));
  };

  add(rawName);
  add(displayName);

  if (rawName?.trim()) {
    let stripped = rawName.replace(/\s+/g, " ").trim();
    stripped = stripped.replace(/\s*[\\/]\s*(?:[A-Z]{2}|CAN|NEW)\s*[\\/]?\s*$/, "").replace(/\s*[\\/]$/, "");
    const legalSuffix =
      /(?:[ ,]+)(?:incorporated|corporation|company|limited|inc|corp|ltd|co|plc|l\.?l\.?c|l\.?p|pbc|n\.?v|s\.?a|a\.?g)\.?$/i;
    while (legalSuffix.test(stripped)) stripped = stripped.replace(legalSuffix, "").trim();
    stripped = stripped.replace(/[ ,]+$/, "").replace(/\s+&$/, "").replace(/^the\s+/i, "").trim();
    add(stripped);
    if (stripped.includes(".")) add(stripped.replace(/\./g, ""));
  }

  const aliases: Record<string, string[]> = {
    AMZN: ["Amazon.com", "Amazon.com, Inc", "Amazon.com Inc", "Amazon.com, Inc."],
    GOOG: ["Alphabet Inc", "Alphabet Inc.", "Google Inc", "Google Inc."],
    GOOGL: ["Alphabet Inc", "Alphabet Inc.", "Google Inc", "Google Inc."],
    META: ["Meta Platforms, Inc", "Meta Platforms Inc", "Meta Platforms, Inc.", "Facebook, Inc", "Facebook Inc"],
    "BRK.B": ["Berkshire Hathaway Inc", "Berkshire Hathaway, Inc", "Berkshire Hathaway Inc."],
    JPM: ["JPMorgan Chase & Co", "JPMorgan Chase & Co.", "JPMORGAN CHASE & CO"],
  };
  for (const alias of aliases[normalizeTicker(ticker)] ?? []) add(alias);

  return [...variants]
    .filter((variant) => variant.toLowerCase() !== displayName.toLowerCase())
    .sort((a, b) => b.length - a.length);
}

function stripAliasParentheticals(text: string) {
  return text
    .replace(/\(\s*also referred to as[^)]{0,160}\)/gi, "")
    .replace(/\([^)]{0,200}\b(?:we|us|our|ours|ourselves|i|my|mine)\b[^)]{0,200}\)/gi, "")
    .replace(/\(\s*(?:the\s+)?(?:company|firm|parent)\s*,?\s*(?:[“"][^”"]+[”"]\s*,?\s*)+[^)]{0,120}\)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function stripFilingChrome(text: string, name: string) {
  const possess = possessive(name);
  return text
    .replace(/^[\s·•●▪◦\.\,;:\-–—]+/, "")
    .replace(/^\u200b+/g, "")
    // Headings only when another clause clearly follows (avoid eating "Name's mission is...").
    .replace(
      /^(?:general development of business|business summary|company overview|company background|overview|description of the company(?: and business segments)?|and outlook(?: fiscal year)?|generation|i+\.\s*summary|item\s+\d+[a-z]?\.?)\b[:.\s-]*/i,
      "",
    )
    .replace(/^(?:the company|our company) and (?:our|its) businesses\s+/i, "")
    .replace(/\bMission\s+its mission\b/g, "mission")
    .replace(
      new RegExp(
        `^(?:${escapeRegExp(possess)}|${escapeRegExp(name)}(?:'s)?)\\s+(?:Mission|Company and (?:Our |its |${escapeRegExp(possess)} )?Businesses|Company and Businesses)\\s+(?=${escapeRegExp(name)}|${escapeRegExp(possess)}|The\\b|It\\b|Our\\b|its\\b)`,
        "i",
      ),
      "",
    )
    .replace(new RegExp(`^${escapeRegExp(name)}\\.\\s*(?!\\()`, "i"), "")
    .replace(/\bSee discussion below[^.]*\./gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function rewriteFirstPerson(text: string, name: string) {
  const possess = possessive(name);

  text = text
    .replace(/\bWe(?:'re|’re)\b/gi, name + " is")
    .replace(/\bWe've\b|\bWe’ve\b/gi, name + " has")
    .replace(/\bWe'll\b|\bWe’ll\b/gi, name + " will")
    .replace(/\bWe are\b/gi, name + " is")
    .replace(/\bWe have\b/gi, name + " has")
    .replace(/\bWe had\b/gi, name + " had");

  const subjectVerbPattern =
    /\b(?:We|I)\b((?:\s+(?:also|still|now|currently|primarily|mainly|often|typically|generally|already|only|just|even|actively|largely|broadly))*)(\s+)([A-Za-z]+)((?:\s*,\s*(?!and\b)[A-Za-z]+)*)(?:(\s*,?\s*and(?:\/or)?\s+)(?!the\b|a\b|an\b|its\b|their\b|this\b|that\b|other\b|such\b)([A-Za-z]+))?/gi;

  text = text.replace(subjectVerbPattern, (_full, advs: string, space: string, first: string, middle: string, andPart: string, last: string) => {
    const head = MODALS.test(first) || ADVERBS.test(first) || !looksLikeVerb(first)
      ? first
      : conjugateVerb(first);
    const mid = String(middle ?? "").replace(/\b([A-Za-z]+)\b/g, (word) =>
      looksLikeVerb(word) ? conjugateVerb(word) : word);
    const end = last ? String(andPart) + (looksLikeVerb(last) ? conjugateVerb(last) : last) : "";
    return name + advs + space + head + mid + end;
  });

  text = text
    .replace(/\bWe\b/gi, name)
    // Sentence-initial Our → Name's; any remaining Our/our → its.
    .replace(/(^|[.!?]\s+|[\n\r]\s*)Our\b/g, (_m, lead: string) => lead + possess)
    .replace(/\bOUR\b/g, possess)
    .replace(/\bOur\b/g, "its")
    .replace(/\bour\b/g, "its")
    .replace(/\bOurs\b/gi, possess)
    .replace(/\bOurselves\b/gi, "itself")
    .replace(/\bUs\b/g, name)
    .replace(/\bus\b/g, "it")
    .replace(/\bI am\b/gi, name + " is")
    .replace(/\bI'm\b|\bI’m\b/gi, name + " is")
    .replace(/\bI\b/g, name)
    .replace(/(^|[.!?]\s+)My\b/g, (_m, lead: string) => lead + possess)
    .replace(/\bMy\b/g, "its")
    .replace(/\bmy\b/g, "its")
    .replace(/\bMine\b/g, possess)
    .replace(/\bmine\b/g, "its")
    .replace(new RegExp(`\\b${escapeRegExp(name)} do not\\b`, "g"), name + " does not")
    .replace(new RegExp(`\\b${escapeRegExp(name)} do\\b`, "g"), name + " does");

  return text;
}

function softenRepeatedPossessives(text: string, name: string) {
  const possess = possessive(name);
  let seen = false;
  return text.replace(new RegExp(escapeRegExp(possess), "g"), () => {
    if (!seen) {
      seen = true;
      return possess;
    }
    return "its";
  });
}

function isUsefulSentence(sentence: string) {
  const text = sentence.trim();
  if (text.length < 35) return false;
  if (/^(?:location|business segment|ownership|extraction type|stage|products|iphone|ipad|mac|and outlook)\b/i.test(text)) return false;
  if (/table of contents|forward-looking|risk factors|see discussion|fiscal year in january|audit committee of|mineral extraction sites:|incorporated herein by reference|primary sources of capital resources and liquidity/i.test(text)) return false;
  if ((text.match(/\b\d{1,4}\b/g) ?? []).length > 8) return false;
  if ((text.match(/%/g) ?? []).length >= 3) return false;
  if (/^[A-Z0-9 ,.%()/-]{20,}$/.test(text) && text === text.toUpperCase()) return false;
  if (!/[a-z]/.test(text)) return false;
  // Reject table-ish blobs with many title-case tokens and almost no verbs.
  const titleCases = text.match(/\b[A-Z][a-z]+\b/g) ?? [];
  if (text.length > 180 && titleCases.length > 18 && !/\b(?:is|are|was|were|has|have|operates|provides|designs|makes|offers)\b/i.test(text)) {
    return false;
  }
  return true;
}

function splitSentences(text: string) {
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== "." && ch !== "!" && ch !== "?") continue;
    const prev = text[i - 1] ?? "";
    const next = text[i + 1] ?? "";
    if (/\d/.test(prev) && /\d/.test(next)) continue;
    if (/[A-Za-z]/.test(prev) && /[A-Za-z]/.test(next)) continue;
    const lookback = text.slice(Math.max(0, i - 5), i);
    if (/(?:Inc|Corp|Ltd|Co|Mr|Mrs|Ms|Dr|U\.S|e\.g|i\.e)$/i.test(lookback) && next === " " && /[a-z]/.test(text[i + 2] ?? "")) {
      continue;
    }
    // Keep dots inside quotes from ending the sentence early when the quote continues.
    const before = text.slice(0, i);
    const quoteCount = (before.match(/["“”]/g) ?? []).length;
    if (quoteCount % 2 === 1) continue;

    const end = i + 1;
    const slice = text.slice(start, end).trim();
    if (slice) parts.push(slice);
    start = end;
  }
  const tail = text.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function tightenLongSentence(sentence: string) {
  const text = sentence.trim();
  if (text.length <= 320) return text;

  const window = text.slice(0, 340);
  const candidates = [...window.matchAll(/;\s+/g)]
    .map((match) => match.index ?? -1)
    .filter((index) => index >= 140)
    .sort((a, b) => a - b);

  for (const cut of candidates) {
    const clipped = text.slice(0, cut).replace(/[;,:]+$/, "").trim();
    if (/\b(?:and|or|including|to|the|a|an|of|for|with|by|its|their|big|small|new|global|domestic)$/i.test(clipped)) continue;
    return /[.!?]$/.test(clipped) ? clipped : clipped + ".";
  }

  // Prefer ending after a complete noun phrase near the limit.
  const wordCut = window.replace(/\s+\S*$/, "").replace(/[;,:]+$/, "").trim();
  if (/\b(?:and|or|including|to|the|a|an|of|for|with|by|its|their|big|small|new|global|domestic|input|offering|seeking)$/i.test(wordCut)) {
    const safer = text.slice(0, 280).replace(/\s+\S*$/, "").replace(/[;,:]+$/, "").trim();
    if (!/\b(?:and|or|including|to|the|a|an|of|for|with|by|its|their|big|small)$/i.test(safer)) {
      return /[.!?]$/.test(safer) ? safer : safer + ".";
    }
  }
  return /[.!?]$/.test(wordCut) ? wordCut : wordCut + ".";
}

function toReadableSummary(text: string) {
  const sentences = splitSentences(text)
    .map((sentence) => sentence.replace(/^[\s·•●▪◦\,;:\-–—]+/, "").trim())
    .filter(isUsefulSentence)
    .map(tightenLongSentence)
    .map((sentence) => sentence.replace(/\s+([.!?])/g, "$1").trim())
    .filter((sentence) => sentence.length >= 35 && !/\b(?:and|or|including|to|the|a|an|of)$/i.test(sentence.replace(/[.!?]$/, "")));

  if (!sentences.length) {
    // Avoid dumping table/list debris when no clean sentence survived.
    if (/mineral extraction sites:|business segment ownership|location business segment|incorporated herein by reference|primary sources of capital resources and liquidity/i.test(text)) {
      return "";
    }
    const fallback = text.trim().slice(0, 280).replace(/\s+\S*$/, "").trim();
    if (fallback.length < 40 || (fallback.match(/%/g) ?? []).length >= 2) return "";
    return /[.!?]$/.test(fallback) ? fallback : fallback + ".";
  }

  const picked: string[] = [];
  let total = 0;
  for (const sentence of sentences) {
    if (picked.length >= 3) break;
    if (picked.length >= 2 && total + sentence.length > 420) break;
    if (picked.length >= 1 && total + sentence.length > 520) break;
    picked.push(sentence);
    total += sentence.length;
  }
  return picked.join(" ").replace(/\s{2,}/g, " ").trim();
}

/** Split independent clauses joined as ", and Subject verb..." (Amazon-style run-ons). */
function splitRunOnClauses(text: string, name: string) {
  const subjectVerb =
    "also|is|are|was|were|has|have|had|can|cannot|could|will|would|may|might|must|does|did|"
    + "provides?|provided|operates?|operated|offers?|offered|believes?|believed|"
    + "delivers?|delivered|includes?|included|intends?|intended|owns?|owned|"
    + "makes?|made|creates?|created|designs?|designed|manufactures?|manufactured|"
    + "sells?|sold|serves?|served|supports?|supported|continues?|continued|"
    + "remains?|remained|helps?|helped|aims?|aimed|seeks?|sought|focuses?|focused|"
    + "pioneered|predicts?|predicted|trusts?|trusted|lists?|listed|works?|worked|"
    + "produces?|produced|expanded|launched|acquired|reported|grew|began";

  // ", and Amazon also manufactures..." / ", and Equifax provides..."
  text = text.replace(
    new RegExp(`,\\s*and\\s+(${escapeRegExp(name)})\\s+(${subjectVerb})\\b`, "gi"),
    ". $1 $2",
  );

  // ", and it also..." / ", and they have..."
  text = text.replace(
    new RegExp(`,\\s*and\\s+(it|they)\\s+(${subjectVerb})\\b`, "gi"),
    (_m, subject: string, verb: string) => `. ${subject[0].toUpperCase()}${subject.slice(1)} ${verb}`,
  );

  // ", and Newmont has..." / ", and China could..." — new proper-noun subject.
  text = text.replace(
    new RegExp(
      `,\\s*and\\s+((?:[A-Z][A-Za-z0-9.&'’\\-]*(?:\\s+[A-Z][A-Za-z0-9.&'’\\-]*){0,4}))\\s+(${subjectVerb})\\b`,
      "g",
    ),
    ". $1 $2",
  );

  return text;
}

function finalCleanup(text: string, name: string) {
  const possess = possessive(name);
  let out = text
    .replace(new RegExp(`\\bThe Company\\b`, "g"), name)
    .replace(new RegExp(`\\bthe Company\\b`, "g"), name)
    .replace(new RegExp(`\\b${escapeRegExp(name)} is ${escapeRegExp(name)}\\.\\s*`, "gi"), "")
    .replace(new RegExp(`\\b${escapeRegExp(name)} is ${escapeRegExp(name)}\\b[,:;]?\\s*`, "gi"), "")
    .replace(new RegExp(`(?:${escapeRegExp(possess)}){2,}`, "g"), possess)
    .replace(new RegExp(`\\b${escapeRegExp(name)}'s company\\b`, "gi"), "the company")
    .replace(/\bMission\s+its mission\b/g, "mission")
    .replace(/^(?:the company|our company) and (?:our|its) businesses\s+/i, "")
    .replace(/\benhance the lives .+? lives(?: and the(?:s)? world .+? shares)?\b/gi, "enhance everyday life around the world")
    .replace(/\s+and itself\b/gi, "")
    .replace(/\s+itself\b/gi, "")
    // Catch leftover base verbs after "and" from longer verb lists.
    .replace(/\band (produce|manufacture|sell|operate|own|provide|create|build|make|design|develop|offer|serve|export|import|market)\b/gi,
      (_m, verb: string) => "and " + conjugateVerb(verb.toLowerCase()))
    .replace(/\bcannots\b/gi, "cannot");

  out = splitRunOnClauses(out, name);

  out = out
    .replace(/\(\s*["“]?[^"”)]*["”]?\s*or\s*["“]?[^"”)]*["”]?\s*\)/g, "")
    .replace(/\(\s*["“][^"”]+["”]\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+"/g, " \"")
    .replace(/^[,;:\-–—\s]+/, "")
    .trim();

  if (/^\(/.test(out) || /^(?:is|are|was|were|has|have)\b/i.test(out)) {
    out = name + (/^\(/.test(out) ? " " : " ") + out;
  }

  return out
    .replace(/^\s*[a-z]/, (ch) => ch.toUpperCase())
    // Capitalize new sentences, but not after abbreviations like p.l.c. / U.S. / Inc.
    .replace(/([.!?])\s+([a-z])/g, (full, punct: string, letter: string, offset: number, source: string) => {
      if (punct !== ".") return punct + " " + letter.toUpperCase();
      const before = source.slice(Math.max(0, offset - 6), offset + 1);
      if (/(?:p\.l\.c|U\.S|e\.g|i\.e|Inc|Corp|Ltd|Co)\.$/i.test(before)) return punct + " " + letter;
      return punct + " " + letter.toUpperCase();
    })
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Rewrite first-person filing language into neutral third-person copy, and
 * replace legal entity names with the short Graph-tab display name.
 */
export function formatCompanyDescription(
  ticker: string,
  rawName: string | null | undefined,
  description: string | null | undefined,
): { name: string; description: string | null } {
  const name = displayCompanyName(ticker, rawName);
  if (!description?.trim()) return { name, description: null };

  let text = description
    .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  text = stripAliasParentheticals(text);
  text = stripFilingChrome(text, name);

  for (const variant of nameVariants(ticker, rawName, name)) {
    const pattern = new RegExp(escapeRegExp(variant) + "(?![A-Za-z])", "gi");
    text = text.replace(pattern, (match, offset: number, full: string) => {
      const after = full.slice(offset + match.length);
      if (match.endsWith(".") && /^\s+[A-Z(“"]/.test(after)) return name + ".";
      return name;
    });
  }

  text = rewriteFirstPerson(text, name);
  text = softenRepeatedPossessives(text, name);
  text = stripFilingChrome(text, name);
  text = finalCleanup(text, name);
  text = toReadableSummary(text);
  text = finalCleanup(text, name);

  return { name, description: text || null };
}
