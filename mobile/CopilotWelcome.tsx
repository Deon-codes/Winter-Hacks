import React, { useState } from "react";
import {
  Image,
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  StyleSheet,
  Keyboard,
} from "react-native";
import Svg, {
  Path,
  Defs,
  LinearGradient,
  Stop,
  Ellipse,
  G,
} from "react-native-svg";
import { router } from "expo-router";
import { I, T, row, ink, blue, Tap } from "./ui";
import { useApp } from "./state";
import { tick, useQuiet } from "./forecastMotion";

export const cream = "#FAF2E8";
const card = "#FFF8F0";
const questions = [
  "Should I open my window?",
  "Get my room ready for sleep",
  "How can I save energy?",
];
export function Sparkle({ color }: { color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Path
        d="M10 2Q12 10 19 11Q12 12 10 20Q8 12 1 11Q8 10 10 2ZM19 16v5m-2.5-2.5h5"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}
function Mark({ index, size }: { index: number; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <G
        stroke={ink}
        strokeWidth={2.2}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      >
        {index === 0 ? (
          <>
            <Path d="M5 7H35V33H5Z" fill="#9386EA" />
            <Path d="M5 7L17 11V29L5 33ZM35 7L23 11V29L35 33Z" fill="#DFD5FF" />
            <Path d="M5 20H17M23 20H35M10 15l2-2m-2 14 2-2m16-9 2-2m-2 11 2 2" />
          </>
        ) : index === 1 ? (
          <>
            <Path d="M5 9V25H35V9M6 29V33M34 29V33" />
            <Path
              d="M9 22v-5q0-4 4-4h3q4 0 4 4v5m0-3v-2q0-4 4-4h3q4 0 4 4v5"
              fill="#E7DFFF"
            />
            <Path
              d="M3 33V23Q3 20 7 20H33Q37 20 37 23V33H34V29H6V33Z"
              fill="#8273E5"
            />
          </>
        ) : (
          <Path d="M33 5Q9 10 12 25C14 32 31 31 33 17ZM8 34L26 14" />
        )}
      </G>
    </Svg>
  );
}
function Hero({ s }: { s: number }) {
  return (
    <View style={{ height: 292 * s }}>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 430 292"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id="cloud" x1="0" y1="0" x2=".95" y2="1">
            <Stop offset="0" stopColor="#CFC4FA" />
            <Stop offset=".64" stopColor="#C6B5F7" />
            <Stop offset="1" stopColor="#9E86F8" />
          </LinearGradient>
        </Defs>
        <Path
          fill="url(#cloud)"
          d="M8 178Q8 102 93 108C200 124 235 104 299 71C358 40 430 40 425 129C418 219 439 246 398 268C324 304 177 284 87 274Q-2 271 8 178Z"
        />
        <Path
          d="M185 206C231 157 309 137 360 173Q422 230 419 252Q387 281 279 285Q150 276 185 206"
          fill="#6750CB"
          opacity={0.25}
        />
        <Ellipse
          cx={299}
          cy={267}
          rx={73}
          ry={12}
          fill="#5035B8"
          opacity={0.22}
        />
        <Path
          d="M224 16l5-14m2 20 10-10m-5 17 11-3"
          stroke={blue}
          strokeWidth={3.6}
          strokeLinecap="round"
        />
      </Svg>
      <View style={{ position: "absolute", left: 20 * s, top: 14 * s }}>
        <Text
          maxFontSizeMultiplier={1.06}
          style={{
            fontFamily: "bold",
            color: "#080710",
            fontSize: 41 * s,
            letterSpacing: -2 * s,
          }}
        >
          Hey, Aero!
        </Text>
        <Text
          maxFontSizeMultiplier={1.06}
          style={{
            fontFamily: "regular",
            color: "#494747",
            fontSize: 17 * s,
            letterSpacing: -0.45 * s,
          }}
        >
          Your personal air guardian.
        </Text>
      </View>
      <Image
        source={require("./impact-aero.png")}
        resizeMode="stretch"
        style={{
          position: "absolute",
          right: 1 * s,
          top: 77 * s,
          height: 199 * s,
          width: 249 * s,
        }}
        accessible={false}
      />
      <View
        style={{
          position: "absolute",
          top: 151 * s,
          left: 21 * s,
          width: 190 * s,
          height: 89 * s,
          justifyContent: "center",
          paddingLeft: 19 * s,
        }}
      >
        <Svg
          style={StyleSheet.absoluteFill}
          width="100%"
          height="100%"
          viewBox="0 0 190 89"
        >
          <Path
            d="M28 2H145Q171 2 171 26Q171 33 178 38C199 53 186 82 159 82H28Q2 82 2 56V28Q2 2 28 2Z"
            fill="#6B4CC0"
            opacity={0.32}
            transform="translate(1 5)"
          />
          <Path
            d="M28 2H145Q171 2 171 26Q171 33 178 38C199 53 186 82 159 82H28Q2 82 2 56V28Q2 2 28 2Z"
            fill={card}
            stroke="black"
            strokeWidth={1.5}
          />
        </Svg>
        <Text
          numberOfLines={2}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.05}
          style={{
            fontFamily: "bold",
            fontSize: 18 * s,
            letterSpacing: -0.6 * s,
            lineHeight: 23 * s,
            color: "#070610",
            marginBottom: 5 * s,
          }}
        >
          How can I help{"\n"}your room today?
        </Text>
      </View>
    </View>
  );
}
export function WelcomeAero({
  send,
  start,
}: {
  send: (q: string) => void;
  start: () => void;
}) {
  const { plan, forecast, error, refresh, user, stale, demo } = useApp();
  const [size, measure] = useState({ width: 390, height: 640 }),
    [input, edit] = useState("");
  const s = size.width / 430,
    quiet = useQuiet();
  const blocked = !plan || !forecast || stale;
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  function ask(q: string) {
    if (blocked || !q.trim()) return;
    Keyboard.dismiss();
    send(q);
  }
  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        maxWidth: 560,
        alignSelf: "center",
        backgroundColor: cream,
      }}
      onLayout={(e) => measure(e.nativeEvent.layout)}
    >
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 16 * s }}
        onLayout={() => {
          if (input) scroll.current?.scrollToEnd({ animated: false });
        }}
      >
        <View
          style={{
            ...row,
            paddingHorizontal: 20 * s,
            paddingTop: 6 * s,
            gap: 9 * s,
          }}
        >
          <View style={{ ...row, flex: 1, gap: 5 * s }}>
            <Image source={require("./fresco-logo.png")} resizeMode="contain" style={{ width: 62 * s, height: 34 * s }} />
            <T size={20 * s} color={blue}>Fresco</T>
          </View>
          {(["bell", "user"] as const).map((name, i) => (
            <Pressable
              key={name}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={i ? "My Profile" : "Notification preferences"}
              onPress={() => router.push(i ? "/Space" : "/Notifications")}
              style={({ pressed }) => ({
                width: 36 * s,
                height: 36 * s,
                borderWidth: 1.4,
                borderRadius: 30,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <I name={name} size={20 * s} />
              {!i && user.preferences?.enabled && (
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 9,
                    backgroundColor: "#FA719F",
                    position: "absolute",
                    right: 0,
                    top: -1,
                  }}
                />
              )}
            </Pressable>
          ))}
        </View>
        <Hero s={s} />
        {(blocked || demo) && (
          <Tap on={refresh} style={{ marginHorizontal: 18 * s }}>
            <T center size={13} color={blue}>
              {blocked
                ? stale
                  ? "Stale plan · Refresh"
                  : error
                    ? "Plan unavailable · Retry"
                    : "Loading plan…"
                : "Demo · synthetic weather"}
            </T>
          </Tap>
        )}
        <View
          style={{ paddingHorizontal: 15 * s, gap: 12 * s, marginTop: 5 * s }}
        >
          {questions.map((q, i) => (
            <Pressable
              key={q}
              accessibilityRole="button"
              disabled={blocked}
              onPress={() => ask(q)}
              style={{ opacity: blocked ? 0.58 : 1 }}
            >
              {({ pressed }) => (
                <>
                  <View
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        backgroundColor: "black",
                        borderRadius: 40,
                        transform: [{ translateX: 2 }, { translateY: 3 }],
                      },
                    ]}
                  />
                  <View
                    style={{
                      ...row,
                      gap: 14 * s,
                      minHeight: 59 * s,
                      borderWidth: 1.5,
                      borderColor: "black",
                      borderRadius: 38 * s,
                      paddingVertical: 5 * s,
                      paddingLeft: 12 * s,
                      paddingRight: 16 * s,
                      backgroundColor: card,
                      transform: pressed && !quiet ? [{ translateY: 2 }] : [],
                    }}
                  >
                    <View
                      style={{
                        width: 56 * s,
                        height: 44 * s,
                        borderRadius: 25,
                        backgroundColor: "#DFD5FB",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Mark index={i} size={33 * s} />
                    </View>
                    <Text
                      style={{
                        flex: 1,
                        fontFamily: "bold",
                        color: "#080710",
                        fontSize: 16.5 * s,
                        letterSpacing: -0.55 * s,
                      }}
                    >
                      {q}
                    </Text>
                    <I name="chevron-right" color={blue} size={25 * s} />
                  </View>
                </>
              )}
            </Pressable>
          ))}
        </View>
        <View style={{ flex: 1, minHeight: 29 * s }} />
        <View
          style={{
            ...row,
            marginHorizontal: 16 * s,
            backgroundColor: card,
            borderRadius: 42 * s,
            minHeight: 59 * s,
            borderWidth: 1.5,
            padding: 5 * s,
            paddingLeft: 24 * s,
          }}
        >
          <Svg
            width={29 * s}
            height={29 * s}
            style={{ position: "absolute", left: -15 * s, top: -17 * s }}
            viewBox="0 0 30 30"
          >
            <Path
              d="M13 26L2 23M16 18L7 9M24 13L20 2"
              stroke={blue}
              strokeWidth={3.5}
              strokeLinecap="round"
            />
          </Svg>
          <TextInput
            accessibilityLabel="Ask Aero anything"
            placeholder="Ask Aero anything..."
            placeholderTextColor="#807D7E"
            value={input}
            onChangeText={edit}
            maxLength={400}
            returnKeyType="send"
            onFocus={() =>
              setTimeout(
                () => scroll.current?.scrollToEnd({ animated: !quiet }),
                300,
              )
            }
            onSubmitEditing={() => ask(input)}
            style={{
              fontFamily: "regular",
              fontSize: 17 * s,
              color: ink,
              flex: 1,
              minHeight: 44,
              padding: 0,
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              input.trim() ? "Send question" : "Open chat and voice controls"
            }
            onPress={() => {
              if (input.trim()) ask(input);
              else {
                Keyboard.dismiss();
                if (!quiet) tick();
                start();
              }
            }}
            style={({ pressed }) => ({
              width: 51 * s,
              height: 45 * s,
              backgroundColor: blue,
              borderRadius: 30,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <I name="send" size={21 * s} color="white" />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
