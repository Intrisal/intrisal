export function isUsableCompanyDescription(text: string) {
  if (text.length < 35 || !/[.!?]["”’)]?$/.test(text)) return false;
  if (/[<>]|&(?:[a-z]{2,10}|#\d+);|_{3,}|…|\.{3}|[●▪◦]/i.test(text)) return false;
  if ((text.match(/\(/g)?.length ?? 0) !== (text.match(/\)/g)?.length ?? 0)) return false;
  if (/^[^\p{L}\p{N}]|^(?:and|or|for further discussion|in this report|references in this report|the following|financial highlights|general\s+formed|index description page|results for the|of this form|see\s)\b/iu.test(text)) return false;
  if (/\b(?:table of contents|forward-looking statements|incorporated herein by reference|more information regarding|definition of and other information|referred to throughout this document|primary sources of capital resources and liquidity)\b/i.test(text)) return false;
  if (/\bthe company\s+["“”]|(?:["“”]\s*){3,}/i.test(text)) return false;
  if (/\b(?:and|or|including|to|the|a|an|of|for|with|by|it|its|their|such as|inc|ltd|corp|dr)[.!?]$/i.test(text)) return false;
  return !/[;:]\s*$|\b(?:itss|focusesed|assessesed)\b/i.test(text);
}
