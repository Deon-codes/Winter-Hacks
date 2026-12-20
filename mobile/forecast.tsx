import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import Svg, { Path, G } from "react-native-svg";
import { router } from "expo-router";
import { keys, Plan, interval } from "./model";
import { useApp } from "./state";
import { Card, I, T, Tap, row, edge, lilac, blue, ink, paper } from "./ui";
import { Chart, localTime } from "./forecastChart";
import { Float, Lift, Pilot, Rise, Segments, useQuiet } from "./forecastMotion";

export const names = ["CO₂", "PM2.5", "Temp"],
  units = ["ppm", "µg/m³", "°C"];
export const clock = (t: number | string) =>
  new Date(t).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
const split = { ...row, justifyContent: "space-between" as const };

function Outside({ hour, quiet }: { hour: number; quiet: boolean }) {
  const { forecast: w, time, demo } = useApp();
  const temp = w?.outdoor_temp_c[hour],
    pm = w?.outdoor_pm25_ugm3[hour],
    next = w?.outdoor_temp_c[hour + 1];
  return (
    <Card bg={lilac}>
      <View style={split}>
        <T size={21}>Outside your window.</T>
        <T size={13}>{localTime(time + hour * 3600000)}</T>
      </View>
      {w && temp != null && pm != null ? (
        <View style={row}>
          <View style={{ flex: 1, gap: 3 }}>
            <T size={27}>{temp.toFixed(1)} °C</T>
            <T size={15}>PM2.5 · {pm.toFixed(1)} µg/m³</T>
            {next != null && (
              <T size={13} soft>
                {next.toFixed(1) === temp.toFixed(1)
                  ? "Steady"
                  : next > temp
                    ? "Warming up"
                    : "Cooling down"}{" "}
                over the next hour
              </T>
            )}
          </View>
          <Float quiet={quiet} side>
            <Svg width={85} height={66} viewBox="0 0 96 72">
              <G
                stroke={ink}
                strokeWidth={2.6}
                strokeLinecap="round"
                fill="none"
              >
                <Path
                  fill={paper}
                  d="M23 42C4 42 8 17 25 21C31 -3 64 -1 67 21C88 16 93 42 76 42Z"
                />
                <Path d="M15 50H62Q77 50 71 59Q67 64 63 58M28 58H48Q59 58 54 65Q50 70 46 65M77 8v8M73 12h8M8 10h9" />
              </G>
            </Svg>
          </Float>
        </View>
      ) : (
        <T>Outdoor forecast unavailable</T>
      )}
      <T size={12}>
        {demo
          ? "DEMO · Synthetic weather"
          : (w?.metadata.source ?? "Source unavailable")}{" "}
        · Hourly
      </T>
    </Card>
  );
}
function Reliability({ p, quiet }: { p: Plan; quiet: boolean }) {
  const [open, toggle] = useState(false);
  const { level, reasons } = p.confidence;
  return (
    <View style={{ gap: 6 }}>
      <Lift
        label={
          "How sure is Aero? " +
          level +
          ". " +
          (reasons[0] ?? "") +
          (open ? " Collapse" : " Expand")
        }
        quiet={quiet}
        open={open}
        on={() => toggle(!open)}
      >
        <View style={row}>
          <View style={{ ...edge, backgroundColor: lilac, padding: 9 }}>
            <I name="compass" />
          </View>
          <View style={{ flex: 1 }}>
            <T size={19}>How sure is Aero?</T>
            <T color={blue}>{level.toUpperCase()} CONFIDENCE</T>
          </View>
          <I name={open ? "minus" : "plus"} />
        </View>
        <T soft size={14}>
          {reasons[0] ?? "No reasons provided."}
        </T>
      </Lift>
      {open && (
        <Rise change="details" quiet={quiet}>
          <View style={{ padding: 10, gap: 9 }}>
            {reasons.slice(1).map((s, i) => (
              <T key={i} soft size={14}>
                {s}
              </T>
            ))}
            <T>Reading the shaded band</T>
            <T soft size={15}>
              P50 is the middle prediction. At each time, about 10% of model
              outcomes fall below P10 and 10% above P90. The wider the band, the
              less certain the forecast.
            </T>
            <Tap on={() => router.push("/Reliability")}>
              <T color={blue}>Prediction reliability ↗</T>
            </Tap>
          </View>
        </Rise>
      )}
    </View>
  );
}
export function Forecast({ p, initial }: { p: Plan; initial: number }) {
  const { time, d, stale, user } = useApp(),
    quiet = useQuiet();
  const [metric, set] = useState(names[initial] ? initial : 0),
    [index, select] = useState(0),
    [compare, toggle] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const key = keys[metric],
    unit = units[metric],
    band = p.predicted[key],
    baseline = p.do_nothing.metrics;
  const reference = [1000, baseline.mean_pm25_occupied, +d.floor][metric];
  const over = (v: number) => (metric === 2 ? v < reference : v > reference);
  const selected = band.p50[index],
    alert = over(selected);
  const later = band.p50.findIndex((v, i) => i > index && over(v));
  const at = time + index * interval;
  const tag =
    new Date(at).toDateString() === new Date().toDateString()
      ? "Today"
      : at < Date.now()
        ? "Yesterday"
        : "Tomorrow";
  const msg = alert
    ? [
        "A little stuffy here!",
        "Above the baseline here.",
        "A dip below your comfort floor.",
      ][metric]
    : later >= 0
      ? ["A little stuffy by ", "Above baseline by ", "A cool dip by "][
          metric
        ] +
        localTime(time + later * interval) +
        "."
      : [
          "CO₂ stays in check.",
          "At or below baseline.",
          "Above the chill line.",
        ][metric];
  const fmt = (v: number) => v.toFixed(metric === 0 ? 0 : 1);
  const field = (
    ["hours_co2_above_1000", "mean_pm25_occupied", "min_temp_c"] as const
  )[metric];
  const comparison = (v: number) =>
    Number(v.toFixed(2)) + " " + (metric === 0 ? "h" : unit);
  const events = p.actions.filter(
    (a) => Date.parse(a.start) >= at && Date.parse(a.start) < at + interval,
  );
  return (
    <>
      <View style={{ gap: 2 }}>
        <T size={width < 370 ? 30 : 35}>A little look ahead.</T>
        <T soft size={17}>
          Tomorrow's air, today.
        </T>
      </View>
      <View style={{ ...row, marginVertical: -6 }}>
        <Pilot quiet={quiet} mood={alert ? 2 : 0} />
        <View
          style={{
            ...edge,
            borderBottomLeftRadius: 5,
            flexShrink: 1,
            backgroundColor: lilac,
            paddingHorizontal: 14,
            paddingVertical: 9,
          }}
        >
          <T size={15}>{stale ? "This forecast needs a refresh." : msg}</T>
        </View>
      </View>
      <Segments
        names={[
          "CO₂",
          "PM2.5",
          width / fontScale < 380 ? "Temp" : "Temperature",
        ]}
        active={metric}
        on={set}
        quiet={quiet}
      />
      <Card>
        <View style={{ ...split, flexWrap: "wrap" }}>
          <Rise quiet={quiet} small change={key + index}>
            <T size={width / fontScale < 350 ? 24 : 29}>
              {fmt(selected)} {unit}
            </T>
          </Rise>
          <View>
            <T size={14} color={blue}>
              {tag} · {localTime(at)}
            </T>
            <T size={12} soft>
              P50 median
            </T>
          </View>
        </View>
        <View style={{ ...row, gap: 6 }}>
          <View
            style={{
              width: 14,
              height: 12,
              borderRadius: 3,
              backgroundColor: lilac,
            }}
          />
          <T size={14}>
            P10–P90 · {fmt(band.p10[index])} – {fmt(band.p90[index])} {unit}
          </T>
        </View>
        <Chart
          p={p}
          k={key}
          start={time}
          index={index}
          select={select}
          reference={reference}
          unit={unit}
          quiet={quiet}
        />
        <View style={{ ...row, gap: 6 }}>
          <I name="sliders" size={14} />
          <T size={13}>
            {
              ["CO₂ reference", "No-action occupied mean", "Comfort floor"][
                metric
              ]
            }{" "}
            · {Number(reference.toFixed(2))} {unit}
          </T>
        </View>
        <T size={12} soft>
          Drag to explore · Stripes mark{" "}
          {metric === 2 ? "dips below" : "values above"} the reference.
        </T>
        {events.map((a, i) => (
          <T key={i} size={13} color={blue}>
            {clock(a.start)} ·{" "}
            {{ window: "Window", purifier: "Purifier", heater: "Heat" }[a.type]}{" "}
            {a.level}
            {a.type === "heater" ? " °C" : ""}
          </T>
        ))}
        <View style={{ borderTopWidth: 1, borderColor: ink }}>
          <Tap selected={compare} on={() => toggle(!compare)} style={split}>
            <T size={15}>Compare with doing nothing</T>
            <I name={compare ? "minus" : "plus"} size={17} />
          </Tap>
          {compare && (
            <View style={{ gap: 6 }}>
              <T soft size={13}>
                24h ·{" "}
                {
                  [
                    "Time above 1,000 ppm",
                    "Occupied mean PM2.5",
                    "Minimum temperature",
                  ][metric]
                }
              </T>
              <View style={split}>
                <T color={blue}>{user.mode}</T>
                <T color={blue}>{comparison(p.metrics[field])}</T>
              </View>
              <View style={split}>
                <T>Do nothing</T>
                <T>{comparison(baseline[field])}</T>
              </View>
            </View>
          )}
        </View>
      </Card>
      <Outside quiet={quiet} hour={Math.floor(index / 4)} />
      <Reliability quiet={quiet} p={p} />
    </>
  );
}
