export const defaults = {
  name: "Bedroom",
  lat: "28.61",
  lon: "77.21",
  length: "4",
  width: "3",
  height: "2.7",
  people: "2",
  window: "Casement",
  area: "1.5",
  insulation: "average",
  heater: "Electric",
  power: "1500",
  target: "21",
  filter: "Yes",
  cadr: "240",
  wake: "07:00",
  floor: "18",
  tariff: "8",
};
export type Draft = typeof defaults;
export type Key = keyof Draft;
export const steps: [string, Key[]][] = [
  ["Your location", ["lat", "lon"]],
  ["Room size", ["name", "length", "width", "height"]],
  ["Who’s here?", ["people"]],
  ["Windows", ["window", "area"]],
  ["Insulation", ["insulation"]],
  ["Heating", ["heater", "power", "target"]],
  ["Air purifier", ["filter", "cadr"]],
  ["Daily routine", ["wake"]],
  ["Comfort & cost", ["floor", "tariff"]],
];
export const labels: Record<Key, string> = {
  name: "Room name",
  lat: "Latitude",
  lon: "Longitude",
  length: "Length · m",
  width: "Width · m",
  height: "Ceiling · m",
  people: "Regular occupants",
  window: "Window style",
  area: "Opening area · m²",
  insulation: "Envelope quality",
  heater: "Heater type",
  power: "Rated power · W",
  target: "Setpoint · °C",
  filter: "Purifier installed?",
  cadr: "Clean air delivery · m³/h",
  wake: "Wake time · HH:MM",
  floor: "Minimum temperature · °C",
  tariff: "Local currency per kWh",
};
export const choices: Partial<Record<Key, string[]>> = {
  window: ["Casement", "Sliding"],
  insulation: ["poor", "average", "good"],
  heater: ["Electric", "Gas", "None"],
  filter: ["Yes", "No"],
};
export function visible(d: Draft, k: Key) {
  return !(
    (k === "cadr" && d.filter === "No") ||
    (k === "power" && d.heater === "None")
  );
}
export function validate(d: Draft, i: number) {
  const ranges: Partial<Record<Key, number[]>> = {
    lat: [-90, 90],
    lon: [-180, 180],
    people: [0, 50],
    area: [0.001, 50],
    power: [1, 20000],
    target: [5, 35],
    cadr: [1, 3000],
    floor: [0, 30],
    tariff: [0, 100],
  };
  for (const k of steps[i][1]) {
    if (!visible(d, k) || choices[k]) continue;
    const s = d[k].trim(),
      [lo, hi] = ranges[k] ?? [0.01, 5000];
    if (k === "name") {
      if (!s || s.length > 60) return "Use a room name of 1–60 characters.";
    } else if (k === "wake") {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s))
        return "Use 24-hour time, like 07:30.";
    } else if (
      !/^-?(\d+\.?\d*|\.\d+)$/.test(s) ||
      +s < lo ||
      +s > hi ||
      (k === "people" && !Number.isInteger(+s))
    )
      return (
        labels[k] +
        " · enter " +
        (k === "people" ? "a whole number " : "") +
        "from " +
        lo +
        " to " +
        hi
      );
  }
  if (i === 1 && room(d).volume_m3 > 5000)
    return "Volume must be at most 5,000 m³.";
  if (i === 8 && +d.floor > +d.target) return "Minimum exceeds setpoint.";
}
export function room(d: Draft) {
  return {
    id: d.name.trim(),
    volume_m3: +d.length * +d.width * +d.height,
    occupants: +d.people,
    window: { type: d.window, area_m2: +d.area },
    envelope: { insulation: d.insulation },
    heater: {
      type: d.heater,
      power_w: d.heater === "None" ? 0 : +d.power,
      setpoint_c: +d.target,
    },
    purifier: d.filter === "Yes" ? { cadr_m3h: +d.cadr } : null,
    location: { lat: +d.lat, lon: +d.lon },
    wake_time: d.wake.trim(),
    comfort_floor_c: +d.floor,
    tariff_per_kwh: +d.tariff,
  };
}
export const modes = ["Cheapest", "Balanced", "Cleanest"] as const;
export type Preferences = {
  noSpend: boolean;
  budget: string;
  currency: string;
  hasFan: boolean | null;
  hasExhaust: boolean | null;
  ownsPurifier: boolean | null;
  willing: boolean | null;
};
export const affordabilityDefaults: Preferences = {
  noSpend: false,
  budget: "",
  currency: "INR",
  hasFan: null,
  hasExhaust: null,
  ownsPurifier: null,
  willing: null,
};
export function equipment(p: Preferences) {
  return [
    ...(p.hasFan ? ["fan"] : []),
    ...(p.hasExhaust ? ["exhaust_fan"] : []),
    ...(p.ownsPurifier ? ["purifier"] : []),
    "window",
  ];
}
export type Solution = {
  id: string;
  name: string;
  description: string;
  category: string;
  country: string;
  estimated_upfront_cost: number | null;
  currency: string;
  cost_basis: string;
  cost_note: string | null;
  requires_purchase: boolean;
  required_equipment: string[];
  required_materials: string[];
  difficulty: string;
  applicable_room_types: string[];
  pollutants_addressed: string[];
  mechanism: string;
  maintenance: string;
  limitations: string[];
  safety_considerations: string[];
  source_name: string;
  source_url: string;
  evidence_level: string;
  review_status: string;
};
export function costLabel(s: Solution) {
  if (s.estimated_upfront_cost == null)
    return "Price not verified";
  const amount =
    s.estimated_upfront_cost === 0
      ? "No upfront cost"
      : s.estimated_upfront_cost + " " + s.currency;
  return s.cost_basis === "manufacturing_reported"
    ? amount + " · reported manufacturing cost"
    : amount;
}
export const evidenceLabels: Record<string, string> = {
  research_supported: "Research or government guidance",
  independently_tested: "Independently tested",
  project_reported: "Project-reported only",
  unverified: "Unverified",
};
export async function solutions(
  p: Preferences,
  signal?: AbortSignal,
): Promise<Solution[]> {
  if (!base) throw Error("Set EXPO_PUBLIC_API_URL and restart Expo.");
  const budget = p.noSpend ? "0" : p.budget.trim();
  const query = new URLSearchParams({
    zero_spend: String(p.noSpend || budget === "0"),
    currency: p.currency,
    equipment: equipment(p).join(","),
    ...(budget ? { budget } : {}),
  });
  const data = await json(base + "/solutions?" + query.toString(), undefined, signal);
  const list = Array.isArray(data?.solutions) ? data.solutions : null;
  if (!list) throw Error("Invalid solutions response.");
  return list.filter(
    (s: Partial<Solution>) =>
      !!s &&
      typeof s.id === "string" &&
      typeof s.name === "string" &&
      typeof s.source_url === "string" &&
      s.review_status === "approved",
  ) as Solution[];
}
export type Mode = (typeof modes)[number];
export type Action = {
  type: "window" | "heater" | "purifier";
  level: string | number;
  start: string;
  end: string;
};
export type Metrics = {
  energy_kwh: number;
  cost: number;
  min_temp_c: number;
  mean_pm25_occupied: number;
  hours_co2_above_1000: number;
};
type Band = { p10: number[]; p50: number[]; p90: number[] };
export const keys = ["co2_ppm", "pm25_ugm3", "temp_c"] as const;
export type Plan = {
  generated_at: string;
  horizon_h: number;
  actions: Action[];
  metrics: Metrics;
  predicted: Record<(typeof keys)[number], Band>;
  alternatives: { key: string; metrics: Metrics }[];
  do_nothing: { metrics: Metrics };
  confidence: { level: string; reasons: string[] };
};
export const base = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
export const provider = process.env.EXPO_PUBLIC_FORECAST_URL?.trim();
export type Weather = {
  start: string;
  interval_minutes: 60;
  outdoor_temp_c: number[];
  outdoor_pm25_ugm3: number[];
  outdoor_co2_ppm?: number[];
  metadata: { source: string; generated_at?: string };
};
export const interval = 900000;
const finite = Number.isFinite;
const date = (v: unknown) => typeof v === "string" && finite(Date.parse(v));
function series(
  a: unknown,
  n: number,
  min = -Infinity,
  max = Infinity,
): a is number[] {
  return (
    Array.isArray(a) &&
    a.length === n &&
    a.every((v) => finite(v) && v >= min && v <= max)
  );
}
function checkWeather(w: Weather, t: number, demo: boolean) {
  const source = w?.metadata?.source;
  if (
    !date(w?.start) ||
    Date.parse(w.start) !== t ||
    w.interval_minutes !== 60 ||
    !series(w.outdoor_temp_c, 25, -60, 60) ||
    !series(w.outdoor_pm25_ugm3, 25, 0, 2000) ||
    (w.outdoor_co2_ppm != null && !series(w.outdoor_co2_ppm, 25, 250, 5000)) ||
    typeof source !== "string" ||
    !source.trim() ||
    /mock|synthetic|sample|demo|fixture|unknown/i.test(source) !== demo ||
    (w.metadata.generated_at != null && !date(w.metadata.generated_at))
  )
    throw Error("Hourly forecast missing, misaligned or invalid.");
  return w;
}
async function json(url: string, body?: unknown, signal?: AbortSignal) {
  const controller = new AbortController(),
    abort = () => controller.abort(),
    timer = setTimeout(abort, 60000);
  signal?.addEventListener("abort", abort);
  try {
    if (signal?.aborted) throw Error("Cancelled");
    const res = await fetch(url, {
      signal: controller.signal,
      ...(body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
    const data = await res.json().catch(() => {
      throw Error("Invalid API response (HTTP " + res.status + ")");
    });
    if (!res.ok || data?.error)
      throw Error(data?.error?.message || "HTTP " + res.status);
    return data;
  } catch (e) {
    if (controller.signal.aborted)
      throw Error("Request cancelled or timed out.");
    throw e;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
export async function weather(
  d: Draft,
  t: number,
  demo: boolean,
  signal?: AbortSignal,
): Promise<Weather> {
  const start = new Date(t).toISOString();
  if (demo)
    return {
      start,
      interval_minutes: 60,
      outdoor_temp_c: Array.from({ length: 25 }, (_, i) =>
        Math.round(15 + 5 * Math.sin(i / 4)),
      ),
      outdoor_pm25_ugm3: Array.from({ length: 25 }, (_, i) =>
        Math.round(24 + 9 * Math.cos(i / 4)),
      ),
      metadata: { source: "synthetic-demo" },
    };
  if (!provider)
    throw Error("Set EXPO_PUBLIC_FORECAST_URL or select demo weather.");
  const url =
    provider +
    (provider.includes("?") ? "&" : "?") +
    "lat=" +
    Number(d.lat) +
    "&lon=" +
    Number(d.lon) +
    "&start=" +
    encodeURIComponent(start) +
    "&hours=24";
  const data = await json(url, undefined, signal);
  return checkWeather(data?.forecast ?? data, t, false);
}
export function request(d: Draft, forecast: Weather, mode: Mode) {
  return {
    room: room(d),
    reference_time: forecast.start,
    timestep_minutes: 15 as const,
    recommendation: mode.toLowerCase(),
    forecast,
  };
}
export function simulation(d: Draft, forecast: Weather, delay: number) {
  const stamp = (m: number) =>
    new Date(Date.parse(forecast.start) + m * 60000).toISOString();
  const actions: Action[] = [
    {
      type: "window",
      level: "wide",
      start: stamp(delay),
      end: stamp(delay + 10),
    },
  ];
  return {
    room: room(d),
    reference_time: forecast.start,
    timestep_minutes: 15 as const,
    forecast,
    actions,
    horizon_hours: 24,
  };
}
type Request = ReturnType<typeof request>;
export type ChatTurn = { role: "user" | "assistant"; content: string };
export type ChatRequest = {
  message: string;
  room: ReturnType<typeof room>;
  forecast: Weather;
  plan: Plan;
  preferences: {
    planning_mode: "current_equipment" | "no_purchase" | "affordable_alternatives";
    owns_purifier: boolean | null;
    has_table_fan: boolean | null;
    has_exhaust_fan: boolean | null;
    willing_to_purchase: boolean | null;
    budget: number | null;
    currency: string;
    prefer_no_cost: boolean;
  };
  history: ChatTurn[];
  previous_topic?: string;
  reference_time: string;
  demo_weather: boolean;
  stale: boolean;
  include_solutions: boolean;
};
export type ChatResponse = {
  answer: string;
  topic: string;
  source: "deterministic_contextual" | "llm_provider";
  provider: string | null;
  fallback_reason: string | null;
  references: { title: string; url: string; note?: string }[];
  disclaimer: string;
  suggested_questions: string[];
  context_summary: Record<string, unknown>;
  context: Record<string, unknown>;
  meta: Record<string, unknown>;
};
type Routes = {
  plan: [Request, Plan];
  chat: [ChatRequest, ChatResponse];
  simulate: [
    Omit<Request, "recommendation"> & {
      actions: Action[];
      horizon_hours: number;
    },
    Simulation,
  ];
  validate: [
    { suite: "analytical" },
    {
      status: string;
      benchmarks: Record<string, unknown>[];
      summary: Record<string, unknown>;
    },
  ];
};
export type Simulation = {
  generated_at: string;
  horizon_h: number;
  timestep_minutes: number;
  timestamps: string[];
  co2_ppm: number[];
  pm25_ugm3: number[];
  temp_air_c: number[];
  temp_mass_c: number[];
  temp_operative_c: number[];
  window_state: string[];
  purifier_on: boolean[];
  heater_power_w: number[];
  heater_setpoint_c: number[];
  occupancy: number[];
  metrics: Metrics;
  comfort_violation_hours: number;
};
function metrics(m: Metrics) {
  return (
    !!m &&
    finite(m.min_temp_c) &&
    [m.cost, m.energy_kwh, m.hours_co2_above_1000, m.mean_pm25_occupied].every(
      (v) => finite(v) && v >= 0,
    ) &&
    m.hours_co2_above_1000 <= 24
  );
}
function action(a: Action) {
  return (
    date(a?.start) &&
    date(a.end) &&
    Date.parse(a.end) > Date.parse(a.start) &&
    (a.type === "window"
      ? ["cracked", "wide"].includes(String(a.level))
      : a.type === "purifier"
        ? ["on", "off"].includes(String(a.level))
        : a.type === "heater" &&
          (typeof a.level === "number" ||
            (typeof a.level === "string" && !!a.level.trim())) &&
          finite(Number(a.level)))
  );
}
export function validPlan(p: Plan) {
  return (
    date(p?.generated_at) &&
    p.horizon_h === 24 &&
    metrics(p.metrics) &&
    metrics(p.do_nothing?.metrics) &&
    Array.isArray(p.actions) &&
    p.actions.every(action) &&
    Array.isArray(p.alternatives) &&
    p.alternatives.every(
      (a) =>
        modes.some((m) => m.toUpperCase() === a?.key) && metrics(a.metrics),
    ) &&
    ["high", "medium", "low"].includes(p.confidence?.level) &&
    Array.isArray(p.confidence.reasons) &&
    p.confidence.reasons.every((x) => typeof x === "string") &&
    keys.every((k) => {
      const b = p.predicted?.[k];
      return (
        series(b?.p50, 97) &&
        series(b.p10, 97) &&
        series(b.p90, 97) &&
        b.p50.every((v, i) => b.p10[i] <= v && v <= b.p90[i])
      );
    })
  );
}
export async function post<K extends keyof Routes>(
  path: K,
  body: Routes[K][0],
  signal?: AbortSignal,
): Promise<Routes[K][1]> {
  if (!base) throw Error("Set EXPO_PUBLIC_API_URL and restart Expo.");
  const data = await json(base + "/" + path, body, signal);
  const record = (v: unknown) =>
    !!v && typeof v === "object" && !Array.isArray(v);
  const valid =
    path === "plan"
      ? validPlan(data)
      : path === "chat"
        ? typeof data?.answer === "string" && data.answer.length > 0 &&
          typeof data.topic === "string" &&
          ["deterministic_contextual", "llm_provider"].includes(data.source) &&
          (data.provider === null || typeof data.provider === "string") &&
          Array.isArray(data.references) && Array.isArray(data.suggested_questions) &&
          typeof data.disclaimer === "string" && !!data.context && typeof data.context === "object"
      : path === "simulate"
        ? data?.horizon_h === 24 && data.timestep_minutes === 15 &&
          date(data.generated_at) && Array.isArray(data.timestamps) && data.timestamps.length === 97 &&
          [data.co2_ppm, data.pm25_ugm3, data.temp_air_c, data.temp_mass_c, data.temp_operative_c].every((a) => Array.isArray(a) && a.length === 97) &&
          [data.window_state, data.purifier_on, data.heater_power_w, data.heater_setpoint_c, data.occupancy].every((a) => Array.isArray(a) && a.length === 96) &&
          data.timestamps.every(date) && data.co2_ppm.every((v: number) => finite(v) && v >= 250 && v <= 10000) && data.pm25_ugm3.every((v: number) => finite(v) && v >= 0 && v <= 2000) && data.temp_air_c.every((v: number) => finite(v) && v >= -60 && v <= 60) &&
          metrics(data.metrics) &&
          finite(data.comfort_violation_hours) &&
          data.comfort_violation_hours >= 0 &&
          data.comfort_violation_hours <= 24
        : ["passed", "failed"].includes(data?.status) &&
          Array.isArray(data.benchmarks) &&
          data.benchmarks.length > 0 &&
          data.benchmarks.every(record) &&
          record(data.summary);
  if (!valid) throw Error("Invalid or incomplete " + path + " response.");
  return data;
}
export type Snapshot = {
  key: string;
  time: number;
  forecast: Weather;
  plan: Plan;
};
export function identity(d: Draft, mode: Mode, demo: boolean) {
  return JSON.stringify([base, provider, room(d), mode, demo]);
}
export async function calculate(
  d: Draft,
  mode: Mode,
  demo: boolean,
  time: number,
  signal?: AbortSignal,
): Promise<Snapshot> {
  if (!base) throw Error("Set EXPO_PUBLIC_API_URL and restart Expo.");
  const forecast = await weather(d, time, demo, signal);
  const plan = await post("plan", request(d, forecast, mode), signal);
  return { key: identity(d, mode, demo), time, forecast, plan };
}
export function restore(
  raw: string | null,
  key: string,
  demo: boolean,
  now: number,
): Snapshot | undefined {
  try {
    const s = JSON.parse(raw || "null");
    if (
      s?.key === key &&
      finite(s.time) &&
      now >= s.time &&
      now - s.time < 86400000 &&
      validPlan(s.plan) &&
      checkWeather(s.forecast, s.time, demo)
    )
      return s;
  } catch {}
}
