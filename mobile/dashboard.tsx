import React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import {
  T,
  B,
  Card,
  Aero,
  I,
  Tap,
  row,
  edge,
  lilac,
  blue,
  paper,
  ink,
  Pick,
  Icon,
} from "./ui";
import { Plan, Action, keys, modes, Metrics } from "./model";
import { interval } from "./model";
import { clock, names, units } from "./forecast";
import { useApp } from "./state";
const icons: Record<Action["type"], Icon> = {
  window: "wind",
  heater: "sun",
  purifier: "filter",
};
export const title = (a: Action) =>
  a.type === "window"
    ? "Open window " + (a.level === "wide" ? "wide" : "slightly")
    : a.type === "heater"
      ? "Set heat to " + a.level + " °C"
      : "Purifier " + a.level;
export function ModeSelect() {
  const { user, update } = useApp();
  return (
    <Pick list={modes} value={user.mode} on={(mode) => update({ mode })} />
  );
}
export function Timeline({
  actions,
  first = false,
}: {
  actions: Action[];
  first?: boolean;
}) {
  if (!actions.length)
    return (
      <Card>
        <T>No upcoming actions.</T>
      </Card>
    );
  return (
    <>
      {actions.slice(0, first ? 1 : undefined).map((a, i) => (
        <Tap
          key={i}
          on={() =>
            router.push(
              "/Action?start=" +
                encodeURIComponent(a.start) +
                "&kind=" +
                a.type,
            )
          }
        >
          <Card bg={first ? blue : paper}>
            <View style={row}>
              <View
                style={{
                  ...edge,
                  padding: 10,
                  borderRadius: 16,
                  backgroundColor: lilac,
                }}
              >
                <I name={icons[a.type]} />
              </View>
              <View style={{ flex: 1 }}>
                <T size={13} color={first ? paper : blue}>
                  {clock(a.start)} – {clock(a.end)}
                </T>
                <T color={first ? paper : ink} size={17}>
                  {title(a)}
                </T>
              </View>
              <I name="arrow-up-right" color={first ? paper : ink} />
            </View>
          </Card>
        </Tap>
      ))}
    </>
  );
}
export const fmt = (v: number) => Number(v.toFixed(2)).toString();
export function Summary({ m }: { m: Metrics }) {
  return (
    <>
      <T size={22}>
        {fmt(m.energy_kwh)} kWh / {fmt(m.cost)} local
      </T>
      <T soft>
        PM2.5 {fmt(m.mean_pm25_occupied)} µg/m³ · Min {fmt(m.min_temp_c)} °C
      </T>
      <T soft>CO₂ over 1,000 ppm · {fmt(m.hours_co2_above_1000)} h</T>
    </>
  );
}
export function Insights({ p }: { p: Plan }) {
  const { d, user } = useApp(),
    a = p.metrics,
    b = p.do_nothing.metrics,
    reduction = b.mean_pm25_occupied
      ? (1 - a.mean_pm25_occupied / b.mean_pm25_occupied) * 100
      : null;
  const rows: [string, keyof Metrics, string][] = [
    ["Energy", "energy_kwh", "kWh"],
    ["Cost", "cost", "local"],
    ["Occupied PM2.5", "mean_pm25_occupied", "µg/m³"],
    ["CO₂ over 1,000 ppm", "hours_co2_above_1000", "h"],
    ["Minimum temperature", "min_temp_c", "°C"],
  ];
  return (
    <>
      <T size={36}>Your impact</T>
      <Card bg={lilac}>
        <T>Occupied PM2.5 exposure</T>
        <T size={34}>
          {reduction === 0
            ? "Unchanged"
            : reduction === null
              ? "No baseline"
              : fmt(Math.abs(reduction)) +
                "% " +
                (reduction < 0 ? "higher" : "lower")}
        </T>
        <T soft>Compared with windows closed and purifier off.</T>
      </Card>
      <T color={blue}>
        {user.mode} / <T>Do nothing</T>
      </T>
      {rows.map(([label, k, u]) => (
        <View key={k} style={{ gap: 6 }}>
          <T>
            {label} · {u}
          </T>
          {[a, b].map((m, i) => (
            <View style={row} key={i}>
              <View style={{ flex: 1 }}>
                <View
                  style={{
                    borderRadius: 8,
                    height: 10,
                    backgroundColor: i ? ink : blue,
                    width: ((Math.abs(m[k]) /
                      Math.max(0.001, Math.abs(a[k]), Math.abs(b[k]))) *
                      100 +
                      "%") as `${number}%`,
                  }}
                />
              </View>
              <T size={14}>{fmt(m[k])}</T>
            </View>
          ))}
        </View>
      ))}
      <Card>
        <T>
          {a.min_temp_c >= +d.floor
            ? "Within comfort floor"
            : "Below comfort floor"}
        </T>
        <T soft>Minimum target · {d.floor} °C</T>
      </Card>
      <B title="Compare plans" on={() => router.push("/Compare")} />
    </>
  );
}
