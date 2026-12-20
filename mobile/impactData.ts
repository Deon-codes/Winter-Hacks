import type { Action, Plan } from "./model";
export function difference(value: number, base: number) {
  if (!base && value)
    return { value: "—", label: "Zero baseline", direction: 0 };
  const change = base ? ((value - base) / base) * 100 : 0;
  const amount = Math.abs(change);
  return {
    value: (amount > 0 && amount < 1 ? "<1" : Math.round(amount)) + "%",
    label:
      change === 0
        ? "No change"
        : change < 0
          ? "Predicted reduction"
          : "Predicted increase",
    direction: Math.sign(change),
  };
}
export function baselineActions(p: Plan) {
  const a = (p.do_nothing as { actions?: Action[] }).actions;
  if (!Array.isArray(a)) throw Error("No baseline schedule");
  return a;
}
export function baselineSeries(raw: unknown, start: number) {
  const data = raw as Record<string, unknown>;
  const times = data.timestamps;
  if (
    !Array.isArray(times) ||
    times.length !== 97 ||
    !times.every((t, i) => Date.parse(t) === start + i * 900000)
  )
    throw Error("Baseline times unavailable");
  return ["co2_ppm", "pm25_ugm3", "temp_air_c"].map((key) => {
    const a = data[key];
    if (!Array.isArray(a) || a.length !== 97 || !a.every(Number.isFinite))
      throw Error("Invalid baseline series");
    return a as number[];
  });
}
