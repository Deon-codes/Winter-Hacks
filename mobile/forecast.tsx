import React, { useState } from "react";
import { View } from "react-native";
import Svg, { Path, Line, Circle } from "react-native-svg";
import { router } from "expo-router";
import { keys, Plan } from "./model";
import { useApp } from "./state";
import { Card, B, T, Pick, row, lilac, blue, ink, paper } from "./ui";
export const names = ["CO₂", "PM2.5", "Temp"],
  units = ["ppm", "µg/m³", "°C"];
export const clock = (t: number | string) =>
  new Date(t).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
export function Forecast({ p, initial }: { p: Plan; initial: number }) {
  const { forecast, time, demo } = useApp(),
    [metric, set] = useState(names[initial] || names[0]),
    [h, hour] = useState(0),
    [width, measure] = useState(300);
  const k = names.indexOf(metric),
    b = p.predicted[keys[k]],
    n = b.p50.length,
    idx = Math.min(n - 1, Math.round((h * (n === 97 ? 96 : n)) / 24)),
    weather = forecast!;
  const low = Math.min(...b.p10),
    span = Math.max(1, Math.max(...b.p90) - low);
  const x = (i: number) => 10 + (280 * i) / Math.max(1, n - 1),
    y = (v: number) => 144 - (128 * (v - low)) / span;
  const points = (a: number[]) => a.map((v, i) => x(i) + " " + y(v));
  const select = (v: number) => hour(Math.max(0, Math.min(23, v)));
  const value = (a: number[]) => a[idx].toFixed(k ? 1 : 0);
  return (
    <>
      <T size={37}>24-hour forecast</T>
      <Pick list={names} value={metric} on={set} />
      <Card>
        <View style={{ ...row, justifyContent: "space-between" }}>
          <T size={30}>
            {value(b.p50)} {units[k]}
          </T>
          <T color={blue}>{clock(time + h * 3600000)}</T>
        </View>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={metric + " forecast hour"}
          accessibilityValue={{
            min: 0,
            max: 23,
            now: h,
            text:
              clock(time + h * 3600000) + " " + value(b.p50) + " " + units[k],
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) =>
            select(h + (e.nativeEvent.actionName === "increment" ? 1 : -1))
          }
          onLayout={(e) => measure(e.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => {
            const pos = e.nativeEvent.locationX;
            select(Math.round((((pos / width) * 300 - 10) * 24) / 280));
          }}
        >
          <View pointerEvents="none">
            <Svg
              width="100%"
              height={172}
              viewBox="0 0 300 160"
              preserveAspectRatio="none"
            >
              {[16, 80, 144].map((v) => (
                <Line
                  key={v}
                  x1="0"
                  x2="300"
                  y1={v}
                  y2={v}
                  stroke={ink}
                  strokeDasharray="2 5"
                />
              ))}
              <Path
                fill={lilac}
                d={
                  "M" +
                  points(b.p90).concat(points(b.p10).reverse()).join(" L") +
                  "Z"
                }
              />
              <Path
                stroke={blue}
                strokeWidth={3}
                fill="none"
                d={"M" + points(b.p50).join(" L")}
              />
              <Line x1={x(idx)} x2={x(idx)} y1={4} y2={154} stroke={ink} />
              <Circle
                cx={x(idx)}
                cy={y(b.p50[idx])}
                r={6}
                stroke={ink}
                strokeWidth={2}
                fill={paper}
              />
            </Svg>
          </View>
        </View>
        <View style={{ ...row, justifyContent: "space-between" }}>
          {[0, 6, 12, 18, 23].map((j) => (
            <T key={j} size={13}>
              +{j}h
            </T>
          ))}
        </View>
        <T color={blue}>P50 median · {value(b.p50)}</T>
        <T>
          P10–P90 band · {value(b.p10)} – {value(b.p90)}
        </T>
        <T soft size={14}>
          Tap the chart to inspect an hour.
        </T>
      </Card>
      <Card bg={lilac}>
        <T>Outdoors · {demo ? "Synthetic" : weather.metadata.source}</T>
        <T size={19}>
          {weather.outdoor_temp_c[h]} °C / PM2.5 {weather.outdoor_pm25_ugm3[h]}{" "}
          µg/m³
        </T>
      </Card>
      <B
        title={"Confidence · " + p.confidence.level}
        on={() => router.push("/Reliability")}
      />
    </>
  );
}
