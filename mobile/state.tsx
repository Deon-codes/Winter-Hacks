import type { Prefs } from "./schedule";
import { AppState } from "react-native";
import React, { useState, useEffect, useContext } from "react";
import Storage from "@react-native-async-storage/async-storage";
import {
  calculate,
  identity,
  restore,
  Snapshot,
  Draft,
  Mode,
  Preferences,
  affordabilityDefaults,
  interval,
} from "./model";
export type Profile = {
  name: string;
  email: string;
  rooms: Draft[];
  index: number;
  mode: Mode;
  preferences?: Prefs;
  signed: boolean;
  afford: Preferences;
};
export const empty: Profile = {
  name: "Guest",
  email: "",
  rooms: [],
  index: 0,
  mode: "Balanced",
  preferences: {},
  signed: false,
  afford: affordabilityDefaults,
};
function useStore() {
  const [user, set] = useState(empty),
    [ready, start] = useState(false),
    [warning, warn] = useState("");

  const [demo, setDemo] = useState(false),
    [revision, reload] = useState(0),
    [now, clock] = useState(Date.now);
  const [result, setResult] = useState<{
    key: string;
    revision: number;
    snapshot?: Snapshot;
    error?: string;
  }>();
  const d = user.rooms[user.index],
    mode = user.mode;
  const key = user.signed && d ? identity(d, mode, demo) : "";
  const current =
    result?.key === key && result.revision === revision ? result : undefined;
  const expired = current?.snapshot && now - current.snapshot.time >= 86400000;
  const snapshot = expired ? undefined : current?.snapshot;
  const age = snapshot
    ? Math.max(
        0,
        now - Math.min(snapshot.time, Date.parse(snapshot.plan.generated_at)),
      )
    : 0;
  const stale = !!current?.error || age >= interval;
  const time = snapshot?.time ?? now;
  function refresh() {
    clock(Date.now());
    reload((x) => x + 1);
  }
  useEffect(() => {
    if (!key) return;
    const timer = setInterval(() => clock(Date.now()), 30000);
    const auto = setInterval(refresh, interval);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      clearInterval(timer);
      clearInterval(auto);
      listener.remove();
    };
  }, [key]);
  useEffect(() => {
    if (!user.signed) setDemo(false);
  }, [user.signed]);
  useEffect(() => {
    if (!key) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const slot =
      "aero.plan.1." + JSON.stringify([user.email, user.index, mode, demo]);
    async function load() {
      try {
        const snapshot = await calculate(
          d,
          mode,
          demo,
          Date.now(),
          controller.signal,
        );
        if (controller.signal.aborted) return;
        clock(Date.now());
        setResult({ key, revision, snapshot });
        Storage.setItem(slot, JSON.stringify(snapshot)).catch(() =>
          warn("Could not cache this plan."),
        );
      } catch (e) {
        if (controller.signal.aborted) return;
        const raw = await Storage.getItem(slot).catch(() => null);
        if (controller.signal.aborted) return;
        clock(Date.now());
        setResult({
          key,
          revision,
          snapshot: restore(raw, key, demo, Date.now()),
          error: e instanceof Error ? e.message : "Plan unavailable.",
        });
      }
    }
    void load();
    return () => controller.abort();
  }, [key, revision]);
  useEffect(() => {
    Storage.getItem("aero1")
      .then((v) => {
        if (!v) return;
        const saved = JSON.parse(v);
        set({
          ...empty,
          ...saved,
          afford: { ...affordabilityDefaults, ...(saved.afford ?? {}) },
        });
      })
      .catch(() => warn("Could not restore profile"))
      .finally(() => start(true));
  }, []);
  useEffect(() => {
    if (ready)
      Storage.setItem("aero1", JSON.stringify(user)).catch(() =>
        warn("Changes could not be saved"),
      );
  }, [user, ready]);
  function update(p: Partial<Profile>) {
    set((old) => ({ ...old, ...p }));
  }

  return {
    user,
    update,
    d,
    ready,
    warning,
    plan: snapshot?.plan,
    forecast: snapshot?.forecast,
    time,
    error: expired ? "Forecast expired." : current?.error,
    refresh,
    demo,
    setDemo,
    stale,
    age,
    now,
  };
}
const Context = React.createContext<ReturnType<typeof useStore>>(null!);
export const useApp = () => useContext(Context);
export function Provider({ children }: { children: React.ReactNode }) {
  return <Context.Provider value={useStore()}>{children}</Context.Provider>;
}
