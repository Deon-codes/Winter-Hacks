import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  steps,
  validate,
  request,
  demo,
  modes,
  post,
} from "../model.ts";
test("setup validates limits and 24 hour time", () => {
  steps.forEach((_, i) => assert.equal(validate(defaults, i), undefined));
  for (const [i, k, v] of [
    [0, "lat", "91"],
    [1, "width", "5000"],
    [2, "people", "1.5"],
    [3, "area", "0"],
    [5, "target", "36"],
    [6, "cadr", ""],
    [7, "wake", "24:00"],
    [8, "floor", "24"],
  ])
    assert.ok(validate({ ...defaults, [k]: v }, i));
});
test("builds a UTC weather horizon with optional devices", () => {
  const r = request(
    { ...defaults, heater: "None", filter: "No" },
    0,
    "Balanced",
  );
  assert.equal(r.room.heater.power_w, 0);
  assert.equal(r.room.purifier, null);
  assert.equal(r.forecast.outdoor_temp_c.length, 25);
  assert.equal(r.forecast.start, r.reference_time);
  assert.equal(r.recommendation, "balanced");
});
test("ordered bands, modes, actions and costs", () => {
  for (const m of modes) {
    const p = demo(defaults, 0, m);
    assert.deepEqual(
      p.metrics,
      p.alternatives.find((a) => a.key === m.toUpperCase()).metrics,
    );
    for (const b of Object.values(p.predicted)) {
      assert.equal(b.p50.length, 96);
      assert.ok(b.p50.every((v, i) => v >= b.p10[i] && v <= b.p90[i]));
    }
    assert.ok(p.actions.every((a) => a.start < a.end));
    assert.equal(p.metrics.cost, 8 * p.metrics.energy_kwh);
  }
});
test("rejects invalid plan responses", async (t) => {
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({}),
  }));
  await assert.rejects(
    post("plan", request(defaults, 0, "Balanced")),
    /Incomplete/,
  );
});
