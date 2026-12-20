type Band = { p10: number[]; p50: number[]; p90: number[] };
export const axis = 45,
  top = 42,
  bottom = 198;
export const clamp = (x: number, l: number, h: number) =>
  Math.max(l, Math.min(h, x));
export function sampleAt(x: number, width: number, count: number) {
  return clamp(
    Math.round(((x - axis) / Math.max(1, width - axis - 12)) * (count - 1)),
    0,
    count - 1,
  );
}
// Each vertex is a backend sample. Straight segments preserve peaks and crossings.
export function plot(
  b: Band,
  width: number,
  reference: number,
  below: boolean,
) {
  const n = b.p50.length,
    min = Math.min(...b.p10),
    max = Math.max(...b.p90);
  const pad = Math.max((max - min) * 0.09, 0.25);
  const lo = min - pad,
    hi = max + pad;
  const x = (i: number) => axis + (i / (n - 1)) * (width - axis - 12);
  const y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  const points = (a: number[]) => a.map((v, i) => x(i) + " " + y(v));
  const line = "M" + points(b.p50).join("L");
  const band =
    "M" + points(b.p90).concat(points(b.p10).reverse()).join("L") + "Z";
  const area =
    line + "L" + x(n - 1) + " " + bottom + "L" + axis + " " + bottom + "Z";
  const refY = clamp(y(reference), top, bottom);
  const ticks = [hi, (lo + hi) / 2, lo];
  const highlight =
    line + "L" + x(n - 1) + " " + refY + "L" + axis + " " + refY + "Z";
  return {
    line,
    band,
    area,
    refY,
    ticks,
    x,
    y,
    highlight,
    refVisible: reference >= lo && reference <= hi,
    shadeY: below ? refY : top,
    shadeHeight: below ? bottom - refY : refY - top,
  };
}
export function eventLanes(
  actions: { start: string; type: string }[],
  start: number,
  end: number,
  width: number,
) {
  const lanes: number[] = [];
  return actions
    .map((a) => ({ ...a, at: Date.parse(a.start) }))
    .filter((a) => a.at >= start && a.at <= end)
    .sort((a, b) => a.at - b.at)
    .map((a) => {
      const left =
        axis + ((a.at - start) / (end - start)) * (width - axis - 12);
      let lane = lanes.findIndex((last) => left - last >= 21);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = left;
      return { ...a, left, lane };
    });
}
