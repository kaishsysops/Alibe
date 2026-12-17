import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, LayoutChangeEvent, Platform, StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line } from "react-native-svg";
import type { LucideIcon } from "lucide-react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";

const useNativeDriver = Platform.OS !== "web";

// A firework drawn like a lucide icon (24 grid, round 2px strokes), so it sits
// with the rest of the season's marks: eight rays around a bright centre.
export const FireworkIcon = (({ size = 24, color = "currentColor", strokeWidth = 2 }: { size?: number; color?: string; strokeWidth?: number }) => {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const inner = i % 2 ? 5.5 : 4.5;
    const outer = i % 2 ? 8.5 : 10.5;
    return { x1: 12 + Math.cos(a) * inner, y1: 12 + Math.sin(a) * inner, x2: 12 + Math.cos(a) * outer, y2: 12 + Math.sin(a) * outer };
  });
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
      {rays.map((r, i) => (
        <Line key={i} {...r} />
      ))}
      <Circle cx={12} cy={12} r={1.4} fill={color} />
    </Svg>
  );
}) as unknown as LucideIcon;

// One burst: an outer ring of long rays with a spark at each tip, and a short
// inner ring in a second colour, like a real two-colour shell.
function Burst({ size, color, inner, rays }: { size: number; color: string; inner: string; rays: number }) {
  const c = size / 2;
  return (
    <Svg width={size} height={size}>
      {Array.from({ length: rays }, (_, i) => {
        const a = (i / rays) * Math.PI * 2;
        const r1 = c * 0.34;
        const r2 = c * (i % 2 ? 0.76 : 0.9);
        return (
          <G key={i}>
            <Line x1={c + Math.cos(a) * r1} y1={c + Math.sin(a) * r1} x2={c + Math.cos(a) * r2} y2={c + Math.sin(a) * r2} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
            <Circle cx={c + Math.cos(a) * (r2 + 6)} cy={c + Math.sin(a) * (r2 + 6)} r={1.8} fill={color} />
          </G>
        );
      })}
      {Array.from({ length: rays / 2 }, (_, i) => {
        const a = ((i + 0.5) / (rays / 2)) * Math.PI * 2;
        return <Line key={`i${i}`} x1={c + Math.cos(a) * c * 0.12} y1={c + Math.sin(a) * c * 0.12} x2={c + Math.cos(a) * c * 0.3} y2={c + Math.sin(a) * c * 0.3} stroke={inner} strokeWidth={2} strokeLinecap="round" />;
      })}
      <Circle cx={c} cy={c} r={2.4} fill={inner} />
    </Svg>
  );
}

type Shot = { x: number; y: number; size: number; color: string; inner: string; rays: number; delay: number };

const RISE = 520;
const BLOOM = 1700;

// Fireworks going off, one after another, behind a surface (the top of Home
// and the event cards at New Year). Each shell rises as a streak, blooms out
// fast, hangs, then fades and drifts down like the real thing over the
// harbour. Under Reduce Motion they stay put, faint, as a still picture.
// `from` and `to` keep them to a part of the width (0 to 1), clear of text.
export default function Fireworks({ colors, seed = 1, count = 4, opacity = 0.9, maxSize = 190, from = 0, to = 1 }: { colors: string[]; seed?: number; count?: number; opacity?: number; maxSize?: number; from?: number; to?: number }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const shots = useMemo<Shot[]>(() => {
    if (!box.w) return [];
    let s = seed * 9301 + 49297;
    const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    // Spread across the width in lanes (shuffled) so two never land on top of
    // each other, and they don't simply go off left to right.
    const lanes = Array.from({ length: count }, (_, i) => i).sort(() => r() - 0.5);
    return lanes.map((lane, i) => {
      const span = box.w * (to - from);
      const w = span / count;
      const size = Math.min(maxSize, Math.max(70, Math.min(span * 0.6, box.h * 0.9) * (0.75 + r() * 0.25)));
      return {
        x: box.w * from + w * lane + w * (0.25 + r() * 0.5) - size / 2,
        y: box.h * (0.12 + r() * 0.3) - size / 2,
        size,
        color: colors[i % colors.length],
        inner: colors[(i + 1) % colors.length],
        rays: i % 2 ? 12 : 16,
        delay: i * 650 + Math.round(r() * 300),
      };
    });
  }, [box.w, box.h, seed, count, maxSize, colors.join()]);
  const period = count * 650 + RISE + BLOOM + 600;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout} accessible={false} importantForAccessibility="no-hide-descendants">
      {shots.map((shot, i) => (
        <Shell key={i} shot={shot} period={period} opacity={opacity} />
      ))}
    </View>
  );
}

function Shell({ shot, period, opacity }: { shot: Shot; period: number; opacity: number }) {
  const reduceMotion = useReducedMotion();
  const rise = useRef(new Animated.Value(0)).current;
  const v = useRef(new Animated.Value(reduceMotion ? 0.6 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return v.setValue(0.6);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(shot.delay),
        Animated.timing(rise, { toValue: 1, duration: RISE, easing: Easing.out(Easing.quad), useNativeDriver }),
        Animated.timing(v, { toValue: 1, duration: BLOOM, easing: Easing.out(Easing.cubic), useNativeDriver }),
        Animated.delay(Math.max(0, period - shot.delay - RISE - BLOOM)),
        Animated.parallel([Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver }), Animated.timing(rise, { toValue: 0, duration: 0, useNativeDriver })]),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion]);
  const c = shot.size / 2;
  return (
    <>
      {!reduceMotion && (
        // The streak climbing to where the shell bursts.
        <Animated.View
          style={{
            position: "absolute",
            left: shot.x + c - 1.5,
            top: shot.y + c,
            width: 3,
            height: 22,
            borderRadius: 2,
            backgroundColor: shot.color,
            opacity: rise.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, opacity, opacity, 0] }),
            transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [120, 0] }) }],
          }}
        />
      )}
      <Animated.View
        style={{
          position: "absolute",
          left: shot.x,
          top: shot.y,
          opacity: reduceMotion ? opacity * 0.35 : v.interpolate({ inputRange: [0, 0.06, 0.5, 1], outputRange: [0, opacity, opacity, 0] }),
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 0, 16] }) },
            { scale: v.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.1, 1, 1.1] }) },
          ],
        }}
      >
        <Burst size={shot.size} color={shot.color} inner={shot.inner} rays={shot.rays} />
      </Animated.View>
    </>
  );
}

// Fireworks over still water: a band along the bottom of a surface with soft
// streaks of the shells' colours shimmering in it.
export function Harbour({ colors, height = 26 }: { colors: string[]; height?: number }) {
  const reduceMotion = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver }),
        Animated.timing(v, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion]);
  const streaks = [0.12, 0.3, 0.52, 0.7, 0.86];
  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height }} pointerEvents="none">
      {streaks.map((x, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            left: `${x * 100}%`,
            top: 6 + (i % 3) * 5,
            width: 22 + (i % 2) * 14,
            height: 2,
            borderRadius: 1,
            backgroundColor: colors[i % colors.length],
            opacity: v.interpolate({ inputRange: [0, 1], outputRange: i % 2 ? [0.25, 0.7] : [0.7, 0.25] }),
            transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: i % 2 ? [-4, 4] : [4, -4] }) }],
          }}
        />
      ))}
    </View>
  );
}
