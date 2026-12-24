import React, { createContext, useCallback, useContext, useEffect, useRef } from "react";
import { Animated, Easing, LayoutAnimation, Platform, StyleProp, UIManager, View, ViewStyle } from "react-native";
import RAnimated, { Easing as REasing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { Text } from "../i18n/Text";

// Shared motion primitives. Every one of them collapses to "just show it"
// when the OS Reduce Motion setting is on.
const useNativeDriver = Platform.OS !== "web";

if (Platform.OS === "android") UIManager.setLayoutAnimationEnabledExperimental?.(true);

// Closed while the launch splash covers the screen: entrances wait for it to
// lift, so they're seen instead of playing out underneath it.
export const EntranceGate = createContext(true);

// Smoothly animates the next layout change (sections appearing, growing or
// collapsing). Call right before the state update that changes layout.
export function animateLayout() {
  if (Platform.OS === "web") return;
  LayoutAnimation.configureNext({
    duration: 260,
    create: { type: "easeInEaseOut", property: "opacity" },
    update: { type: "spring", springDamping: 0.85 },
    delete: { type: "easeInEaseOut", property: "opacity" },
  });
}

// Entrances are quick (about a fifth of a second) and never hold content
// back for long: staggers stop at STAGGER_CAP, so the tenth item in a list
// doesn't wait a second to appear. They run on the UI thread (Reanimated) in
// the phone apps, so a busy screen can't make them stutter.
const STAGGER_CAP = 140;
const EASE_OUT = REasing.bezier(0.22, 1, 0.36, 1);

// Fades and rises content into place on mount. Stagger siblings with `delay`.
export function FadeIn({ delay = 0, distance = 14, style, children }: { delay?: number; distance?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const open = useContext(EntranceGate);
  const v = useSharedValue(reduceMotion ? 1 : 0);
  const rise = Math.min(distance, 8);
  useEffect(() => {
    if (reduceMotion) return void (v.value = 1);
    if (!open) return;
    v.value = withDelay(Math.min(delay, STAGGER_CAP), withTiming(1, { duration: 220, easing: EASE_OUT }));
  }, [reduceMotion, open]);
  const a = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (1 - v.value) * rise }] }));
  return <RAnimated.View style={[style, a]}>{children}</RAnimated.View>;
}

// Springs content from a little smaller to full size on mount: checkmarks,
// digits, dots. Settles without wobbling.
export function Pop({ delay = 0, from = 0.4, style, children }: { delay?: number; from?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const open = useContext(EntranceGate);
  const v = useSharedValue(reduceMotion ? 1 : 0);
  // Never from tiny: a big jump in size reads as a glitch, not a pop.
  const start = Math.max(from, 0.82);
  useEffect(() => {
    if (reduceMotion) return void (v.value = 1);
    if (!open) return;
    v.value = withDelay(Math.min(delay, STAGGER_CAP * 2), withSpring(1, { damping: 22, stiffness: 380, mass: 0.7 }));
  }, [reduceMotion, open]);
  const a = useAnimatedStyle(() => ({ opacity: Math.min(1, v.value * 2.5), transform: [{ scale: start + (1 - start) * v.value }] }));
  return <RAnimated.View style={[style, a]}>{children}</RAnimated.View>;
}

export function useShake() {
  const reduceMotion = useReducedMotion();
  const x = useRef(new Animated.Value(0)).current;
  const shake = useCallback(() => {
    if (reduceMotion) return;
    x.setValue(0);
    Animated.sequence(
      [10, -10, 7, -7, 3, 0].map((toValue) => Animated.timing(x, { toValue, duration: 55, easing: Easing.linear, useNativeDriver }))
    ).start();
  }, [reduceMotion]);
  const style = { transform: [{ translateX: x }] };
  return [style, shake] as const;
}

// Gentle repeating nudge (e.g. a chevron pointing at the next step).
export function Nudge({ distance = 4, children }: { distance?: number; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver }),
        Animated.timing(v, { toValue: 0, duration: 420, easing: Easing.in(Easing.quad), useNativeDriver }),
        Animated.delay(900),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion]);
  return <Animated.View style={{ transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, distance] }) }] }}>{children}</Animated.View>;
}

// Slow up-and-down hover for illustrations (empty states).
export function Float({ distance = 6, children }: { distance?: number; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver }),
        Animated.timing(v, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion]);
  return <Animated.View style={{ transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -distance] }) }] }}>{children}</Animated.View>;
}

// Plays a quick settle-in each time a tab screen gains focus.
export function FocusSettle({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const v = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (!focused) return;
    if (first.current || reduceMotion) {
      first.current = false;
      return;
    }
    // A quick settle, not a fade from half-transparent: the tab is there at
    // once and just finishes arriving.
    v.value = 0;
    v.value = withTiming(1, { duration: 160, easing: EASE_OUT });
  }, [focused, reduceMotion]);
  const a = useAnimatedStyle(() => ({ opacity: 0.85 + 0.15 * v.value, transform: [{ translateY: (1 - v.value) * 4 }] }));
  return <RAnimated.View style={[{ flex: 1 }, a]}>{children}</RAnimated.View>;
}

// Website: a new page fades in quickly instead of snapping in (the phone
// apps have the native push). Going back shows the page already there.
export function PageFade({ children }: { children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const v = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (!reduceMotion) v.value = withTiming(1, { duration: 170, easing: EASE_OUT });
  }, []);
  const a = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (1 - v.value) * 6 }] }));
  return <RAnimated.View style={[{ flex: 1 }, a]}>{children}</RAnimated.View>;
}

// Celebration for a finished delivery: the icon springs in while two rings
// ripple out behind it.
export function SuccessBurst({ color, size = 64, children }: { color: string; size?: number; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const pop = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const rings = [useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current];
  useEffect(() => {
    if (reduceMotion) return pop.setValue(1);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 120, useNativeDriver }).start();
    Animated.stagger(
      260,
      rings.map((r) => Animated.timing(r, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver }))
    ).start();
  }, [reduceMotion]);
  const circle = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[circle, { alignItems: "center", justifyContent: "center" }]}>
      {rings.map((r, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={[
            circle,
            {
              position: "absolute",
              borderWidth: 2,
              borderColor: color,
              opacity: r.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.6, 0] }),
              transform: [{ scale: r.interpolate({ inputRange: [0, 1], outputRange: [1, 2.1] }) }],
            },
          ]}
        />
      ))}
      <Animated.View style={[circle, { backgroundColor: `${color}1F`, alignItems: "center", justifyContent: "center", transform: [{ scale: pop }] }]}>{children}</Animated.View>
    </View>
  );
}

// A bar that fills left-to-right when `filled` turns true (progress steps).
export function FillLine({ filled, color, track, style }: { filled: boolean; color: string; track: string; style?: StyleProp<ViewStyle> }) {
  const reduceMotion = useReducedMotion();
  const v = useRef(new Animated.Value(filled ? 1 : 0)).current;
  const first = useRef(true);
  useEffect(() => {
    // Already-complete lines fill in on first render too, a beat after the dots.
    const target = filled ? 1 : 0;
    if (reduceMotion) return v.setValue(target);
    if (first.current) v.setValue(0);
    first.current = false;
    Animated.timing(v, { toValue: target, duration: 500, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver }).start();
  }, [filled, reduceMotion]);
  return (
    <View style={[style, { backgroundColor: track, overflow: "hidden" }]}>
      <Animated.View style={{ flex: 1, backgroundColor: color, transformOrigin: "left", transform: [{ scaleX: v }] } as any} />
    </View>
  );
}

// True once `ref` has scrolled into view. On the web an IntersectionObserver
// watches it; in the phone apps it is true straight away (content arrives as
// the screen opens).
export function useInView(ref: React.RefObject<any>, margin = "0px 0px -6% 0px") {
  const [seen, setSeen] = React.useState(Platform.OS !== "web" || typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (seen) return;
    const node = ref.current as any;
    if (!node || typeof node.getBoundingClientRect !== "function") return setSeen(true);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: margin }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [seen]);
  return seen;
}

// Settles into place when it scrolls into view: a short rise with a fast
// ease-out. Content is fully opaque from the first frame (never hidden
// waiting for the reveal), so nothing goes missing if the in-view check never
// fires. `from` "right" nudges it in sideways (cards in a horizontal row).
export function Reveal({ delay = 0, from = "below", style, children }: { delay?: number; from?: "below" | "right"; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const open = useContext(EntranceGate);
  const ref = useRef<any>(null);
  const seen = useInView(ref);
  const v = useSharedValue(reduceMotion ? 1 : 0);
  const side = from === "right";
  useEffect(() => {
    if (reduceMotion) return void (v.value = 1);
    if (!open || !seen) return;
    v.value = withDelay(Math.min(delay, STAGGER_CAP), withTiming(1, { duration: 280, easing: EASE_OUT }));
  }, [reduceMotion, open, seen]);
  const a = useAnimatedStyle(() => {
    const shift = (1 - v.value) * (side ? 14 : 10);
    return { transform: [side ? { translateX: shift } : { translateY: shift }] };
  });
  return (
    <RAnimated.View ref={ref} style={[style, a]}>
      {children}
    </RAnimated.View>
  );
}

// A number that counts up to `to` once it's in view (prices, totals).
export function CountUp({ to, duration = 900, format = (n: number) => n.toLocaleString("en-US"), style }: { to: number; duration?: number; format?: (n: number) => string; style?: any }) {
  const reduceMotion = useReducedMotion();
  const ref = useRef<any>(null);
  const seen = useInView(ref);
  const [n, setN] = React.useState(reduceMotion ? to : 0);
  useEffect(() => {
    if (reduceMotion || !seen) return setN(reduceMotion ? to : 0);
    const v = new Animated.Value(0);
    const id = v.addListener(({ value }) => setN(Math.round(value)));
    Animated.timing(v, { toValue: to, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [to, seen, reduceMotion]);
  return (
    <View ref={ref}>
      <Text style={style} numberOfLines={1}>
        {format(n)}
      </Text>
    </View>
  );
}
