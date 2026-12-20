import type { Action } from "./model";
export type Choice = "Done" | "Skip" | "Snooze" | "Remind";
export type Note = { at: number; end: number; label: string; state: Choice };
export type Prefs = {
  enabled?: boolean;
  quietStart?: string;
  quietEnd?: string;
  bedtime?: string;
  notes?: Record<string, Note>;
  checks?: Record<string, boolean>;
};
export const validClock = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export function atClock(t: number, s: string) {
  const [h, m] = s.split(":").map(Number);
  return new Date(t).setHours(h, m, 0, 0);
}
export function muted(t: number, p: Prefs) {
  const start = atClock(t, p.quietStart ?? "22:00"),
    end = atClock(t, p.quietEnd ?? "07:00");
  return start <= end ? t >= start && t < end : t >= start || t < end;
}
export const actionId = (room: string, mode: string, a: Action) =>
  JSON.stringify([room, mode, a.type, a.level, a.start, a.end]);
export function reminders(p: Prefs, now: number, cap: number) {
  const items = new Map<number, string[]>();
  for (const note of Object.values(p.notes ?? {})) {
    if (
      !["Snooze", "Remind"].includes(note.state) ||
      note.at <= now ||
      muted(note.at, p)
    )
      continue;
    items.set(note.at, [
      ...new Set([...(items.get(note.at) ?? []), note.label]),
    ]);
  }
  if (p.enabled) {
    const step = 900000;
    for (let t = (Math.floor(now / step) + 1) * step; t <= now + 86400000; t += step) {
      if (
        !muted(t, p) &&
        ![...items.keys()].some((at) => Math.abs(at - t) < 60000)
      )
        items.set(t, []);
    }
  }
  const entries = [...items.entries()],
    explicit = entries.filter(([, labels]) => labels.length),
    routine = entries.filter(([, labels]) => !labels.length),
    selected = [...explicit.slice(0, cap), ...routine.slice(0, Math.max(0, cap - explicit.length))];
  return selected
    .sort(([a], [b]) => a - b)
    .map(([time, labels]) => ({
      time,
      body:
        labels.join(" · ") ||
        "Time for your 15-minute air check. Open My Plan for the latest forecast.",
    }));
}
export function nightRange(now: number, bed: string, wake: string) {
  let start = atClock(now, bed),
    end = atClock(now, wake);
  if (end <= start) {
    if (end > now)
      start = new Date(start).setDate(new Date(start).getDate() - 1);
    else end = new Date(end).setDate(new Date(end).getDate() + 1);
  } else if (now >= end) {
    start = new Date(start).setDate(new Date(start).getDate() + 1);
    end = new Date(end).setDate(new Date(end).getDate() + 1);
  }
  return [Math.max(start, now), end];
}

export function scenarioActions(
  original: Action[],
  at: number,
  interval: number,
  mods: Partial<Record<Action["type"], Action["level"]>>,
) {
  const end = at + interval,
    iso = (n: number) => new Date(n).toISOString();
  const actions: Action[] = [];
  for (const a of original) {
    const x = Date.parse(a.start),
      y = Date.parse(a.end);
    if (mods[a.type] === undefined || y <= at || x >= end) actions.push(a);
    else {
      if (x < at) actions.push({ ...a, end: iso(at) });
      if (y > end) actions.push({ ...a, start: iso(end) });
    }
  }
  for (const type of Object.keys(mods) as Action["type"][]) {
    const v = mods[type]!;
    if (v !== "closed")
      actions.push({ type, level: v, start: iso(at), end: iso(end) });
  }
  return actions.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
