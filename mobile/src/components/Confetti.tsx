import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { useTheme } from "../theme/ThemeContext";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { haptics } from "../utils/haptics";

const useNativeDriver = Platform.OS !== "web";

// A short shower of confetti over the whole app, for the moments worth it:
// an item sold, an order received, a first post. `useConfetti()()` fires it.
// With Reduce Motion on it is just the success haptic.
// Pass `palette` to shower in other colours (a season's, say).
const ConfettiContext = createContext<(palette?: string[]) => void>(() => {});
export const useConfetti = () => useContext(ConfettiContext);

export function ConfettiProvider({ children }: { children: React.ReactNode }) {
  const [shots, setShots] = useState<{ id: number; palette?: string[] }[]>([]);
  const reduceMotion = useReducedMotion();
  const burst = useCallback((palette?: string[]) => {
    haptics.success();
    if (reduceMotion) return;
    setShots((s) => (s.length > 2 ? s : [...s, { id: Date.now() + Math.random(), palette: Array.isArray(palette) ? palette : undefined }]));
  }, [reduceMotion]);
  return (
    <ConfettiContext.Provider value={burst}>
      {children}
      {shots.map(({ id, palette }) => (
        <Shower key={id} palette={palette} onDone={() => setShots((s) => s.filter((x) => x.id !== id))} />
      ))}
    </ConfettiContext.Provider>
  );
}

const COUNT = 42;

function Shower({ palette: custom, onDone }: { palette?: string[]; onDone: () => void }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const t = useRef(new Animated.Value(0)).current;
  const pieces = useMemo(() => {
    const palette = custom ?? [colors.primary, colors.gold, "#46E0A0", "#1D9BF0", "#FF3D55", colors.primaryLight];
    return Array.from({ length: COUNT }, (_, i) => ({
      x: Math.random() * width,
      drift: (Math.random() - 0.5) * 180,
      start: Math.random() * 0.22,
      spin: (Math.random() - 0.5) * 900,
      w: 6 + Math.random() * 5,
      h: 9 + Math.random() * 9,
      round: Math.random() < 0.3,
      color: palette[i % palette.length],
      fall: height * (0.75 + Math.random() * 0.4),
    }));
    // One scatter per shower.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 2300, easing: Easing.in(Easing.quad), useNativeDriver }).start(() => onDone());
  }, [t, onDone]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 3000, elevation: 30 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {pieces.map((p, i) => {
        const range = [p.start, 1];
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              left: p.x,
              top: -24,
              width: p.w,
              height: p.round ? p.w : p.h,
              borderRadius: p.round ? p.w / 2 : 2,
              backgroundColor: p.color,
              opacity: t.interpolate({ inputRange: [0, p.start, 0.8, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateY: t.interpolate({ inputRange: range, outputRange: [0, p.fall], extrapolate: "clamp" }) },
                { translateX: t.interpolate({ inputRange: range, outputRange: [0, p.drift], extrapolate: "clamp" }) },
                { rotate: t.interpolate({ inputRange: range, outputRange: ["0deg", `${p.spin}deg`], extrapolate: "clamp" }) },
              ],
            }}
          />
        );
      })}
    </View>
  );
}
