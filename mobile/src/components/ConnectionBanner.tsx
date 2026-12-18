import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Wifi, WifiOff } from "lucide-react-native";
import { Text } from "../i18n/Text";
import Tap from "./Tap";
import { checkConnection, isOnline, onConnectionChange } from "../api/client";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { fontSize, fontWeight, radius, spacing } from "../theme/theme";
import { useReducedMotion } from "../hooks/useReducedMotion";

// A small bar at the top while Alibe can't be reached, so a dropped signal
// reads as "no connection" and never as "no chats" or "no matches". It checks
// again by itself every few seconds, and says "Back online" briefly when the
// connection returns. Taps pass through everywhere except the bar itself.
const CHECK_EVERY_MS = 5000;
const BACK_ONLINE_MS = 2200;
// White text needs the deeper green in both themes.
const BACK_ONLINE_GREEN = "#157F44";
const useNativeDriver = Platform.OS !== "web";

type State = "online" | "offline" | "back";

export default function ConnectionBanner() {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [state, setState] = useState<State>(isOnline() ? "online" : "offline");
  const [checking, setChecking] = useState(false);
  const shown = useRef(new Animated.Value(0)).current;

  useEffect(
    () =>
      onConnectionChange((online) => {
        setState((s) => (online ? (s === "offline" ? "back" : s) : "offline"));
      }),
    []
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

  // "Back online" stays for a moment, then the bar leaves.
  useEffect(() => {
    if (state !== "back") return;
    const timer = setTimeout(() => setState("online"), BACK_ONLINE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    const to = state === "online" ? 0 : 1;
    if (reduceMotion) return shown.setValue(to);
    Animated.timing(shown, { toValue: to, duration: to ? 260 : 200, easing: Easing.out(Easing.cubic), useNativeDriver }).start();
  }, [state, reduceMotion, shown]);

  const tryNow = async () => {
    setChecking(true);
    await checkConnection();
    setChecking(false);
  };

  const offline = state === "offline";
  return (
    <Animated.View
      pointerEvents={state === "online" ? "none" : "box-none"}
      style={[
        styles.host,
        { top: insets.top + spacing.sm, opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }] },
      ]}
    >
      <View style={[styles.bar, !offline && { backgroundColor: BACK_ONLINE_GREEN }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
        {offline ? <WifiOff size={16} color={colors.inverseText} strokeWidth={2.4} /> : <Wifi size={16} color="#fff" strokeWidth={2.4} />}
        <Text style={[styles.text, !offline && { color: "#fff" }]} numberOfLines={2}>
          {offline ? "No connection. We'll keep trying." : "Back online"}
        </Text>
        {offline && (
          <Tap onPress={tryNow} disabled={checking} style={styles.action} accessibilityRole="button" accessibilityLabel="Try to connect now">
            <Text style={styles.actionText}>{checking ? "Trying…" : "Try now"}</Text>
          </Tap>
        )}
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  host: { position: "absolute", left: 0, right: 0, alignItems: "center", paddingHorizontal: spacing.md, zIndex: 1500 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    maxWidth: 440,
    backgroundColor: colors.text,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    minHeight: 44,
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  text: { flexShrink: 1, color: colors.inverseText, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  action: { paddingHorizontal: spacing.sm + 4, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: `${colors.inverseText}29` },
  actionText: { color: colors.inverseText, fontSize: fontSize.sm, fontWeight: fontWeight.bold },
}));
