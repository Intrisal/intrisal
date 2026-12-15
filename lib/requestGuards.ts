export function isCrossOriginMutation(request: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return false;
  if (request.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  if (origin === null || origin === url.origin) return false;
  // Next.js can normalize a Windows loopback request URL to localhost.
  const localHosts = ["localhost", "127.0.0.1"];
  if (!localHosts.includes(url.hostname)) return true;
  try {
    const supplied = new URL(origin);
    return !localHosts.includes(supplied.hostname) || supplied.protocol !== url.protocol
      || supplied.port !== url.port || supplied.host !== request.headers.get("host");
  } catch {
    return true;
  }
}

export class RequestBodyError extends Error {
  constructor(public status: 400 | 413 | 415, message: string) { super(message); }
}

export async function readBoundedBody(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new RequestBodyError(413, "Request is too large");
  const reader = request.body?.getReader();
  if (!reader) throw new RequestBodyError(400, "Request body is required");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let body = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel().catch(() => undefined);
        throw new RequestBodyError(413, "Request is too large");
      }
      body += decoder.decode(value, { stream: true });
    }
    return body + decoder.decode();
  } catch (error) {
    if (error instanceof RequestBodyError) throw error;
    throw new RequestBodyError(400, "Invalid request body");
  } finally {
    reader.releaseLock();
  }
}

export async function readBoundedJson(request: Request, limit = 8192): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new RequestBodyError(415, "Expected a JSON request");
  }
  const raw = await readBoundedBody(request, limit);
  try { return JSON.parse(raw); } catch { throw new RequestBodyError(400, "Invalid JSON"); }
}
