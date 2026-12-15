import React, { useEffect, useRef } from "react";
import { View, ScrollView } from "react-native";
import { Text } from "../i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Sun, Moon, SunMoon } from "lucide-react-native";
import { api } from "../api/client";
import { useAuth } from "../api/AuthContext";
import { useToast } from "../components/Toast";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import Tap from "../components/Tap";
import { AccentPicker } from "./OnboardingScreen";
import LanguageSwitch from "../components/LanguageSwitch";
import { useLanguage } from "../i18n/LanguageContext";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, cardShadow, fontSize, fontWeight, contentWidth, fonts } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";

// App colour and light/dark: how Alibe looks on this device. Separate from
// Edit profile, which is about what other people see. Both apply instantly,
// so there's no Save button.
export default function AppearanceScreen() {
  const styles = useStyles();
  const { colors, accent, mode, setMode } = useTheme();
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { isDesktopWeb } = useResponsive();
  const { available } = useLanguage();

  // The colour is saved to the account in the background so it follows the
  // person to other devices; a failure only costs that sync.
  const firstAccent = useRef(accent);
  useEffect(() => {
    if (!user || accent === firstAccent.current) return;
    const t = setTimeout(() => {
      updateUser({ themeColor: accent });
      api.updateProfile(user.id, { themeColor: accent }).catch(() => toast.error("Colour saved on this device only. We'll sync it later."));
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accent]);

  return (
    <View style={styles.container}>
      {isDesktopWeb ? <WebNavBar active="profile" /> : <ScreenHeader title="Appearance" />}
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing.xl }]}>
        {isDesktopWeb && <Text style={styles.pageTitle}>Appearance</Text>}

        {available && (
          <>
            <Text style={styles.sectionTitle}>Language</Text>
            <View style={[styles.card, { padding: spacing.md }]}>
              <LanguageSwitch />
            </View>
            <View style={{ height: spacing.lg }} />
          </>
        )}

        <Text style={styles.sectionTitle}>App colour</Text>
        <View style={[styles.card, { padding: spacing.md }]}>
          <AccentPicker />
        </View>

        <Text style={[styles.sectionTitle, { marginTop: spacing.lg }]}>Light or dark</Text>
        <View style={[styles.card, styles.modeRow]}>
          {([
            { key: "system", label: "Automatic", Icon: SunMoon },
            { key: "light", label: "Light", Icon: Sun },
            { key: "dark", label: "Dark", Icon: Moon },
          ] as const).map(({ key, label, Icon }) => {
            const active = mode === key;
            return (
              <Tap key={key} style={[styles.modeOption, active && styles.modeOptionActive]} onPress={() => setMode(key)} scaleTo={0.94} accessibilityRole="radio" accessibilityState={{ selected: active }}>
                <Icon size={22} color={active ? colors.primaryText : colors.textMuted} />
                <Text style={[styles.modeLabel, active && { color: colors.primaryText }]}>{label}</Text>
              </Tap>
            );
          })}
        </View>
        <Text style={styles.hint}>Automatic follows your phone's setting.</Text>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.md, width: "100%", maxWidth: contentWidth.form, alignSelf: "center" },
  pageTitle: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text, marginBottom: spacing.lg, marginTop: spacing.sm },
  sectionTitle: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text, marginBottom: spacing.sm, marginLeft: 2 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, ...cardShadow, overflow: "hidden" },
  modeRow: { flexDirection: "row", gap: spacing.sm, padding: spacing.md },
  modeOption: { flex: 1, alignItems: "center", gap: 6, paddingVertical: spacing.md, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border },
  modeOptionActive: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  modeLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textMuted },
  hint: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: spacing.sm, marginLeft: 2 },
}));
