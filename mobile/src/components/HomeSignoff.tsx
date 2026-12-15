import React, { useMemo } from "react";
import { View } from "react-native";
import { Text } from "../i18n/Text";
import Mascot from "./Mascot";
import Doodles from "./Doodles";
import Ribbon from "./Ribbon";
import Tap from "./Tap";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts } from "../theme/theme";

// The bottom of Home: a sign-off instead of a dead end. The line changes with
// the time of day, and the mascot answers taps (five, quickly, for a party).
function lineFor(hour: number) {
  if (hour < 5) return { title: "Up late?", text: "So are a few sellers. New things go up at all hours, from Haa Alifu to Addu." };
  if (hour < 11) return { title: "That's the newest, for now.", text: "Fresh things go up every morning. Check back after your coffee." };
  if (hour < 16) return { title: "You've seen the newest.", text: "New things go up every few minutes, from Haa Alifu to Addu." };
  if (hour < 19) return { title: "That's all, for now.", text: "Evenings are busy. Come back after sunset for the new ones." };
  return { title: "All caught up.", text: "New things go up every few minutes, from Haa Alifu to Addu." };
}

export default function HomeSignoff({ onSell, horizontalPadding = 0 }: { onSell: () => void; horizontalPadding?: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { title, text } = useMemo(() => lineFor(new Date().getHours()), []);
  return (
    <View style={[styles.wrap, { marginHorizontal: horizontalPadding }]}>
      <View style={styles.card}>
        <Doodles color={colors.primaryText} opacity={colors.scheme === "dark" ? 0.1 : 0.08} />
        <Mascot pose="bag" size={96} />
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.text}>{text}</Text>
        <Tap style={styles.button} onPress={onSell} scaleTo={0.96}>
          <Text style={styles.buttonText}>Sell something</Text>
        </Tap>
      </View>
      <Ribbon words={["Buy it", "Sell it", "Chat it", "Ship it to any island"]} bg={colors.primaryFill} color="#fff" tilt={-2.5} style={styles.ribbon} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { marginTop: spacing.xl, marginBottom: spacing.lg },
  card: { borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.scheme === "dark" ? colors.card : colors.primaryTint, alignItems: "center", paddingTop: spacing.lg, paddingBottom: spacing.xl + spacing.md, paddingHorizontal: spacing.lg, gap: spacing.xs },
  title: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text, textAlign: "center", marginTop: spacing.xs },
  text: { fontSize: fontSize.sm, color: colors.textMuted, textAlign: "center", lineHeight: fontSize.sm * 1.45, maxWidth: 300 },
  button: { marginTop: spacing.sm, height: 42, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.sm },
  ribbon: { marginTop: -spacing.md },
}));
