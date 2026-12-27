import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "lib/holdingsDevice.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const device = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"));

test("a waiting browser can open a holdings key wrapped by an approving browser", async () => {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const offer = await device.createHoldingsDeviceOffer();
  const wrapped = await device.wrapHoldingsKeyForDevice(offer.publicKey, raw);
  const opened = await device.unwrapHoldingsKeyFromDevice(offer.privateKey, wrapped.desktopPublicKey, wrapped.wrappedKey);
  assert.deepEqual([...opened], [...raw]);
  const other = await device.createHoldingsDeviceOffer();
  await assert.rejects(() => device.unwrapHoldingsKeyFromDevice(other.privateKey, wrapped.desktopPublicKey, wrapped.wrappedKey));
});
