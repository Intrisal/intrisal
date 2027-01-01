import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

function load(mocks) {
  const url = new URL("../lib/productUpdates.ts", import.meta.url);
  const require = createRequire(url);
  const { outputText } = ts.transpileModule(readFileSync(url, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, module =>
    Object.hasOwn(mocks, module) ? mocks[module] : require(module));
  return exports;
}

function setup() {
  const sent = [];
  const claimed = new Set();
  const queries = [];
  const module = load({
    "./authSecret": { authSecretOrEmpty: () => "test-secret" },
    "./adminData": { adminData: async (_, options) => {
      queries.push(options.query);
      return [{ id: "u1", email: "a@example.invalid", name: "Test" }];
    } },
    "./mail": { productUpdateEmail: () => ({}), sendEmail: async message => { sent.push(message); } },
    "./workflowDelivery": { claimDelivery: async (_, key) => ({
      state: claimed.has(key) ? "completed" : "claimed",
      complete: async () => { claimed.add(key); },
    }) },
  });
  return { ...module, sent, queries };
}

test("an announcement is a dry run unless asked, goes once, and skips opted-out accounts", async () => {
  const { sendProductAnnouncement, sent, queries } = setup();
  assert.equal((await sendProductAnnouncement("https://example.org", false)).considered, 1);
  assert.equal(sent.length, 0);
  assert.equal(queries[0].product_email_opt_out, "eq.false");
  assert.equal((await sendProductAnnouncement("https://example.org", true)).sent, 1);
  assert.equal((await sendProductAnnouncement("https://example.org", true)).sent, 0);
  assert.equal(sent.length, 1);
  assert.match(sent[0].headers["List-Unsubscribe"], /product-updates\/unsubscribe\?token=u1\./);
});

test("an unsubscribe token only works for the account it was made for", () => {
  const { createProductUnsubscribeToken, verifyProductUnsubscribeToken } = setup();
  const token = createProductUnsubscribeToken("u1");
  assert.equal(verifyProductUnsubscribeToken(token), "u1");
  assert.equal(verifyProductUnsubscribeToken(token.replace("u1", "u2")), null);
  assert.equal(verifyProductUnsubscribeToken(""), null);
});
