import test from "node:test";
import assert from "node:assert/strict";
import { defaults, steps, validate, request, weather } from "../model.ts";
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

test("no silent demo or unconfigured API", async () => {
  delete process.env.EXPO_PUBLIC_API_URL;
  delete process.env.EXPO_PUBLIC_FORECAST_URL;
  const api = await import("../model.ts?unset");
  await assert.rejects(api.weather(defaults, 0, false), /FORECAST_URL/);
  await assert.rejects(api.calculate(defaults, "Balanced", true, 0), /API_URL/);
  const r = request(
    { ...defaults, heater: "None", filter: "No" },
    await weather(defaults, 0, true),
    "Balanced",
  );
  assert.equal(r.room.heater.power_w, 0);
  assert.equal(r.room.purifier, null);
  assert.equal(r.forecast.start, r.reference_time);
  assert.equal(r.recommendation, "balanced");
});
