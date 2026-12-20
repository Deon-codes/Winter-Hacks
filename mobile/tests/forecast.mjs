import assert from "node:assert/strict";
import test from "node:test";
import {
  plot,
  axis,
  bottom,
  top,
  sampleAt,
  eventLanes,
} from "../forecastPlot.ts";
test("all 97 backend samples map back to their touch selection without curve fitting", () => {
  const p50 = Array.from({ length: 97 }, (_, i) => (i === 47 ? 1500 : 490 + i));
  const band = {
    p50,
    p10: p50.map((v) => v - 10),
    p90: p50.map((v) => v + 20),
  };
  for (const w of [212, 290, 520]) {
    const g = plot(band, w, 1000, false);
    assert.equal(g.line.split("L").length, 97);
    assert.equal(g.band.split("L").length, 194);
    for (const [i, v] of p50.entries()) {
      assert.equal(sampleAt(g.x(i), w, 97), i);
      assert.ok(g.line.includes(g.x(i) + " " + g.y(v)));
    }
    assert.equal(sampleAt(-20, w, 97), 0);
    assert.equal(sampleAt(w + 8, w, 97), 96);
    assert.equal(g.refY, g.y(1000));
    assert.equal(g.shadeY, top);
    assert.equal(g.shadeHeight, g.refY - top);
  }
});
test("flat forecasts and off-scale thresholds stay finite", () => {
  const f = Array(97).fill(18);
  const b = { p10: f, p50: f, p90: f };
  for (const below of [true, false]) {
    const g = plot(b, 300, below ? 15 : 1000, below);
    assert.ok(!g.line.includes("NaN"));
    assert.equal(g.refVisible, false);
    assert.equal(g.shadeHeight, 0);
    assert.equal(
      plot(b, 300, below ? 20 : 10, below).shadeHeight,
      bottom - top,
    );
  }
});
test("simultaneous event markers stack without shifting their scheduled times", () => {
  const marks = eventLanes(
    [0, 0, 1, 24, 25].map((h) => ({
      type: "window",
      start: new Date(h * 3600000).toISOString(),
    })),
    0,
    86400000,
    297,
  );
  assert.deepEqual(
    marks.map((m) => m.lane),
    [0, 1, 2, 0],
  );
  assert.deepEqual(
    marks.map((m) => m.left),
    [axis, axis, axis + 10, 285],
  );
});
