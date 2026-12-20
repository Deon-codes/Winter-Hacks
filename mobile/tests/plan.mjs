import test from "node:test";
import assert from "node:assert/strict";
import {
  duration,
  hour,
  when,
  active,
  nextAction,
  segment,
} from "../planTime.ts";
const t = new Date(2026, 11, 31, 23, 30).getTime();
const action = (x, y) => ({
  start: new Date(t + x * hour).toISOString(),
  end: new Date(t + y * hour).toISOString(),
});
test("midnight, day rollover and durations", () => {
  assert.equal(when(t + hour, t), "Tomorrow 00:30");
  assert.equal(when(t, t + hour), "Yesterday 23:30");
  assert.equal(duration(24 * hour), "24 hr");
  assert.equal(duration(1.25 * hour), "1 hr 15 min");
  assert.equal(duration(900000), "15 min");
});
test("hero excludes ended and dismissed actions and prioritises ongoing", () => {
  const a = action(-1, 0),
    b = action(0, 24),
    c = action(1, 2);
  assert.ok(!active(a, t) && active(b, t));
  assert.equal(
    nextAction([a, c, b], t, () => false),
    b,
  );
  assert.equal(
    nextAction([a, c, b], t, (x) => x === b),
    c,
  );
  assert.equal(
    nextAction([a], t, () => false),
    undefined,
  );
});
test("timeline clips to forecast, preserving positions", () => {
  assert.deepEqual(segment(action(-1, 25), t), { left: 0, width: 1 });
  assert.deepEqual(segment(action(12, 18), t), { left: 0.5, width: 0.25 });
});
