import React from "react";
import { Platform, Pressable, PressableProps, StyleProp, ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { tr, useLanguage } from "../i18n/LanguageContext";

// A firm spring that settles without wobble: quick down, quick back.
const PRESS = { damping: 26, stiffness: 520, mass: 0.6 } as const;
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type TapProps = Omit<PressableProps, "style"> & {
  style?: StyleProp<ViewStyle>;
  // How far the element shrinks while pressed. Small chips/icons can use a
  // stronger effect; large cards a subtler one.
  scaleTo?: number;
  // A button drawn inside another pressable (e.g. the heart on a listing
  // card). On web a <button> can't contain a <button>, so this one renders
  // as a plain element instead.
  nested?: boolean;
  children?: React.ReactNode;
};

// The app's one pressable primitive: every tappable element springs down on
// press-in and back on release, so every tap gets visible feedback.
export default function Tap({ style, scaleTo = 0.96, nested, disabled, onPressIn, onPressOut, children, ...rest }: TapProps) {
  // Runs on the UI thread in the phone apps, so a busy screen can't make a
  // tap feel late.
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const reduceMotion = useReducedMotion();
  useLanguage(); // re-render on a language switch so the spoken label follows it
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }], opacity: opacity.value }));

  const animate = (toScale: number, toOpacity: number) => {
    // Reduce Motion: keep the opacity dip as feedback, drop the scale spring.
    // Android: Material controls don't shrink when pressed, they dim; so
    // Android gets the dim only and iOS and web keep the spring.
    if (reduceMotion || Platform.OS === "android") toScale = 1;
    scale.value = withSpring(toScale, PRESS);
    opacity.value = withTiming(toOpacity, { duration: toOpacity < 1 ? 60 : 140 });
  };

  return (
    <AnimatedPressable
      {...rest}
      accessibilityLabel={tr(rest.accessibilityLabel)}
      accessibilityHint={tr(rest.accessibilityHint)}
      disabled={disabled}
      accessibilityRole={rest.accessibilityRole ?? (nested && Platform.OS === "web" ? undefined : "button")}
      onPressIn={(e) => {
        animate(scaleTo, 0.88);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animate(1, 1);
        onPressOut?.(e);
      }}
      style={[style, pressed, Platform.OS === "web" && ({ cursor: disabled ? "default" : "pointer" } as any)]}
    >
      {children}
    </AnimatedPressable>
  );
}
