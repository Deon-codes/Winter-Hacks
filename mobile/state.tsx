import React, { useState, useEffect, useContext } from "react";
import Storage from "@react-native-async-storage/async-storage";
import { base, request, post, demo, Plan, Draft, Mode } from "./model";
export type Profile = {
  name: string;
  email: string;
  rooms: Draft[];
  index: number;
  mode: Mode;
  alerts: boolean;
  signed: boolean;
};
export const empty: Profile = {
  name: "Guest",
  email: "",
  rooms: [],
  index: 0,
  mode: "Balanced",
  alerts: true,
  signed: false,
};
function useStore() {
  const [user, set] = useState(empty),
    [ready, start] = useState(false),
    [warning, warn] = useState("");
  const [plan, show] = useState<Plan>(),
    [error, fail] = useState(""),
    [time, tick] = useState(Date.now),
    [offline, fallback] = useState(false);
  const d = user.rooms[user.index],
    mode = user.mode;
  useEffect(() => {
    if (!user.signed || !d) return;
    const id = setInterval(() => tick(Date.now()), 15 * 60 * 1000);
    return () => clearInterval(id);
  }, [user.signed, d]);
  useEffect(() => {
    Storage.getItem("aero1")
      .then((v) => {
        if (v) set(JSON.parse(v));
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
  function refresh(mock = false) {
    fallback(mock);
    tick(Date.now());
  }
  useEffect(() => {
    let current = true;
    show(undefined);
    fail("");
    if (user.signed && d) {
      if (!base || offline) show(demo(d, time, mode));
      else
        post("plan", request(d, time, mode))
          .then((p) => {
            if (current) show(p);
          })
          .catch((e) => {
            if (current) fail(e.message || "No connection");
          });
    }
    return () => {
      current = false;
    };
  }, [d, mode, time, offline, user.signed]);
  return {
    user,
    update,
    d,
    ready,
    warning,
    plan,
    time,
    error,
    refresh,
    offline,
    mock: !base || offline,
  };
}
const Context = React.createContext<ReturnType<typeof useStore>>(null!);
export const useApp = () => useContext(Context);
export function Provider({ children }: { children: React.ReactNode }) {
  return <Context.Provider value={useStore()}>{children}</Context.Provider>;
}
