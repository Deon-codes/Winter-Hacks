import React, { useEffect, useRef, useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { T, B, Card, Pick, lilac, Aero } from "./ui";
import { Summary, fmt } from "./dashboard";
import { Chart } from "./forecastChart";
import { post, simulation, Simulation, Plan } from "./model";
import { useApp } from "./state";
import { useQuiet } from "./forecastMotion";
export function Simulator() {
  const { d, forecast, plan, stale } = useApp(),
    quiet = useQuiet(),
    [delay, set] = useState("15 min"),
    [loading, busy] = useState(false),
    [error, fail] = useState(""),
    [result, show] = useState<{ before: Simulation; after: Simulation }>(),
    request = useRef<AbortController | undefined>(undefined);
  const graphPlan: Plan | undefined = result && plan
    ? {
        ...plan,
        actions: [],
        predicted: {
          co2_ppm: { p10: result.after.co2_ppm, p50: result.after.co2_ppm, p90: result.after.co2_ppm },
          pm25_ugm3: { p10: result.after.pm25_ugm3, p50: result.after.pm25_ugm3, p90: result.after.pm25_ugm3 },
          temp_c: { p10: result.after.temp_operative_c, p50: result.after.temp_operative_c, p90: result.after.temp_operative_c },
        },
      }
    : undefined;
  useEffect(() => {
    request.current?.abort();
    busy(false);
    fail("");
    show(undefined);
    return () => request.current?.abort();
  }, [d.name, forecast?.start]);
  async function run() {
    if (loading || stale || !forecast) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    busy(true);
    fail("");
    show(undefined);
    try {
      const scenario = simulation(d, forecast, parseInt(delay));
      const [before, after] = await Promise.all([
        post("simulate", { ...scenario, actions: [] }, controller.signal),
        post("simulate", scenario, controller.signal),
      ]);
      if (request.current === controller) show({ before, after });
    } catch (e) {
      if (!controller.signal.aborted && request.current === controller)
        fail(e instanceof Error ? e.message : "Simulation request failed.");
    } finally {
      if (request.current === controller) busy(false);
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
      ) : stale ? (
        <T>Refresh the forecast before running this simulation.</T>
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
          <T>Backend estimates · baseline → window open</T>
          <T>Baseline</T>
          <Summary m={result.before.metrics} />
          <T>Window scenario</T>
          <Summary m={result.after.metrics} />
          <T>Outside comfort · {fmt(result.before.comfort_violation_hours)} → {fmt(result.after.comfort_violation_hours)} h</T>
          {graphPlan && forecast && (
            <>
              <T>24-hour curves · solid window scenario, dashed baseline</T>
              <Chart p={graphPlan} k="co2_ppm" start={Date.parse(forecast.start)} reference={1000} index={0} select={() => {}} quiet={quiet} unit="ppm" comparison={result.before.co2_ppm} />
              <Chart p={graphPlan} k="pm25_ugm3" start={Date.parse(forecast.start)} reference={15} index={0} select={() => {}} quiet={quiet} unit="µg/m³" comparison={result.before.pm25_ugm3} />
              <Chart p={graphPlan} k="temp_c" start={Date.parse(forecast.start)} reference={+d.floor} index={0} select={() => {}} quiet={quiet} unit="°C" comparison={result.before.temp_operative_c} />
            </>
          )}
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
