import { AskProvider } from "../AskAero";
import React from "react";
import { Stack } from "expo-router";
import {
  useFonts,
  SpaceGrotesk_700Bold,
  SpaceGrotesk_500Medium,
} from "@expo-google-fonts/space-grotesk";
import { StatusBar } from "expo-status-bar";
import { Provider } from "../state";
import { paper } from "../ui";
export default function Layout() {
  const [ok, error] = useFonts({
    bold: SpaceGrotesk_700Bold,
    regular: SpaceGrotesk_500Medium,
  });
  if (!ok && !error) return null;
  return (
    <Provider>
      <AskProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: paper },
            animation: "fade_from_bottom",
            animationDuration: 210,
          }}
        />
      </AskProvider>
    </Provider>
  );
}
