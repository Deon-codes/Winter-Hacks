import { ImpactOverview } from "./ImpactOverview";
import Svg, { Path, Rect, Circle, Ellipse } from "react-native-svg";
import {
  when,
  hour,
  duration,
  nextAction,
  segment,
  active,
  clamp,
} from "./planTime";
import { Aero } from "./ui";
import { modes } from "./model";
import React, { useState } from "react";
import { View, Alert } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  B,
  T,
  I,
  Pick,
  Tap,
  Card,
  Field,
  row,
  edge,
  blue,
  lilac,
  paper,
  ink,
} from "./ui";
import { useApp } from "./state";
import { Action, interval } from "./model";
import { Twin } from "./Twin";
import { Forecast, clock } from "./forecast";
import { Insights, Summary, title, fmt } from "./dashboard";
import { Choice, actionId, muted, nightRange, validClock } from "./schedule";
import { authorize, sendTestNotification } from "./reminders";
const split = { ...row, justifyContent: "space-between" as const };
const sorted = (actions: Action[]) =>
  [...actions].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
function usePrefs() {
  const { user, update } = useApp(),
    prefs = user.preferences ?? {};
  return {
    prefs,
    save: (changes: Partial<typeof prefs>) =>
      update({ preferences: { ...prefs, ...changes } }),
  };
}
export function Preferences() {
  const { prefs, save } = usePrefs(),
    { d, now } = useApp();
  const [start, s] = useState(prefs.quietStart ?? "22:00"),
    [end, e] = useState(prefs.quietEnd ?? "07:00"),
    [bed, b] = useState(prefs.bedtime ?? "22:30");
  const upcoming = Object.values(prefs.notes ?? {}).filter(
    (a) => a.at > now && ["Remind", "Snooze"].includes(a.state),
  );
  return (
    <>
      <T size={33}>Sleep & reminders</T>
      <Card bg={lilac}>
        <T size={20}>Every 15 minutes</T>
        <Pick
          list={["Off", "On"]}
          value={prefs.enabled ? "On" : "Off"}
          on={async (v) => {
            if (v === "Off" || (await authorize()))
              save({ enabled: v === "On" });
          }}
        />
        <T soft size={14}>
          Local check-ins outside quiet hours. Reopen daily to renew the queue.
          Your device may limit or delay delivery.
        </T>
      </Card>
      <Field title="Bedtime · HH:MM" value={bed} on={b} />
      <T soft>Wake time · {d.wake} in room settings</T>
      <Field title="Quiet from" value={start} on={s} />
      <Field title="Until" value={end} on={e} />
      <T size={13}>Equal times disable quiet hours.</T>
      <B
        title="Save schedule"
        on={() => {
          if (![start, end, bed].every(validClock) || bed === d.wake)
            return Alert.alert(
              "Check times",
              "Use HH:MM and different sleep and wake times.",
            );
          save({ quietStart: start, quietEnd: end, bedtime: bed });
          router.back();
        }}
      />
      <B
        title="Send test notification"
        bg={paper}
        on={async () => {
          try {
            const result = await sendTestNotification();
            Alert.alert(
              result === "sent"
                ? "Test notification sent"
                : result === "unsupported"
                  ? "Use the installed app"
                  : "Notifications are off",
              result === "sent"
                ? "You should see a Fresco notification now. Check device notification settings if it does not appear."
                : result === "unsupported"
                  ? "Local notifications need the iOS or Android app."
                  : "Allow Fresco notifications in device settings, then try again.",
            );
          } catch {
            Alert.alert("Test notification failed", "Check device notification settings and try again.");
          }
        }}
      />
      <T soft size={13}>This sends one immediate test and does not change your reminder schedule.</T>
      <T size={20}>Action reminders · {upcoming.length}</T>
      {upcoming.map((a, i) => (
        <T key={i} soft>
          {a.label} · {clock(a.at)} {muted(a.at, prefs) ? "· muted" : ""}
        </T>
      ))}
      <B
        title="Cancel all reminders"
        bg={paper}
        on={() =>
          save({
            enabled: false,
            notes: Object.fromEntries(
              Object.entries(prefs.notes ?? {}).filter(([, v]) =>
                ["Done", "Skip"].includes(v.state),
              ),
            ),
          })
        }
      />
    </>
  );
}
export function ActionControls({ a, compact = false }: { a: Action; compact?: boolean }) {
  const { user, d, stale, demo } = useApp(),
    { prefs, save } = usePrefs();
  const id = actionId(d.name, user.mode, a),
    note = prefs.notes?.[id];
  async function record(choice: Choice | "Undo") {
    const notes = { ...prefs.notes },
      now = Date.now();
    for (const key of Object.keys(notes))
      if (notes[key].end < now - 86400000) delete notes[key];
    if (choice === "Undo") {
      delete notes[id];
      save({ notes });
      return;
    }
    const end = Date.parse(a.end),
      at =
        choice === "Snooze"
          ? Math.min(Math.max(Date.parse(a.start), now) + interval, end - 60000)
          : Math.max(Date.parse(a.start), now + 10000);
    if (choice === "Remind" || choice === "Snooze") {
      if (stale || at >= end || at <= now)
        return Alert.alert(
          "Outside the action window",
          "Choose a fresh, longer action.",
        );
      if (muted(at, prefs))
        return Alert.alert(
          "Quiet hours",
          "Change quiet hours in My Profile to allow this reminder.",
        );
      if (!(await authorize())) return;
    }
    notes[id] = {
      at,
      end,
      state: choice,
      label: (demo ? "Demo · " : "") + d.name + " · " + title(a),
    };
    save({ notes });
  }
  if (compact)
    return (
      <Tap
        on={() => record(note?.state === "Done" ? "Undo" : "Done")}
        style={{ backgroundColor: paper, borderRadius: 24, alignSelf: "flex-start", paddingHorizontal: 13 }}
        label={note?.state === "Done" ? "Undo completed action" : "Mark action done"}
      >
        <View style={row}>
          <I name={note?.state === "Done" ? "check-circle" : "circle"} color={blue} />
          <T size={14}>{note?.state === "Done" ? "Done · Undo" : "Done"}</T>
        </View>
      </Tap>
    );
  return (
    <View style={{ gap: 5 }}>
      {note ? (
        <View style={split}>
          <T>
            {note.state}
            {["Remind", "Snooze"].includes(note.state)
              ? " · " + clock(note.at)
              : ""}
          </T>
          <Tap on={() => record("Undo")}>
            <T color={blue}>Undo</T>
          </Tap>
        </View>
      ) : null}
      {(!note || note.state === "Remind" || note.state === "Snooze") && (
        <View style={{ ...row, flexWrap: "wrap", gap: 5 }}>
          {(["Remind", "Done", "Snooze", "Skip"] as const).map((c) => (
            <Tap
              key={c}
              on={() => record(c)}
              style={{
                ...edge,
                flexGrow: 1,
                backgroundColor: c === "Done" ? ink : paper,
                paddingHorizontal: 7,
              }}
            >
              <T center size={13} color={c === "Done" ? paper : ink}>
                {c === "Remind" ? "Remind me" : c === "Snooze" ? "Snooze" : c}
              </T>
            </Tap>
          ))}
        </View>
      )}
    </View>
  );
}
function Recommendation({
  a,
  compact = false,
}: {
  a: Action;
  compact?: boolean;
}) {
  const { plan: p, forecast: f, time, d, now } = useApp(),
    [why, toggle] = useState(false);
  if (!p || !f) return null;
  const start = Date.parse(a.start),
    end = Date.parse(a.end),
    i = Math.max(0, Math.min(96, Math.round((start - time) / interval))),
    j = Math.min(96, i + 4);
  const air = a.type === "window",
    heat = a.type === "heater",
    b = p.predicted[heat ? "temp_c" : air ? "co2_ppm" : "pm25_ugm3"].p50;
  const h = Math.floor(i / 4);
  return (
    <Card bg={heat ? "#FFDBBC" : air ? lilac : paper}>
      <View style={row}>
        <I name={heat ? "sun" : air ? "wind" : "filter"} />
        <T size={14}>
          {start <= now && end > now ? "NOW · " : ""}
          {clock(start)} – {clock(end)} · {Math.round((end - start) / 60000)}{" "}
          min
        </T>
      </View>
      <Tap
        on={() =>
          router.push(
            "/Action?start=" + encodeURIComponent(a.start) + "&kind=" + a.type,
          )
        }
      >
        <T size={21}>{title(a)} ↗</T>
      </Tap>
      {(!compact || why) && (
        <T soft>
          {heat
            ? "Support your " + d.floor + " °C comfort floor."
            : air
              ? "Exchange indoor air to clear CO₂."
              : a.level === "off"
                ? "Pause filtration to limit power use."
                : "Filter airborne particles."}{" "}
          {air
            ? "Outdoor PM2.5 at " +
              clock(time + h * 3600000) +
              " · " +
              fmt(f.outdoor_pm25_ugm3[h]) +
              " µg/m³."
            : ""}
        </T>
      )}
      <Tap on={() => toggle(!why)} style={split}>
        <T>Why this time?</T>
        <I name={why ? "minus" : "plus"} />
      </Tap>
      {why && (
        <T soft size={15}>
          Plan median · {clock(time + i * interval)} →{" "}
          {clock(time + j * interval)}: {fmt(b[i])} → {fmt(b[j])}{" "}
          {heat ? "°C" : air ? "ppm" : "µg/m³"}. Full plan estimate, including
          other actions. {p.confidence.level} confidence.
        </T>
      )}
      <ActionControls a={a} />
    </Card>
  );
}
function Night({ detail = false }: { detail?: boolean }) {
  const { d, time, plan: p, now, user } = useApp(),
    { prefs, save } = usePrefs();
  if (!p) return null;
  const [from, to] = nightRange(now, prefs.bedtime ?? "22:30", d.wake);
  const first = Math.max(0, Math.ceil((from - time) / interval)),
    last = Math.min(96, Math.floor((to - time) / interval));
  const samples = p.predicted.co2_ppm.p50.slice(first, last + 1);
  const prep = sorted(p.actions).filter(
    (a) =>
      Date.parse(a.end) > now &&
      Date.parse(a.start) < to &&
      Date.parse(a.end) > from - 7200000,
  );
  const tasks = prep.map((a) => clock(a.start) + " · " + title(a));
  return (
    <Card bg={lilac}>
      <View style={split}>
        <I name="moon" />
        <T size={20}>Tonight’s outlook</T>
        {!detail && (
          <Tap on={() => router.push("/Plan?night=1")}>
            <I name="arrow-up-right" />
          </Tap>
        )}
      </View>
      {samples.length ? (
        <>
          <T>
            {clock(time + first * interval)} – {clock(time + last * interval)} ·{" "}
            {to > time + 86400000 ? "partial night" : "sleep window"}
          </T>
          <T soft>
            Peak CO₂ {Math.round(Math.max(...samples))} ppm · Low{" "}
            {fmt(Math.min(...p.predicted.temp_c.p50.slice(first, last + 1)))} °C
          </T>
        </>
      ) : (
        <T>Night outside forecast range.</T>
      )}
      {detail ? (
        <>
          <T>Bedtime checklist</T>
          {[...tasks, "Review the " + d.wake + " wake-up plan"].map((s, i) => {
            const key = JSON.stringify([
              d.name,
              user.mode,
              new Date(to).toDateString(),
              s,
            ]);
            return (
              <Tap
                key={i}
                style={row}
                selected={!!prefs.checks?.[key]}
                on={() =>
                  save({
                    checks: { ...prefs.checks, [key]: !prefs.checks?.[key] },
                  })
                }
              >
                <I name={prefs.checks?.[key] ? "check-square" : "square"} />
                <T soft>{s}</T>
              </Tap>
            );
          })}
        </>
      ) : (
        <T>{tasks[0] ?? "No bedtime action scheduled."}</T>
      )}
    </Card>
  );
}
export function Landing() {
  const { d, user, plan: p, now, time, stale } = useApp();
  if (!p) return null;
  const next = sorted(p.actions).find((a) => {
    const n = user.preferences?.notes?.[actionId(d.name, user.mode, a)];
    return (
      Date.parse(a.end) > now &&
      n?.state !== "Done" &&
      n?.state !== "Skip" &&
      !(n?.state === "Snooze" && n.at > now)
    );
  });
  const hour = new Date(now).getHours();
  return (
    <>
      <View style={split}>
        <View style={{ flex: 1 }}>
          <T size={29}>
            Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"},{" "}
            {user.name}.
          </T>
          <Tap on={() => router.push("/Rooms")}>
            <T color={blue}>
              {d.name} ⌄ · {p.confidence.level} confidence
            </T>
          </Tap>
        </View>
        <I size={30} name={hour < 6 || hour >= 18 ? "moon" : "sun"} />
      </View>
      <Twin key={time} />
      <T size={24}>Your next action</T>
      {stale ? (
        <T>Refresh for current advice.</T>
      ) : next ? (
        <Recommendation a={next} />
      ) : (
        <T>No pending actions. See My Plan for all steps.</T>
      )}
      <Night />
      <Card>
        <T size={21}>What if I do nothing?</T>
        <Summary m={p.do_nothing.metrics} />
        <T soft>
          With {user.mode} · {fmt(p.metrics.energy_kwh)} kWh /{" "}
          {fmt(p.metrics.cost)} local
        </T>
        <Tap on={() => router.push("/Impact")}>
          <T color={blue}>Explore the difference ↗</T>
        </Tap>
      </Card>
    </>
  );
}
const mint = "#D4EBDC",
  peach = "#FFDBB7",
  mist = "#DEDBFF",
  midnight = "#242150";
const panel = { padding: 14, borderRadius: 17, gap: 8 };
const outline = { borderColor: ink, borderWidth: 1.3, borderRadius: 14 };
const colors = { heater: peach, purifier: mint, window: mist };
const symbols = { heater: "sun", purifier: "filter", window: "wind" } as const;
function Illustration({ kind }: { kind: Action["type"] | "night" }) {
  return (
    <Svg width={76} height={74} viewBox="0 0 80 80" accessible={false}>
      <Ellipse cx={40} cy={70} rx={31} ry={5} fill="#13123C" opacity={0.32} />
      {kind === "night" ? (
        <>
          <Circle cx={48} cy={28} r={22} fill="#FFDF97" />
          <Circle cx={57} cy={21} r={20} fill={midnight} />
          <Rect x={10} y={45} width={58} height={20} rx={6} fill={lilac} />
          <Rect x={8} y={42} width={23} height={13} rx={6} fill={paper} />
          <Rect x={28} y={44} width={33} height={21} rx={4} fill="#7471CE" />
          <Path d="M13 65v5m51-5v5" stroke={paper} strokeWidth={3} />
        </>
      ) : kind === "purifier" ? (
        <>
          <Rect
            x={21}
            y={15}
            width={40}
            height={52}
            rx={11}
            fill={paper}
            stroke={ink}
            strokeWidth={1.5}
          />
          <Ellipse cx={41} cy={18} rx={19} ry={6} fill={lilac} stroke={ink} />
          <Ellipse cx={41} cy={18} rx={13} ry={3} fill={midnight} />
          <Circle cx={41} cy={31} r={3} fill={blue} />
          {[40, 45, 50, 55].map((y) => (
            <Path
              key={y}
              d={"M28 " + y + "h26"}
              stroke={lilac}
              strokeWidth={2.5}
            />
          ))}
        </>
      ) : kind === "heater" ? (
        <>
          {[10, 22, 34, 46, 58].map((x) => (
            <Rect
              key={x}
              x={x}
              y={30}
              rx={5}
              width={12}
              height={35}
              fill={peach}
              stroke={ink}
            />
          ))}
          <Path
            d="M25 25q-6-6 0-14M40 25q-6-6 0-14M55 25q-6-6 0-14"
            stroke={paper}
            fill="none"
            strokeWidth={3}
          />
        </>
      ) : (
        <>
          <Rect
            x={16}
            y={14}
            width={48}
            height={49}
            rx={5}
            fill={mist}
            stroke={ink}
          />
          <Path d="M40 14v49M16 39h48" stroke={ink} strokeWidth={2} />
          <Path d="M16 14L33 22V57L16 63Z" stroke={ink} fill={paper} />
          <Path
            d="M43 42h26q9-1 4-8M50 51h15"
            stroke={blue}
            strokeWidth={3}
            fill="none"
          />
        </>
      )}
      <Path
        d="M9 16v8M5 20h8M68 6v10M63 11h10"
        stroke={paper}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}
function SleepCard() {
  const { plan: p, d, time, now, user } = useApp(),
    { prefs, save } = usePrefs();
  if (!p) return null;
  const [from, to] = nightRange(now, prefs.bedtime ?? "22:30", d.wake);
  const first = Math.max(0, Math.ceil((from - time) / interval)),
    last = Math.min(96, Math.floor((to - time) / interval));
  const tasks = sorted(p.actions).filter(
    (a) =>
      Date.parse(a.end) > now &&
      Date.parse(a.start) < to &&
      Date.parse(a.end) > from - 2 * hour,
  );
  const list = tasks.map(
    (a) =>
      (active(a, now) ? "Ongoing" : when(Date.parse(a.start), now)) +
      " · " +
      title(a),
  );
  list.push("Review your " + d.wake + " wake-up plan");
  return (
    <View style={{ ...panel, backgroundColor: midnight, padding: 17 }}>
      <View style={split}>
        <View style={{ flex: 1, gap: 4 }}>
          <T color={lilac} size={12}>
            {when(from, now)} – {when(to, now)}
          </T>
          <T color={paper} size={21}>
            Tonight’s outlook
          </T>
          <T color={paper} size={13} soft>
            Get your room ready for sleep.
          </T>
        </View>
        <Illustration kind="night" />
      </View>
      {last >= first ? (
        <>
          <View style={row}>
            {[
              [
                "Peak CO₂",
                Math.round(
                  Math.max(...p.predicted.co2_ppm.p50.slice(first, last + 1)),
                ) + " ppm",
              ],
              [
                "Lowest temperature",
                fmt(
                  Math.min(...p.predicted.temp_c.p50.slice(first, last + 1)),
                ) + " °C",
              ],
            ].map(([label, value]) => (
              <View
                key={label}
                style={{
                  ...panel,
                  padding: 11,
                  flex: 1,
                  backgroundColor: "#393666",
                }}
              >
                <T color={paper} size={12}>
                  {label}
                </T>
                <T color={paper} size={19}>
                  {value}
                </T>
              </View>
            ))}
          </View>
          <T size={12} color={lilac}>
            Predicted medians{to > time + 24 * hour ? " · partial night" : ""}
          </T>
        </>
      ) : (
        <T color={paper}>Sleep window outside forecast</T>
      )}
      <T size={15} color={paper}>
        Bedtime checklist
      </T>
      <View>
        {list.map((s, i) => {
          const key = JSON.stringify([
            d.name,
            user.mode,
            new Date(to).toDateString(),
            tasks[i]
              ? clock(tasks[i].start) + " · " + title(tasks[i])
              : "Review the " + d.wake + " wake-up plan",
          ]);
          const checked = !!prefs.checks?.[key];
          return (
            <Tap
              key={key}
              selected={checked}
              style={row}
              on={() => save({ checks: { ...prefs.checks, [key]: !checked } })}
            >
              <I
                name={checked ? "check-circle" : "circle"}
                size={18}
                color={checked ? mint : paper}
              />
              <T color={checked ? mint : paper} size={14} soft>
                {s}
              </T>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}
function Strip({
  items,
  selected,
  on,
}: {
  items: Action[];
  selected: number | null;
  on: (v: number | null) => void;
}) {
  const { time, now } = useApp();
  const [width, set] = useState(1);
  const index = selected ?? Math.floor(clamp((now - time) / (24 * hour)) * 96),
    at = selected === null ? now : time + index * interval;
  const x = clamp((at - time) / (24 * hour)),
    live = clamp((now - time) / (24 * hour));
  const scrub = (v: number) => on(Math.round(clamp(v / width) * 96));
  const hit = items.filter((a) => active(a, at));
  return (
    <View style={{ ...outline, padding: 13, gap: 7 }}>
      <View style={split}>
        <T size={18}>Your next 24 hours</T>
        <Tap on={() => on(null)} label="Return to now">
          <T color={blue} size={13}>
            ● Now · {when(now, now)}
          </T>
        </Tap>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Explore plan time"
        accessibilityValue={{
          now: index,
          min: 0,
          max: 96,
          text: when(at, now) + " " + hit.map(title).join(", "),
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          on(
            Math.min(
              96,
              Math.max(
                0,
                index + (e.nativeEvent.actionName === "increment" ? 1 : -1),
              ),
            ),
          )
        }
        onLayout={(e) => set(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => scrub(e.nativeEvent.locationX)}
        onResponderMove={(e) => scrub(e.nativeEvent.locationX)}
      >
        <View pointerEvents="none" style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", gap: 2 }}>
            {Array.from({ length: 24 }, (_, i) => {
              const h = new Date(time + (i + 0.5) * hour).getHours(),
                night = h < 6 || h >= 18;
              return (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    height: 32,
                    borderRadius: 5,
                    backgroundColor: night
                      ? h < 5 || h > 20
                        ? "#9898E7"
                        : lilac
                      : h < 8 || h > 15
                        ? "#FFC998"
                        : peach,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {[6, 12, 18, 0].includes(h) && (
                    <I
                      name={night ? "moon" : "sun"}
                      size={10}
                      color={night ? midnight : "#984A0C"}
                    />
                  )}
                </View>
              );
            })}
          </View>
          {(["window", "purifier", "heater"] as const).map((k) => (
            <View
              key={k}
              style={{ height: 7, borderRadius: 4, backgroundColor: "#E8E5DF" }}
            >
              {items
                .filter((a) => a.type === k)
                .map((a, i) => {
                  const pos = segment(a, time);
                  return (
                    <View
                      key={i}
                      style={{
                        position: "absolute",
                        height: 7,
                        borderRadius: 4,
                        left: pos.left * width,
                        width: pos.width * width,
                        backgroundColor:
                          k === "window"
                            ? blue
                            : k === "heater"
                              ? "#D57228"
                              : "#298465",
                      }}
                    />
                  );
                })}
            </View>
          ))}
          <View
            style={{
              position: "absolute",
              left: live * width - 1,
              width: 2,
              top: -3,
              bottom: -3,
              backgroundColor: blue,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: x * width - 1,
              width: 2,
              top: -2,
              bottom: -6,
              backgroundColor: selected === null ? blue : ink,
            }}
          >
            <View
              style={{
                position: "absolute",
                left: -5,
                top: -4,
                width: 12,
                height: 12,
                borderRadius: 6,
                backgroundColor: selected === null ? blue : ink,
              }}
            />
          </View>
        </View>
      </View>
      <View style={{ ...split, gap: 2, marginTop: 5 }}>
        {[0, 6, 12, 18, 24].map((h) => (
          <T key={h} size={11}>
            {when(time + h * hour, now).slice(-5)}
          </T>
        ))}
      </View>
      <View style={{ ...row, flexWrap: "wrap" }}>
        {["Window", "Purifier", "Heat"].map((v, i) => (
          <T key={v} size={12} color={[blue, "#196246", "#984A0C"][i]}>
            ● {v}
          </T>
        ))}
      </View>
      <T center color={blue} size={13}>
        {selected === null
          ? "Drag to explore"
          : when(at, now) +
            " · " +
            (hit.map(title).join(" + ") || "No scheduled action")}
      </T>
    </View>
  );
}
export function Journey() {
  const {
      plan: p,
      forecast: f,
      time,
      now,
      user,
      update,
      d,
      refresh,
      stale,
    } = useApp(),
    { night, details } = useLocalSearchParams();
  const [selected, seek] = useState<number | null>(null),
    [expanded, open] = useState<Action>();
  if (!p || !f) return null;
  const actions = sorted(p.actions),
    m = p.metrics;
  const note = (a: Action) =>
    user.preferences?.notes?.[actionId(d.name, user.mode, a)];
  const hero = nextAction(actions, now, (a) => {
    const n = note(a);
    return (
      n?.state === "Done" ||
      n?.state === "Skip" ||
      (n?.state === "Snooze" && n.at > now)
    );
  });
  const running = hero && active(hero, now);
  const look = selected === null ? now : time + selected * interval;
  const hours = f.outdoor_pm25_ugm3;
  const warning = [
    ...(m.hours_co2_above_1000 > 0
      ? [
          "CO₂ above 1,000 ppm for " +
            duration(m.hours_co2_above_1000 * hour) +
            " even with this plan.",
        ]
      : []),
    ...(m.min_temp_c < +d.floor
      ? [
          "Minimum " +
            fmt(m.min_temp_c) +
            " °C falls below your " +
            d.floor +
            " °C comfort floor.",
        ]
      : []),
  ];
  function entry(a: Action) {
    const start = Date.parse(a.start),
      end = Date.parse(a.end),
      live = active(a, now),
      show = expanded === a;
    const i = Math.max(0, Math.min(96, Math.round((start - time) / interval))),
      j = Math.min(96, i + 4);
    const heat = a.type === "heater",
      air = a.type === "window",
      values =
        p!.predicted[air ? "co2_ppm" : heat ? "temp_c" : "pm25_ugm3"].p50;
    return (
      <View
        key={JSON.stringify(a)}
        style={{ ...row, gap: 8, alignItems: "flex-start" }}
      >
        <View
          style={{
            padding: 7,
            marginTop: 10,
            backgroundColor: colors[a.type],
            borderRadius: 20,
          }}
        >
          <I name={symbols[a.type]} size={16} />
        </View>
        <View
          style={{
            flex: 1,
            backgroundColor: colors[a.type],
            borderRadius: 15,
            paddingHorizontal: 12,
            paddingVertical: 7,
          }}
        >
          <Tap
            selected={show}
            on={() => open(show ? undefined : a)}
            style={split}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <T size={16}>{title(a)}</T>
              <T soft size={13}>
                {live ? "Ongoing · " : end <= now ? "Ended · " : ""}
                {duration(end - start)}
                {note(a) ? " · " + note(a)?.state : ""}
              </T>
              <T soft size={12}>
                {when(start, now)} – {when(end, now)}
              </T>
            </View>
            <I name={show ? "minus-circle" : "plus-circle"} size={18} />
          </Tap>
          {show && (
            <View style={{ gap: 8, paddingVertical: 8 }}>
              <T size={14}>Why this time?</T>
              <T soft size={14}>
                {air
                  ? "Ventilation exchanges indoor air. Outdoor PM2.5 at " +
                    when(time + Math.floor(i / 4) * hour, now) +
                    " is forecast at " +
                    fmt(hours[Math.floor(i / 4)]) +
                    " µg/m³."
                  : heat
                    ? "Heating supports your " + d.floor + " °C comfort floor."
                    : a.level === "off"
                      ? "Pausing filtration limits power use."
                      : "Filtration targets airborne particles."}
              </T>
              <T soft size={13}>
                Plan median · {when(time + i * interval, now)} →{" "}
                {when(time + j * interval, now)} · {fmt(values[i])} →{" "}
                {fmt(values[j])} {air ? "ppm" : heat ? "°C" : "µg/m³"}. Includes
                all actions.
              </T>
              {end > now && <ActionControls a={a} />}
              <Tap
                on={() =>
                  router.push(
                    "/Action?start=" +
                      encodeURIComponent(a.start) +
                      "&kind=" +
                      a.type,
                  )
                }
              >
                <T size={14}>Action details ↗</T>
              </Tap>
            </View>
          )}
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={split}>
        <View>
          <T size={12} color={blue}>
            YOUR PERSONAL AIR GUARDIAN
          </T>
          <T size={32}>My Plan</T>
        </View>
        <Tap
          label="Notification preferences"
          style={{ ...outline, borderRadius: 30, width: 50, height: 50, alignItems: "center", justifyContent: "center" }}
          on={() => router.push("/Notifications")}
        >
          <I name="bell" size={22} />
        </Tap>
      </View>
      <Tap
        label={`Selected room: ${d.name}. Change room`}
        on={() => router.push("/Rooms")}
        style={{ ...outline, alignSelf: "flex-start", borderRadius: 24, paddingHorizontal: 15 }}
      >
        <View style={row}>
          <I name="home" color={blue} size={18} />
          <T size={15}>{d.name}</T>
          <I name="chevron-down" size={16} />
        </View>
      </Tap>
      <View style={{ ...row, gap: 5 }}>
        {modes.map((mode) => (
          <Tap
            key={mode}
            selected={user.mode === mode}
            on={() => update({ mode })}
            style={{
              ...outline,
              borderRadius: 24,
              flex: 1,
              backgroundColor: mode === user.mode ? blue : paper,
            }}
          >
            <T size={13} center color={mode === user.mode ? paper : ink}>
              {mode}
            </T>
          </Tap>
        ))}
      </View>
      {night && <SleepCard />}
      <View style={{ ...panel, backgroundColor: blue, padding: 16 }}>
        <View style={split}>
          <View style={{ flex: 1, gap: 5 }}>
            <T size={12} color={paper}>
              {stale
                ? "STALE FORECAST"
                : running
                  ? "RIGHT NOW · " + when(now, now)
                  : hero
                    ? "UP NEXT · " + when(Date.parse(hero.start), now)
                    : "ALL CAUGHT UP"}
            </T>
            <T color={paper} size={21}>
              {stale
                ? "Time for a refresh."
                : hero
                  ? title(hero)
                  : "No pending actions."}
            </T>
            {hero && !stale && (
              <T color={paper} size={14} soft>
                {running
                  ? duration(Date.parse(hero.end) - now) +
                    " left · until " +
                    when(Date.parse(hero.end), now)
                  : "Scheduled for " +
                    duration(Date.parse(hero.end) - Date.parse(hero.start))}
              </T>
            )}
          </View>
          {hero ? (
            <Illustration kind={hero.type} />
          ) : (
            <View style={{ width: 74, height: 64 }}>
              <Aero />
            </View>
          )}
        </View>
        {stale ? (
          <Tap on={refresh}>
            <T color={paper}>Refresh plan ↗</T>
          </Tap>
        ) : (
          hero && (
            <View style={{ ...row, justifyContent: "space-between" }}>
              <ActionControls a={hero} compact />
              <Tap
                label="View action details"
                on={() => router.push("/Action?start=" + encodeURIComponent(hero.start) + "&kind=" + hero.type)}
              >
                <I name="arrow-up-right" color={paper} />
              </Tap>
            </View>
          )
        )}
      </View>
      {warning.length > 0 && (
        <Tap
          label="See environmental outlook"
          on={() => router.push("/Impact?metric=0")}
          style={{
            ...panel,
            backgroundColor: peach,
            ...outline,
            borderColor: "#A44418",
            borderRadius: 18,
          }}
        >
          <View style={{ ...row, justifyContent: "space-between" }}>
            <View style={{ ...row, flex: 1 }}>
              <I name="alert-circle" size={18} />
              <T size={16}>
                {m.hours_co2_above_1000
                  ? "CO₂ may stay elevated"
                  : "A chilly spell ahead."}
              </T>
            </View>
            <I name="chevron-right" size={18} />
          </View>
        </Tap>
      )}
      <Strip items={actions} selected={selected} on={seek} />
      {hero && !stale && (
        <Tap
          label={`Next action: ${title(hero)}`}
          on={() => router.push("/Action?start=" + encodeURIComponent(hero.start) + "&kind=" + hero.type)}
          style={{ ...outline, ...panel, borderRadius: 18 }}
        >
          <View style={{ ...row, justifyContent: "space-between" }}>
            <View style={{ ...row, flex: 1 }}>
              <I name="calendar" size={22} />
              <View style={{ flex: 1 }}>
                <T size={16}>{running ? title(hero) : "Next: " + title(hero)}</T>
                <T size={13} soft>
                  {when(Date.parse(hero.start), now)}
                </T>
              </View>
            </View>
            <I name="chevron-right" />
          </View>
        </Tap>
      )}
      <Tap
        label="Open tonight’s outlook"
        on={() => router.push("/Plan?night=1")}
        style={{ ...outline, ...panel, borderRadius: 18, backgroundColor: mist }}
      >
        <View style={{ ...row, justifyContent: "space-between" }}>
          <View style={{ ...row, flex: 1 }}>
            <I name="moon" size={22} />
            <View style={{ flex: 1 }}>
              <T size={16}>Tonight’s outlook</T>
              <T size={13} soft>
                {m.hours_co2_above_1000 > 0
                  ? "Slightly stuffy · "
                  : "Air outlook · "}
                {fmt(m.min_temp_c)}°C
              </T>
            </View>
          </View>
          <I name="chevron-right" />
        </View>
      </Tap>
      <Tap
        label="Show all scheduled actions"
        on={() => router.push(details ? "/Plan" : "/Plan?details=1")}
        style={{ alignSelf: "center", paddingVertical: 4 }}
      >
        <T size={13} color={blue}>{details ? "Hide full itinerary" : `See all planned actions · ${actions.length}`}</T>
      </Tap>
      {details && (
        <View style={{ gap: 10 }}>
          <T size={18}>Full itinerary</T>
          {actions.map(entry)}
          <Tap on={() => router.push("/Compare")} style={split}>
            <T size={15} color={blue}>
              Compare plan trade-offs
            </T>
            <I name="arrow-up-right" color={blue} />
          </Tap>
          <View style={row}>
            {[
              ["What-if simulator", "/Simulator", "sliders"],
              ["Recalculate plan", "refresh", "refresh-cw"],
              ["Affordable solutions", "/Affordable", "arrow-up-right"],
            ].map(([label, target, icon]) => (
              <Tap
                key={label}
                on={() => (target === "refresh" ? refresh() : router.push(target as "/Simulator"))}
                style={{ ...outline, flex: 1, alignItems: "center", padding: 8, gap: 5 }}
              >
                <I name={icon as "sliders"} color={blue} size={17} />
                <T center size={12}>{label}</T>
              </Tap>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}
export function Impact({ initial }: { initial: number }) {
  const { plan: p, stale, demo } = useApp();
  const [chart, set] = useState(
    Number.isFinite(initial) ? "Forecast" : "Overview",
  );
  const [metric, choose] = useState(initial);
  if (!p) return null;
  if (chart === "Overview")
    return (
      <ImpactOverview
        p={p}
        detail={(i) => {
          choose(i);
          set("Forecast");
        }}
        analytics={() => set("Analytics")}
      />
    );
  return (
    <>
      {(stale || demo) && <T color={blue} size={13}>{demo ? "Demo · synthetic weather " : ""}{stale ? "Stale plan" : ""}</T>}
      <Pick
        list={["Overview", "Forecast", "Analytics"]}
        value={chart}
        on={set}
      />
      {chart === "Forecast" ? (
        <Forecast p={p} initial={metric} />
      ) : (
        <>
          <Insights p={p} />
          <Card>
            <T size={19}>Behind the numbers</T>
            <T soft>
              These are 24-hour predictions. Air and heat balances model
              occupancy, ventilation, filtration and heating. The planner
              compares schedules for cost, air quality and comfort. The P10–P90
              range shows model uncertainty.
            </T>
            <T soft>
              Measured changes and weekly or monthly history are unavailable.
            </T>
            <Tap on={() => router.push("/Validation")}>
              <T color={blue}>Scientific validation ↗</T>
            </Tap>
          </Card>
        </>
      )}
    </>
  );
}
