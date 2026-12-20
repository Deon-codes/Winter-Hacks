import type { Plan, Draft, Mode, Weather, Metrics, Preferences, Solution } from "./model";
import type * as Services from "./model";

type Api = Pick<typeof Services, "post" | "request"> & {
  solutions?: typeof Services.solutions;
};
export type Context = {
  d: Draft;
  mode: Mode;
  plan?: Plan;
  forecast?: Weather;
  stale: boolean;
  demo: boolean;
  afford?: Preferences;
  sleep?: number[];
};
type Topic =
  | "sleep"
  | "people"
  | "window"
  | "energy"
  | "co2"
  | "pm"
  | "temp"
  | "confidence"
  | "room"
  | "plan"
  | "outside"
  | "affordable"
  | "help";
export type Reply = { text: string; topic: Topic };
export interface AssistantProvider {
  answer: (
    question: string,
    context: Context,
    previous: Topic | undefined,
    signal: AbortSignal,
  ) => Promise<Reply>;
}
const fmt = (v: number) => Number(v.toFixed(2));
const costLabel = (s: Solution) =>
  s.estimated_upfront_cost == null
    ? "price not verified"
    : s.estimated_upfront_cost === 0
      ? "no upfront cost"
      : s.estimated_upfront_cost +
        " " +
        s.currency +
        (s.cost_basis === "manufacturing_reported"
          ? " reported manufacturing cost"
          : "");
const evidenceLabels: Record<string, string> = {
  research_supported: "research or government guidance",
  independently_tested: "independently tested",
  project_reported: "project-reported only",
  unverified: "unverified",
};
const stamp = (t: number | string) => {
  const d = new Date(t);
  return [d.getHours(), d.getMinutes()]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
};
const words = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];
const costs = (m: Metrics) =>
  fmt(m.energy_kwh) + " kWh (" + fmt(m.cost) + " local)";
const describe = (m: Metrics) =>
  costs(m) +
  ", " +
  fmt(m.hours_co2_above_1000) +
  " h over 1,000 ppm CO₂ and " +
  fmt(m.min_temp_c) +
  " °C minimum";
function schedule(p: Plan, now: number, windowOnly = false, evening = false) {
  const action = p.actions
    .filter(
      (a) =>
        Date.parse(a.end) > now &&
        (!windowOnly || a.type === "window") &&
        (!evening ||
          (Date.parse(a.start) < eveningEnd(now) &&
            Date.parse(a.end) > eveningStart(now))),
    )
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  if (!action)
    return windowOnly
      ? "No more window openings are scheduled."
      : "No further actions scheduled for that period.";
  const active = Date.parse(action.start) <= now;
  const day =
    new Date(action.start).toDateString() === new Date(now).toDateString()
      ? ""
      : "tomorrow ";
  const label =
    action.type === "window"
      ? "Window " + action.level
      : action.type === "heater"
        ? "Heat to " + action.level + " °C"
        : "Purifier " + action.level;
  return (
    label +
    " · " +
    (active
      ? "now until " + stamp(action.end)
      : day + stamp(action.start) + "–" + stamp(action.end)) +
    "."
  );
}
function eveningStart(now: number) {
  const d = new Date(now);
  if (d.getHours() < 6) d.setDate(d.getDate() - 1);
  return d.setHours(18, 0, 0, 0);
}
function eveningEnd(now: number) {
  return new Date(eveningStart(now)).setHours(30, 0, 0, 0);
}
export function createAssistant(api: Api): AssistantProvider {
  return {
    async answer(question, c, previous, signal) {
      const { plan: p, d, forecast: f, mode } = c;
      const q = question
        .toLowerCase()
        .replace(
          /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,
          (w) => String(words.indexOf(w)),
        );
      const reply = (topic: Topic, text: string) => ({ text, topic });
      const now = Date.now();
      if (!p || !f)
        return reply(
          "help",
          "I need a room forecast first. Refresh the plan and try again.",
        );
      const start = Date.parse(f.start);
      if (c.stale || now - start >= 900000)
        return reply(
          "help",
          "That forecast is stale. Refresh before we make a decision.",
        );
      const i = Math.max(0, Math.floor((now - start) / 900000)),
        hour = Math.floor(i / 4);
      const co = p.predicted.co2_ppm;
      const affordable =
        /afford|without buying|no.?(purchase|spend)|budget|cheap|free|alternative|low.cost|diy|solution/.test(
          q,
        ) &&
        /purif|filter|buy|purchase|spend|budget|free|cheap|alternative|solution|air clean/.test(
          q,
        );
      if (affordable) {
        const prefs = c.afford;
        const { recommendation: _mode, ...base } = api.request(d, f, mode);
        let saved = "";
        try {
          const bare = await api.post(
            "simulate",
            {
              ...base,
              room: { ...base.room, purifier: null },
              // The purifier does not exist in this scenario, so its action
              // must not be sent either.
              actions: p.actions.filter((a) => a.type !== "purifier"),
              horizon_hours: 24,
            },
            signal,
          );
          saved =
            "With the same actions and no purifier, the estimate is " +
            fmt(bare.metrics.hours_co2_above_1000) +
            " h above 1,000 ppm CO₂ (same as now), PM2.5 " +
            fmt(p.metrics.mean_pm25_occupied) +
            " → " +
            fmt(bare.metrics.mean_pm25_occupied) +
            " µg/m³ and energy " +
            fmt(p.metrics.energy_kwh) +
            " → " +
            fmt(bare.metrics.energy_kwh) +
            " kWh. ";
        } catch {
          return reply(
            "affordable",
            "I could not verify a no-purchase estimate right now. Your current plan uses " +
              costs(p.metrics) +
              ". Try again when connected.",
          );
        }
        let options: Solution[] = [];
        if (api.solutions && prefs) {
          try {
            options = await api.solutions(prefs, signal);
          } catch {
            options = [];
          }
        }
        const own = prefs
          ? prefs.ownsPurifier === null || prefs.ownsPurifier === undefined
            ? "I do not know whether you own a purifier; you can set that in Affordable solutions."
            : prefs.ownsPurifier
              ? "Your purifier is kept in your current setup."
              : "You do not own a purifier, so none is simulated."
          : "Affordability preferences are not set yet.";
        const pick = options[0];
        const suggestion = pick
          ? "An approved low-cost option is " +
            pick.name +
            " (" +
            costLabel(pick) +
            ", " +
            (evidenceLabels[pick.evidence_level] ?? pick.evidence_level) +
            "). It filters particles only, not CO₂."
          : "No approved low-cost option matches your current answers. I will not invent one.";
        return reply(
          "affordable",
          own +
            " " +
            saved +
            suggestion +
            " Open Affordable solutions for details and sources. Estimates only; nothing is saved.",
        );
      }
      const outside = () =>
        "Outside at " +
        stamp(start + hour * 3600000) +
        ": " +
        fmt(f.outdoor_temp_c[hour]) +
        " °C, PM2.5 " +
        fmt(f.outdoor_pm25_ugm3[hour]) +
        " µg/m³.";
      if (
        /ready for sleep|bedtime|sleep outlook|prepare for bed/.test(q) &&
        c.sleep
      ) {
        const [from, to] = c.sleep;
        const first = Math.max(0, Math.ceil((from - start) / 900000)),
          last = Math.min(96, Math.floor((to - start) / 900000));
        if (first > last)
          return reply(
            "sleep",
            "Your sleep window is outside this forecast. Refresh closer to bedtime.",
          );
        const peak = Math.max(...co.p50.slice(first, last + 1)),
          low = Math.min(...p.predicted.temp_c.p50.slice(first, last + 1));
        const prep = p.actions.filter(
          (a) => Date.parse(a.end) > from - 7200000 && Date.parse(a.start) < to,
        );
        return reply(
          "sleep",
          "For " +
            stamp(start + first * 900000) +
            "–" +
            stamp(start + last * 900000) +
            ", I predict a CO₂ peak of " +
            Math.round(peak) +
            " ppm and a low of " +
            fmt(low) +
            " °C. " +
            schedule({ ...p, actions: prep }, now) +
            " Check My Plan for the bedtime checklist. " +
            p.confidence.level +
            " confidence.",
        );
      }
      const why = /\b(why|explain|how come)\b/.test(q);
      const hypothetical =
        /what (if|happens)|suppose|simulate|imagine|would|scenario/.test(q);
      const more = /\b(more|extra|additional|add|join|enter|arrive)\b/.test(q);
      const people =
        /\b(people|persons?|guests?|friends?|occupants?|visitors?|person|adults?)\b/.test(
          q,
        ) ||
        (/^(?:and |what about |how about |what if )?(?:add )?\d+(?: more| total| fewer| extra)?[?! .]*$/.test(
          q,
        ) &&
          (more || previous === "people"));
      const durationFollowUp =
        previous === "window" &&
        /^(and |what about |how about |for )?\d+\s*min/.test(q);
      const windowQuestion =
        /window|ventilat|air out|fresh air|airing/.test(q) || durationFollowUp;
      const recalc =
        /recalculat|replan|re-plan|recompute|optim[is]ze again|refresh plan/.test(
          q,
        );
      if (recalc) {
        const target: Mode = /cheapest/.test(q)
          ? "Cheapest"
          : /cleanest/.test(q)
            ? "Cleanest"
            : /balanced/.test(q)
              ? "Balanced"
              : mode;
        if (people || /change|setpoint|set to/.test(q))
          return reply(
            "plan",
            "I can preview a mode, or simulate a different headcount. Your settings stay put.",
          );
        const plan = await api.post("plan", api.request(d, f, target), signal);
        return reply(
          "plan",
          target +
            " preview with the same weather · " +
            describe(plan.metrics) +
            ". " +
            schedule(plan, now) +
            " " +
            plan.confidence.level +
            " confidence. Settings unchanged.",
        );
      }
      if (
        (people &&
          (hypothetical ||
            more ||
            previous === "people" ||
            /fewer|leave/.test(q))) ||
        (windowQuestion &&
          (hypothetical || durationFollowUp) &&
          !/should/.test(q))
      ) {
        const { recommendation, ...body } = api.request(d, f, mode);
        const original = { ...body, horizon_hours: 24, actions: p.actions };
        let changed = original,
          label: string;
        if (people) {
          const count = q.replace(/co2|pm2\.5/g, "").match(/\d+/g);
          if (
            !count ||
            count.length !== 1 ||
            /\d\.\d|[-−]\d/.test(q) ||
            windowQuestion
          )
            return reply(
              "people",
              "How many people? Try “3 more” or “5 total” for the full forecast.",
            );
          const n = Number(count[0]);
          const total = /fewer|leave|leaving|less/.test(q)
            ? +d.people - n
            : more && !/total/.test(q)
              ? +d.people + n
              : n;
          if (total < 0 || total > 50)
            return reply(
              "people",
              "The model supports 0–50 occupants. What total should I use?",
            );
          changed = { ...original, room: { ...body.room, occupants: total } };
          label = d.people + " → " + total + " occupants";
        } else {
          if (/close|shut|later|tonight|tomorrow|\bhours?\b/.test(q))
            return reply(
              "window",
              "I can model an opening from forecast start. Try “What if I open the window wide for 15 minutes?”",
            );
          const amount = q.match(/(\d+)\s*min/);
          const mins = amount
            ? Number(amount[1])
            : /minut|second|\d/.test(q.replace(/co2|pm2\.5/g, ""))
              ? NaN
              : 15;
          if (![15, 30, 45, 60].includes(mins))
            return reply(
              "window",
              "Choose 15, 30, 45 or 60 minutes to match the model steps.",
            );
          const end = new Date(start + mins * 60000).toISOString();
          const level = /crack|slight/.test(q) ? "cracked" : "wide";
          const rest = p.actions.flatMap((a) =>
            a.type !== "window" || Date.parse(a.start) >= Date.parse(end)
              ? [a]
              : Date.parse(a.end) > Date.parse(end)
                ? [{ ...a, start: end }]
                : [],
          );
          changed = {
            ...original,
            actions: [{ type: "window", level, start: f.start, end }, ...rest],
          };
          label =
            "Window " + level + " for " + mins + " min from " + stamp(start);
        }
        const [a, b] = await Promise.all(
          [original, changed].map((x) => api.post("simulate", x, signal)),
        );
        const pair = (k: keyof Metrics) =>
          fmt(a.metrics[k]) + " → " + fmt(b.metrics[k]);
        return reply(
          people ? "people" : "window",
          label +
            ". Same 24h weather, other actions fixed. CO₂ over 1,000 ppm: " +
            pair("hours_co2_above_1000") +
            " h. PM2.5: " +
            pair("mean_pm25_occupied") +
            " µg/m³. Energy: " +
            pair("energy_kwh") +
            " kWh. Model estimates only. Nothing saved.",
        );
      }
      if (hypothetical && !/should/.test(q))
        return reply(
          "help",
          "I can simulate more occupants or an open window. Which shall we try?",
        );
      if (/confiden|sure|reliab|uncertain|trust/.test(q))
        return reply(
          "confidence",
          p.confidence.level +
            " plan confidence. " +
            (p.confidence.reasons[0] ?? "No reason supplied.") +
            " CO₂ P10–P90 at " +
            stamp(start) +
            ": " +
            Math.round(co.p10[i]) +
            "–" +
            Math.round(co.p90[i]) +
            " ppm.",
        );
      if (
        windowQuestion ||
        (previous === "window" && /why|when|now|tonight/.test(q))
      ) {
        const active = p.actions.some(
          (a) =>
            a.type === "window" &&
            Date.parse(a.start) <= now &&
            Date.parse(a.end) > now,
        );
        return reply(
          "window",
          (active
            ? "The plan says yes. "
            : "No opening scheduled right now. ") +
            schedule(p, now, true, /tonight/.test(q)) +
            " Predicted CO₂ " +
            Math.round(co.p50[i]) +
            " ppm. " +
            outside(),
        );
      }
      if (
        /electric|energy|cost|cheap|bill|save|power/.test(q) ||
        (previous === "energy" && /why|tonight|how much/.test(q))
      ) {
        const cheap = p.alternatives.find((a) => a.key === "CHEAPEST")?.metrics;
        if (!cheap)
          return reply(
            "energy",
            "Cheapest comparison unavailable. Your " +
              mode +
              " plan uses " +
              costs(p.metrics) +
              " over 24 h.",
          );
        const savings = p.metrics.cost - cheap.cost;
        return reply(
          "energy",
          (savings > 0
            ? "Cheapest saves " + fmt(savings) + " local. "
            : "No cheaper option shown. ") +
            "24h energy " +
            fmt(p.metrics.energy_kwh) +
            " → " +
            fmt(cheap.energy_kwh) +
            " kWh. Minimum " +
            fmt(p.metrics.min_temp_c) +
            " → " +
            fmt(cheap.min_temp_c) +
            " °C. " +
            (/tonight/.test(q)
              ? "Tonight on " + mode + " · " + schedule(p, now, false, true)
              : "Compare in Plan before switching."),
        );
      }
      if (/outside|outdoor|weather/.test(q))
        return reply(
          "outside",
          outside() + " Source: " + f.metadata.source + ".",
        );
      if (
        /stuff|co2|co₂|carbon dioxide|stale air/.test(q) ||
        (previous === "co2" && why)
      ) {
        const peak = Math.max(...co.p50.slice(i)),
          at = co.p50.indexOf(peak, i);
        return reply(
          "co2",
          d.people +
            " occupants in " +
            fmt(bodyVolume(d)) +
            " m³. " +
            (+d.people
              ? "Breathing adds CO₂ between air changes. "
              : "The room is set to empty. ") +
            "Predicted " +
            Math.round(co.p50[i]) +
            " ppm, peaking at " +
            Math.round(peak) +
            " near " +
            stamp(start + at * 900000) +
            ". " +
            schedule(p, now, true),
        );
      }
      if (
        /pm2|pm 2|particles|pollution|dust|temperature|cold|warm|cosy|hot/.test(
          q,
        )
      ) {
        const pm = /pm2|pm 2|particles|pollution|dust/.test(q);
        const b = pm ? p.predicted.pm25_ugm3 : p.predicted.temp_c;
        return reply(
          pm ? "pm" : "temp",
          (pm ? "PM2.5" : "Temperature") +
            " at " +
            stamp(start) +
            ": " +
            fmt(b.p50[i]) +
            (pm ? " µg/m³" : " °C") +
            ". P10–P90: " +
            fmt(b.p10[i]) +
            "–" +
            fmt(b.p90[i]) +
            ". " +
            outside(),
        );
      }
      if (people || /room|appliance|heater|purifier|equipment/.test(q))
        return reply(
          "room",
          d.name +
            " · " +
            d.people +
            " occupants, " +
            fmt(bodyVolume(d)) +
            " m³. " +
            (d.heater === "None"
              ? "No heater"
              : d.power + " W " + d.heater + " heater at " + d.target + " °C") +
            ". " +
            (d.filter === "Yes" ? d.cadr + " m³/h purifier." : "No purifier.") +
            " " +
            schedule(p, now),
        );
      if (/plan|action|next|recommend|do now/.test(q) || (previous && why))
        return reply(
          "plan",
          mode +
            " · " +
            describe(p.metrics) +
            ". " +
            schedule(p, now) +
            " " +
            (p.confidence.reasons[0] ?? ""),
        );
      return reply(
        "help",
        "Try “When should I air out?”, “3 more people?” or “Recalculate Cleanest”. I won’t change your room.",
      );
    },
  };
}
const bodyVolume = (d: Draft) => +d.length * +d.width * +d.height;
