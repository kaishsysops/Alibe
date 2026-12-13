import React from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../i18n/Text";
import { spacing, radius, fontSize, fontWeight, contrast } from "../theme/theme";

// The small label over a photo: "From iBay", "Featured", "Ad", "2 of 5".
export default function PhotoBadge({ label, color = "rgba(0,0,0,0.68)", corner = "topLeft" }: { label: string; color?: string; corner?: "topLeft" | "bottomRight" }) {
  return (
    <View style={[styles.badge, corner === "topLeft" ? styles.topLeft : styles.bottomRight, { backgroundColor: color }]} pointerEvents="none">
      {/* Light fills (gold "Featured") get dark ink; white on gold is too faint. */}
      <Text style={[styles.text, color.startsWith("#") && contrast(color, "#FFFFFF") < 4.5 && { color: "#3A2500" }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { position: "absolute", paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  topLeft: { left: spacing.sm, top: spacing.sm },
  bottomRight: { right: spacing.sm, bottom: spacing.sm },
  text: { color: "#fff", fontSize: fontSize.caption, fontWeight: fontWeight.bold },
});
