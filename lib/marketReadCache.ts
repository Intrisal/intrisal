import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzip, gunzip } from "node:zlib";
import { promisify } from "node:util";

const compress = promisify(gzip);
const decompress = promisify(gunzip);
const digest = (data: string) => createHash("sha256").update(data).digest("hex");

// Only public market inputs, never user data. One replaceable file per ticker and
// kind. Dev tools and the local server share these, production can use warm /tmp.
type CacheKind = "prices" | "valuation" | "series";
function location(kind: CacheKind, ticker: string) {
  const dir = join(process.env.VERCEL ? tmpdir() : join(process.cwd(), ".cache"), "market-v1");
  const key = digest(JSON.stringify([process.env.SUPABASE_URL, kind, ticker]));
  return { dir, file: join(dir, key + ".gz") };
}

export async function cachedMarketData<T>(kind: CacheKind, ticker: string): Promise<T | undefined> {
  try {
    // These files are created at runtime and must stay out of the deployment bundle.
    const bytes = await readFile(/* turbopackIgnore: true */ location(kind, ticker).file);
    const body = (await decompress(bytes)).toString();
    if (digest(body.slice(64)) === body.slice(0, 64)) return JSON.parse(body.slice(64));
  } catch { /* A cold or corrupt cache is a miss. */ }
}

export async function rememberMarketData(kind: CacheKind, ticker: string, data: unknown) {
  const { dir, file } = location(kind, ticker);
  const temp = file + "." + randomUUID();
  try {
    const body = JSON.stringify(data);
    await mkdir(dir, { recursive: true });
    await writeFile(temp, await compress(digest(body) + body));
    await rename(temp, file);
  } catch {
    await unlink(temp).catch(() => {});
  }
}

type Tuple = [string, number, number | null];
type Block = [string, string, Tuple[]];
type Reply = (Block | [string])[];

export async function readMarketBlocks(ticker: string, request: (known: Record<string, string>) => Promise<Reply>) {
  const cached = await cachedMarketData<Block[]>("prices", ticker) ?? [];
  const prior = new Map(cached.map(block => [block[0], block]));
  const response = await request(Object.fromEntries(cached.map(([month, hash]) => [month, hash])));
  // The server returns a complete manifest, including unchanged months. Deleted
  // months disappear, and any old split, backfill or correction replaces its block.
  const blocks = response.map(item => {
    const block = item.length === 1 ? prior.get(item[0]) : item;
    if (!block) throw new Error("Incomplete price block response");
    return block;
  });
  if (blocks.length !== cached.length || response.some(item => item.length > 1)) {
    await rememberMarketData("prices", ticker, blocks);
  }
  return blocks.flatMap(([, , prices]) => prices.map(([date, close, adjusted_close]) => ({ date, close, adjusted_close })));
}
