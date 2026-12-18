import React, { useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { T, B, Card, Pick, lilac, Aero } from "./ui";
import { Summary, fmt } from "./dashboard";
import { post, simulation, Metrics } from "./model";
import { useApp } from "./state";
export function Simulator() {
  const { d, forecast } = useApp(),
    [delay, set] = useState("15 min"),
    [loading, busy] = useState(false),
    [error, fail] = useState(""),
    [result, show] = useState<{
      metrics: Metrics;
      comfort_violation_hours: number;
    }>();
  async function run() {
    busy(true);
    fail("");
    show(undefined);
    try {
      show(await post("simulate", simulation(d, forecast!, parseInt(delay))));
    } catch {
      fail("Simulation unavailable. Check your connection and retry.");
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <T size={36}>What if…</T>
      <Card bg={lilac}>
        <View style={{ height: 133 }}>
          <Aero mood={2} />
        </View>
        <T size={23}>Open the window wide for 10 minutes?</T>
        <T soft>One action only. Choose a delay from the forecast start.</T>
      </Card>
      {loading ? (
        <ActivityIndicator />
      ) : (
        <>
          <Pick
            list={["0 min", "15 min", "60 min"]}
            value={delay}
            on={(s) => {
              set(s);
              show(undefined);
            }}
          />
          <B title={error ? "Retry simulation" : "Run simulation"} on={run} />
        </>
      )}
      {!!error && <T>{error}</T>}
      {result && (
        <Card>
          <T>24-hour estimate</T>
          <Summary m={result.metrics} />
          <T>Outside comfort · {fmt(result.comfort_violation_hours)} h</T>
        </Card>
      )}
    </>
  );
}
export function Validation() {
  const [result, show] =
      useState<Awaited<ReturnType<typeof post<"validate">>>>(),
    [loading, busy] = useState(false),
    [error, fail] = useState(false);
  async function run() {
    busy(true);
    fail(false);
    show(undefined);
    try {
      show(await post("validate", { suite: "analytical" }));
    } catch {
      fail(true);
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <T size={34}>Scientific validation</T>
      <Card bg={lilac}>
        <T size={22}>Analytical benchmarks</T>
        <T soft>
          Checks the simulation engine against analytical reference cases. These
          tests do not verify indoor measurements.
        </T>
      </Card>
      {loading ? (
        <ActivityIndicator />
      ) : (
        <B title={error ? "Retry checks" : "Run checks"} on={run} />
      )}
      {error && <T>Checks unavailable. Retry when connected.</T>}
      {result && (
        <>
          <T size={25}>
            {result.status} · {result.benchmarks.length} checks
          </T>
          {result.benchmarks.map((v, i) => (
            <Card key={i}>
              {Object.entries(v).map(([k, x]) => (
                <T soft key={k}>
                  {k.replace(/_/g, " ")} ·{" "}
                  {typeof x === "object" ? JSON.stringify(x) : String(x)}
                </T>
              ))}
            </Card>
          ))}
        </>
      )}
    </>
  );
}
