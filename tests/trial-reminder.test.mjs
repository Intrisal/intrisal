import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

function load(name, overrides = {}) {
  const url = new URL("../lib/" + name + ".ts", import.meta.url);
  const require = createRequire(url);
  const { outputText } = ts.transpileModule(readFileSync(url, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, module =>
    Object.hasOwn(overrides, module) ? overrides[module] : require(module));
  return exports;
}

const DAY = 86_400_000;
const now = Date.parse("2026-01-10T15:00:00Z");
const inDays = days => new Date(now + days * DAY).toISOString();
const account = (extra = {}) => ({
  id: "u1", email: "a@example.invalid", name: "Test", trial_ends_at: inDays(2), billing_exempt: false,
  bonus_access_until: null, subscription_status: null, subscription_plan: null,
  current_period_end: null, cancel_at_period_end: false, ...extra,
});

function reminders(users, { claims = new Map(), fail = false } = {}) {
  const sent = [];
  const module = load("trialReminder", {
    "./adminData": { adminData: async () => users },
    "./mail": {
      trialEndingEmail: input => ({ subject: input.kind, html: "", text: String(input.daysLeft) }),
      sendEmail: async message => {
        if (fail) throw new Error("provider down");
        sent.push(message);
      },
    },
    "./workflowDelivery": {
      claimDelivery: async (_, key) => ({
        state: claims.get(key) ?? "claimed",
        complete: async () => { claims.set(key, "completed"); },
      }),
    },
  });
  return { ...module, sent };
}

test("only accounts whose access is about to change get a trial reminder", () => {
  const { trialReminderKind } = reminders([]);
  const kind = extra => trialReminderKind(account(extra), now);
  assert.equal(kind(), "choose-plan");
  assert.equal(kind({ subscription_status: "canceled" }), "choose-plan");
  assert.equal(kind({ subscription_status: "trialing" }), "first-charge");
  assert.equal(kind({ subscription_status: "trialing", cancel_at_period_end: true }), null);
  assert.equal(kind({ subscription_status: "active" }), null);
  assert.equal(kind({ billing_exempt: true }), null);
  assert.equal(kind({ bonus_access_until: inDays(30) }), null);
  assert.equal(kind({ trial_ends_at: inDays(4) }), null);
  assert.equal(kind({ trial_ends_at: inDays(-1) }), null);
  assert.equal(kind({ trial_ends_at: null }), null);
});

test("each account is emailed about its trial ending only once", async () => {
  const claims = new Map();
  const { sendTrialReminders, sent } = reminders([account()], { claims });
  assert.equal((await sendTrialReminders("https://example.org", now)).sent, 1);
  assert.equal((await sendTrialReminders("https://example.org", now + DAY)).sent, 0);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].idempotencyKey, "trial-ending-u1");
  assert.equal(sent[0].text, "2");
});

test("a failed send is not marked delivered, so the next run retries", async () => {
  const claims = new Map();
  const { sendTrialReminders } = reminders([account()], { claims, fail: true });
  assert.equal((await sendTrialReminders("https://example.org", now)).failed, 1);
  assert.equal(claims.size, 0);
});
