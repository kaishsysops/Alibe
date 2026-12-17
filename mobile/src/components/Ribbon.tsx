import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, View, StyleSheet } from "react-native";
import { Text } from "../i18n/Text";
import { fonts, fontWeight } from "../theme/theme";
import { useReducedMotion } from "../hooks/useReducedMotion";

const useNativeDriver = Platform.OS !== "web";

// A tilted band of words that slides by, like a shop's ribbon banner. Used
// sparingly: the end of Home and Alibe Pay. Still when Reduce Motion is on.
export default function Ribbon({
  words,
  bg,
  color,
  tilt = -2.5,
  speed = 34,
  size = 17,
  reverse = false,
  style,
}: {
  words: string[];
  bg: string;
  color: string;
  tilt?: number;
  /** Points per second. */
  speed?: number;
  size?: number;
  reverse?: boolean;
  style?: object;
}) {
  const reduceMotion = useReducedMotion();
  const [seg, setSeg] = useState(0);
  const x = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!seg || reduceMotion) return;
    x.setValue(0);
    const loop = Animated.loop(Animated.timing(x, { toValue: 1, duration: (seg / speed) * 1000, easing: Easing.linear, useNativeDriver }));
    loop.start();
    return () => loop.stop();
  }, [seg, speed, reduceMotion, x]);

  const translateX = x.interpolate({ inputRange: [0, 1], outputRange: reverse ? [-seg, 0] : [0, -seg] });
  const line = words.join("   ·   ") + "   ·   ";

  return (
    <View style={[styles.wrap, { transform: [{ rotate: `${tilt}deg` }] }, style]} accessibilityLabel={words.join(". ")} accessible>
      <View style={[styles.band, { backgroundColor: bg, paddingVertical: size * 0.55 }]}>
        <Animated.View style={[styles.row, { transform: [{ translateX }] }]}>
          {[0, 1, 2, 3].map((i) => (
            <Text
              key={i}
              onLayout={i === 0 ? (e) => setSeg(e.nativeEvent.layout.width) : undefined}
              style={[styles.text, { color, fontSize: size, lineHeight: size * 1.2 }]}
              numberOfLines={1}
            >
              {line}
            </Text>
          ))}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: -24 },
  band: { overflow: "hidden" },
  row: { flexDirection: "row", alignSelf: "flex-start" },
  text: { fontFamily: fonts.display, fontWeight: fontWeight.extrabold, letterSpacing: 0.3, flexShrink: 0, paddingRight: 12 },
});
