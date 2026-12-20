import React, { useEffect, useState } from "react";
import {
  View,
  Image,
  Text,
  useWindowDimensions,
  StyleSheet,
} from "react-native";
import Svg, { Path, Text as Label, Line } from "react-native-svg";
import { router } from "expo-router";
import { useApp } from "./state";
import { T, Tap, I, row, ink, blue } from "./ui";
import { Plan, post, room, keys } from "./model";
import { names, units, clock } from "./forecast";
import { difference, baselineActions, baselineSeries } from "./impactData";

const pink = "#FF5592";
const border = { borderWidth: 1.4, borderColor: "#060606", borderRadius: 16 };
const split = { ...row, justifyContent: "space-between" as const };
function Tile({ bg, children }: { bg: string; children: React.ReactNode }) {
  return (
    <View
      style={{
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: bg === "#4845C7" ? "auto" : "46%",
        marginBottom: 4,
        marginRight: 4,
      }}
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          border,
          {
            backgroundColor: "black",
            transform: [{ translateX: 4 }, { translateY: 4 }],
          },
        ]}
      />
      <View style={{ ...border, backgroundColor: bg, flexGrow: 1 }}>
        {children}
      </View>
    </View>
  );
}
function Change({
  pm,
  value,
  base,
  scale,
}: {
  pm: boolean;
  value: number;
  base: number;
  scale: number;
}) {
  const delta = difference(value, base);
  return (
    <Tile bg={pm ? "#E9DFFE" : "#FFF0D2"}>
      <View
        style={{
          paddingHorizontal: scale * 18,
          paddingVertical: scale * 13,
          gap: scale * 6,
          alignItems: "flex-start",
        }}
      >
        {pm ? (
          <I name="wind" size={scale * 36} />
        ) : (
          <Svg width={scale * 42} height={scale * 36} viewBox="0 0 44 36">
            <Path
              d="M12 31C-1 31 0 13 10 13C14 -1 33 1 34 14C45 15 45 31 34 31Z"
              fill="none"
              stroke="black"
              strokeWidth={2.7}
            />
            <Label
              x={22}
              y={24}
              textAnchor="middle"
              fontFamily="bold"
              fontSize={11}
            >
              CO₂
            </Label>
          </Svg>
        )}
        <T size={scale * 14}>{pm ? "PM2.5 Exposure" : "CO₂ (High Levels)"}</T>
        <View style={{ ...row, gap: 0 }}>
          {delta.direction !== 0 && (
            <I
              name={delta.direction < 0 ? "arrow-down" : "arrow-up"}
              size={scale * 29}
            />
          )}
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{
              fontFamily: "bold",
              fontSize: scale * 32,
              letterSpacing: -1.5,
              color: "black",
              flexShrink: 1,
            }}
          >
            {delta.value}
          </Text>
        </View>
        <View
          style={{
            backgroundColor: "#D6CCFF",
            borderRadius: 10,
            paddingHorizontal: 7,
            paddingVertical: 4,
          }}
        >
          <T size={scale * 11.6} soft>
            {delta.label}
          </T>
        </View>
      </View>
    </Tile>
  );
}
function Plot({ p, detail }: { p: Plan; detail: (k: number) => void }) {
  const { time, d, forecast, stale } = useApp(),
    [k, pick] = useState(0),
    [menu, toggle] = useState(false),
    [lines, set] = useState<number[][]>(),
    [failed, fail] = useState(false),
    [retry, again] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    set(undefined);
    fail(false);
    if (!forecast || stale) return;
    async function run() {
      if (!forecast) return;
      try {
        const output = await post(
          "simulate",
          {
            room: room(d),
            forecast,
            actions: baselineActions(p),
            horizon_hours: 24,
            timestep_minutes: 15,
            reference_time: forecast.start,
          },
          c.signal,
        );
        if (!c.signal.aborted) set(baselineSeries(output, time));
      } catch {
        if (!c.signal.aborted) fail(true);
      }
    }
    void run();
    return () => c.abort();
  }, [p, forecast, stale, time, d, retry]);
  const band = p.predicted[keys[k]],
    baseline = lines?.[k];
  const min = Math.min(...band.p10, ...(baseline ?? [])),
    max = Math.max(...band.p90, ...(baseline ?? []));
  const raw = Math.max((max - min) / 6, 0.1),
    power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((v) => v * power >= raw) ?? 10) * power;
  const low = Math.floor(min / step) * step,
    high = Math.max(low + step, Math.ceil(max / step) * step);
  const x = (i: number) => 34 + (i * 312) / 96,
    y = (v: number) => 111 - ((v - low) / (high - low)) * 98;
  const points = (a: number[]) => a.map((v, i) => x(i) + " " + y(v));
  const path = (a: number[]) => "M" + points(a).join("L");
  return (
    <View style={{ ...border, padding: 13, gap: 9 }}>
      <View style={split}>
        <T size={16}>Indoor {names[k]} (Predicted)</T>
        <Tap
          label="Select forecast metric"
          on={() => toggle(!menu)}
          style={{ ...row, ...border, minHeight: 32, paddingHorizontal: 10 }}
        >
          <T size={14}>{names[k]}</T>
          <I name={menu ? "chevron-up" : "chevron-down"} size={15} />
        </Tap>
      </View>
      {menu && (
        <View style={split}>
          {names.map((name, i) => (
            <Tap
              key={name}
              on={() => {
                pick(i);
                toggle(false);
              }}
              selected={k === i}
            >
              <T size={14} color={k === i ? blue : ink}>
                {name}
              </T>
            </Tap>
          ))}
        </View>
      )}
      <Tap
        label={"Explore " + names[k] + " forecast in " + units[k]}
        on={() => detail(k)}
      >
        <View style={{ aspectRatio: 352 / 134, width: "100%" }}>
          <Svg width="100%" height="100%" viewBox="0 0 352 134">
            <Path
              d="M34 12V111H346"
              fill="none"
              stroke="#888"
              strokeWidth={0.7}
            />
            {Array.from(
              { length: Math.round((high - low) / step) + 1 },
              (_, i) => low + i * step,
            ).map((v) => (
              <Label
                key={v}
                x={28}
                y={y(v) + 3}
                textAnchor="end"
                fontSize={9}
                fontFamily="regular"
              >
                {Number(v.toFixed(2)).toLocaleString("en-US")}
              </Label>
            ))}
            <Path
              d={
                path(band.p90) +
                "L" +
                points(band.p10).reverse().join("L") +
                "Z"
              }
              fill="#EAE2FC"
            />
            {baseline && (
              <Path
                d={path(baseline)}
                fill="none"
                stroke={pink}
                strokeWidth={1.8}
                strokeDasharray="7 4"
              />
            )}
            <Path
              d={path(band.p50)}
              fill="none"
              stroke={blue}
              strokeWidth={2.3}
              strokeLinejoin="round"
            />
            {[0, 6, 12, 18, 24].map((h) => (
              <Label
                key={h}
                x={x(h * 4)}
                y={125}
                textAnchor={h === 24 ? "end" : "middle"}
                fontFamily="regular"
                fontSize={9}
              >
                {clock(time + h * 3600000)}
              </Label>
            ))}
          </Svg>
        </View>
      </Tap>
      <View style={{ ...split, flexWrap: "wrap", gap: 5 }}>
        <View style={{ ...row, gap: 4 }}>
          <View
            style={{
              width: 22,
              height: 3,
              backgroundColor: blue,
              borderRadius: 3,
            }}
          />
          <T size={10}>Fresco plan</T>
        </View>
        {baseline && (
          <View style={{ ...row, gap: 4 }}>
            <Svg width={22} height={5}>
              <Line
                y1={2}
                y2={2}
                x2={22}
                stroke={pink}
                strokeWidth={2.5}
                strokeDasharray="5 3"
              />
            </Svg>
            <T size={10}>Do-nothing baseline</T>
          </View>
        )}
        <T soft size={10}>
          Predicted · {units[k]}
        </T>
      </View>
      {!baseline &&
        (failed ? (
          <Tap on={() => again((v) => v + 1)}>
            <T size={13} color={blue}>
              Baseline unavailable · Retry ↗
            </T>
          </Tap>
        ) : (
          <T soft size={12}>
            {stale
              ? "Baseline unavailable while stale"
              : "Calculating baseline…"}
          </T>
        ))}
    </View>
  );
}
export function ImpactOverview({
  p,
  detail,
  analytics,
}: {
  p: Plan;
  detail: (i: number) => void;
  analytics: () => void;
}) {
  const { demo, stale, user, refresh, d, age } = useApp();
  const { width, fontScale } = useWindowDimensions(),
    s = Math.min(1.28, Math.max(0.77, width / 430));
  const a = p.metrics,
    b = p.do_nothing.metrics;
  return (
    <View style={{ gap: 18 * s }}>
      <View style={{ paddingHorizontal: 5, gap: 6 }}>
        <View style={split}>
          <View style={{ ...row, gap: 3 }}>
            <Image source={require("./fresco-logo.png")} resizeMode="contain" style={{ width: 60, height: 30 }} />
            <T size={18} color={blue}>
              Fresco
            </T>
          </View>
          <View style={row}>
            {(["bell", "user"] as const).map((name, i) => (
              <Tap
                label={i ? "My profile" : "Notifications"}
                key={name}
                on={() => router.push(i ? "/Space" : "/Notifications")}
                style={{
                  ...border,
                  width: 36,
                  minHeight: 36,
                  borderRadius: 20,
                  alignItems: "center",
                }}
              >
                <I name={name} size={19} />
                {!i && user.preferences?.enabled && (
                  <View
                    style={{
                      position: "absolute",
                      top: -1,
                      right: -1,
                      width: 10,
                      height: 10,
                      borderRadius: 6,
                      backgroundColor: pink,
                    }}
                  />
                )}
              </Tap>
            ))}
          </View>
        </View>
        <T size={30}>Your Impact</T>
        <T size={13.5} soft color="#424242">
          See the predicted difference your plan makes.
        </T>
        {(demo || stale) && (
          <T size={13} color={blue}>
            {demo ? "Demo · synthetic weather " : ""}
            {stale ? "Stale plan · refresh required" : ""}
          </T>
        )}
      </View>
      <View style={{ marginTop: 4 }}>
        <Tile bg="#4845C7">
          <View
            style={{
              minHeight: s * 130,
              justifyContent: "center",
              paddingVertical: 14,
              paddingLeft: 18 * s,
            }}
          >
            <View style={{ width: "48%" }}>
              <Text
                style={{
                  fontFamily: "bold",
                  fontSize: s * 27,
                  letterSpacing: -1.35,
                  lineHeight: 30 * s,
                  color: "white",
                }}
                adjustsFontSizeToFit
                numberOfLines={fontScale > 1.25 ? 4 : 2}
              >
                Small actions.{"\n"}Big impact.
              </Text>
            </View>
            <Image
              accessible
              accessibilityLabel="Aero celebrating"
              source={require("./impact-aero.png")}
              resizeMode="contain"
              style={{
                position: "absolute",
                width: "52%",
                height: "109%",
                right: 3,
                bottom: 0,
              }}
            />
          </View>
        </Tile>
      </View>
      <View
        style={{
          flexDirection: fontScale > 1.38 ? "column" : "row",
          gap: 10 * s,
        }}
      >
        <Change
          pm
          value={a.mean_pm25_occupied}
          base={b.mean_pm25_occupied}
          scale={s}
        />
        <Change
          pm={false}
          value={a.hours_co2_above_1000}
          base={b.hours_co2_above_1000}
          scale={s}
        />
      </View>
      <Plot p={p} detail={detail} />
      <View style={split}>
        <Tap on={() => detail(0)}>
          <T size={14} color={blue}>
            Detailed forecast ↗
          </T>
        </Tap>
        <Tap on={analytics}>
          <T size={14} color={blue}>
            Energy & comfort ↗
          </T>
        </Tap>
      </View>
      <T soft size={13}>
        Compared with doing nothing over 24 hours. PM2.5 uses the occupied mean.
        High CO₂ counts hours above 1,000 ppm. Shading shows the plan’s P10–P90
        range.
      </T>
      <Tap on={refresh} style={split}>
        <T size={13}>
          {d.name} · {user.mode} · {Math.floor(age / 60000)} min ago
        </T>
        <I name="refresh-cw" size={17} />
      </Tap>
    </View>
  );
}
