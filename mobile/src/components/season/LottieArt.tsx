import React, { useEffect, useRef } from "react";
import { StyleProp, View, ViewStyle } from "react-native";
import LottieView from "lottie-react-native";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { ArtName, useArt, useScreenActive } from "./art";

export type LottieArtProps = {
  name: ArtName;
  palette?: string[];
  style?: StyleProp<ViewStyle>;
  loop?: boolean;
  /** The frame shown (0 to 1) under Reduce Motion, or after a one-off play. */
  still?: number;
  /** "cover" crops to fill the box; "contain" fits inside it. */
  fit?: "contain" | "cover";
  onFinish?: () => void;
};

// A seasonal animation (phone app). Purely decorative: hidden from screen
// readers, never takes touches, nothing drawn until it has loaded.
export default function LottieArt({ name, palette, style, loop = true, still = 0.6, fit = "contain", onFinish }: LottieArtProps) {
  const data = useArt(name, palette);
  const reduceMotion = useReducedMotion();
  const active = useScreenActive();
  const ref = useRef<LottieView>(null);
  const moving = !reduceMotion;
  useEffect(() => {
    if (!data || !moving) return;
    if (active) ref.current?.resume();
    else ref.current?.pause();
  }, [active, data, moving]);
  return (
    <View style={style} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {data && (
        <LottieView
          ref={ref}
          source={data as any}
          autoPlay={moving}
          loop={moving && loop}
          progress={moving ? undefined : still}
          resizeMode={fit}
          onAnimationFinish={(cancelled) => !cancelled && onFinish?.()}
          style={{ width: "100%", height: "100%" }}
        />
      )}
    </View>
  );
}
