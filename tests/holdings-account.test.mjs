import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

process.env.AUTH_SECRET = "test-holdings-account-secret";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function compile(path) {
  return ts.transpileModule(readFileSync(join(root, path), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
}

const authSecret = await import("data:text/javascript;base64," + Buffer.from(compile("lib/authSecret.ts")).toString("base64"));
const cryptoSource = compile("lib/holdingsAccountCrypto.ts")
  .replace('from "@/lib/authSecret"', `from "data:text/javascript;base64,${Buffer.from(compile("lib/authSecret.ts")).toString("base64")}"`)
  .replace('from "@/lib/holdingsEnvelope"', `from "data:text/javascript;base64,${Buffer.from("export {}").toString("base64")}"`);
const account = await import("data:text/javascript;base64," + Buffer.from(cryptoSource).toString("base64"));
const envelope = await import("data:text/javascript;base64," + Buffer.from(compile("lib/holdingsEnvelope.ts")).toString("base64"));

test("account holdings encryption opens with the same account secret", () => {
  assert.equal(typeof authSecret.resolveAuthSecret, "function");
  const envelopeValue = account.encryptAccountHoldings("owner-1", "{\"positions\":[]}");
  assert.equal(envelope.parseHoldingsEnvelope(envelopeValue)?.version, 3);
  assert.equal(account.decryptAccountHoldings("owner-1", envelopeValue).trim(), "{\"positions\":[]}");
  assert.throws(() => account.decryptAccountHoldings("owner-2", envelopeValue));
});
