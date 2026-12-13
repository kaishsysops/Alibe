import React from "react";
import { View } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { Minus, Plus } from "lucide-react-native";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";
import Tap from "./Tap";

// How many of something: a minus, the number (typeable), a plus.
export default function QuantityStepper({
  value,
  onChange,
  min = 1,
  max = 999,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const canDown = value > min;
  const canUp = value < max;
  return (
    <View style={styles.row} accessibilityRole="adjustable" accessibilityLabel={label ?? "Quantity"} accessibilityValue={{ now: value, min, max }}>
      <Tap style={[styles.btn, !canDown && styles.off]} onPress={() => canDown && onChange(clamp(value - 1))} scaleTo={0.9} accessibilityLabel="One less" disabled={!canDown}>
        <Minus size={18} color={canDown ? colors.text : colors.textMuted} strokeWidth={2.4} />
      </Tap>
      <TextInput
        style={styles.value}
        value={String(value)}
        onChangeText={(t) => {
          const n = Number(t.replace(/\D/g, ""));
          onChange(t === "" ? min : clamp(n));
        }}
        keyboardType="number-pad"
        maxLength={3}
        selectTextOnFocus
      />
      <Tap style={[styles.btn, !canUp && styles.off]} onPress={() => canUp && onChange(clamp(value + 1))} scaleTo={0.9} accessibilityLabel="One more" disabled={!canUp}>
        <Plus size={18} color={canUp ? colors.text : colors.textMuted} strokeWidth={2.4} />
      </Tap>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.card, padding: 4 },
  btn: { width: 40, height: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  off: { opacity: 0.5 },
  value: { width: 56, textAlign: "center", fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text, outlineStyle: "none" as any, paddingVertical: spacing.xs },
}));
