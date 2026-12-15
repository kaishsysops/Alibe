import React, { useEffect, useRef } from "react";
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../i18n/Text";
import Mascot from "./Mascot";
import { makeStyles } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, tabBarClearance } from "../theme/theme";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { haptics } from "../utils/haptics";

const useNativeDriver = Platform.OS !== "web";

// An easter egg: the mascot rises from the bottom corner, waves and says
// hello, then sinks back. Shown when someone taps the Home wordmark five
// times. Tap it to send it away sooner.
export default function MascotPeek({ visible, onDone, line = "Hello from every island!" }: { visible: boolean; onDone: () => void; line?: string }) {
  const styles = useStyles();
  const reduceMotion = useReducedMotion();
  const y = useRef(new Animated.Value(1)).current; // 1 hidden, 0 shown
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const hide = () => {
    clearTimeout(timer.current);
    Animated.timing(y, { toValue: 1, duration: reduceMotion ? 0 : 260, easing: Easing.in(Easing.cubic), useNativeDriver }).start(() => onDone());
  };

  useEffect(() => {
    if (!visible) return;
    haptics.success();
    Animated.spring(y, { toValue: 0, speed: 11, bounciness: reduceMotion ? 0 : 9, useNativeDriver }).start();
    timer.current = setTimeout(hide, 4200);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[styles.wrap, { transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, 220] }) }] }]}
      >
        <Pressable onPress={hide} accessibilityRole="button" accessibilityLabel={line} style={styles.inner}>
          <View style={styles.bubble}>
            <Text style={styles.bubbleText}>{line}</Text>
          </View>
          <Mascot pose="wave" size={104} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { position: "absolute", right: spacing.md, bottom: tabBarClearance - spacing.lg },
  inner: { alignItems: "flex-end" },
  bubble: {
    maxWidth: 220,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.md,
    borderBottomRightRadius: 6,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: spacing.lg,
    marginBottom: -spacing.xs,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  bubbleText: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
}));
