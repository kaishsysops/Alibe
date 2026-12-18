import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Wifi, WifiOff } from "lucide-react-native";
import { Text } from "../i18n/Text";
import Tap from "./Tap";
import { checkConnection, isOnline, onConnectionChange } from "../api/client";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { fontSize, fontWeight, radius, spacing } from "../theme/theme";
import { animateLayout } from "./Motion";
import { useReducedMotion } from "../hooks/useReducedMotion";

// A strip across the top while Alibe can't be reached, so a dropped signal
// reads as "no connection" and never as "no chats" or "no matches". It
// pushes the screen down rather than covering its title: while it shows, the
// screens below are told the top safe area is already taken (the strip
// covers the status bar). It checks again by itself every few seconds, and
// says "Back online" briefly when the connection returns.
const CHECK_EVERY_MS = 5000;
const BACK_ONLINE_MS = 2200;
// White text needs the deeper green in both themes.
const BACK_ONLINE_GREEN = "#157F44";
const useNativeDriver = Platform.OS !== "web";

type State = "online" | "offline" | "back";

export default function ConnectionBanner({ children }: { children: React.ReactNode }) {
  const { colors, scheme } = useTheme();
  const isDark = scheme === "dark";
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [state, setState] = useState<State>(isOnline() ? "online" : "offline");
  const [checking, setChecking] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;

  const change = (next: State) => {
    if (!reduceMotion) animateLayout();
    setState(next);
  };

  useEffect(
    () =>
      onConnectionChange((online) => {
        setState((s) => {
          const next: State = online ? (s === "offline" ? "back" : s) : "offline";
          if (next !== s && !reduceMotion) animateLayout();
          return next;
        });
      }),
    [reduceMotion]
  );

  // On the web the browser knows sooner than our requests do.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const goOnline = () => void checkConnection();
    window.addEventListener("online", goOnline);
    return () => window.removeEventListener("online", goOnline);
  }, []);

  // While offline, keep checking quietly.
  useEffect(() => {
    if (state !== "offline") return;
    const timer = setInterval(() => void checkConnection(), CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [state]);

  // "Back online" stays for a moment, then the strip leaves.
  useEffect(() => {
    if (state !== "back") return;
    const timer = setTimeout(() => change("online"), BACK_ONLINE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // The words cross-fade when the strip turns from "offline" to "back online".
  useEffect(() => {
    if (state === "online") return;
    if (reduceMotion) return fade.setValue(1);
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver }).start();
  }, [state, reduceMotion, fade]);

  const tryNow = async () => {
    setChecking(true);
    await checkConnection();
    setChecking(false);
  };

  const shown = state !== "online";
  const offline = state === "offline";
  const background = offline ? colors.text : BACK_ONLINE_GREEN;
  const ink = offline ? colors.inverseText : "#fff";
  // Light status bar text on the dark strip, dark on the light one (dark mode).
  const barStyle = offline ? (isDark ? "dark" : "light") : "light";
  // The same tree whether or not the strip shows, so the screens below never
  // remount (and lose their place) when the connection comes and goes.
  return (
    <View style={styles.column}>
      {shown && <StatusBar style={barStyle} />}
      {shown && (
      <View style={[styles.strip, { backgroundColor: background, paddingTop: insets.top + spacing.xs }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Animated.View style={[styles.row, { opacity: fade }]}>
          {offline ? <WifiOff size={16} color={ink} strokeWidth={2.4} /> : <Wifi size={16} color={ink} strokeWidth={2.4} />}
          <Text style={[styles.text, { color: ink }]} numberOfLines={2}>
            {offline ? "No connection. We'll keep trying." : "Back online"}
          </Text>
          {offline && (
            <Tap onPress={tryNow} disabled={checking} style={[styles.action, { backgroundColor: `${ink}29` }]} accessibilityRole="button" accessibilityLabel="Try to connect now">
              <Text style={[styles.actionText, { color: ink }]}>{checking ? "Trying…" : "Try now"}</Text>
            </Tap>
          )}
        </Animated.View>
      </View>
      )}
      <SafeAreaInsetsContext.Provider value={shown ? { ...insets, top: 0 } : insets}>
        <View style={styles.column}>{children}</View>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  column: { flex: 1 },
  strip: { paddingBottom: spacing.sm, paddingHorizontal: spacing.md, zIndex: 1500 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, minHeight: 32, alignSelf: "center", maxWidth: 560, width: "100%" },
  text: { flexShrink: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  action: { marginStart: "auto", paddingHorizontal: spacing.sm + 4, paddingVertical: 6, borderRadius: radius.pill },
  actionText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold },
}));
