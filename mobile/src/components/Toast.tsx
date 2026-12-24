import { tr } from "../i18n/LanguageContext";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Platform, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { Text } from "../i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckCircle2, XCircle, Info, X } from "lucide-react-native";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";
import { haptics } from "../utils/haptics";
import { useReducedMotion } from "../hooks/useReducedMotion";

type ToastKind = "success" | "error" | "info";
type ToastAction = { label: string; onPress: () => void };
type ToastItem = { id: number; kind: ToastKind; message: string; action?: ToastAction };

type ToastApi = {
  show: (kind: ToastKind, message: string, action?: ToastAction) => void;
  success: (message: string, action?: ToastAction) => void;
  error: (message: string, action?: ToastAction) => void;
  info: (message: string, action?: ToastAction) => void;
};

const ToastContext = createContext<ToastApi | undefined>(undefined);
const MAX_VISIBLE = 3;
// Long enough to read: a base plus time per character, longer for errors and
// for anything with a button (Undo) to reach.
const lifetime = (t: ToastItem) => Math.min(7000, 2600 + t.message.length * 35 + (t.kind === "error" ? 1200 : 0) + (t.action ? 2500 : 0));

// A dark bar at the bottom on phones (thumb reach, never over a screen's
// title), bottom centre on computers. Swipe it away; press and hold to keep
// it up while you read.
function ToastView({ item, onDone }: { item: ToastItem; onDone: (id: number) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const done = useCallback(() => onDone(item.id), [item.id, onDone]);
  const arm = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(done, lifetime(item));
  }, [done, item]);
  const hold = () => clearTimeout(timer.current);

  useEffect(() => {
    arm();
    AccessibilityInfo.announceForAccessibility?.(item.message);
    return () => clearTimeout(timer.current);
  }, []);

  const swipe = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .activeOffsetY([-12, 12])
    .onStart(() => runOnJS(hold)())
    .onUpdate((e) => {
      x.value = e.translationX;
      y.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      const away = Math.abs(e.translationX) > 80 || Math.abs(e.velocityX) > 600 || e.translationY > 40 || e.velocityY > 500;
      if (away) {
        const sideways = Math.abs(e.translationX) > e.translationY;
        if (sideways) x.value = withTiming(Math.sign(e.translationX || 1) * 500, { duration: 160 }, () => runOnJS(done)());
        else y.value = withTiming(160, { duration: 160 }, () => runOnJS(done)());
      } else {
        x.value = withSpring(0, { damping: 22, stiffness: 300 });
        y.value = withSpring(0, { damping: 22, stiffness: 300 });
        runOnJS(arm)();
      }
    });
  const dragged = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }],
    opacity: 1 - Math.min(0.6, Math.abs(x.value) / 400 + y.value / 200),
  }));

  const meta = {
    success: { Icon: CheckCircle2, color: colors.scheme === "dark" ? "#1F9D57" : "#4ADE80" },
    error: { Icon: XCircle, color: colors.scheme === "dark" ? "#D93A3A" : "#FF7A7A" },
    info: { Icon: Info, color: colors.scheme === "dark" ? colors.primaryText : "#FFB27A" },
  }[item.kind];

  return (
    <Animated.View
      entering={reduceMotion ? FadeIn.duration(120) : FadeInDown.duration(200).withInitialValues({ transform: [{ translateY: 14 }] })}
      exiting={FadeOut.duration(140)}
      layout={reduceMotion ? undefined : LinearTransition.springify().damping(24).stiffness(320)}
      style={styles.toast}
    >
      <GestureDetector gesture={swipe}>
        <Animated.View style={[styles.body, dragged]} accessibilityRole="alert" accessibilityLiveRegion="polite" onTouchStart={hold} onTouchEnd={arm} {...(Platform.OS === "web" ? ({ onMouseEnter: hold, onMouseLeave: arm } as object) : {})}>
          <meta.Icon size={20} color={meta.color} />
          <Text style={styles.message} numberOfLines={4}>
            {item.message}
          </Text>
          {item.action ? (
            <Text
              style={styles.action}
              onPress={() => {
                item.action?.onPress();
                done();
              }}
              accessibilityRole="button"
              suppressHighlighting
            >
              {item.action.label}
            </Text>
          ) : (
            <Text style={styles.close} onPress={done} accessibilityRole="button" accessibilityLabel="Dismiss" suppressHighlighting>
              <X size={16} color={styles.closeIcon.color as string} />
            </Text>
          )}
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const remove = useCallback((id: number) => setItems((prev) => prev.filter((t) => t.id !== id)), []);

  const api = useMemo<ToastApi>(() => {
    const show = (kind: ToastKind, raw: string, action?: ToastAction) => {
      // Toasts sit above the language provider: translate when shown.
      const message = tr(raw);
      setItems((prev) => {
        // The same message again (a network error twice): keep one, freshly
        // shown, instead of stacking copies.
        const rest = prev.filter((t) => t.message !== message);
        return [...rest, { id: nextId.current++, kind, message, action }].slice(-MAX_VISIBLE);
      });
    };
    return {
      show,
      // Every success and error toast also gives a native haptic on phones.
      success: (m, a) => (haptics.success(), show("success", m, a)),
      error: (m, a) => (haptics.error(), show("error", m, a)),
      info: (m, a) => show("info", m, a),
    };
  }, []);

  // Phones: above the floating tab bar. Computers: near the bottom edge.
  const wide = Platform.OS === "web" && width >= 900;
  const bottom = wide ? spacing.lg : insets.bottom + 92;

  return (
    <ToastContext.Provider value={api}>
      {children}
      <View pointerEvents="box-none" style={[styles.host, { bottom }]}>
        {items.map((item) => (
          <ToastView key={item.id} item={item} onDone={remove} />
        ))}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

// Always a dark bar (a light one in dark mode), so it stands apart from the
// page whatever is under it.
const useStyles = makeStyles((colors) => {
  const dark = colors.scheme === "dark";
  const bg = dark ? "#F4F1EE" : "#1E1B18";
  const ink = dark ? "#1E1B18" : "#FFFFFF";
  return {
    host: { position: "absolute", left: 0, right: 0, alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, zIndex: 1000, elevation: 40 },
    toast: { width: "100%", maxWidth: 460 },
    body: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm + 2,
      backgroundColor: bg,
      borderRadius: radius.md + 2,
      minHeight: 52,
      paddingVertical: spacing.sm + 2,
      paddingLeft: spacing.md,
      paddingRight: spacing.sm,
      shadowColor: "#000",
      shadowOpacity: 0.22,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 8 },
      elevation: 10,
    },
    message: { flex: 1, fontSize: fontSize.base - 1, color: ink, fontWeight: fontWeight.medium, lineHeight: (fontSize.base - 1) * 1.38 },
    action: { color: dark ? colors.primaryText : "#FFB27A", fontWeight: fontWeight.extrabold, fontSize: fontSize.sm, paddingHorizontal: spacing.sm + 2, paddingVertical: 10 },
    close: { paddingHorizontal: 8, paddingVertical: 8 },
    closeIcon: { color: dark ? "rgba(30,27,24,0.55)" : "rgba(255,255,255,0.6)" },
  };
});
