import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

test(
  "affordable solutions and no-purchase chat use the repository API",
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
      solutions,
      post,
      request,
      affordabilityDefaults,
    } = await import("../model.ts");
    const snapshot = await calculate(defaults, "Balanced", true, Date.now());
    const prefs = {
      ...affordabilityDefaults,
      noSpend: true,
      budget: "0",
      hasFan: true,
      ownsPurifier: true,
      willing: false,
    };
    const list = await solutions(prefs);
    assert.ok(list.length > 0, "approved solutions should be returned");
    for (const s of list) {
      assert.equal(s.review_status, "approved");
      assert.match(s.source_url, /^https:\/\//);
      assert.ok(Array.isArray(s.limitations));
      assert.ok(typeof s.evidence_level === "string");
    }
    assert.ok(list.every((s) => s.requires_purchase === false));
    const vayu = list.find((s) => s.id === "project-vayu-filter");
    if (vayu) {
      assert.ok(vayu.cadr_m3h == null);
      assert.equal(vayu.cost_basis, "manufacturing_reported");
      assert.match(vayu.cost_note, /not a retail price/i);
    }

    const { createAssistant } = await import("../aeroAssistant.ts");
    const bot = createAssistant({ post, request, solutions });
    const reply = await bot.answer(
      "Can I improve my air without buying anything?",
      {
        d: defaults,
        plan: snapshot.plan,
        forecast: snapshot.forecast,
        mode: "Balanced",
        demo: true,
        stale: false,
        afford: prefs,
      },
      undefined,
      new AbortController().signal,
    );
    assert.equal(reply.topic, "affordable");
    assert.match(reply.text, /no purifier/i);
    assert.match(reply.text, /(same as now|CO₂)/);
    assert.match(reply.text, /(not|filters? particles only)/i);
    assert.doesNotMatch(reply.text, /guarantee|medical/i);
    console.log("Affordability chat verified:", reply.text.slice(0, 180));
  },
);
