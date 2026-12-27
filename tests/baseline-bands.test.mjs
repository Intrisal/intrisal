import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "lib/baselineBands.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const { baselineBands } = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"));

test("a price line is split where it crosses the baseline", () => {
  const bands = baselineBands([10, 12, 8, 9, 11], [0, 10, 20, 30, 40], [20, 10, 30, 25, 15], 10, 20);
  assert.deepEqual(bands.map(band => band.side), ["above", "below", "above"]);
  assert.match(bands[0].line, /15\.00,20\.00/);
  assert.match(bands[1].line, /^15\.00,20\.00 /);
  assert.equal(bands[1].line.includes("20.00,30.00"), true);
  assert.match(bands[2].line, /35\.00,20\.00/);
});

test("a line that stays on one side of the baseline is one band", () => {
  const bands = baselineBands([11, 12, 13], [0, 10, 20], [10, 8, 6], 10, 20);
  assert.equal(bands.length, 1);
  assert.equal(bands[0].side, "above");
});
