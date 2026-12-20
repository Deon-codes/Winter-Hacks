import test from "node:test";
import assert from "node:assert/strict";
import { bedroom } from "../bedroom.ts";
import { reminders, muted, nightRange } from "../schedule.ts";
const now = new Date(2026, 11, 20, 21, 30).getTime();
test("clay scene builds finite triangles with optional appliance geometry", () => {
  const full = bedroom(true, true),
    bare = bedroom(false, false);
  assert.ok(full[0].length > bare[0].length);
  assert.equal(bare[2].length, 0);
  for (const mesh of full) {
    assert.ok(mesh.length > 0);
    assert.equal(mesh.length % 27, 0);
    assert.ok(mesh.every(Number.isFinite));
  }
});
test("15-minute checks require opt-in, respect quiet hours and capacity", () => {
  assert.deepEqual(reminders({}, now, 60), []);
  const p = { enabled: true };
  const jobs = reminders(p, now, 60);
  assert.equal(jobs.length, 60);
  assert.equal(jobs[0].time, now + 900000);
  assert.ok(jobs.every((j) => !muted(j.time, p)));
  assert.equal(new Set(jobs.map((j) => j.time)).size, 60);
  assert.equal(
    reminders({ ...p, quietStart: "07:00", quietEnd: "07:00" }, now, 128)
      .length,
    96,
  );
});
test("action reminders merge and stop when skipped or completed", () => {
  const a = {
    state: "Remind",
    at: now + 900000,
    end: now + 1800000,
    label: "Window",
  };
  const p = { enabled: true, notes: { a, b: { ...a, state: "Snooze" } } };
  const jobs = reminders(p, now, 60);
  assert.equal(jobs[0].body, "Window");
  assert.equal(
    reminders(
      { notes: { a: { ...a, state: "Done" }, b: { ...a, state: "Skip" } } },
      now,
      60,
    ).length,
    0,
  );
});
test("manual reminders obey quiet hours and the scheduled queue limit", () => {
  const p = {
    enabled: true,
    quietStart: "22:00",
    quietEnd: "07:00",
    notes: {
      quiet: {
        state: "Remind",
        at: new Date(2026, 11, 21, 6, 30).getTime(),
        end: now + 3600000,
        label: "Muted action",
      },
      awake: {
        state: "Remind",
        at: new Date(2026, 11, 21, 8, 0).getTime(),
        end: now + 3600000,
        label: "Window",
      },
    },
  };
  const jobs = reminders(p, now, 3);
  assert.equal(jobs.length, 3);
  assert.ok(jobs.every((j) => j.time > now && !muted(j.time, p)));
  assert.ok(jobs.some((j) => j.body === "Window"));
  assert.ok(!jobs.some((j) => j.body === "Muted action"));
});
test("night crosses midnight and clips to current time", () => {
  const [a, b] = nightRange(now, "22:30", "07:00");
  assert.equal((b - a) / 3600000, 8.5);
  assert.equal(
    nightRange(now + 4 * 3600000, "22:30", "07:00")[0],
    now + 4 * 3600000,
  );
});

test("preview splits a scheduled opening around a closed-window override", async () => {
  const { scenarioActions } = await import("../schedule.ts");
  const t = (i) => new Date(now + i * 900000).toISOString();
  const a = { type: "window", level: "wide", start: t(0), end: t(4) };
  assert.deepEqual(
    scenarioActions([a], now + 900000, 900000, { window: "closed" }),
    [
      { ...a, end: t(1) },
      { ...a, start: t(2) },
    ],
  );
});
