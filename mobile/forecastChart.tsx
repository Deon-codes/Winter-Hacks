import React, { memo, useMemo, useRef, useState } from "react";
import { View, Text } from "react-native";
import Svg, {
  Path,
  Line,
  G,
  Defs,
  ClipPath,
  Rect,
  Circle,
  Text as Label,
} from "react-native-svg";
import {
  axis,
  top,
  bottom,
  clamp,
  plot,
  sampleAt,
  eventLanes,
} from "./forecastPlot";
import { Rise, tick } from "./forecastMotion";
import { blue, lilac, paper, ink, I, Icon } from "./ui";
import { interval, Plan } from "./model";

export const localTime = (t: number | string) => {
  const date = new Date(t);
  return [date.getHours(), date.getMinutes()]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
};
const symbols: Record<string, Icon> = {
  window: "wind",
  purifier: "filter",
  heater: "sun",
};
type Geometry = ReturnType<typeof plot>;
const Trace = memo(function Trace({
  g,
  w,
  start,
  end,
  comparison,
}: {
  g: Geometry;
  w: number;
  start: number;
  end: number;
  comparison?: number[];
}) {
  const compareLine = comparison?.map((v, i) => (i ? "L" : "M") + g.x(i) + " " + g.y(v)).join("") ?? "";
  const hatch = Array.from(
    { length: Math.ceil((w + bottom) / 6) },
    (_, i) =>
      "M" + (i * 6 - bottom) + " " + bottom + "l" + bottom + " -" + bottom,
  ).join("");
  return (
    <Svg width={w} height={226}>
      <Defs>
        <ClipPath id="hatched">
          <Path d={g.highlight} />
        </ClipPath>
        <ClipPath id="side">
          <Rect x={axis} width={w - axis} y={g.shadeY} height={g.shadeHeight} />
        </ClipPath>
      </Defs>
      {g.ticks.map((v) => (
        <React.Fragment key={v}>
          <Line
            x1={axis}
            x2={w - 12}
            y1={g.y(v)}
            y2={g.y(v)}
            stroke={ink}
            strokeOpacity={0.23}
            strokeDasharray="3 4"
          />
          <Label
            x={axis - 6}
            textAnchor="end"
            y={g.y(v) + 4}
            fill={ink}
            fontFamily="bold"
            fontSize={11}
          >
            {String(
              Number(
                v.toFixed(
                  g.ticks[0] - g.ticks[2] > 10 && Math.abs(v) >= 100 ? 0 : 1,
                ),
              ),
            )}
          </Label>
        </React.Fragment>
      ))}
      <Path d={g.area} fill={blue} fillOpacity={0.07} />
      <Path
        d={g.band}
        fill={lilac}
        fillOpacity={0.84}
        stroke={blue}
        strokeOpacity={0.35}
        strokeWidth={0.8}
      />
      {g.shadeHeight > 0 && (
        <G clipPath="url(#side)">
          <Path
            d={hatch}
            clipPath="url(#hatched)"
            stroke={ink}
            strokeWidth={1.2}
            opacity={0.45}
          />
        </G>
      )}
      {g.refVisible && (
        <Line
          x1={axis}
          x2={w - 12}
          y1={g.refY}
          y2={g.refY}
          stroke={ink}
          strokeDasharray="5 4"
          strokeWidth={1.3}
        />
      )}
      <Path
        d={g.line}
        stroke={blue}
        strokeWidth={3.2}
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {!!compareLine && (
        <Path d={compareLine} stroke={ink} strokeWidth={2} strokeDasharray="5 4" fill="none" />
      )}
      {(w < 290 ? [0, 8, 16, 24] : [0, 6, 12, 18, 24]).map((h) => (
        <Label
          key={h}
          x={g.x(h * 4)}
          y={219}
          textAnchor={h === 24 ? "end" : "middle"}
          fontFamily="regular"
          fontSize={11}
          fill={ink}
        >
          {localTime(start + ((end - start) * h) / 24)}
        </Label>
      ))}
    </Svg>
  );
});
export function Chart({
  p,
  k,
  start,
  reference,
  index,
  select,
  quiet,
  unit,
  comparison,
}: {
  p: Plan;
  k: keyof Plan["predicted"];
  start: number;
  reference: number;
  index: number;
  select: (v: number) => void;
  quiet: boolean;
  unit: string;
  comparison?: number[];
}) {
  const [w, width] = useState(0),
    last = useRef(0),
    current = useRef(index);
  current.current = index;
  const b = p.predicted[k],
    n = b.p50.length,
    end = start + (n - 1) * interval;
  const g = useMemo(
    () => plot(b, Math.max(w, 100), reference, k === "temp_c"),
    [b, w, reference, k],
  );
  const markers = useMemo(
    () => eventLanes(p.actions, start, end, w),
    [p.actions, start, end, w],
  );
  const lanes = Math.max(0, ...markers.map((m) => m.lane + 1));
  function move(i: number) {
    const j = clamp(i, 0, n - 1);
    if (j === current.current) return;
    if (
      !quiet &&
      Date.now() - last.current > 95 &&
      Math.floor(j / 4) !== Math.floor(current.current / 4)
    ) {
      tick();
      last.current = Date.now();
    }
    current.current = j;
    select(j);
  }
  const x = g.x(index),
    y = g.y(b.p50[index]),
    time = localTime(start + index * interval);
  const value = b.p50[index].toFixed(k === "co2_ppm" ? 0 : 1);
  return (
    <View
      onLayout={(e) => width(e.nativeEvent.layout.width)}
      style={{ minHeight: 226 }}
    >
      {w > 0 && (
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={
            k === "co2_ppm" ? "CO₂" : k === "temp_c" ? "Temperature" : "PM2.5"
          }
          accessibilityHint="Adjust by fifteen minutes"
          accessibilityValue={{
            min: 0,
            max: n - 1,
            now: index,
            text: time + " " + value + " " + unit,
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) =>
            move(index + (e.nativeEvent.actionName === "increment" ? 1 : -1))
          }
          onStartShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) =>
            move(sampleAt(e.nativeEvent.locationX, w, n))
          }
          onResponderRelease={(e) =>
            move(sampleAt(e.nativeEvent.locationX, w, n))
          }
          onResponderMove={(e) => move(sampleAt(e.nativeEvent.locationX, w, n))}
        >
          <View pointerEvents="none">
            <Rise change={k} quiet={quiet}>
              <Trace g={g} w={w} start={start} end={end} comparison={comparison} />
            </Rise>
            <Svg style={{ position: "absolute" }} width={w} height={226}>
              <Line
                x1={x}
                x2={x}
                y1={31}
                y2={bottom}
                stroke={ink}
                strokeWidth={1.35}
              />
              <Line
                x1={axis}
                x2={w - 12}
                y1={y}
                y2={y}
                stroke={blue}
                strokeOpacity={0.52}
                strokeDasharray="2 4"
              />
              <Circle
                cx={x}
                cy={y}
                r={6}
                fill={paper}
                stroke={ink}
                strokeWidth={2.5}
              />
            </Svg>
            <View
              style={{
                position: "absolute",
                left: clamp(x - 56, 0, w - 112),
                width: 112,
                top: 0,
              }}
            >
              <Rise quiet={quiet} small change={time + k}>
                <View
                  style={{
                    backgroundColor: ink,
                    borderRadius: 16,
                    paddingVertical: 6,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    maxFontSizeMultiplier={1.1}
                    style={{
                      textAlign: "center",
                      fontFamily: "bold",
                      fontSize: 13,
                      color: paper,
                    }}
                  >
                    {time} · {value}
                  </Text>
                </View>
              </Rise>
            </View>
            {lanes > 0 && (
              <View style={{ height: lanes * 22, marginTop: 4 }}>
                {markers.map((m, i) => (
                  <View
                    key={i}
                    style={{
                      position: "absolute",
                      left: m.left - 10,
                      top: 22 * m.lane,
                      width: 20,
                      height: 20,
                      borderRadius: 10,
                      backgroundColor: lilac,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <I name={symbols[m.type]} size={13} />
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
}
