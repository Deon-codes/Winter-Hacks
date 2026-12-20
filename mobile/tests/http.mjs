import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

test(
  "HTTP client with repository scientific handler",
  { timeout: 180000 },
  async (t) => {
    const bridge = spawn("python", ["-B", "dev_api.py", "--port", "0"], {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => bridge.kill());
    const [line] = await once(bridge.stdout, "data");
    process.env.EXPO_PUBLIC_API_URL = line.toString().trim();
    const {
      defaults,
      calculate,
      simulation,
      post,
      restore,
      identity,
      modes,
      validPlan,
      keys,
      request,
    } = await import("../model.ts");
    const time = Date.now();
    let balanced;
    for (const mode of modes) {
      const s = await calculate(defaults, mode, true, time);
      const p = s.plan;
      assert.ok(validPlan(p));
      assert.deepEqual(
        p.metrics,
        p.alternatives.find((a) => a.key === mode.toUpperCase()).metrics,
      );
      for (const k of keys) assert.equal(p.predicted[k].p50.length, 97);
      if (mode === "Balanced") balanced = s;
      console.log(mode, p.actions.length, p.metrics.cost);
    }

    const { createAssistant } = await import("../aeroAssistant.ts");
    const calls = [];
    const bot = createAssistant({
      request,
      post: async (path, body, signal) => {
        calls.push({ path, body });
        return post(path, body, signal);
      },
    });
    const context = {
      d: defaults,
      plan: balanced.plan,
      forecast: balanced.forecast,
      mode: "Balanced",
      demo: true,
      stale: false,
    };
    const ask = (q, prev, c = context) =>
      bot.answer(q, c, prev, new AbortController().signal);
    assert.equal(
      (await ask("Should I open my window right now?")).topic,
      "window",
    );
    assert.equal((await ask("Why is my room getting stuffy?")).topic, "co2");
    assert.equal(
      (await ask("How can I save electricity tonight?")).topic,
      "energy",
    );
    assert.equal(
      (await ask("When is the best time to ventilate?")).topic,
      "window",
    );
    assert.equal((await ask("How sure are you?")).topic, "confidence");
    assert.match((await ask("Why?", "window")).text, /ppm/);
    const sleep = await ask("Get my room ready for sleep", undefined, {
      ...context,
      sleep: [time + 3600000, time + 9 * 3600000],
    });
    assert.equal(sleep.topic, "sleep");
    assert.ok(
      sleep.text.includes(
        String(
          Math.round(
            Math.max(...balanced.plan.predicted.co2_ppm.p50.slice(4, 37)),
          ),
        ),
      ),
    );
    assert.equal((await ask("Should I open my window?")).topic, "window");
    assert.equal((await ask("How can I save energy?")).topic, "energy");
    const people = await ask(
      "What happens if three more people enter my room?",
    );
    assert.match(people.text, /2 → 5 occupants/);
    assert.deepEqual(
      calls.map((x) => x.body.room.occupants),
      [2, 5],
    );
    assert.deepEqual(calls[0].body.actions, calls[1].body.actions);
    assert.equal(defaults.people, "2");
    assert.match(
      (await ask("What about 4 total?", people.topic)).text,
      /2 → 4 occupants/,
    );
    assert.match(
      (await ask("What if I open a window for 30 minutes?", people.topic)).text,
      /30 min/,
    );
    assert.match((await ask("Recalculate Cleanest")).text, /Cleanest preview/);
    assert.equal(calls.at(-1).body.recommendation, "cleanest");
    assert.equal(calls.filter((x) => x.path === "simulate").length, 6);
    assert.match(
      (await ask("Open window?", undefined, { ...context, stale: true })).text,
      /stale/,
    );
    assert.match(
      (await ask("Open window?", undefined, { ...context, plan: undefined }))
        .text,
      /forecast first/,
    );
    assert.match((await ask("What if 55 more people join?")).text, /0–50/);
    assert.equal(calls.length, 7);
    console.log("Assistant verified", people.text);
    const changed = await calculate(
      { ...defaults, people: "5" },
      "Balanced",
      true,
      time,
    );
    assert.notDeepEqual(
      changed.plan.predicted.co2_ppm.p50,
      balanced.plan.predicted.co2_ppm.p50,
    );
    const raw = JSON.stringify(balanced);
    assert.deepEqual(restore(raw, balanced.key, true, time), balanced);
    for (const key of [
      changed.key,
      identity(defaults, "Balanced", false),
      identity(defaults, "Cleanest", true),
    ])
      assert.equal(restore(raw, key, true, time), undefined);
    assert.equal(restore(raw, balanced.key, true, time + 86400000), undefined);
    const { scenarioActions } = await import("../schedule.ts");
    const prior = JSON.stringify(balanced.plan.actions);
    const preview = scenarioActions(
      balanced.plan.actions,
      time + 900000,
      900000,
      { heater: 22, purifier: "on", window: "wide" },
    );
    const outcome = await post("simulate", {
      ...simulation(defaults, balanced.forecast, 15),
      actions: preview,
    });
    assert.ok(Number.isFinite(outcome.metrics.cost));
    assert.equal(JSON.stringify(balanced.plan.actions), prior);
    console.log("3D preview simulation", outcome.metrics.energy_kwh);
    const sim = await post(
      "simulate",
      simulation(defaults, balanced.forecast, 15),
    );
    assert.ok(Number.isFinite(sim.metrics.energy_kwh));
    const { baselineActions, baselineSeries } =
      await import("../impactData.ts");
    const baseline = await post("simulate", {
      ...simulation(defaults, balanced.forecast, 0),
      actions: baselineActions(balanced.plan),
    });
    assert.equal(baselineSeries(baseline, time)[0].length, 97);
    const checks = await post("validate", { suite: "analytical" });
    assert.equal(checks.status, "passed");
    console.log(
      "Benchmarks",
      checks.benchmarks.length,
      "simulation kWh",
      sim.metrics.energy_kwh,
    );
    await assert.rejects(
      post(
        "plan",
        request({ ...defaults, people: "51" }, balanced.forecast, "Balanced"),
      ),
      /validation/i,
    );
  },
);

test("HTTP transport, malformed responses and unavailable forecast", async (t) => {
  let status = 200,
    data = "{}";
  const server = createServer((req, res) => {
    res.writeHead(status);
    res.end(data);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  process.env.EXPO_PUBLIC_API_URL = "http://127.0.0.1:" + server.address().port;
  process.env.EXPO_PUBLIC_FORECAST_URL =
    process.env.EXPO_PUBLIC_API_URL + "/forecast";
  const { post, weather, defaults, calculate } =
    await import("../model.ts?errors");
  for (const path of ["plan", "simulate", "validate"])
    await assert.rejects(post(path, {}), /Invalid/);
  const now = Date.now(),
    w = await weather(defaults, now, true);
  data = JSON.stringify(w);
  await assert.rejects(calculate(defaults, "Balanced", false, now), /forecast/);
  w.metadata.source = "provider-contract-test";
  data = JSON.stringify({ forecast: w });
  assert.deepEqual(await weather(defaults, now, false), w);
  data = "not JSON";
  await assert.rejects(post("plan", {}), /Invalid API/);
  status = 503;
  data = "{}";
  await assert.rejects(calculate(defaults, "Balanced", true, now), /503/);
  await new Promise((resolve) => server.close(resolve));
  await assert.rejects(
    calculate(defaults, "Balanced", true, now),
    /fetch failed/,
  );
});
