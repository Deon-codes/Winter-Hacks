import { scenarioActions } from "./schedule";
import React, { useEffect, useRef, useState } from "react";
import { View, GestureResponderEvent, ActivityIndicator, Platform } from "react-native";
import { GLView } from "expo-gl";
import { useIsFocused } from "expo-router";
import { Part } from "./bedroom";
import { renderer, Scene } from "./roomRenderer";
import { useApp } from "./state";
import { interval, Action, post, room, Metrics, Simulation, keys } from "./model";
import { useQuiet } from "./forecastMotion";
import { clock, names, units } from "./forecast";
import {
  Card,
  Tap,
  T,
  I,
  Pick,
  row,
  edge,
  lilac,
  blue,
  paper,
  ink,
  B,
} from "./ui";
import { router } from "expo-router";
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
const camera = { angle: 0.73, tilt: 0.52, zoom: 1 };
function Stage({
  settings,
  choose,
  heater,
  purifier,
}: {
  settings: Omit<Scene, keyof typeof camera>;
  choose: (part: Part) => void;
  heater: boolean;
  purifier: boolean;
}) {
  const scene = useRef({ ...camera, ...settings }).current,
    engine = useRef<ReturnType<typeof renderer> | null>(null);
  Object.assign(scene, settings);
  // Expo GL can throw before onContextCreate on the Android 13 x86 emulator.
  const [failed, fail] = useState(
    Platform.OS === "android" && Platform.Version === 33 &&
      Platform.constants.Fingerprint.includes("sdk_gphone64_x86_64"),
  ),
    [ready, set] = useState(false);
  useEffect(
    () => () => {
      engine.current?.stop();
      engine.current = null;
    },
    [],
  );
  const gesture = useRef({
    x: 0,
    y: 0,
    d: 0,
    moved: false,
    w: 1,
    h: 1,
  }).current;
  function drag(e: GestureResponderEvent, first = false) {
    const [a, b] = e.nativeEvent.touches;
    if (!a) return;
    const d = b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
    if (first) gesture.moved = false;
    else if (b) {
      if (gesture.d)
        scene.zoom = clamp((scene.zoom * d) / gesture.d, 0.74, 2.4);
      gesture.moved = true;
    } else if (!gesture.d) {
      const dx = a.pageX - gesture.x,
        dy = a.pageY - gesture.y;
      if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
      scene.angle = clamp(scene.angle - dx * 0.009, 0.02, 1.55);
      scene.tilt = clamp(scene.tilt + dy * 0.008, 0.15, 1.16);
      gesture.moved = true;
    }
    Object.assign(gesture, { x: a.pageX, y: a.pageY, d });
  }
  return (
    <View
      style={{
        ...edge,
        backgroundColor: lilac,
        overflow: "hidden",
        aspectRatio: 1.13,
      }}
    >
      <View
        style={{ flex: 1 }}
        onLayout={(e) => {
          gesture.w = e.nativeEvent.layout.width;
          gesture.h = e.nativeEvent.layout.height;
        }}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => drag(e, true)}
        onResponderMove={(e) => drag(e)}
        onResponderRelease={(e) => {
          if (!gesture.moved) {
            const k = engine.current?.pick(
              e.nativeEvent.locationX / gesture.w,
              e.nativeEvent.locationY / gesture.h,
            );
            if (k) choose(k);
          }
        }}
      >
        {!failed && (
          <GLView
            pointerEvents="none"
            style={{ flex: 1 }}
            msaaSamples={2}
            onContextCreate={(gl) => {
              try {
                engine.current?.stop();
                engine.current = renderer(gl, scene, heater, purifier);
                set(true);
              } catch {
                fail(true);
              }
            }}
          />
        )}
        {failed ? (
          <T center>3D unavailable on this device</T>
        ) : (
          !ready && (
            <ActivityIndicator
              style={{ position: "absolute", top: "45%", left: "46%" }}
            />
          )
        )}
      </View>
      <Tap
        label="Reset camera"
        on={() => Object.assign(scene, camera)}
        style={{
          ...edge,
          position: "absolute",
          top: 8,
          right: 8,
          paddingHorizontal: 11,
          backgroundColor: paper,
        }}
      >
        <I name="maximize" size={17} />
      </Tap>
    </View>
  );
}
export function Twin() {
  const { d, plan: p, forecast, time, stale, now } = useApp(),
    quiet = useQuiet(),
    focused = useIsFocused();
  const [mode, modeTo] = useState("Room"),
    [index, seek] = useState(0),
    [part, pick] = useState<Part>("Window"),
    [light, lamp] = useState<boolean>(),
    [mods, edit] = useState<Partial<Record<Action["type"], Action["level"]>>>(
      {},
    ),
    [w, width] = useState(1),
    [result, show] = useState<Simulation>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    reset();
    edit({});
    seek(0);
    modeTo("Room");
    lamp(undefined);
  }, [d.name, forecast?.start, p?.generated_at]);
  if (!p || !forecast) return null;
  const at = time + index * interval,
    h = new Date(at).getHours() + new Date(at).getMinutes() / 60,
    sun = Math.max(0, Math.sin(((h - 6) * Math.PI) / 12));
  const level = (type: Action["type"]) =>
    mods[type] ??
    p.actions.find(
      (a) =>
        a.type === type && Date.parse(a.start) <= at && at < Date.parse(a.end),
    )?.level;
  const win = level("window") ?? "closed",
    fan = level("purifier") === "on",
    heat = Number(level("heater") ?? d.target),
    heater = d.heater !== "None",
    purifier = d.filter === "Yes";
  const manual = Object.keys(mods).length > 0;
  function reset() {
    seq.current++;
    wait(false);
    show(undefined);
    fail("");
  }
  function change(type: Action["type"], v: Action["level"]) {
    reset();
    edit({ ...mods, [type]: v });
  }
  function choose(k: Part) {
    pick(k);
    if (k === "Window") change("window", win === "closed" ? "wide" : "closed");
    if (k === "Purifier") change("purifier", fan ? "off" : "on");
    if (k === "Lamp") lamp(!(light ?? sun < 0.42));
  }
  function scrub(x: number) {
    const i = clamp(Math.round(((x - 10) / Math.max(1, w - 20)) * 96), 0, 96);
    if (index !== i) {
      reset();
      seek(i);
      edit({});
      lamp(undefined);
    }
  }
  async function simulate() {
    if (!forecast || !p || index === 96 || stale) return;
    const id = ++seq.current;
    wait(true);
    fail("");
    try {
      const res = await post("simulate", {
        room: room(d),
        reference_time: forecast.start,
        forecast,
        actions: scenarioActions(p.actions, at, interval, mods),
        horizon_hours: 24,
        timestep_minutes: 15,
      });
      if (id === seq.current) show(res);
    } catch {
      if (id === seq.current) fail("Simulation unavailable. Try again.");
    } finally {
      if (id === seq.current) wait(false);
    }
  }
  const parts: Part[] = [
    "Window",
    ...(heater ? ["Heater" as const] : []),
    ...(purifier ? ["Purifier" as const] : []),
    ...(/living|lounge/i.test(d.name) ? ["Sofa" as const] : ["Bed" as const]),
    "Lamp",
    "Plant",
  ];
  return (
    <View style={{ gap: 10 }}>
      <Pick list={["Room", "Air", "Warmth"]} value={mode} on={modeTo} />
      {focused && (
        <Stage
          key={`${d.name}:${heater}:${purifier}`}
          choose={choose}
          heater={heater}
          purifier={purifier}
          settings={{
            mode,
            quiet,
            living: /living|lounge/i.test(d.name),
            sun,
            light: light ?? sun < 0.42,
            open: win === "wide" ? 1 : win === "cracked" ? 0.25 : 0,
            fan,
            heat: heater ? clamp((heat - 5) / 30, 0, 1) : 0,
          }}
        />
      )}
      <T size={12} soft>
        {mode === "Air"
          ? "Illustrative airflow paths · room-level backend predictions"
          : mode === "Warmth"
            ? "Illustrative heat effects · room-level backend predictions"
            : "Drag to orbit · Pinch to zoom · Tap objects"}
      </T>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <T size={14}>{clock(time)}</T>
        <T color={blue}>
          {new Date(at).toDateString() !== new Date(now).toDateString()
            ? new Date(at).toLocaleDateString()
            : "Today"}{" "}
          · {clock(at)}
        </T>
        <T size={14}>+24h</T>
      </View>
      <View
        style={{ height: 34, justifyContent: "center" }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Forecast time"
        accessibilityValue={{ min: 0, max: 96, now: index, text: clock(at) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          scrub(
            10 +
              ((index + (e.nativeEvent.actionName === "increment" ? 1 : -1)) *
                (w - 20)) /
                96,
          )
        }
        onLayout={(e) => width(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => scrub(e.nativeEvent.locationX)}
        onResponderMove={(e) => scrub(e.nativeEvent.locationX)}
      >
        <View
          pointerEvents="none"
          style={{ ...edge, height: 10, backgroundColor: lilac }}
        />
        <View
          pointerEvents="none"
          style={{
            ...edge,
            width: 22,
            height: 22,
            backgroundColor: blue,
            position: "absolute",
            left: (index / 96) * (w - 22),
          }}
        />
      </View>
      <View style={{ ...row, gap: 6 }}>
        {keys.map((k, i) => (
          <Tap
            key={k}
            style={{
              ...edge,
              flex: 1,
              padding: 10,
              backgroundColor: [blue, lilac, paper][i],
            }}
            on={() => router.push("/Impact?metric=" + i)}
          >
            <T color={i ? ink : paper} size={13}>
            {names[i]} ↗
            </T>
            <T color={i ? ink : paper} size={21}>
              {(result ? (i === 0 ? result.co2_ppm : i === 1 ? result.pm25_ugm3 : result.temp_operative_c)[index] : p.predicted[k].p50[index]).toFixed(i ? 1 : 0)}
            </T>
            <T color={i ? ink : paper} size={12}>
              {units[i]}
            </T>
          </Tap>
        ))}
      </View>
      <T soft size={12}>
        Active plan · Predicted, no sensor readings
      </T>
      <Card>
        <View style={{ ...row, justifyContent: "space-between" }}>
          <T size={18}>Room controls</T>
          {manual && (
            <Tap
              on={() => {
                reset();
                edit({});
              }}
            >
              <T color={blue}>Reset</T>
            </Tap>
          )}
        </View>
        <View style={{ ...row, justifyContent: "space-between" }}>
          {parts.map((k) => (
            <Tap
              key={k}
              label={k}
              selected={part === k}
              on={() => pick(k)}
              style={{ alignItems: "center", flex: 1 }}
            >
              <I
                name={
                  k === "Bed"
                    ? "moon"
                    : k === "Lamp"
                      ? "zap"
                      : k === "Plant"
                        ? "feather"
                        : k === "Window"
                          ? "wind"
                          : k === "Heater"
                            ? "sun"
                            : "filter"
                }
                color={part === k ? blue : ink}
              />
            </Tap>
          ))}
        </View>
        <T>{part}</T>
        {part === "Window" ? (
          <Pick
            list={["closed", "cracked", "wide"]}
            value={String(win)}
            on={(s) => change("window", s)}
          />
        ) : part === "Purifier" ? (
          <Pick
            list={["on", "off"]}
            value={fan ? "on" : "off"}
            on={(s) => change("purifier", s)}
          />
        ) : part === "Heater" ? (
          <View style={{ ...row, justifyContent: "space-between" }}>
            {[-1, 0, 1].map((j) =>
              j ? (
                <Tap
                  key={j}
                  label={j < 0 ? "Cooler" : "Warmer"}
                  style={{ ...edge, padding: 10 }}
                  on={() => change("heater", clamp(heat + j, 5, 35))}
                >
                  <I name={j < 0 ? "minus" : "plus"} />
                </Tap>
              ) : (
                <T key={0}>{heat} °C target</T>
              ),
            )}
          </View>
        ) : part === "Lamp" ? (
          <Tap on={() => choose("Lamp")}>
            <T color={blue}>Toggle bedside light</T>
          </Tap>
        ) : part === "Bed" ? (
          <Tap on={() => router.push("/Plan?night=1")}>
            <T color={blue}>See tonight’s sleep outlook ↗</T>
          </Tap>
        ) : part === "Sofa" ? (
          <T soft>Living room seating · no appliance controls.</T>
        ) : (
          <T soft>
            Indoor greenery is decorative. No filtration credit is included.
          </T>
        )}
        <T soft size={12}>
          Illustrative room, airflow and heat. Controls preview changes only.
        </T>
        {manual && (
          <>
            {stale || index === 96 ? (
              <T>Select a fresh, earlier interval to simulate.</T>
            ) : busy ? (
              <ActivityIndicator />
            ) : (
              <B title="Simulate 15 min" on={simulate} />
            )}
            {!!error && <T>{error}</T>}
            {result && !stale && (
              <T>
                Scenario · 24h totals {result.metrics.energy_kwh.toFixed(2)} kWh ·{" "}
                {result.metrics.hours_co2_above_1000} h over 1,000 ppm ·{" "}
                {result.metrics.min_temp_c.toFixed(1)} °C min
              </T>
            )}
          </>
        )}
        {result && (
          <T size={13} color={blue}>
            Simulated scenario · {result.metrics.energy_kwh.toFixed(2)} kWh · {result.metrics.cost.toFixed(2)} estimated cost · {result.metrics.hours_co2_above_1000.toFixed(1)} h above 1,000 ppm · minimum {result.metrics.min_temp_c.toFixed(1)} °C
          </T>
        )}
      </Card>
    </View>
  );
}
