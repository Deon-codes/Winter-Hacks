import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { requireOptionalNativeModule } from "expo";
import * as Speech from "expo-speech";
import { createAssistant, Reply } from "./aeroAssistant";
import { useApp } from "./state";
import { post, request } from "./model";
import { T, I, Aero, Tap, edge, blue, ink, paper, lilac, row } from "./ui";
import { Float, tick, useQuiet } from "./forecastMotion";

const assistant = createAssistant({ post, request });
const voice = requireOptionalNativeModule<
  typeof import("expo-speech-recognition").ExpoSpeechRecognitionModule
>("ExpoSpeechRecognition");
const openChat = createContext(() => {});
const suggestions = [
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
type Message = { text: string; me?: boolean };
export function AskButton() {
  const open = useContext(openChat),
    quiet = useQuiet();
  return (
    <View style={{ position: "absolute", bottom: 12, right: 17, zIndex: 5 }}>
      <Float quiet={quiet}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ask Aero"
          onPress={() => {
            if (!quiet) tick();
            open();
          }}
          style={{ width: 60, height: 60 }}
        >
          {({ pressed }) => (
            <>
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.round,
                  {
                    backgroundColor: ink,
                    top: 4,
                    left: 4,
                    right: -4,
                    bottom: -4,
                  },
                ]}
              />
              <View
                style={[
                  styles.round,
                  {
                    flex: 1,
                    backgroundColor: lilac,
                    transform:
                      pressed && !quiet
                        ? [{ translateY: 3 }, { translateX: 3 }]
                        : [],
                  },
                ]}
              >
                <Aero />
                <View
                  style={{
                    position: "absolute",
                    right: -5,
                    top: -4,
                    backgroundColor: blue,
                    borderRadius: 14,
                    borderWidth: 2,
                    padding: 3,
                  }}
                >
                  <I name="message-circle" size={13} color={paper} />
                </View>
              </View>
            </>
          )}
        </Pressable>
      </Float>
    </View>
  );
}
export function AskProvider({ children }: { children: React.ReactNode }) {
  const { d, user, demo } = useApp();
  const [open, set] = useState(false);
  useEffect(() => {
    if (!user.signed) set(false);
  }, [user.signed]);
  return (
    <openChat.Provider value={() => set(true)}>
      {children}
      {d && user.signed && (
        <Conversation
          key={JSON.stringify([d, user.mode, demo])}
          open={open}
          close={() => set(false)}
        />
      )}
    </openChat.Provider>
  );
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
function Conversation({ open, close }: { open: boolean; close: () => void }) {
  const { d, user, plan, forecast, demo, stale, error, refresh, time } =
    useApp();
  const [messages, write] = useState<Message[]>([]),
    [input, edit] = useState(""),
    [busy, wait] = useState(false),
    [full, expand] = useState(false),
    [spoken, speak] = useState(false),
    [listening, listen] = useState(false),
    [notice, notify] = useState(""),
    [retry, retryWith] = useState("");
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    field = useRef<React.ComponentRef<typeof TextInput>>(null),
    pending = useRef<AbortController | null>(null),
    topic = useRef<Reply["topic"] | undefined>(undefined),
    speaking = useRef(false),
    recording = useRef(false);
  const quiet = useQuiet(),
    insets = useSafeAreaInsets();
  const unavailable = !plan || !forecast || stale;
  const source = demo
    ? "Demo · synthetic weather"
    : (forecast?.metadata.source ?? "Forecast service");
  const status = stale
    ? "Stale plan"
    : !plan
      ? error
        ? "Plan unavailable"
        : "Loading plan…"
      : plan.confidence.level + " plan confidence";
  useEffect(() => {
    write([]);
    topic.current = undefined;
    retryWith("");
    notify("");
  }, [plan, stale]);
  useEffect(() => {
    return () => {
      pending.current?.abort();
      pending.current = null;
      wait(false);
      void Speech.stop().catch(() => {});
    };
  }, [open, plan, stale]);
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
    if (!q || pending.current || unavailable || listening) return;
    const controller = new AbortController();
    pending.current = controller;
    notify("");
    retryWith("");
    wait(true);
    edit("");
    if (!quiet) tick();
    write((old) => [...old.slice(-38), { text: q, me: true }]);
    try {
      const response = await assistant.answer(
        q,
        {
          d,
          plan,
          forecast,
          mode: user.mode,
          stale,
          demo,
          afford: user.afford,
        },
        topic.current,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      topic.current = response.topic;
      write((old) => [...old, { text: response.text }]);
      if (speaking.current) {
        void Speech.stop()
          .then(() => {
            if (!controller.signal.aborted && speaking.current)
              Speech.speak(
                (demo ? "Using synthetic weather. " : "") + response.text,
                { onError: () => notify("Speech unavailable.") },
              );
          })
          .catch(() => notify("Speech unavailable."));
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
    <Modal
      visible={open}
      transparent
      animationType={quiet ? "none" : "slide"}
      onRequestClose={close}
    >
      <KeyboardAvoidingView
        style={{
          flex: 1,
          justifyContent: "flex-end",
          paddingTop: insets.top + 8,
        }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Pressable
          accessibilityLabel="Dismiss Ask Aero"
          onPress={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: "#11111166" }]}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: paper,
            borderWidth: 2,
            borderColor: ink,
            borderTopLeftRadius: 30,
            borderTopRightRadius: 30,
            width: "100%",
            maxWidth: 620,
            alignSelf: "center",
            height: full ? "100%" : "78%",
            paddingHorizontal: 16,
            paddingBottom: Math.max(insets.bottom, 12),
            gap: 9,
          }}
        >
          <View style={{ ...row, marginTop: 8, gap: 5 }}>
            <View style={{ flex: 1 }}>
              <T size={22}>Hey, ask Aero!</T>
            </View>
            <Tap
              label={spoken ? "Mute replies" : "Speak replies"}
              selected={spoken}
              style={styles.icon}
              on={() => {
                speaking.current = !spoken;
                speak(!spoken);
                if (spoken) void Speech.stop().catch(() => {});
              }}
            >
              <I
                name={spoken ? "volume-2" : "volume-x"}
                color={spoken ? blue : ink}
              />
            </Tap>
            <Tap
              label={full ? "Collapse" : "Expand"}
              style={styles.icon}
              on={() => expand(!full)}
            >
              <I name={full ? "minimize-2" : "maximize-2"} />
            </Tap>
            <Tap label="Close" style={styles.icon} on={close}>
              <I name="x" />
            </Tap>
          </View>
          <View style={{ borderBottomWidth: 2, paddingBottom: 9 }}>
            <T size={14}>
              {d.name} · {user.mode}
            </T>
            <T size={12} color={blue}>
              {source} · {status}
            </T>
          </View>
          <ScrollView
            style={{ flex: 1 }}
            ref={scroll}
            onContentSizeChange={() =>
              scroll.current?.scrollToEnd({ animated: !quiet })
            }
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 12, paddingBottom: 5 }}
          >
            <View style={row}>
              <Float quiet={quiet}>
                <View style={{ width: 75, height: 65 }}>
                  <Aero
                    mood={unavailable || busy ? 2 : messages.length ? 1 : 0}
                  />
                </View>
              </Float>
              <View style={{ flex: 1 }}>
                <T size={16}>
                  {unavailable
                    ? stale
                      ? "Let’s refresh this forecast."
                      : error || "Fetching your plan…"
                    : "What’s in the air?"}
                </T>
                {!unavailable && (
                  <T soft size={13}>
                    Predictions from{" "}
                    {new Date(time).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    · no sensor readings
                  </T>
                )}
              </View>
            </View>
            {unavailable && (stale || error) && (
              <Tap on={refresh}>
                <T color={blue}>Retry plan ↗</T>
              </Tap>
            )}
            {messages.map((m, i) => (
              <View
                key={i}
                style={{
                  ...edge,
                  alignSelf: m.me ? "flex-end" : "flex-start",
                  maxWidth: "91%",
                  borderBottomRightRadius: m.me ? 4 : 21,
                  borderBottomLeftRadius: m.me ? 21 : 4,
                  padding: 12,
                  backgroundColor: m.me ? blue : lilac,
                }}
              >
                <T soft={!m.me} color={m.me ? paper : ink}>
                  {m.text}
                </T>
              </View>
            ))}
            {busy && <Typing quiet={quiet} />}
            {!!notice && <T size={14}>{notice}</T>}
            {!!retry && (
              <Tap on={() => send(retry)}>
                <T color={blue}>Try again ↗</T>
              </Tap>
            )}
          </ScrollView>
          {!unavailable && !busy && (
            <ScrollView
              horizontal
              style={{ flexGrow: 0 }}
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 8 }}
            >
              {suggestions.map((s) => (
                <Tap
                  key={s}
                  style={{
                    ...edge,
                    paddingHorizontal: 13,
                    backgroundColor: paper,
                  }}
                  on={() => send(s)}
                >
                  <T size={14}>{s}</T>
                </Tap>
              ))}
            </ScrollView>
          )}
          <View
            style={{
              ...row,
              ...edge,
              gap: 2,
              padding: 4,
              backgroundColor: paper,
              marginRight: 3,
              marginBottom: 3,
              boxShadow: "3px 3px 0px #111111",
            }}
          >
            <Tap
              label={listening ? "Stop listening" : "Dictate question"}
              style={styles.icon}
              on={mic}
            >
              <I
                name={listening ? "square" : "mic"}
                color={listening ? blue : ink}
              />
            </Tap>
            <TextInput
              ref={field}
              accessibilityLabel="Question for Aero"
              placeholder={listening ? "Listening…" : "Ask about your air"}
              placeholderTextColor="#575568"
              style={{
                flex: 1,
                fontFamily: "regular",
                color: ink,
                fontSize: 16,
                minHeight: 44,
              }}
              value={input}
              maxLength={400}
              onChangeText={edit}
              onFocus={() => expand(true)}
              onSubmitEditing={() => send(input)}
              returnKeyType="send"
            />
            <Pressable
              accessibilityLabel="Send question"
              accessibilityRole="button"
              disabled={busy || unavailable || listening || !input.trim()}
              style={[
                styles.icon,
                {
                  ...edge,
                  backgroundColor:
                    busy || unavailable || !input.trim() ? lilac : blue,
                },
              ]}
              onPress={() => send(input)}
            >
              <I
                name="arrow-up"
                color={busy || unavailable || !input.trim() ? ink : paper}
              />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  icon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  round: { borderWidth: 2, borderRadius: 30, borderColor: ink },
});
