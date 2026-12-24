import React from "react";
import { View } from "react-native";
import { Text } from "../i18n/Text";
import Mascot from "./Mascot";
import Tap from "./Tap";
import { makeStyles } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts } from "../theme/theme";

// The bottom of Home: a sign-off instead of a dead end, with the one thing
// worth doing next.
export default function HomeSignoff({ onSell, horizontalPadding = 0 }: { onSell: () => void; horizontalPadding?: number }) {
  const styles = useStyles();

  return (
    <View style={[styles.wrap, { marginHorizontal: horizontalPadding }]}>
      <View style={styles.card}>
        <Mascot pose="bag" size={96} />
        <Text style={styles.title}>You're all caught up</Text>
        <Text style={styles.text}>New things show up here as soon as they're posted. Got something you don't use?</Text>
        <Tap style={styles.button} onPress={onSell} scaleTo={0.96}>
          <Text style={styles.buttonText}>Sell something</Text>
        </Tap>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { marginTop: spacing.xl, marginBottom: spacing.lg },
  card: { borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.scheme === "dark" ? colors.card : colors.primaryTint, alignItems: "center", paddingTop: spacing.lg, paddingBottom: spacing.lg, paddingHorizontal: spacing.lg, gap: spacing.xs },
  title: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text, textAlign: "center", marginTop: spacing.xs },
  text: { fontSize: fontSize.sm, color: colors.textMuted, textAlign: "center", lineHeight: fontSize.sm * 1.45, maxWidth: 300 },
  button: { marginTop: spacing.sm, height: 42, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.sm },
}));
