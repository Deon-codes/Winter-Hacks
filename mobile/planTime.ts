import type { Action } from "./model";
export const hour = 3600000;
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
export const active = (a: Action, t: number) =>
  Date.parse(a.start) <= t && t < Date.parse(a.end);
export function duration(ms: number) {
  const n = Math.round(ms / 60000),
    h = Math.floor(n / 60),
    m = n % 60;
  return (
    [h ? h + " hr" : "", m ? m + " min" : ""].filter(Boolean).join(" ") ||
    "<1 min"
  );
}
export function when(t: number, now: number) {
  const d = new Date(t),
    base = new Date(now);
  const day = (v: Date) => Date.UTC(v.getFullYear(), v.getMonth(), v.getDate());
  const delta = (day(d) - day(base)) / (24 * hour);
  const prefix =
    delta === 0
      ? ""
      : delta === 1
        ? "Tomorrow "
        : delta === -1
          ? "Yesterday "
          : d.toLocaleDateString() + " ";
  return (
    prefix +
    [d.getHours(), d.getMinutes()]
      .map((v) => String(v).padStart(2, "0"))
      .join(":")
  );
}
export function segment(a: Action, start: number) {
  const left = clamp((Date.parse(a.start) - start) / (24 * hour)),
    right = clamp((Date.parse(a.end) - start) / (24 * hour));
  return { left, width: Math.max(0, right - left) };
}
export function nextAction(
  actions: Action[],
  now: number,
  ignore: (a: Action) => boolean,
) {
  return actions
    .filter((a) => Date.parse(a.end) > now && !ignore(a))
    .sort(
      (a, b) =>
        Number(active(b, now)) - Number(active(a, now)) ||
        Date.parse(a.start) - Date.parse(b.start),
    )[0];
}
