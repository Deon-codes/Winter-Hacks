import React, { useEffect, useState, useRef } from "react";
import { Animated, AccessibilityInfo, View, Pressable } from "react-native";
import { selectionAsync } from "expo-haptics";
import { Aero, T, edge, ink, paper, blue } from "./ui";

export function useQuiet() {
  const [quiet, set] = useState(true);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (active) set(v);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", set);
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return quiet;
}
export function tick() {
  void selectionAsync().catch(() => {});
}
function useDrift(quiet: boolean) {
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (quiet) {
      y.setValue(0);
      return;
    }
    const glide = (toValue: number) =>
      Animated.timing(y, {
        toValue,
        duration: 1750,
        isInteraction: false,
        useNativeDriver: true,
      });
    const loop = Animated.loop(Animated.sequence([glide(-4), glide(0)]));
    loop.start();
    return () => loop.stop();
  }, [quiet, y]);
  return y;
}
export function Float({
  children,
  quiet,
  side = false,
}: {
  children: React.ReactNode;
  quiet: boolean;
  side?: boolean;
}) {
  const drift = useDrift(quiet);
  return (
    <Animated.View
      style={{
        transform: [side ? { translateX: drift } : { translateY: drift }],
      }}
    >
      {children}
    </Animated.View>
  );
}
export function Pilot({ quiet, mood }: { quiet: boolean; mood: number }) {
  const [blink, set] = useState(false);
  useEffect(() => {
    if (quiet) return;
    let timer: ReturnType<typeof setTimeout>;
    const id = setInterval(() => {
      set(true);
      timer = setTimeout(() => set(false), 140);
    }, 4300);
    return () => {
      clearInterval(id);
      clearTimeout(timer);
    };
  }, [quiet]);
  return (
    <Float quiet={quiet}>
      <View style={{ width: 83, height: 66 }}>
        <Aero mood={!quiet && blink ? 1 : mood} />
      </View>
    </Float>
  );
}
export function Rise({
  children,
  quiet,
  change,
  small = false,
}: {
  children: React.ReactNode;
  quiet: boolean;
  change: string | number;
  small?: boolean;
}) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (quiet) {
      v.setValue(1);
      return;
    }
    v.setValue(small ? 0.72 : 0);
    const animation = Animated.timing(v, {
      toValue: 1,
      duration: small ? 115 : 270,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [change, quiet, v, small]);
  return (
    <Animated.View
      style={{
        opacity: v,
        transform: [
          {
            translateY: v.interpolate({
              inputRange: [0, 1],
              outputRange: [small ? 6 : 9, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}
export function Segments({
  names,
  active,
  on,
  quiet,
}: {
  names: string[];
  active: number;
  on: (n: number) => void;
  quiet: boolean;
}) {
  const [width, set] = useState(0);
  const pos = useRef(new Animated.Value(active)).current;
  useEffect(() => {
    if (quiet) {
      pos.setValue(active);
      return;
    }
    const a = Animated.spring(pos, {
      toValue: active,
      damping: 20,
      stiffness: 215,
      mass: 0.85,
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [active, quiet, pos]);
  const unit = (width - 10) / names.length;
  return (
    <View
      style={{
        ...edge,
        borderRadius: 26,
        padding: 3,
        flexDirection: "row",
        backgroundColor: paper,
      }}
      onLayout={(e) => set(e.nativeEvent.layout.width)}
    >
      {unit > 0 && (
        <Animated.View
          style={{
            position: "absolute",
            top: 3,
            bottom: 3,
            left: 3,
            width: unit,
            borderRadius: 22,
            backgroundColor: blue,
            transform: [{ translateX: Animated.multiply(pos, unit) }],
          }}
        />
      )}
      {names.map((name, i) => (
        <Pressable
          key={name}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === i }}
          onPress={() => {
            if (i !== active) {
              if (!quiet) tick();
              on(i);
            }
          }}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 44,
            justifyContent: "center",
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <T center size={15} color={i === active ? paper : ink}>
            {name}
          </T>
        </Pressable>
      ))}
    </View>
  );
}
export function Lift({
  on,
  children,
  open,
  quiet,
  label,
}: {
  on: () => void;
  children: React.ReactNode;
  open: boolean;
  quiet: boolean;
  label: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={label}
      onPress={on}
      style={{ marginBottom: 4, marginRight: 4 }}
    >
      {({ pressed }) => (
        <>
          <View
            style={{
              ...edge,
              position: "absolute",
              left: 4,
              top: 4,
              right: -4,
              bottom: -4,
              backgroundColor: ink,
            }}
          />
          <View
            style={{
              ...edge,
              padding: 15,
              gap: 10,
              backgroundColor: paper,
              transform:
                pressed && !quiet ? [{ translateX: 3 }, { translateY: 3 }] : [],
            }}
          >
            {children}
          </View>
        </>
      )}
    </Pressable>
  );
}
