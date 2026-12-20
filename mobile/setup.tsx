import React, { useRef, useState } from "react";
import {
  View,
  Alert,
  Animated,
  Easing,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { router } from "expo-router";
import * as Location from "expo-location";
import {
  T,
  B,
  Field,
  Pick,
  Tap,
  Aero,
  Card,
  I,
  lilac,
  blue,
  edge,
  row,
  ink,
  paper,
} from "./ui";
import { useQuiet, tick } from "./forecastMotion";
import { useApp, empty } from "./state";
import {
  defaults,
  validate,
  steps,
  labels,
  visible,
  choices,
  room,
} from "./model";
export function Welcome() {
  const [i, next] = useState(0);
  return (
    <>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <T size={22}>Fresco</T>
        <Tap on={() => router.replace("/Account")}>
          <T>Skip ↗</T>
        </Tap>
      </View>
      <Card bg={i === 1 ? blue : lilac}>
        <View style={{ height: 270 }}>
          <Aero mood={i} />
        </View>
        <View style={{ ...row, justifyContent: "center" }}>
          {steps.slice(0, 3).map(([s], j) => (
            <View
              key={s}
              style={{
                width: i === j ? 34 : 9,
                height: 9,
                borderRadius: 9,
                backgroundColor: i === 1 ? paper : ink,
              }}
            />
          ))}
        </View>
      </Card>
      <T size={42}>
        {["Meet Aero.", "Predict & plan.", "Optimise & save."][i]}
      </T>
      <T soft size={19}>
        {
          [
            "Your little co-pilot for cleaner, cosier rooms.",
            "See how your air could change over the next 24 hours.",
            "Choose a plan that fits your air, comfort and energy budget.",
          ][i]
        }
      </T>
      <View style={{ flex: 1 }} />
      <B
        title={i === 2 ? "Get started" : "Next"}
        on={() => (i < 2 ? next(i + 1) : router.replace("/Account"))}
      />
    </>
  );
}
export function Account({ edit = false }: { edit?: boolean }) {
  const { user, update } = useApp(),
    [name, n] = useState(edit ? user.name : ""),
    [email, e] = useState(edit ? user.email : ""),
    [tab, set] = useState(user.email ? "Sign in" : "Sign up"),
    [error, fail] = useState("");
  function enter(guest = false) {
    const address = email.trim().toLowerCase();
    if (!guest && !/^\S+@\S+\.\S+$/.test(address))
      return fail("Check the email address.");
    if (!guest && tab === "Sign in" && !edit) {
      if (!user.email || user.email !== address)
        return fail("No matching demo profile. Sign up on this device.");
      update({ signed: true });
      router.replace(user.rooms.length ? "/Home" : "/Setup");
      return;
    }
    if (!guest && !name.trim()) return fail("Enter a name.");
    if (edit) {
      update({ name: name.trim(), email: address });
      router.back();
      return;
    }
    const create = () => {
      update({
        ...empty,
        signed: true,
        ...(guest ? {} : { email: address, name: name.trim() }),
      });
      router.replace("/Setup");
    };
    if (user.rooms.length || user.email)
      Alert.alert(
        "Replace saved demo?",
        "This clears the profile and rooms on this device.",
        [
          { text: "Cancel" },
          { text: "Replace", style: "destructive", onPress: create },
        ],
      );
    else create();
  }
  return (
    <>
      <View style={{ height: 144 }}>
        <Aero mood={1} />
      </View>
      <T size={36}>{edit ? "Your profile" : "Ready for takeoff?"}</T>
      <T soft>
        Demo account · One local profile, no secure authentication. Use a sample
        email.
      </T>
      {!edit && (
        <Pick
          list={["Sign up", "Sign in"]}
          value={tab}
          on={(s) => {
            set(s);
            fail("");
          }}
        />
      )}
      {(edit || tab === "Sign up") && (
        <Field title="Name" value={name} on={n} />
      )}
      <Field title="Email" value={email} on={e} keyboardType="email-address" />
      {!!error && <T>{error}</T>}
      <B title={edit ? "Save profile" : tab} on={() => enter()} />
      {!edit && (
        <B title="Continue as guest" bg={paper} on={() => enter(true)} />
      )}
    </>
  );
}
export function Setup({
  edit = false,
  reset,
}: {
  edit?: boolean;
  reset: () => void;
}) {
  const { user, d, update, refresh } = useApp(),
    [draft, set] = useState(
      edit
        ? d
        : {
            ...defaults,
            lat: d?.lat ?? "",
            lon: d?.lon ?? "",
            name: d
              ? user.rooms.length === 1 && /bed|sleep/i.test(d.name)
                ? "Living Room"
                : "Room " + (user.rooms.length + 1)
              : defaults.name,
          },
    ),
    [i, step] = useState(0),
    [error, fail] = useState("");
  const end = i === steps.length;
  // Stacked-card motion. Reuses the app's reduced-motion hook.
  const quiet = useQuiet(),
    [direction, setDirection] = useState<1 | -1>(1),
    [cardWidth, setCardWidth] = useState(320),
    slide = useRef(new Animated.Value(0)).current,
    rise = useRef(new Animated.Value(1)).current,
    prog = useRef(new Animated.Value(0)).current,
    busy = useRef(false);
  // Current-location state. The existing lat/lon fields stay the source of truth.
  const [locating, setLocating] = useState(false),
    [loc, setLoc] = useState<{
      status: "idle" | "success" | "error";
      message: string;
    }>({ status: "idle", message: "" });
  const locatingRef = useRef(false),
    draftRef = useRef(draft);
  draftRef.current = draft;
  function move(j: number) {
    if (j === i || j < 0 || j > steps.length || busy.current) return;
    fail("");
    setLoc({ status: "idle", message: "" });
    const dir: 1 | -1 = j > i ? 1 : -1;
    if (quiet) {
      step(j);
      reset();
      prog.setValue(j);
      return;
    }
    busy.current = true;
    setDirection(dir);
    tick();
    slide.setValue(0);
    rise.setValue(1);
    Animated.parallel([
      Animated.timing(slide, {
        toValue: 1,
        duration: 170,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(prog, {
        toValue: j,
        duration: 420,
        useNativeDriver: false,
      }),
    ]).start(() => {
      step(j);
      reset();
      setLoc({ status: "idle", message: "" });
      slide.setValue(0);
      rise.setValue(0);
      Animated.timing(rise, {
        toValue: 1,
        duration: 250,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        busy.current = false;
      });
    });
  }
  function useDelhi() {
    set({ ...draft, lat: defaults.lat, lon: defaults.lon });
    setLoc({ status: "idle", message: "" });
  }
  const fmt = (v: number) =>
    v.toFixed(5).replace(/0+$/, "").replace(/\.$/, "") || "0";
  async function locate() {
    if (locatingRef.current) return;
    locatingRef.current = true;
    setLocating(true);
    setLoc({ status: "idle", message: "" });
    const start = { lat: draftRef.current.lat, lon: draftRef.current.lon };
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!(await Location.hasServicesEnabledAsync())) {
        setLoc({
          status: "error",
          message:
            "Location services are off. Turn them on or enter coordinates manually.",
        });
        return;
      }
      let perm = await Location.getForegroundPermissionsAsync();
      if (perm.status !== "granted")
        perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setLoc({
          status: "error",
          message:
            "Location permission was denied. You can still enter coordinates manually.",
        });
        return;
      }
      const pos = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), 15000);
        }),
      ]);
      if (
        draftRef.current.lat !== start.lat ||
        draftRef.current.lon !== start.lon
      ) {
        setLoc({ status: "idle", message: "Your manual coordinates were kept." });
        return;
      }
      set({
        ...draftRef.current,
        lat: fmt(pos.coords.latitude),
        lon: fmt(pos.coords.longitude),
      });
      setLoc({ status: "success", message: "Location detected ✓" });
    } catch (e) {
      setLoc({
        status: "error",
        message:
          e instanceof Error && e.message === "timeout"
            ? "Location request timed out. Try again or enter coordinates manually."
            : "Could not get your location. Try again or enter coordinates manually.",
      });
    } finally {
      if (timer) clearTimeout(timer);
      locatingRef.current = false;
      setLocating(false);
    }
  }
  function next() {
    if (busy.current) return;
    if (!end) {
      const msg = validate(draft, i);
      if (msg) return fail(msg);
      if (
        i === 1 &&
        user.rooms.some(
          (r, j) =>
            (!edit || j !== user.index) &&
            r.name.trim().toLowerCase() === draft.name.trim().toLowerCase(),
        )
      )
        return fail("Choose a unique room name.");
      return move(i + 1);
    }
    const rooms = user.rooms.slice(),
      index = edit ? user.index : rooms.length;
    rooms[index] = { ...draft, name: draft.name.trim() };
    update({ rooms, index });
    refresh();
    if (router.canDismiss()) router.dismissAll();
    router.replace("/Home");
  }
  const exitX = Animated.multiply(slide, direction * cardWidth * 0.5),
    exitScale = slide.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 0.95],
    }),
    exitOpacity = slide.interpolate({
      inputRange: [0, 0.85, 1],
      outputRange: [1, 0.35, 0],
    }),
    enterY = rise.interpolate({
      inputRange: [0, 1],
      outputRange: [20, 0],
    }),
    enterScale = rise.interpolate({
      inputRange: [0, 1],
      outputRange: [0.94, 1],
    }),
    enterOpacity = rise.interpolate({
      inputRange: [0, 0.3, 1],
      outputRange: [0, 0.75, 1],
    }),
    // 0 at rest, +1 when the active card exits, -1 when the next card rises.
    tilt = Animated.add(slide, Animated.subtract(rise, 1)).interpolate({
      inputRange: [-1, 0, 1],
      outputRange: [
        `${-1.5 * direction}deg`,
        "0deg",
        `${direction * 5}deg`,
      ],
    });
  return (
    <View
      style={{
        overflow: "hidden",
        marginHorizontal: -8,
        paddingHorizontal: 8,
        paddingTop: 6,
        paddingBottom: 24,
      }}
    >
      <View
        style={{ position: "relative" }}
        onLayout={(e) => setCardWidth(e.nativeEvent.layout.width)}
      >
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 6,
            right: 6,
            borderRadius: 24,
            borderWidth: 2,
            borderColor: ink,
            backgroundColor: "#E9E4D8",
            transform: [
              { translateY: 17 },
              { rotate: "1.8deg" },
              { scale: 0.93 },
            ],
          }}
        />
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            borderRadius: 24,
            borderWidth: 2,
            borderColor: ink,
            backgroundColor: "#EFEADF",
            transform: [
              { translateY: 9 },
              { rotate: "-1.5deg" },
              { scale: 0.965 },
            ],
          }}
        />
        <Animated.View
          style={{
            borderWidth: 2,
            borderColor: ink,
            borderRadius: 24,
            backgroundColor: paper,
            padding: 18,
            gap: 15,
            shadowColor: ink,
            shadowOpacity: 0.14,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 9 },
            elevation: 7,
            opacity: Animated.multiply(exitOpacity, enterOpacity),
            transform: [
              { translateX: exitX },
              { translateY: enterY },
              { scale: Animated.multiply(exitScale, enterScale) },
              { rotate: tilt },
            ],
          }}
        >
          <View style={row}>
            <View style={{ flex: 1 }}>
              <T color={blue}>ROOM SETUP / {i + 1} OF 10</T>
              <T size={33}>{end ? "All set?" : steps[i][0]}</T>
            </View>
            <View style={{ width: 94, height: 90 }}>
              <Aero mood={end ? 1 : 0} />
            </View>
          </View>
          <View style={{ height: 8, backgroundColor: lilac, borderRadius: 8 }}>
            <Animated.View
              style={{
                backgroundColor: blue,
                height: 8,
                borderRadius: 8,
                width: prog.interpolate({
                  inputRange: [0, steps.length],
                  outputRange: ["10%", "100%"],
                }),
              }}
            />
          </View>
          {i === 0 && (
            <>
              <T soft>
                Enter coordinates in decimal degrees. Weather uses these
                coordinates in forecast service mode.
              </T>
              <Tap on={useDelhi}>
                <T color={blue}>Use sample location · Delhi ↗</T>
              </Tap>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Use my current location"
                accessibilityState={{ disabled: locating, busy: locating }}
                disabled={locating}
                onPress={locate}
                style={({ pressed }) => [
                  {
                    ...edge,
                    borderRadius: 14,
                    minHeight: 48,
                    paddingHorizontal: 14,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    backgroundColor: paper,
                    opacity: locating ? 0.65 : 1,
                  },
                  pressed && !locating && { opacity: 0.8 },
                ]}
              >
                {locating ? (
                  <ActivityIndicator size="small" color={blue} />
                ) : (
                  <I name="map-pin" color={blue} size={19} />
                )}
                <T color={blue}>
                  {locating
                    ? "Finding your location…"
                    : "Use my current location"}
                </T>
              </Pressable>
              {!!loc.message && (
                <View accessibilityLiveRegion="polite">
                  <T soft color={loc.status === "success" ? blue : ink}>
                    {loc.message}
                  </T>
                </View>
              )}
            </>
          )}
          {end ? (
            <>
              <Card bg={lilac}>
                <T size={25}>
                  {draft.name} · {room(draft).volume_m3.toFixed(1)} m³
                </T>
              </Card>
              {steps.map(([s, fields], j) => (
                <Tap key={s} on={() => move(j)}>
                  <T>{s} ↗</T>
                  <T soft>
                    {fields
                      .filter((k) => visible(draft, k))
                      .map((k) => labels[k] + "  " + draft[k])
                      .join("  /  ")}
                  </T>
                </Tap>
              ))}
            </>
          ) : (
            steps[i][1]
              .filter((k) => visible(draft, k))
              .map((k) => {
                const on = (s: string) => {
                  set({ ...draft, [k]: s });
                  if (k === "lat" || k === "lon")
                    setLoc({ status: "idle", message: "" });
                };
                return choices[k] ? (
                  <View key={k} style={{ gap: 10 }}>
                    <T>{labels[k]}</T>
                    <Pick list={choices[k]!} value={draft[k]} on={on} />
                  </View>
                ) : (
                  <Field
                    key={k}
                    title={labels[k]}
                    value={draft[k]}
                    on={on}
                    keyboardType={
                      ["name", "lat", "lon", "wake"].includes(k)
                        ? "default"
                        : "decimal-pad"
                    }
                  />
                );
              })
          )}
          {!!error && <T>{error}</T>}
          <B title={end ? "Save room" : "Continue"} on={next} />
          {i > 0 && (
            <Tap on={() => move(i - 1)}>
              <T center>Previous step</T>
            </Tap>
          )}
        </Animated.View>
      </View>
    </View>
  );
}
