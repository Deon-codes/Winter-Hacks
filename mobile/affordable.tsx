import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, View } from "react-native";
import { router } from "expo-router";
import {
  T,
  B,
  Card,
  Pick,
  Tap,
  Field,
  I,
  lilac,
  paper,
  blue,
  ink,
  row,
} from "./ui";
import { useApp } from "./state";
import {
  Preferences,
  Solution,
  costLabel,
  evidenceLabels,
  solutions,
  affordabilityDefaults,
} from "./model";
export function Affordable() {
  const { user, update, now } = useApp(),
    [prefs, setPrefs] = useState<Preferences>(user.afford ?? affordabilityDefaults),
    [list, show] = useState<Solution[] | null>(null),
    [openId, open] = useState(""),
    [loading, busy] = useState(false),
    [error, fail] = useState("");
  const fresh = useRef(true);
  useEffect(() => {
    update({ afford: prefs });
    if (!fresh.current) show(null);
    fresh.current = false;
  }, [prefs]);
  const set = <K extends keyof Preferences>(k: K, v: Preferences[K]) =>
    setPrefs((p) => ({ ...p, [k]: v }));
  const tri = (v: boolean | null) => (v === null ? "Skip" : v ? "Yes" : "No");
  const pick = (v: string) => (v === "Skip" ? null : v === "Yes");
  async function find() {
    if (prefs.budget.trim() && !/^\d+(\.\d+)?$/.test(prefs.budget.trim())) {
      fail("Enter a budget of zero or more, or leave it blank.");
      return;
    }
    busy(true);
    fail("");
    try {
      show(await solutions(prefs));
    } catch {
      fail("Solutions are unavailable. Check your connection and retry.");
      show(null);
    } finally {
      busy(false);
    }
  }
  const status = prefs.noSpend
    ? "No extra spending"
    : prefs.budget.trim()
      ? "Limited budget"
      : "Existing equipment";
  return (
    <>
      <T size={34}>Affordable solutions</T>
      <Card bg={lilac}>
        <T size={22}>Better air without assuming you can buy a purifier.</T>
        <T soft>
          These options come from a small, reviewed library. Each keeps its source
          and evidence level. A filter never removes CO₂, so ventilation stays
          separate.
        </T>
      </Card>
      <T size={22}>No-purchase plan</T>
      <Card>
        <T size={16}>How AeroGuard should search</T>
        <Pick
          list={["Existing equipment", "Limited budget"]}
          value={prefs.noSpend ? "Existing equipment" : "Limited budget"}
          on={(v) => {
            if (v === "Existing equipment") {
              setPrefs((p) => ({ ...p, noSpend: true, budget: "" }));
            } else set("noSpend", false);
          }}
        />
        {!prefs.noSpend && (
          <Field
            title={"Budget · " + prefs.currency + " (optional)"}
            value={prefs.budget}
            keyboardType="decimal-pad"
            on={(v) => set("budget", v)}
          />
        )}
        <T soft>
          {prefs.noSpend
            ? "No purchase will be suggested. AeroGuard will plan with your room and existing equipment only."
            : "Purchases are considered only when their cost is known and within this budget."}
        </T>
        <T size={14}>Do you have a table or ceiling fan?</T>
        <Pick
          list={["Yes", "No", "Skip"]}
          value={tri(prefs.hasFan)}
          on={(v) => set("hasFan", pick(v))}
        />
        <T size={14}>Do you have an exhaust fan?</T>
        <Pick
          list={["Yes", "No", "Skip"]}
          value={tri(prefs.hasExhaust)}
          on={(v) => set("hasExhaust", pick(v))}
        />
        <T size={14}>Do you own an air purifier?</T>
        <Pick
          list={["Yes", "No", "Skip"]}
          value={tri(prefs.ownsPurifier)}
          on={(v) => set("ownsPurifier", pick(v))}
        />
        <T size={14}>Willing to buy additional equipment?</T>
        <Pick
          list={["Yes", "No", "Skip"]}
          value={tri(prefs.willing)}
          on={(v) => set("willing", pick(v))}
        />
        <Tap on={() => update({ afford: prefs })}>
          <T size={13} color={blue}>
            Saved to this device · {status}
          </T>
        </Tap>
      </Card>
      <B
        title={loading ? "Searching…" : error ? "Retry search" : "Find solutions"}
        on={find}
      />
      <B
        bg={paper}
        title="Compare no-purchase plan"
        on={() => router.push("/Affordable?tab=compare")}
      />
      {loading && <ActivityIndicator color={blue} />}
      {!!error && <T>{error}</T>}
      {list && !list.length && (
        <Card>
          <T size={20}>No approved solution fits these answers.</T>
          <T soft>
            AeroGuard will not invent one. Your comfort-floor constraints and
            ventilation plan still apply.
          </T>
        </Card>
      )}
      {!!list?.length && (
        <T soft size={13}>
          {list.length} approved option{list.length === 1 ? "" : "s"} · cost is
          shown in its reported basis
        </T>
      )}
      {list?.map((s) => {
        const active = openId === s.id;
        return (
          <Tap key={s.id} on={() => open(active ? "" : s.id)}>
            <Card bg={active ? lilac : paper}>
              <View style={{ ...row, justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  <T size={19}>{s.name}</T>
                  <T size={14} color={blue}>
                    {evidenceLabels[s.evidence_level] ?? s.evidence_level}
                  </T>
                </View>
                <I name={active ? "chevron-up" : "chevron-down"} />
              </View>
              <T soft size={14}>
                {costLabel(s)} · {s.difficulty} · {s.category}
              </T>
              {active && (
                <>
                  <T soft>{s.description}</T>
                  <T size={15}>How it works</T>
                  <T soft>{s.mechanism}</T>
                  <T size={15}>Addresses</T>
                  <T soft>{s.pollutants_addressed.join(", ")}</T>
                  <T size={15}>Needs</T>
                  <T soft>
                    {[...s.required_equipment, ...s.required_materials].join(", ") ||
                      "Nothing to buy"}
                  </T>
                  <T size={15}>Cost</T>
                  <T soft>
                    {costLabel(s)}
                    {s.cost_note ? ". " + s.cost_note : ""}
                  </T>
                  <T size={15}>Maintenance</T>
                  <T soft>{s.maintenance}</T>
                  {!!s.limitations.length && (
                    <>
                      <T size={15}>Limitations</T>
                      {s.limitations.map((x, i) => (
                        <T key={i} soft>
                          · {x}
                        </T>
                      ))}
                    </>
                  )}
                  {!!s.safety_considerations.length && (
                    <>
                      <T size={15}>Safety</T>
                      {s.safety_considerations.map((x, i) => (
                        <T key={i} soft>
                          · {x}
                        </T>
                      ))}
                    </>
                  )}
                  <Tap
                    label={"Open source for " + s.name}
                    on={() => void Linking.openURL(s.source_url)}
                  >
                    <T size={14} color={blue}>
                      Source: {s.source_name} ↗
                    </T>
                  </Tap>
                </>
              )}
            </Card>
          </Tap>
        );
      })}
      <T soft size={13}>
        Estimates only, not sensor readings or health advice. Last opened{" "}
        {new Date(now).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}
        .
      </T>
    </>
  );
}
