import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Share, PlusSquare, X } from "lucide-react-native";
import { Text } from "../i18n/Text";
import Tap from "./Tap";
import Mascot from "./Mascot";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";

// On a phone's browser: a card offering to put Alibe on the home screen,
// where it opens full screen like an app (with notifications), until the
// iPhone and Android apps are out. Android browsers install it in one tap;
// iPhones need Share > Add to Home Screen, so it shows those two steps.
// Not shown inside the installed web app, on computers, or before someone
// has had a look around (about half a minute in). "Not now" waits two weeks.

const SNOOZE_KEY = "alibe.installPromptSnoozedUntil";
const DELAY_MS = 30_000;

let deferred: any = null; // Android's install event, kept for the tap.
let opener: (() => void) | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e: any) => {
    e.preventDefault();
    deferred = e;
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    AsyncStorage.setItem(SNOOZE_KEY, String(Date.now() + 3650 * 86400000)).catch(() => {});
  });
}

const isStandalone = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true);
const isIos = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const isPhone = () => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false) && Math.min(window.innerWidth, window.innerHeight) < 820;

/** Whether "Add to home screen" makes sense here (a phone browser, not installed yet). */
export const canInstallWebApp = () => Platform.OS === "web" && isPhone() && !isStandalone();
/** Opens the card now (from Profile), ignoring the wait and the snooze. */
export const openInstallPrompt = () => opener?.();

export default function InstallPrompt() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { isDesktopWeb } = useResponsive();
  const [open, setOpen] = useState(false);
  const ios = isIos();

  useEffect(() => {
    opener = () => setOpen(true);
    if (!canInstallWebApp()) return () => void (opener = null);
    let t: ReturnType<typeof setTimeout> | undefined;
    AsyncStorage.getItem(SNOOZE_KEY)
      .then((v) => {
        if (v && Number(v) > Date.now()) return;
        t = setTimeout(() => !isStandalone() && setOpen(true), DELAY_MS);
      })
      .catch(() => {});
    return () => {
      opener = null;
      if (t) clearTimeout(t);
    };
  }, []);

  if (!open || isDesktopWeb) return null;
  const close = (days = 14) => {
    setOpen(false);
    AsyncStorage.setItem(SNOOZE_KEY, String(Date.now() + days * 86400000)).catch(() => {});
  };
  const install = async () => {
    if (!deferred) return;
    deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    deferred = null;
    close(choice?.outcome === "accepted" ? 3650 : 14);
  };

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: insets.bottom + 92 }]}>
      <View style={styles.card} accessibilityRole="alert">
        <Tap style={styles.close} onPress={() => close()} hitSlop={10} scaleTo={0.9} accessibilityLabel="Not now">
          <X size={16} color={colors.textMuted} />
        </Tap>
        <View style={styles.top}>
          <Mascot pose="phone" size={56} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Add Alibe to your home screen</Text>
            <Text style={styles.text}>It opens full screen like an app, with alerts for new messages. Our iPhone and Android apps are coming soon.</Text>
          </View>
        </View>
        {deferred && !ios ? (
          <View style={styles.actions}>
            <Tap style={styles.secondary} onPress={() => close()} scaleTo={0.97}>
              <Text style={styles.secondaryText}>Not now</Text>
            </Tap>
            <Tap style={[styles.primary, { flex: 1 }]} onPress={install} scaleTo={0.97}>
              <Text style={styles.primaryText}>Add to home screen</Text>
            </Tap>
          </View>
        ) : (
          <View style={styles.steps}>
            <View style={styles.step}>
              <Text style={styles.stepNo}>1</Text>
              <Text style={styles.stepText}>
                {ios ? "Tap Share " : "Open your browser's menu "}
                {ios && <Share size={15} color={colors.primaryText} />}
              </Text>
            </View>
            <View style={styles.step}>
              <Text style={styles.stepNo}>2</Text>
              <Text style={styles.stepText}>
                Choose <Text style={styles.bold}>Add to Home Screen</Text> <PlusSquare size={15} color={colors.primaryText} />
              </Text>
            </View>
            <Tap style={[styles.primary, { marginTop: spacing.xs }]} onPress={() => close()} scaleTo={0.97}>
              <Text style={styles.primaryText}>Got it</Text>
            </Tap>
          </View>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  host: { position: "absolute", left: 0, right: 0, paddingHorizontal: spacing.md, alignItems: "center", zIndex: 900 },
  card: { width: "100%", maxWidth: 440, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm + 4, borderWidth: 1, borderColor: colors.border, shadowColor: "#000", shadowOpacity: 0.16, shadowRadius: 22, shadowOffset: { width: 0, height: 10 } },
  close: { position: "absolute", top: 8, right: 8, width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", zIndex: 2 },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, paddingRight: spacing.md },
  title: { fontFamily: fonts.display, fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: colors.text },
  text: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.4, marginTop: 2 },
  actions: { flexDirection: "row", gap: spacing.sm },
  primary: { height: 44, borderRadius: 22, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.md },
  primaryText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.sm },
  secondary: { height: 44, borderRadius: 22, paddingHorizontal: spacing.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  secondaryText: { color: colors.text, fontWeight: fontWeight.semibold, fontSize: fontSize.sm },
  steps: { gap: spacing.sm },
  step: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  stepNo: { width: 24, height: 24, borderRadius: 12, overflow: "hidden", textAlign: "center", lineHeight: 24, backgroundColor: colors.primaryTint, color: colors.primaryText, fontWeight: fontWeight.extrabold, fontSize: fontSize.sm },
  stepText: { flex: 1, fontSize: fontSize.sm, color: colors.text },
  bold: { fontWeight: fontWeight.bold },
}));
