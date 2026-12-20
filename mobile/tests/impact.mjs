import { test } from "node:test";
import assert from "node:assert/strict";
import { difference, baselineSeries } from "../impactData.ts";
test("impact reductions and zero baselines", () => {
  assert.equal(difference(68, 100).value, "32%");
  assert.equal(difference(59, 100).value, "41%");
  assert.equal(difference(12, 10).direction, 1);
  assert.equal(difference(0, 0).label, "No change");
  assert.equal(difference(1, 0).value, "—");
});
test("reject misaligned baseline", () =>
  assert.throws(() => baselineSeries({ timestamps: [] }, 0)));
