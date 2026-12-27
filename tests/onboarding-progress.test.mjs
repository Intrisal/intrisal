import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const compiled = ts.transpileModule(readFileSync(join(root, "lib/onboardingProgress.ts"), "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const progress = await import("data:text/javascript," + encodeURIComponent(compiled));

test("unfinished setup resumes the furthest saved step", () => {
  assert.equal(progress.furthestOnboardingProgress("appearance", "help"), "help");
  assert.equal(progress.furthestOnboardingProgress("choose", "experience"), "choose");
  assert.equal(progress.furthestOnboardingProgress("help", "holdings"), "holdings");
  assert.equal(progress.furthestOnboardingProgress("holdings", "choose"), "choose");
  assert.equal(progress.furthestOnboardingProgress("walkthrough-quick", "welcome"), "welcome");
  assert.equal(progress.furthestOnboardingProgress(null, undefined), null);
});

test("only known setup steps are stored", () => {
  assert.equal(progress.isOnboardingProgress("experience"), true);
  assert.equal(progress.isOnboardingProgress("holdings"), true);
  assert.equal(progress.isOnboardingProgress("done"), false);
  assert.equal(progress.isOnboardingProgress("walkthrough"), false);
});
