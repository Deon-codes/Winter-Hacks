import { useEffect, useState } from "react";
import { Alert, Platform, Linking } from "react-native";
import { router, useRootNavigationState } from "expo-router";
import * as N from "expo-notifications";
import { isRunningInExpoGo } from "expo";
import { useApp } from "./state";
import { Prefs, reminders } from "./schedule";
// Expo Go owns the Android channels and can reject custom channel creation.
const channel = Platform.OS === "android" && !isRunningInExpoGo() ? "aero-plan" : undefined;
async function prepareChannel() {
  if (!channel) return;
  const result = await N.setNotificationChannelAsync(channel, {
    name: "Room reminders",
    importance: N.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 200, 250],
    lightColor: "#494FE4",
  });
  if (result?.importance === N.AndroidImportance.NONE)
    throw Error("Room reminders are disabled in Android settings.");
}
N.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
export async function authorize() {
  try {
    await prepareChannel();
    const state = await N.getPermissionsAsync();
    if (
      state.granted ||
      (state.canAskAgain && (await N.requestPermissionsAsync()).granted)
    )
      return true;
    Alert.alert(
      "Notifications are off",
      "Allow Fresco notifications in your device settings.",
      [
        { text: "Cancel" },
        { text: "Settings", onPress: () => void Linking.openSettings() },
      ],
    );
  } catch (error) {
    console.warn("Reminder setup failed", error);
    Alert.alert(
      "Notifications unavailable",
      "Could not set up room reminders. Check your notification settings.",
    );
  }
  return false;
}
export async function sendTestNotification(): Promise<"sent" | "unsupported" | "denied"> {
  if (Platform.OS === "web") return "unsupported";
  if (!(await authorize())) return "denied";
  await N.scheduleNotificationAsync({
    content: {
      title: "Fresco notification test",
      body: "Notifications are working on this device.",
      data: { page: "Plan" },
    },
    trigger: channel ? { channelId: channel } : null,
  });
  return "sent";
}
let queue = Promise.resolve();
async function sync(p: Prefs) {
  const queued = await N.getAllScheduledNotificationsAsync();
  const desired = reminders(p, Date.now(), Platform.OS === "ios" ? 60 : 128);
  const enabled = desired.length && (await N.getPermissionsAsync()).granted;
  if (enabled) await prepareChannel();
  const jobs = new Map(
    (enabled ? desired : []).map((item) => ["aero-" + item.time, item]),
  );
  for (const item of queued) {
    if (!item.identifier.startsWith("aero-")) continue;
    if (jobs.get(item.identifier)?.body === item.content.body)
      jobs.delete(item.identifier);
    else await N.cancelScheduledNotificationAsync(item.identifier);
  }
  for (const [identifier, item] of jobs) {
    if (item.time <= Date.now()) continue;
    await N.scheduleNotificationAsync({
      identifier,
      content: {
        title: "Fresco · My Plan",
        body: item.body,
        data: { page: "Plan" },
      },
      trigger: {
        type: N.SchedulableTriggerInputTypes.DATE,
        date: new Date(item.time),
        ...(channel ? { channelId: channel } : {}),
      },
    });
  }
  if (desired.length && !enabled) throw Error("Permissions are off");
}
export function ReminderSync() {
  const { ready, user, now } = useApp(),
    nav = useRootNavigationState(),
    response = N.useLastNotificationResponse();
  const [warning, show] = useState(false);
  const bucket = Math.floor(now / 900000);
  useEffect(() => {
    if (!ready) return;
    const prefs = user.signed ? (user.preferences ?? {}) : {};
    queue = queue
      .then(() => sync(prefs))
      .then(() => show(false))
      .catch(() => {
        if (
          !warning &&
          (prefs.enabled ||
            Object.values(prefs.notes ?? {}).some((n) => n.at > Date.now()))
        )
          Alert.alert(
            "Reminders unavailable",
            "Check notification access and reopen the app.",
          );
        show(true);
      });
  }, [ready, user.preferences, user.signed, bucket]);
  useEffect(() => {
    if (
      ready &&
      nav?.key &&
      response?.notification.request.content.data?.page === "Plan" &&
      user.signed
    ) {
      N.clearLastNotificationResponse();
      router.replace("/Plan");
    }
  }, [ready, nav?.key, response, user.signed]);
  return null;
}
