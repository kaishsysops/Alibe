import React, { useEffect, useState } from "react";
import { StyleProp, View, ViewStyle } from "react-native";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming, cancelAnimation } from "react-native-reanimated";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { useScreenActive } from "./art";

// A string of fairy lights hung across the top of a screen while a season is
// on, the way Malé's streets are lit for Eid and the national days. Drawn
// (not an animation file), so it fits any width and stays sharp and light;
// the bulbs twinkle in three groups, slowly, and keep still under Reduce
// Motion or when the screen isn't showing. Decoration only: no touches, hidden
// from screen readers.

const SPAN = 72; // one dip of wire
const H = 24;

function useTwinkle(delay: number, moving: boolean) {
  const v = useSharedValue(1);
  useEffect(() => {
    if (!moving) {
      cancelAnimation(v);
      v.value = 1;
      return;
    }
    v.value = withDelay(delay, withRepeat(withSequence(withTiming(0.35, { duration: 1100, easing: Easing.inOut(Easing.sin) }), withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) })), -1));
    return () => cancelAnimation(v);
  }, [moving]);
  return useAnimatedStyle(() => ({ opacity: v.value }));
}

// The wire's height at x within a dip (a gentle parabola).
const sag = (x: number) => 3 + 9 * (1 - Math.pow((2 * (x % SPAN)) / SPAN - 1, 2));

export default function SeasonLights({ colors, wire = "rgba(60,50,40,0.35)", style }: { colors: string[]; wire?: string; style?: StyleProp<ViewStyle> }) {
  const [width, setWidth] = useState(0);
  const reduceMotion = useReducedMotion();
  const active = useScreenActive();
  const moving = !reduceMotion && active;
  const groups = [useTwinkle(0, moving), useTwinkle(700, moving), useTwinkle(1400, moving)];

  const spans = Math.ceil(width / SPAN) + 1;
  let d = `M0 3`;
  for (let i = 0; i < spans; i++) d += ` Q${i * SPAN + SPAN / 2} 21 ${(i + 1) * SPAN} 3`;
  // Two bulbs per dip, hanging from the wire.
  const bulbs: { x: number; y: number; c: string; g: number }[] = [];
  for (let i = 0, n = 0; i < spans; i++)
    for (const f of [0.3, 0.7]) {
      const x = i * SPAN + SPAN * f;
      bulbs.push({ x, y: sag(x), c: colors[n % colors.length], g: n % 3 });
      n++;
    }
  const layer = (g: number) => (
    <Svg width={width} height={H} style={{ position: "absolute", top: 0, left: 0 }}>
      {bulbs
        .filter((b) => b.g === g)
        .map((b, i) => (
          <React.Fragment key={i}>
            <Circle cx={b.x} cy={b.y + 7} r={7} fill={b.c} opacity={0.22} />
            <Rect x={b.x - 1.8} y={b.y} width={3.6} height={3} rx={0.8} fill={wire} />
            <Ellipse cx={b.x} cy={b.y + 7} rx={3.4} ry={4.6} fill={b.c} />
            <Ellipse cx={b.x - 1} cy={b.y + 5.6} rx={1} ry={1.5} fill="#FFFFFF" opacity={0.55} />
          </React.Fragment>
        ))}
    </Svg>
  );
  return (
    <View
      style={[{ height: H, overflow: "hidden" }, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
    >
      {width > 0 && (
        <>
          <Svg width={width} height={H} style={{ position: "absolute", top: 0, left: 0 }}>
            <Path d={d} stroke={wire} strokeWidth={1.2} fill="none" />
          </Svg>
          {groups.map((st, g) => (
            <Animated.View key={g} style={[{ position: "absolute", top: 0, left: 0, width, height: H }, st]}>
              {layer(g)}
            </Animated.View>
          ))}
        </>
      )}
    </View>
  );
}
