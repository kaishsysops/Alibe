import React from "react";
import { Text as RNText, View } from "react-native";
import Tap from "./Tap";
import { Lang, useLanguage } from "../i18n/LanguageContext";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";

// English | ދިވެހި. Each name is written in its own script and never
// translated, so whichever one you read, you can find it. Shows nothing while
// admins have Dhivehi switched off (Admin > Features).
const OPTIONS: Array<{ key: Lang; label: string }> = [
  { key: "en", label: "English" },
  { key: "dv", label: "ދިވެހި" },
];

export default function LanguageSwitch({ onBrand = false }: { onBrand?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { lang, setLang, available } = useLanguage();
  if (!available) return null;
  return (
    <View style={[styles.wrap, onBrand && styles.wrapOnBrand]} accessibilityRole="radiogroup">
      {OPTIONS.map((o) => {
        const on = lang === o.key;
        return (
          <Tap key={o.key} style={[styles.option, on && (onBrand ? styles.onBrandActive : { backgroundColor: colors.primaryFill })]} onPress={() => setLang(o.key)} scaleTo={0.95} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={o.label}>
            <RNText style={[styles.label, o.key === "dv" && styles.thaana, onBrand ? { color: on ? colors.primaryText : "#fff" } : { color: on ? "#fff" : colors.text }]}>{o.label}</RNText>
          </Tap>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { flexDirection: "row", alignSelf: "flex-start", padding: 4, gap: 4, borderRadius: radius.pill, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  wrapOnBrand: { backgroundColor: "rgba(255,255,255,0.16)", borderColor: "rgba(255,255,255,0.3)" },
  option: { paddingHorizontal: spacing.md, minHeight: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  onBrandActive: { backgroundColor: "#fff" },
  label: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  thaana: { fontFamily: "Noto Sans Thaana", fontSize: fontSize.md },
}));
