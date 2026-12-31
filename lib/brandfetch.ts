/** Brandfetch Logo CDN helpers — logo renders only (no Brand API / search). */

const CLIENT_ID = process.env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID ?? "";

// US and Canadian Vanguard ETFs in the stock directory share VOO's issuer logo.
const VANGUARD_ETFS = new Set([
  "BIV", "BND", "BNDX", "BSV", "MGK", "MGV", "VAB", "VB", "VBAL", "VBIL", "VBK", "VBR",
  "VCE", "VCIT", "VCN", "VCSH", "VDY", "VEA", "VEE", "VEQT", "VEU", "VFH", "VFV", "VGG",
  "VGIT", "VGK", "VGRO", "VGSH", "VGT", "VHT", "VIG", "VIU", "VMBS", "VNQ", "VO", "VOE",
  "VONG", "VONV", "VOO", "VOOG", "VOT", "VSP", "VT", "VTEB", "VTI", "VTIP", "VTV", "VTWO",
  "VUG", "VUN", "VV", "VWO", "VXC", "VXF", "VXUS", "VYM", "VYMI",
]);

export function brandLogoUrl(ticker: string, size = 256): string | null {
  const id = ticker.trim().toUpperCase();
  if (!CLIENT_ID || !id) return null;
  const logoTicker = VANGUARD_ETFS.has(id.replace(/\.TO$/, "")) ? "VOO" : id;
  return `https://cdn.brandfetch.io/ticker/${encodeURIComponent(logoTicker)}/w/${size}/h/${size}/theme/light/icon.png/fallback/lettermark?c=${encodeURIComponent(CLIENT_ID)}`;
}

export function organizationLogoUrl(domain: string) {
  return CLIENT_ID ? `https://cdn.brandfetch.io/${domain}/w/128/h/128/theme/light/icon.png/fallback/404?c=${encodeURIComponent(CLIENT_ID)}` : null;
}

export function hasBrandfetchClientId() {
  return Boolean(CLIENT_ID);
}
