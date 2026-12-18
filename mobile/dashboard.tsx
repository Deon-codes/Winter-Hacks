import React from "react";
import { View, useWindowDimensions } from "react-native";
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
export function Home({ p }: { p: Plan }) {
  const { user, d, time, now } = useApp(),
    sample = Math.max(0, Math.floor((now - time) / interval)),
    h = new Date().getHours(),
    { width, fontScale } = useWindowDimensions();
  return (
    <>
      <View style={row}>
        <View style={{ flex: 1 }}>
          <T soft>
            Good {h < 12 ? "morning" : h < 18 ? "afternoon" : "evening"},
          </T>
          <T size={34}>{user.name}!</T>
        </View>
        <Tap
          label="Notifications"
          style={{ ...edge, paddingHorizontal: 12, backgroundColor: lilac }}
          on={() => router.push("/Notifications")}
        >
          <I name="bell" />
        </Tap>
      </View>
      <Card bg={lilac}>
        <View style={row}>
          <View style={{ flex: 1, gap: 14 }}>
            <Tap
              on={() => router.push("/Rooms")}
              style={{
                ...row,
                ...edge,
                paddingHorizontal: 10,
                backgroundColor: paper,
                alignSelf: "flex-start",
              }}
            >
              <T size={14}>{d.name}</T>
              <I name="chevron-down" size={16} />
            </Tap>
            <T size={27}>{p.actions.length ? "Plan ready." : "All quiet."}</T>
            <T size={14}>
              {user.mode} / {clock(time)}
            </T>
          </View>
          <View style={{ width: "51%", height: 166 }}>
            <Aero />
          </View>
        </View>
      </Card>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <T size={21}>Room air</T>
        <T size={13} color={blue}>
          PREDICTED
        </T>
      </View>
      <View
        style={{
          ...row,
          alignItems: "stretch",
          flexDirection: width / fontScale < 355 ? "column" : "row",
        }}
      >
        {keys.map((k, i) => (
          <Tap
            key={k}
            style={{
              flexGrow: 1,
              flexBasis: width / fontScale < 355 ? "auto" : 0,
            }}
            on={() => router.push("/Predict?metric=" + i)}
          >
            <View
              style={{
                ...edge,
                flex: 1,
                padding: 11,
                gap: 5,
                backgroundColor: [blue, paper, lilac][i],
              }}
            >
              <T size={15} color={i ? ink : paper}>
                {names[i]} ↗
              </T>
              <T size={25} color={i ? ink : paper}>
                {p.predicted[k].p50[sample]?.toFixed(i ? 1 : 0) ?? "—"}
              </T>
              <T size={13} color={i ? ink : paper}>
                {units[i]}
              </T>
            </View>
          </Tap>
        ))}
      </View>
      <T size={21}>Up next</T>
      <Timeline first actions={p.actions} />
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
          {reduction === null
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
