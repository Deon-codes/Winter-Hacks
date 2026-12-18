import React, { useState } from "react";
import { View, Alert } from "react-native";
import { router } from "expo-router";
import {
  T,
  B,
  Field,
  Pick,
  Tap,
  Aero,
  Card,
  lilac,
  blue,
  row,
  ink,
  paper,
} from "./ui";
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
        <T size={22}>AeroGuard</T>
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
            name: d ? "Room " + (user.rooms.length + 1) : defaults.name,
          },
    ),
    [i, step] = useState(0),
    [error, fail] = useState("");
  const end = i === steps.length;
  function move(j: number) {
    fail("");
    step(j);
    reset();
  }
  function next() {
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
  return (
    <>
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
        <View
          style={{
            backgroundColor: blue,
            height: 8,
            width: ((i + 1) * 10 + "%") as `${number}%`,
            borderRadius: 8,
          }}
        />
      </View>
      {i === 0 && (
        <>
          <T soft>
            Enter coordinates in decimal degrees. Weather uses these coordinates
            in forecast service mode.
          </T>
          <Tap
            on={() => set({ ...draft, lat: defaults.lat, lon: defaults.lon })}
          >
            <T color={blue}>Use sample location · Delhi ↗</T>
          </Tap>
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
            const on = (s: string) => set({ ...draft, [k]: s });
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
      <View style={{ flex: 1 }} />
      <B title={end ? "Save room" : "Continue"} on={next} />
      {i > 0 && (
        <Tap on={() => move(i - 1)}>
          <T center>Previous step</T>
        </Tap>
      )}
    </>
  );
}
