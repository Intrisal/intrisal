import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";

const { benchmarkFxFactor, buildBenchmarkPath, cloneSimState, readSimPresets } = require("../lib/portfolioSim.ts");

test("benchmark FX adjusts the growth factor in either direction", () => {
  assert.equal(benchmarkFxFactor("CAD", 1.25, 1.5), 1.2);
  assert.equal(benchmarkFxFactor("USD", 1.25, 1.5), 1 / 1.2);
  assert.equal(benchmarkFxFactor("USD", 1.35, 1.35), 1);
});

test("saved benchmark selections survive cloning and legacy SPY presets still work", t => {
  const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: () => {
      const state = { capital: 1000, holdings: [{ ticker: "NVDA", amount: 1000 }], range: "5Y" };
      return JSON.stringify({ slots: [
        { ...state, showSpy: true }, { ...state, benchmark: "VFV" }, { ...state, benchmark: "invalid" },
      ] });
    },
  } });
  t.after(() => {
    if (storageDescriptor) Object.defineProperty(globalThis, "localStorage", storageDescriptor);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, "window", { value: {}, configurable: true });
  t.after(() => { delete globalThis.window; });
  assert.deepEqual(readSimPresets("test").slots.map(state => cloneSimState(state).benchmark), ["SPY", "VFV", undefined]);
});

test("benchmark uses the selected price path and requires a starting close", () => {
  const dates = ["2026-12-01", "2026-12-02", "2026-12-03"];
  assert.deepEqual(buildBenchmarkPath({ dates, closes: [100, 110, 120] }, dates), [100, 110, 120]);
  assert.deepEqual(buildBenchmarkPath({ dates, closes: [100, 90, 80] }, dates), [100, 90, 80]);
  assert.equal(buildBenchmarkPath({ dates: dates.slice(1), closes: [90, 80] }, dates), null);
});
