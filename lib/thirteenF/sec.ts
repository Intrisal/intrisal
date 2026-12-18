export class SecUnavailable extends Error {}

let nextStart = 0;

/** One leased cron worker, sequential requests, at most 3/s. No redirects or automatic retries. */
export function secReader(deadline = Infinity) {
  const agent = process.env.SEC_USER_AGENT?.trim();
  if (!agent || /[\r\n]/.test(agent) || !/\S+@\S+\.\S+/.test(agent)) {
    throw new SecUnavailable("Configure SEC_USER_AGENT with organization and contact email");
  }
  return async (url: string) => {
    if (!/^https:\/\/(?:data|www)\.sec\.gov\//.test(url)) throw new Error("Unexpected SEC host");
    const start = Math.max(nextStart, Date.now());
    nextStart = start + 350;
    if (start >= deadline) throw new SecUnavailable("SEC batch deadline");
    if (start > Date.now()) await new Promise(resolve => setTimeout(resolve, start - Date.now()));
    const response = await fetch(url, {
      headers: { "User-Agent": agent, Accept: "application/json,text/plain,*/*" },
      cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(Math.max(1, Math.min(deadline - Date.now(), 15_000))),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if ([403, 429, 503].includes(response.status)) throw new SecUnavailable(`SEC HTTP ${response.status}`);
      throw new Error(`SEC HTTP ${response.status}`);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Empty SEC response");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 16 * 1024 * 1024) {
        await reader.cancel();
        throw new Error("Oversize SEC response");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  };
}
