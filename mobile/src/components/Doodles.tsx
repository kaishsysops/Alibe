import React, { useMemo, useState } from "react";
import { View, StyleSheet, LayoutChangeEvent } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import {
  Bike, Sofa, Smartphone, Fish, Shirt, Guitar, Sailboat, TreePalm, Camera, Watch, Headphones,
  Dumbbell, BookOpen, Sparkles, Star, Sun, Waves, Heart, ShoppingBag, Shell, Gamepad2, Lamp, Umbrella,
} from "lucide-react-native";

// Alibe's texture: the things people sell here, drawn as loose doodles and
// scattered at a whisper of opacity behind a surface (empty screens, the end of
// Home, Alibe Pay). The same seed always gives the same scatter, so it never
// jumps around between renders.
export const MARKET_DOODLES: LucideIcon[] = [
  Bike, Sofa, Smartphone, Fish, Shirt, Guitar, Sailboat, TreePalm, Camera, Watch, Headphones,
  Dumbbell, BookOpen, ShoppingBag, Shell, Gamepad2, Lamp, Umbrella,
];
const SPARKS: LucideIcon[] = [Sparkles, Star, Sun, Waves, Heart];

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Props = {
  color: string;
  opacity?: number;
  /** Distance between doodles, in points. Smaller is busier. */
  cell?: number;
  icons?: LucideIcon[];
  seed?: number;
  /** Mix in the small generic sparks (stars, suns, hearts). Off when `icons` is already a themed set. */
  sparks?: boolean;
  style?: object;
};

export default function Doodles({ color, opacity = 0.09, cell = 74, icons = MARKET_DOODLES, seed = 7, sparks = true, style }: Props) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - box.w) > 4 || Math.abs(height - box.h) > 4) setBox({ w: width, h: height });
  };
  const items = useMemo(() => {
    if (!box.w || !box.h) return [];
    const r = rng(seed);
    const out: { Icon: LucideIcon; x: number; y: number; size: number; rot: number; spark: boolean }[] = [];
    const cols = Math.ceil(box.w / cell) + 1;
    const rows = Math.ceil(box.h / cell) + 1;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        // Offset every other row so the scatter doesn't read as a grid.
        const spark = sparks && r() < 0.28;
        const set = spark ? SPARKS : icons;
        out.push({
          Icon: set[Math.floor(r() * set.length)],
          x: col * cell + (row % 2 ? cell / 2 : 0) + (r() - 0.5) * cell * 0.45 - 12,
          y: row * cell + (r() - 0.5) * cell * 0.45 - 12,
          size: spark ? 12 + r() * 6 : 20 + r() * 8,
          rot: (r() - 0.5) * 50,
          spark,
        });
      }
    }
    return out;
  }, [box.w, box.h, cell, icons, seed, sparks]);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden", opacity }, style]} onLayout={onLayout} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {items.map(({ Icon, x, y, size, rot, spark }, i) => (
        <View key={i} style={{ position: "absolute", left: x, top: y, transform: [{ rotate: `${rot}deg` }] }}>
          <Icon size={size} color={color} strokeWidth={spark ? 2.2 : 1.8} />
        </View>
      ))}
    </View>
  );
}
