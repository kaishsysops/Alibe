import React from "react";
import { View } from "react-native";
import { Text } from "../i18n/Text";
import Mascot from "./Mascot";
import { PublicSeller } from "../api/client";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";

// "Away until 20 Dec": shown to buyers wherever they'd wait on the seller.
export default function AwayNotice({ seller, style }: { seller: Pick<PublicSeller, "name" | "away">; style?: object }) {
  const { colors } = useTheme();
  const styles = useStyles();
  if (!seller.away) return null;
  const back = new Date(seller.away.until).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return (
    <View style={[styles.box, style]} accessibilityRole="text">
      {/* The mascot naps while they're away. */}
      <View style={{ marginTop: -6, marginBottom: -8 }}>
        <Mascot pose="sleep" size={46} color={colors.goldText} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{seller.name} is away until {back}</Text>
        <Text style={styles.text}>{seller.away.note || "Replies and delivery may be slower until then."}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: { flexDirection: "row", gap: spacing.sm + 2, alignItems: "center", padding: spacing.sm + 6, borderRadius: radius.md, backgroundColor: `${colors.gold}14`, borderWidth: 1, borderColor: `${colors.gold}33` },
  title: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  text: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: fontSize.sm * 1.4 },
}));
