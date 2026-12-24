import React, { useEffect } from "react";
import { View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, cancelAnimation } from "react-native-reanimated";
import { RideAlong } from "../../api/client";
import { useTheme } from "../../theme/ThemeContext";
import { useReducedMotion } from "../../hooks/useReducedMotion";

// The "live" mark: a Sunset dot with a ring that slowly spreads, the same
// signal the rider wears on the map. Grey and still once the position is old.
export function LiveDot({ stale, size = 12 }: { stale?: boolean; size?: number }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (stale || reduce) {
      cancelAnimation(t);
      t.value = 0;
      return;
    }
    t.value = withRepeat(withTiming(1, { duration: 2000, easing: Easing.out(Easing.cubic) }), -1, false);
    return () => cancelAnimation(t);
  }, [stale, reduce]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - t.value), transform: [{ scale: 1 + t.value * 1.6 }] }));
  const c = stale ? colors.textMuted : colors.primary;
  return (
    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: stale ? colors.background : colors.primaryTint, alignItems: "center", justifyContent: "center" }} accessibilityLabel={stale ? "Location paused" : "Live"}>
      <Animated.View style={[{ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: c }, ring]} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c, borderWidth: 2, borderColor: colors.card }} />
    </View>
  );
}

const km = (m: number) => (m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km`);

// "About 4 min away, 1.3 km" for the buyer.
export function etaLine(v: RideAlong, sellerName: string) {
  const p = v.position;
  if (!p) return `Waiting for ${sellerName}'s location...`;
  if (p.stale) return `Location paused ${sinceLine(p.updatedAt)}. It'll update when ${sellerName}'s phone has signal.`;
  if (v.distanceM == null || v.etaMinutes == null) return `Live now. Drop a pin to see how far away they are.`;
  if (v.distanceM < 150) return "Arriving now";
  return `About ${v.etaMinutes} min away, ${km(v.distanceM)}`;
}

// "just now", "40s ago", "3 min ago".
export function sinceLine(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}
