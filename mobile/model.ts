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
  actions: Action[];
  metrics: Metrics;
  predicted: Record<(typeof keys)[number], Band>;
  alternatives: { key: string; metrics: Metrics }[];
  do_nothing: { metrics: Metrics };
  confidence: { level: string; reasons: string[] };
};
export const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
export const series = (fn: (i: number) => number, n = 25) =>
  Array.from({ length: n }, (_, i) => fn(i));
export function request(d: Draft, time: number, mode: Mode) {
  const start = new Date(time).toISOString();
  return {
    room: room(d),
    reference_time: start,
    timestep_minutes: 15 as const,
    recommendation: mode.toLowerCase(),
    forecast: {
      start,
      interval_minutes: 60,
      outdoor_temp_c: series((i) => Math.round(15 + 5 * Math.sin(i / 4))),
      outdoor_pm25_ugm3: series((i) => Math.round(24 + 9 * Math.cos(i / 4))),
      metadata: { source: "mock" },
    },
  };
}
type Request = ReturnType<typeof request>;
type Routes = {
  plan: [Request, Plan];
  simulate: [
    Omit<Request, "recommendation"> & {
      actions: Action[];
      horizon_hours: number;
    },
    { metrics: Metrics; comfort_violation_hours: number },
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
export async function post<K extends keyof Routes>(
  path: K,
  body: Routes[K][0],
): Promise<Routes[K][1]> {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch(base + "/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok || data.error)
      throw Error(data.error?.message || "Request failed");
    if (
      path === "plan" &&
      (!data.confidence?.reasons ||
        !data.do_nothing?.metrics ||
        !Array.isArray(data.actions) ||
        !Array.isArray(data.alternatives) ||
        keys.some((k) =>
          ["p10", "p50", "p90"].some((p) => !data.predicted?.[k]?.[p]?.length),
        ))
    )
      throw Error("Incomplete plan");
    return data;
  } finally {
    clearTimeout(timer);
  }
}
export function demo(d: Draft, time: number, mode: Mode, delay = 15): Plan {
  const r = room(d),
    f = modes.indexOf(mode),
    iso = (min: number) => new Date(time + 60000 * min).toISOString();
  const actions: Action[] = [
    {
      type: "window",
      level: f === 2 ? "wide" : "cracked",
      start: iso(delay),
      end: iso(delay + 10 + 5 * f),
    },
  ];
  if (r.heater.power_w)
    actions.push({
      type: "heater",
      level: +d.target,
      start: iso(90),
      end: iso(120),
    });
  if (r.purifier)
    actions.push({
      type: "purifier",
      level: "on",
      start: iso(180),
      end: iso(240 + 30 * f),
    });
  function metrics(j: number) {
    const energy_kwh =
      (r.heater.power_w / 1000) * (1 + j * 0.3) +
      (r.purifier && j >= 0 ? 0.06 * (1 + j) : 0);
    return {
      energy_kwh,
      cost: energy_kwh * r.tariff_per_kwh,
      min_temp_c: +d.target - 2 + j * 0.4,
      mean_pm25_occupied: 16 - (j + 1) * (r.purifier ? 3 : 1) + delay / 60,
      hours_co2_above_1000: 4 - j + delay / 60,
    };
  }
  function band(mid: number, amp: number, width: number) {
    const p50 = series(
      (i) =>
        mid +
        amp *
          (Math.sin(i / 6) +
            0.4 * Math.sin(i / 2.6) -
            0.45 * f * Math.min(i / 6, 1)),
      96,
    );
    return {
      p50,
      p10: p50.map((v, i) => v - width * (1 + i / 96)),
      p90: p50.map((v, i) => v + width * (1 + i / 96)),
    };
  }
  return {
    actions,
    metrics: metrics(f),
    confidence: {
      level: "low",
      reasons: [
        "Illustrative curves and sample weather. No local sensor readings.",
      ],
    },
    predicted: {
      co2_ppm: band(
        560 + Math.min(500, (3400 * r.occupants) / r.volume_m3),
        145,
        60,
      ),
      pm25_ugm3: band(13, 3, 2),
      temp_c: band(+d.target, 1, 0.6),
    },
    alternatives: modes.map((m, j) => ({
      key: m.toUpperCase(),
      metrics: metrics(j),
    })),
    do_nothing: { metrics: metrics(-1) },
  };
}
