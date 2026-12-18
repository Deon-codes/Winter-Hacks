import React from "react";
import {
  Text,
  Pressable,
  View,
  TextInput,
  StyleSheet,
  ViewStyle,
  KeyboardTypeOptions,
} from "react-native";
import Svg, { Path, Circle, G, Ellipse } from "react-native-svg";
import Feather from "@expo/vector-icons/Feather";
export const blue = "#494FE4",
  ink = "#111111",
  paper = "#F8F5ED",
  lilac = "#B8BAF5";
export const row: ViewStyle = {
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
};
export const edge: ViewStyle = {
  borderWidth: 2,
  borderColor: ink,
  borderRadius: 21,
};
type Kids = { children: React.ReactNode };
export function T({
  children,
  size = 16,
  color = ink,
  soft = false,
  center = false,
}: Kids & { size?: number; color?: string; soft?: boolean; center?: boolean }) {
  return (
    <Text
      accessibilityRole={size >= 30 ? "header" : undefined}
      style={{
        fontFamily: soft ? "regular" : "bold",
        fontSize: size,
        color,
        letterSpacing: size > 25 ? -1.4 : -0.25,
        textAlign: center ? "center" : "left",
        flexShrink: 1,
      }}
    >
      {children}
    </Text>
  );
}
export type Icon = React.ComponentProps<typeof Feather>["name"];
export function I({
  name,
  color = ink,
  size = 21,
}: {
  name: Icon;
  color?: string;
  size?: number;
}) {
  return <Feather name={name} size={size} color={color} />;
}
export function Tap({
  children,
  on,
  style,
  label,
  selected,
}: Kids & {
  on: () => void;
  style?: ViewStyle;
  label?: string;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={on}
      style={({ pressed }) => [
        { minHeight: 44, justifyContent: "center" },
        style,
        pressed && {
          transform: [{ translateY: 2 }, { scale: 0.98 }],
          opacity: 0.82,
        },
      ]}
    >
      {children}
    </Pressable>
  );
}
export function Card({
  children,
  bg = paper,
  style,
}: Kids & { bg?: string; style?: ViewStyle }) {
  return (
    <View style={{ marginBottom: 4, marginRight: 4, ...style }}>
      <View
        style={[
          StyleSheet.absoluteFill,
          edge,
          {
            backgroundColor: ink,
            transform: [{ translateX: 4 }, { translateY: 4 }],
          },
        ]}
      />
      <View
        style={[
          edge,
          { backgroundColor: bg, padding: 17, gap: 10, flexGrow: 1 },
        ]}
      >
        {children}
      </View>
    </View>
  );
}
export function B({
  title,
  on,
  bg = blue,
  icon = "arrow-up-right",
}: {
  title: string;
  on: () => void;
  bg?: string;
  icon?: Icon;
}) {
  const color = bg === blue || bg === ink ? paper : ink;
  return (
    <Tap on={on}>
      <Card bg={bg}>
        <View style={[row, { justifyContent: "space-between" }]}>
          <T color={color} size={18}>
            {title}
          </T>
          <I color={color} name={icon} />
        </View>
      </Card>
    </Tap>
  );
}
export function Pick<S extends string>({
  list,
  value,
  on,
}: {
  list: readonly S[];
  value: S;
  on: (s: S) => void;
}) {
  return (
    <View style={{ ...row, flexWrap: "wrap", gap: 6 }}>
      {list.map((s) => (
        <Tap
          key={s}
          selected={s === value}
          on={() => on(s)}
          style={{
            ...edge,
            flexGrow: 1,
            paddingHorizontal: 9,
            backgroundColor: s === value ? ink : paper,
          }}
        >
          <T center size={14} color={s === value ? paper : ink}>
            {s}
          </T>
        </Tap>
      ))}
    </View>
  );
}
export function Field({
  title,
  value,
  on,
  keyboardType = "default",
}: {
  title: string;
  value: string;
  on: (s: string) => void;
  keyboardType?: KeyboardTypeOptions;
}) {
  return (
    <View style={{ gap: 6 }}>
      <T>{title}</T>
      <TextInput
        accessibilityLabel={title}
        autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
        keyboardType={keyboardType}
        value={value}
        onChangeText={on}
        style={{
          ...edge,
          borderRadius: 14,
          padding: 13,
          fontFamily: "bold",
          fontSize: 19,
          color: ink,
          backgroundColor: paper,
        }}
      />
    </View>
  );
}
export function Aero({ mood = 0 }: { mood?: number }) {
  return (
    <Svg
      accessible
      accessibilityLabel="Aero the cloud aviator"
      width="100%"
      height="100%"
      viewBox="0 0 280 224"
    >
      <G
        stroke={ink}
        strokeWidth={3.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill={paper}
      >
        <Path d="M30 41Q43 41 45 22Q47 41 61 41Q47 44 45 60Q42 44 30 41ZM222 51Q236 49 238 29Q241 49 256 51Q241 53 238 72Q236 53 222 51Z" />
        <Path
          fill={blue}
          d="M133 159Q98 225 25 181L51 170L37 147Q76 178 109 151ZM120 164Q120 209 66 216L76 199L60 194L99 159Z"
        />
        <Path
          fill={ink}
          d="M65 109C42 52 113 36 128 60C157 2 226 44 214 99C272 114 238 187 199 171Q165 207 124 178C71 210 23 141 65 109Z"
        />
        <G transform="rotate(-8 140 115)">
          <Path
            fill={blue}
            d="M81 144Q131 169 192 149Q219 180 156 187Q85 190 81 144Z"
          />
          <Path d="M62 103C38 62 86 33 116 55C143 -2 223 34 210 94C268 107 237 181 195 161Q165 194 125 168C68 193 18 131 62 103Z" />
          <Path
            fill={blue}
            d="M58 95L98 88V115L58 114ZM198 87L214 88L220 106L202 112Z"
          />
          <Path
            fill={blue}
            d="M81 98Q81 75 108 74L186 74Q214 75 212 100Q208 137 176 128Q157 124 153 108Q147 100 142 111Q137 132 111 131Q81 131 81 98Z"
          />
          {[114, 181].map((x) => (
            <G key={x} transform={"translate(" + x + " 101)"}>
              <Ellipse rx="23" ry="20" fill={lilac} />
              <Path d="M-15 -4L-9 -10M-8 -2L-3 -7" stroke={paper} />
              {mood === 1 || (mood === 0 && x === 181) ? (
                <Path d="M-4 5Q2 -5 9 5" fill="none" />
              ) : (
                <Ellipse cx={3} cy={2} rx={3} ry={7} fill={ink} />
              )}
            </G>
          ))}
          <Path
            fill={mood === 2 ? ink : paper}
            d={
              mood === 2
                ? "M143 142a5 6 0 1 0 10 0a5 6 0 1 0 -10 0"
                : "M136 136Q147 155 160 136Q147 140 136 136Z"
            }
          />
          <Path stroke={lilac} strokeWidth={6} d="M106 142h11M180 142h11" />
        </G>
        <Path d="M20 105h17M9 118h19M245 175h17M243 186h8" stroke={ink} />
      </G>
    </Svg>
  );
}
