import { WelcomeAero } from "./CopilotWelcome";
import React, { useEffect, useRef, useState } from "react";
import Storage from "@react-native-async-storage/async-storage";
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import { requireOptionalNativeModule } from "expo";
import * as Speech from "expo-speech";
import { useApp } from "./state";
import { post, room } from "./model";
import { T, I, Aero, Tap, edge, blue, ink, paper, lilac, row } from "./ui";
import { Float, tick, useQuiet } from "./forecastMotion";

const voice = requireOptionalNativeModule<
  typeof import("expo-speech-recognition").ExpoSpeechRecognitionModule
>("ExpoSpeechRecognition");
const prompts = [
  "Open my window now?",
  "Why is it stuffy?",
  "Can I improve my air without buying anything?",
  "Save electricity tonight",
  "What if 3 more people enter?",
  "Best time to ventilate?",
  "How sure are you?",
  "Recalculate Cheapest",
];
const loading = [
  "Checking the breeze…",
  "Crunching a little air science…",
  "Aero’s on it!",
];
type Message = { text: string; me?: boolean; topic?: string; source?: string };
function stopVoice() {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.speechSynthesis)
    window.speechSynthesis.cancel();
  else void Speech.stop().catch(() => {});
}
function speakReply(text: string, fail: () => void) {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onerror = fail;
    window.speechSynthesis.speak(utterance);
  } else {
    Speech.speak(text, { onError: fail });
  }
}
function Typing({ quiet }: { quiet: boolean }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const [i, next] = useState(0);
  useEffect(() => {
    if (quiet) {
      opacity.setValue(1);
      return;
    }
    const fade = (toValue: number) =>
      Animated.timing(opacity, {
        toValue,
        duration: 570,
        useNativeDriver: true,
      });
    const pulse = Animated.loop(Animated.sequence([fade(0.45), fade(1)]));
    pulse.start();
    const id = setInterval(() => next((n) => (n + 1) % loading.length), 2280);
    return () => {
      pulse.stop();
      clearInterval(id);
    };
  }, [quiet, opacity]);
  return (
    <Animated.View accessibilityLiveRegion="polite" style={{ opacity }}>
      <T color={blue}>{loading[i]}</T>
    </Animated.View>
  );
}
export function Copilot() {
  const { d, user } = useApp();
  const key = JSON.stringify([user.email || "guest", d.name]);
  return <Conversation key={key} conversationKey={key} open />;
}
function Conversation({ open, conversationKey }: { open: boolean; conversationKey: string }) {
  const { d, user, plan, forecast, demo, stale } =
    useApp();
  const [messages, write] = useState<Message[]>([]),
    [historyReady, ready] = useState(false),
    [input, edit] = useState(""),
    [busy, wait] = useState(false),
    [spoken, speak] = useState(false),
    [listening, listen] = useState(false),
    [notice, notify] = useState(""),
    [retry, retryWith] = useState("");
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    field = useRef<React.ComponentRef<typeof TextInput>>(null),
    pending = useRef<AbortController | null>(null),
    topic = useRef<string | undefined>(undefined),
    speaking = useRef(false),
    recording = useRef(false);
  const quiet = useQuiet();
  const storageKey = "aero.chat.v1." + conversationKey;
  const suggestions = [
    ...(plan?.actions.some((a) => a.type === "window")
      ? ["What if I open the window for 30 minutes?"]
      : ["What if I open the window for 15 minutes?"]),
    ...(d.filter === "Yes" ? ["My purifier and appliances"] : []),
    ...prompts.filter(
      (q) => !(q === "Recalculate Cheapest" && user.mode === "Cheapest"),
    ),
  ];
  const unavailable = !plan || !forecast || stale;
  useEffect(() => {
    let active = true;
    ready(false);
    Storage.getItem(storageKey)
      .then((raw) => {
        let saved: Message[] = [];
        try {
          const value = raw ? JSON.parse(raw) : [];
          if (Array.isArray(value))
            saved = value.filter((m) => m && typeof m.text === "string" && (m.me === undefined || typeof m.me === "boolean")).slice(-40);
        } catch { /* Ignore a corrupt conversation record. */ }
        if (active) {
          write(saved);
          topic.current = [...saved].reverse().find((m) => !m.me && m.topic)?.topic;
        }
      })
      .catch(() => { if (active) notify("Saved chat history could not be loaded."); })
      .finally(() => { if (active) ready(true); });
    return () => { active = false; };
  }, [storageKey]);
  useEffect(() => {
    if (!historyReady) return;
    Storage.setItem(storageKey, JSON.stringify(messages.slice(-40))).catch(() =>
      notify("Chat history could not be saved on this device."),
    );
  }, [messages, historyReady, storageKey]);
  useEffect(() => {
    return () => {
      pending.current?.abort();
      pending.current = null;
      wait(false);
      stopVoice();
    };
  }, [open]);
  useEffect(() => {
    if (!open || !voice) return;
    const subs = [
      voice.addListener("result", (e) => {
        if (recording.current && e.results[0])
          edit(e.results[0].transcript.slice(0, 400));
      }),
      voice.addListener("error", () => {
        notify("I couldn’t hear that. Try again or type.");
        recording.current = false;
        listen(false);
      }),
      voice.addListener("end", () => {
        recording.current = false;
        listen(false);
      }),
    ];
    return () => {
      subs.forEach((s) => s.remove());
      if (recording.current) voice.abort();
      recording.current = false;
      listen(false);
    };
  }, [open]);
  async function mic() {
    notify("");
    if (!voice || !voice.isRecognitionAvailable()) {
      notify(
        "Use your keyboard mic for dictation. In-app recording needs a native build with speech recognition.",
      );
      field.current?.focus();
      return;
    }
    if (recording.current) {
      voice.stop();
      return;
    }
    try {
      recording.current = true;
      listen(true);
      await Speech.stop();
      const permission = await voice.requestPermissionsAsync();
      if (!recording.current) return;
      if (!permission.granted) {
        notify(
          "Microphone or speech access denied. Allow it in Settings or type instead.",
        );
        listen(false);
        recording.current = false;
        return;
      }
      voice.start({ lang: "en-US", interimResults: true, continuous: false });
    } catch {
      recording.current = false;
      listen(false);
      notify("Dictation unavailable. You can still type.");
    }
  }
  async function send(raw: string) {
    const q = raw.trim();
    if (!q || pending.current || unavailable || listening || !historyReady) return;
    const controller = new AbortController();
    pending.current = controller;
    notify("");
    retryWith("");
    wait(true);
    edit("");
    if (!quiet) tick();
    write((old) => [...old.slice(-38), { text: q, me: true }]);
    try {
      const a = user.afford;
      const response = await post("chat", {
        message: q,
        room: room(d),
        plan,
        forecast,
        preferences: {
          planning_mode: a.noSpend || a.willing === false ? "no_purchase" : a.willing ? "affordable_alternatives" : "current_equipment",
          owns_purifier: a.ownsPurifier,
          has_table_fan: a.hasFan,
          has_exhaust_fan: a.hasExhaust,
          willing_to_purchase: a.willing,
          budget: a.budget.trim() ? Number(a.budget) : null,
          currency: a.currency,
          prefer_no_cost: a.noSpend,
        },
        history: messages.slice(-12).map((m) => ({ role: m.me ? "user" as const : "assistant" as const, content: m.text.slice(0, 2000) })),
        previous_topic: topic.current,
        reference_time: new Date().toISOString(),
        demo_weather: demo,
        stale,
        include_solutions: true,
      }, controller.signal);
      if (controller.signal.aborted) return;
      topic.current = response.topic;
      write((old) => [...old, { text: response.answer, topic: response.topic, source: response.source === "llm_provider" ? response.provider ?? "AI provider" : "Fresco grounded response" }].slice(-40));
      if (speaking.current) {
        if (!controller.signal.aborted && speaking.current)
          speakReply((demo ? "Using synthetic weather. " : "") + response.answer, () => notify("Speech unavailable."));
      }
    } catch {
      if (!controller.signal.aborted) {
        notify("I couldn’t verify that result. Check your connection.");
        retryWith(q);
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        wait(false);
      }
    }
  }
  return (
    <KeyboardAvoidingView
      style={styles.page}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={styles.header}>
        <View style={styles.brand}>
          <Image source={require("./fresco-logo.png")} resizeMode="contain" style={{ width: 78, height: 40 }} />
          <T size={24} color="#4F55E8">
            Fresco
          </T>
        </View>
        <View style={styles.headerActions}>
          <Tap
            label={spoken ? "Mute replies" : "Speak replies"}
            style={styles.headerButton}
            on={() => {
              speaking.current = !spoken;
              speak(!spoken);
              if (spoken) stopVoice();
            }}
          >
            <I name="bell" size={24} />
            <View style={styles.notificationDot} />
          </Tap>
          <Tap label="Open profile" style={styles.headerButton} on={() => {}}>
            <I name="user" size={23} />
          </Tap>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() =>
          scroll.current?.scrollToEnd({ animated: !quiet })
        }
        contentContainerStyle={styles.content}
      >
        {messages.length === 0 ? (
          <>
            <View style={styles.intro}>
              <T size={48}>Hey, Aero!</T>
              <T size={21} soft>
                Personal air guardian.
              </T>
            </View>

            <View style={styles.hero}>
              <View style={styles.heroAccent} />
              <View style={styles.speechBubble}>
                <T size={25}>How can I help{"\n"}your room today?</T>
              </View>
              <Image
                source={require("./copilot-aero.png")}
                style={styles.heroImage}
                resizeMode="contain"
              />
            </View>

            <View style={styles.quickList}>
              {[
                {
                  icon: "columns" as const,
                  text: "Should I open my window?",
                  prompt: "Should I open my window?",
                },
                {
                  icon: "moon" as const,
                  text: "Get my room ready for sleep",
                  prompt: "Get my room ready for sleep",
                },
                {
                  icon: "feather" as const,
                  text: "How can I save energy?",
                  prompt: "How can I save energy?",
                },
              ].map((item) => (
                <Tap
                  key={item.text}
                  label={item.text}
                  style={styles.quickCard}
                  on={() => send(item.prompt)}
                >
                  <View style={styles.quickIcon}>
                    <I name={item.icon} size={29} color={blue} />
                  </View>
                  <T size={21}>{item.text}</T>
                  <I name="chevron-right" size={28} color={blue} />
                </Tap>
              ))}
            </View>
          </>
        ) : (
          <View style={styles.messages}>
            {messages.map((m, i) => (
              <View
                key={i}
                style={[
                  styles.message,
                  m.me ? styles.myMessage : styles.aeroMessage,
                ]}
              >
                <T soft={!m.me} color={m.me ? paper : ink} size={15}>
                  {m.text}
                </T>
                {!m.me && m.source && <T size={10} soft>{m.source}</T>}
              </View>
            ))}
            {busy && <Typing quiet={quiet} />}
            {!!notice && <T size={14}>{notice}</T>}
            {!!retry && (
              <Tap on={() => send(retry)}>
                <T color={blue}>Try again</T>
              </Tap>
            )}
          </View>
        )}
      </ScrollView>

      <View style={styles.composerWrap}>
        <View style={styles.composer}>
          <TextInput
            ref={field}
            accessibilityLabel="Question for Aero"
            placeholder={listening ? "Listening…" : "Ask Aero anything..."}
            placeholderTextColor="#77777D"
            style={styles.input}
            value={input}
            maxLength={400}
            onChangeText={edit}
            onSubmitEditing={() => send(input)}
            returnKeyType="send"
          />
              <Pressable
            accessibilityLabel="Send question"
            accessibilityRole="button"
            disabled={busy || unavailable || listening || !historyReady || !input.trim()}
            style={[
              styles.send,
              (!input.trim() || busy || unavailable) && styles.sendDisabled,
            ]}
            onPress={() => send(input)}
          >
            <I name="send" size={25} color={paper} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  page: {
    flex: 1,
    width: "100%",
    maxWidth: 620,
    alignSelf: "center",
    backgroundColor: paper,
  },
  header: {
    height: 74,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    borderColor: ink,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: paper,
  },
  notificationDot: {
    position: "absolute",
    right: 5,
    top: 5,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: "#FF5A88",
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 16,
  },
  intro: {
    height: 78,
    justifyContent: "center",
  },
  hero: {
    height: 205,
    marginHorizontal: -16,
  },
  heroAccent: {
    position: "absolute",
    left: 18,
    right: 12,
    top: 45,
    height: 125,
    borderTopLeftRadius: 110,
    borderTopRightRadius: 70,
    borderBottomLeftRadius: 70,
    borderBottomRightRadius: 110,
    backgroundColor: "#BBBDF8",
  },
  speechBubble: {
    position: "absolute",
    left: 22,
    bottom: 22,
    zIndex: 3,
    width: 220,
    minHeight: 82,
    borderWidth: 2,
    borderColor: ink,
    borderRadius: 34,
    backgroundColor: paper,
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  heroImage: {
    position: "absolute",
    right: 0,
    bottom: -5,
    zIndex: 2,
    width: 235,
    height: 205,
  },
  quickList: {
    gap: 10,
    marginTop: 8,
  },
  quickCard: {
    height: 69,
    borderWidth: 2,
    borderColor: ink,
    borderRadius: 38,
    backgroundColor: paper,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    gap: 12,
  },
  quickIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#E4D9F4",
    alignItems: "center",
    justifyContent: "center",
  },
  composerWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
  },
  composer: {
    height: 70,
    borderWidth: 2,
    borderColor: ink,
    borderRadius: 36,
    backgroundColor: paper,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 32,
    paddingRight: 7,
  },
  input: {
    flex: 1,
    height: 64,
    fontFamily: "regular",
    color: ink,
    fontSize: 21,
  },
  send: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#4F55E8",
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: {
    backgroundColor: "#4F55E8",
  },
  messages: {
    flex: 1,
    gap: 12,
    paddingTop: 8,
  },
  message: {
    borderWidth: 2,
    borderColor: ink,
    padding: 12,
    maxWidth: "88%",
  },
  myMessage: {
    alignSelf: "flex-end",
    backgroundColor: blue,
    borderBottomRightRadius: 5,
    borderRadius: 20,
  },
  aeroMessage: {
    alignSelf: "flex-start",
    backgroundColor: lilac,
    borderBottomLeftRadius: 5,
    borderRadius: 20,
  },
  icon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  round: { borderWidth: 2, borderRadius: 30, borderColor: ink },
});

function Spark({ data }: { data: number[] }) {
  const low = Math.min(...data),
    span = Math.max(0.001, Math.max(...data) - low);
  const line =
    "M" +
    data
      .map(
        (v, i) =>
          2 +
          (296 * i) / (data.length - 1) +
          " " +
          (46 - ((v - low) * 42) / span),
      )
      .join("L");
  return (
    <Svg
      width="100%"
      height={52}
      viewBox="0 0 300 52"
      preserveAspectRatio="none"
    >
      <Path d={line + "L298 51L2 51Z"} fill={lilac} />
      <Path d={line} fill="none" stroke={blue} strokeWidth={3} />
    </Svg>
  );
}
