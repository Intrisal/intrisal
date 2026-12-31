import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";

const { latestSignalHistory } = require("../lib/signalHistory.ts");
const change = (day, from, to) => ({ date: "2026-12-0" + day, from, to });
const replay = [5,4,3,2,1].map(day => ({
  ...change(day, day % 2 ? "Hold" : "Buy", day % 2 ? "Buy" : "Hold"), reasons: ["Price moved"],
}));

test("new publications roll off the oldest entry and preserve replay explanations", () => {
  const next = change(6, "Buy", "Hold");
  assert.deepEqual(latestSignalHistory(replay, [next, change(5,"Hold","Buy")], []), [next, ...replay.slice(0,4)]);
  assert.deepEqual(latestSignalHistory(replay, [change(4,"Buy","Sell")], []), replay);
  assert.deepEqual(latestSignalHistory(replay, [change(6,"Buy","Strong Buy")],
    [{ publishedDate: "2026-12-06", high: false, cycleCap: true }]), replay);
});

test("a same-day round trip is visible even when the current signal is unchanged", () => {
  const published = [change(6,"Hold","Buy"), change(6,"Buy","Hold")];
  assert.deepEqual(latestSignalHistory(replay, published, []), [...published, ...replay.slice(0,3)]);
  assert.deepEqual(latestSignalHistory(replay, [change(5,"Buy","Sell"), change(5,"Hold","Buy")], []),
    [change(5,"Buy","Sell"), ...replay.slice(0,4)]);
});
