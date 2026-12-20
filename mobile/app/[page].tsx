import { AskButton } from "../AskAero";
import React from "react";
import {
  View,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams, Redirect } from "expo-router";
import {
  B,
  T,
  I,
  Icon,
  Card,
  Tap,
  blue,
  lilac,
  paper,
  ink,
  row,
  Aero,
  Pick,
} from "../ui";
import { Welcome, Account, Setup } from "../setup";
import {
  Home,
  Timeline,
  ModeSelect,
  Insights,
  Summary,
  title,
} from "../dashboard";
import { Forecast, clock } from "../forecast";
import { useApp } from "../state";
import { Simulator, Validation } from "../tools";
import { Affordable } from "../affordable";
import { modes } from "../model";
const tabs = ["Home", "Predict", "Plan", "Insights", "Space"];
const icons: Icon[] = ["home", "activity", "calendar", "bar-chart-2", "user"];
function go(s: string) {
  router.push("/" + s);
}
function back() {
  if (router.canGoBack()) router.back();
  else router.replace("/Home");
}
function Content({ reset }: { reset: () => void }) {
  const { page, metric, start, kind } = useLocalSearchParams<{
    page: string;
    metric?: string;
    start?: string;
    kind?: string;
  }>();
  const {
    user,
    d,
    update,
    plan: p,
    error,
    refresh,
    demo,
    setDemo,
    stale,
    time,
  } = useApp();
  if (page === "Welcome") return <Welcome />;
  if (page === "Account" || page === "Profile")
    return <Account edit={page === "Profile"} />;
  if (page === "Setup" || page === "Edit")
    return <Setup reset={reset} edit={page === "Edit"} />;
  if (!d) return <Redirect href="/Setup" />;
  if (page === "Space")
    return (
      <>
        <T size={36}>My Space</T>
        <Tap on={() => go("Profile")}>
          <Card bg={lilac}>
            <View style={row}>
              <View style={{ width: 96, height: 90 }}>
                <Aero mood={1} />
              </View>
              <View style={{ flex: 1 }}>
                <T size={23}>{user.name}</T>
                <T soft>Demo profile ↗</T>
              </View>
            </View>
          </Card>
        </Tap>
        <B title={d.name + " · Manage rooms"} on={() => go("Rooms")} />
        <B title="Affordable solutions" on={() => go("Affordable")} />
        <T size={22}>Preferences</T>
        <ModeSelect />
        <Pick
          list={["Forecast service", "Demo weather"]}
          value={demo ? "Demo weather" : "Forecast service"}
          on={(v) => setDemo(v === "Demo weather")}
        />
        <B bg={paper} title="Room & comfort settings" on={() => go("Edit")} />
        <B bg={paper} title="Notifications" on={() => go("Notifications")} />
        <B
          bg={paper}
          title="Scientific validation"
          on={() => go("Validation")}
        />
        <B
          bg={paper}
          title="Prediction reliability"
          on={() => go("Reliability")}
        />
        <Tap
          on={() => {
            update({ signed: false });
            router.replace("/Account");
          }}
        >
          <T center>Sign out</T>
        </Tap>
      </>
    );
  if (page === "Rooms")
    return (
      <>
        <T size={36}>Your rooms</T>
        {user.rooms.map((r, i) => (
          <B
            key={r.name}
            bg={i === user.index ? lilac : paper}
            icon={i === user.index ? "check" : "arrow-up-right"}
            title={r.name}
            on={() => {
              update({ index: i });
              refresh();
              if (router.canDismiss()) router.dismissAll();
              router.replace("/Home");
            }}
          />
        ))}
        <B title="Add room" icon="plus" on={() => go("Setup")} />
        <B bg={paper} title={"Edit " + d.name} on={() => go("Edit")} />
        {user.rooms.length > 1 && (
          <Tap
            on={() =>
              Alert.alert(
                "Remove " + d.name + "?",
                "Delete this room from this device.",
                [
                  { text: "Cancel" },
                  {
                    text: "Remove",
                    style: "destructive",
                    onPress: () => {
                      update({
                        rooms: user.rooms.filter((_, i) => i !== user.index),
                        index: 0,
                      });
                      refresh();
                    },
                  },
                ],
              )
            }
          >
            <T center>Remove selected room</T>
          </Tap>
        )}
      </>
    );
  if (page === "Validation") return <Validation />;
  if (page === "Affordable") return <Affordable />;

  if (!p)
    return error ? (
      <>
        <T size={30}>Plan unavailable</T>
        <T soft>{error}</T>
        <B title="Retry" on={() => refresh()} />
        <B
          bg={lilac}
          title={demo ? "Use forecast service" : "Demo · synthetic weather"}
          on={() => setDemo(!demo)}
        />
      </>
    ) : (
      <View style={{ marginTop: 90, gap: 20 }}>
        <ActivityIndicator color={blue} />
        <T center>Preparing your forecast…</T>
      </View>
    );
  if (page === "Simulator")
    return stale ? (
      <B title="Refresh before simulating" on={refresh} />
    ) : (
      <Simulator key={time} />
    );
  const actions = [...p.actions]
    .filter((a) => Date.parse(a.end) > Date.now())
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  switch (page) {
    case "Home":
      return <Home p={{ ...p, actions }} />;
    case "Predict":
      return <Forecast p={p} initial={Number(metric)} />;
    case "Insights":
      return <Insights p={p} />;
    case "Plan":
      return (
        <>
          <T size={36}>Your plan</T>
          <ModeSelect />
          <Card bg={lilac}>
            <Summary m={p.metrics} />
          </Card>
          <View style={{ ...row, justifyContent: "space-between" }}>
            <T size={23}>Timeline</T>
            <Tap on={() => go("Compare")}>
              <T color={blue}>Compare ↗</T>
            </Tap>
          </View>
          <Timeline actions={actions} />
          <B title="What-if simulator" on={() => go("Simulator")} />
          <B
            bg={paper}
            title="Improve air without buying anything"
            on={() => go("Affordable")}
          />
        </>
      );
    case "Compare":
      return (
        <>
          <T size={34}>Plan comparison</T>
          {modes.map((mode) => {
            const m =
              p.alternatives.find((a) => a.key === mode.toUpperCase())
                ?.metrics ?? (user.mode === mode ? p.metrics : null);
            return (
              <Card key={mode} bg={user.mode === mode ? lilac : paper}>
                <T size={24}>{mode}</T>
                {m ? <Summary m={m} /> : <T>Metrics unavailable</T>}
                <Tap
                  on={() => {
                    update({ mode });
                    router.replace("/Plan");
                  }}
                >
                  <T color={blue}>
                    {user.mode === mode
                      ? "Selected ✓"
                      : "Choose " + mode + " ↗"}
                  </T>
                </Tap>
              </Card>
            );
          })}
        </>
      );
    case "Action": {
      const a = p.actions.find((a) => a.start === start && a.type === kind);
      return a ? (
        <>
          <View style={{ height: 180 }}>
            <Aero />
          </View>
          <T size={34}>{title(a)}</T>
          <Card bg={lilac}>
            <T size={22}>
              {new Date(a.start).toLocaleDateString()} · {clock(a.start)} –{" "}
              {clock(a.end)}
            </T>
            <T>
              {Math.round((Date.parse(a.end) - Date.parse(a.start)) / 60000)}{" "}
              minutes · {d.name}
            </T>
          </Card>
          <T soft size={18}>
            {
              {
                window: "Exchange stale indoor air with outdoor air.",
                heater: "Support the room’s temperature target.",
                purifier: "Filter airborne particles in the room.",
              }[a.type]
            }
          </T>
          <B
            title="See forecast"
            on={() =>
              go(
                "Predict?metric=" +
                  { window: 0, heater: 2, purifier: 1 }[a.type],
              )
            }
          />
        </>
      ) : (
        <T>This action is no longer in your plan.</T>
      );
    }
    case "Notifications":
      return (
        <>
          <T size={32}>Notifications</T>
          <T>In-app action reminders</T>
          <Pick
            list={["On", "Off"]}
            value={user.alerts ? "On" : "Off"}
            on={(s) => update({ alerts: s === "On" })}
          />
          {user.alerts ? (
            <Timeline actions={actions} />
          ) : (
            <T soft>Reminders are off.</T>
          )}
        </>
      );
    case "Reliability":
      return (
        <>
          <T size={32}>Prediction reliability</T>
          <Card bg={lilac}>
            <View style={{ height: 135 }}>
              <Aero mood={2} />
            </View>
            <T size={26}>Confidence · {p.confidence.level}</T>
            {p.confidence.reasons.map((s, i) => (
              <T key={i} soft>
                {s}
              </T>
            ))}
          </Card>
          <T soft>
            The line is the median estimate. The shaded range spans the 10th to
            90th percentiles. Wider ranges mean more uncertainty. Indoor values
            are predictions, not sensor measurements.
          </T>
          <B title="Scientific validation" on={() => go("Validation")} />
        </>
      );
    default:
      return <B title="Home" on={() => router.replace("/Home")} />;
  }
}
export default function Page() {
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const { page } = useLocalSearchParams<{ page: string }>(),
    main = tabs.includes(page),
    { user, d, ready, demo, warning, refresh, time, plan, age, error, stale } =
      useApp();
  if (!ready) return null;
  if (!user.signed && !["Welcome", "Account"].includes(page))
    return <Redirect href="/Account" />;
  const show =
    !!d && user.signed && !["Setup", "Edit", "Profile", "Rooms"].includes(page);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paper }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={{ flex: 1 }}>
          <ScrollView
            ref={scroll}
            key={page}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              width: "100%",
              maxWidth: 610,
              alignSelf: "center",
              paddingHorizontal: 20,
              paddingVertical: 16,
              paddingBottom: main ? 92 : 16,
              gap: 17,
            }}
          >
            {!main && page !== "Welcome" && router.canGoBack() && (
              <Tap on={back} style={{ ...row, alignSelf: "flex-start" }}>
                <I name="arrow-left" />
                <T>Back</T>
              </Tap>
            )}
            {!!warning && <T>{warning}</T>}
            {show && (
              <View style={{ ...row, justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  <T size={13} color={blue}>
                    {demo ? "DEMO · SYNTHETIC WEATHER" : "FORECAST SERVICE"} ·
                    PREDICTIONS
                  </T>
                  <T size={13} soft>
                    {d.name} · {user.mode}{" "}
                    {plan
                      ? " / " +
                        clock(time) +
                        " · " +
                        (error ? "Cached · " : stale ? "Stale · " : "") +
                        Math.floor(age / 60000) +
                        " min ago"
                      : ""}
                  </T>
                </View>
                <Tap
                  label="Refresh plan"
                  style={{ width: 44, alignItems: "center" }}
                  on={() => refresh()}
                >
                  <I name="refresh-cw" size={18} />
                </Tap>
              </View>
            )}
            {show && plan && error && (
              <Tap on={refresh}>
                <T>Refresh failed · {error} Tap to retry.</T>
              </Tap>
            )}
            <Content
              reset={() => scroll.current?.scrollTo({ y: 0, animated: false })}
            />
          </ScrollView>
          {main && d && <AskButton />}
        </View>
        {main && (
          <View
            style={{ ...row, borderTopWidth: 2, paddingVertical: 7, gap: 0 }}
          >
            {tabs.map((s, i) => (
              <Tap
                key={s}
                on={() => {
                  if (s !== page) router.replace("/" + s);
                }}
                selected={s === page}
                style={{ alignItems: "center", flex: 1, gap: 4 }}
              >
                <View
                  style={{
                    backgroundColor: s === page ? blue : paper,
                    borderRadius: 16,
                    paddingVertical: 5,
                    paddingHorizontal: 14,
                  }}
                >
                  <I name={icons[i]} color={s === page ? paper : ink} />
                </View>
                <T size={12} color={s === page ? blue : ink}>
                  {s}
                </T>
              </Tap>
            ))}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
