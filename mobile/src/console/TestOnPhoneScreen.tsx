import React, { useCallback, useEffect, useState } from "react";
import { Linking, Platform, ScrollView, View } from "react-native";
import { SvgXml } from "react-native-svg";
import * as Clipboard from "expo-clipboard";
import { Smartphone, Copy, Download } from "lucide-react-native";
import { Text } from "../i18n/Text";
import { api } from "../api/client";
import StaffOnly from "../components/StaffOnly";
import EmptyState from "../components/EmptyState";
import Tap from "../components/Tap";
import { RowSkeleton } from "../components/Skeleton";
import { useToast } from "../components/Toast";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts } from "../theme/theme";
import { useConsolePage } from "./layout";

// Admin > Test on phone: a QR code that opens the live site's latest build in
// Expo Go, on any phone, anywhere. Every deploy makes a fresh build
// (Dockerfile.web). The link has a secret in it, so it's only shown here.
// Expo Go runs everything except Instagram Stories' direct share, which needs
// the real app (it falls back to the normal share sheet).
type Info = Awaited<ReturnType<typeof api.adminTestOnPhone>>;

const EXPO_GO = {
  ios: "https://apps.apple.com/app/expo-go/id982107779",
  android: "https://play.google.com/store/apps/details?id=host.exp.exponent",
};

function Inner() {
  const styles = useStyles();
  const { colors } = useTheme();
  const page = useConsolePage();
  const toast = useToast();
  const [info, setInfo] = useState<Info | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    api
      .adminTestOnPhone()
      .then(setInfo)
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (failed) return <EmptyState tone="error" title="Can't load the test link" message="Check your connection and try again." actionLabel="Try again" onAction={load} />;
  if (!info)
    return (
      <View style={[{ padding: spacing.md }, page]}>
        <RowSkeleton count={3} />
      </View>
    );
  if (!info.ready)
    return (
      <EmptyState
        icon={Smartphone}
        title="Not set up yet"
        message="The next ./deploy.sh builds the phone version and turns this on. Nothing else to do."
      />
    );

  const copy = async () => {
    await Clipboard.setStringAsync(info.link);
    toast.success("Link copied. Only share it with people testing Alibe.");
  };

  return (
    <ScrollView contentContainerStyle={[{ padding: spacing.md, gap: spacing.md }, page]}>
      <View style={styles.card}>
        <View style={styles.qr} accessible accessibilityLabel="QR code that opens Alibe in Expo Go">
          <SvgXml xml={info.qrSvg} width="100%" height="100%" />
        </View>
        <View style={styles.steps}>
          <Text style={styles.title}>Try the latest Alibe on your phone</Text>
          {[
            "Install Expo Go (free) from the App Store or Google Play.",
            "Scan this code with the camera (iPhone) or inside Expo Go (Android).",
            "Alibe opens on the live site, with real accounts and data. Each deploy brings the newest version: close and reopen it.",
          ].map((t, i) => (
            <View key={i} style={styles.step}>
              <Text style={styles.stepNo}>{i + 1}</Text>
              <Text style={styles.stepText}>{t}</Text>
            </View>
          ))}
          <View style={styles.row}>
            <Tap style={styles.button} onPress={() => Linking.openURL(EXPO_GO.ios)} scaleTo={0.97} accessibilityRole="link">
              <Download size={16} color={colors.text} />
              <Text style={styles.buttonText}>Expo Go for iPhone</Text>
            </Tap>
            <Tap style={styles.button} onPress={() => Linking.openURL(EXPO_GO.android)} scaleTo={0.97} accessibilityRole="link">
              <Download size={16} color={colors.text} />
              <Text style={styles.buttonText}>Expo Go for Android</Text>
            </Tap>
          </View>
        </View>
      </View>
      <View style={styles.card2}>
        <Text style={styles.label}>On this phone already? Open the link instead</Text>
        <View style={styles.linkRow}>
          <Text style={styles.link} numberOfLines={1} selectable>
            {info.link}
          </Text>
          <Tap style={styles.copy} onPress={copy} scaleTo={0.95} accessibilityLabel="Copy the test link">
            <Copy size={16} color={colors.primaryText} />
          </Tap>
        </View>
        <Text style={styles.note}>
          {info.version ? `Build of version ${info.version.slice(0, 7)}. ` : ""}Sharing to Instagram Stories needs the real app; in Expo Go it uses the normal share sheet.
        </Text>
      </View>
    </ScrollView>
  );
}

export default function TestOnPhoneScreen() {
  return (
    <StaffOnly title="Test on phone">
      <Inner />
    </StaffOnly>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: "center" },
  qr: { width: 220, height: 220, padding: 10, borderRadius: radius.md, backgroundColor: "#FFFFFF" },
  steps: { flex: 1, minWidth: 260, gap: spacing.sm + 2 },
  title: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  step: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  stepNo: { width: 24, height: 24, borderRadius: 12, overflow: "hidden", textAlign: "center", lineHeight: 24, backgroundColor: colors.primaryTint, color: colors.primaryText, fontWeight: fontWeight.extrabold, fontSize: fontSize.sm },
  stepText: { flex: 1, fontSize: fontSize.sm, color: colors.text, lineHeight: fontSize.sm * 1.45 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.xs },
  button: { flexDirection: "row", alignItems: "center", gap: 6, height: 40, paddingHorizontal: spacing.md, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  buttonText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text },
  card2: { padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  linkRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.background, borderRadius: radius.md, paddingLeft: spacing.md },
  link: { flex: 1, fontSize: fontSize.sm, color: colors.textMuted, fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, monospace" }) },
  copy: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  note: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.45 },
}));
