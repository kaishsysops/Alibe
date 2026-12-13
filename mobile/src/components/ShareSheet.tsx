import React from "react";
import { Text, View } from "react-native";
import { Link2, Share2 } from "lucide-react-native";
import { Sheet } from "./Sheet";
import Tap from "./Tap";
import { useToast } from "./Toast";
import { FacebookIcon, InstagramIcon, ViberIcon, WhatsAppIcon, FACEBOOK_BLUE, INSTAGRAM_PINK, VIBER_PURPLE, WHATSAPP_GREEN } from "./BrandIcons";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";
import {
  SharePayload,
  canShareNatively,
  copyLink,
  shareNatively,
  shareToFacebook,
  shareToInstagram,
  shareToViber,
  shareToWhatsApp,
} from "../utils/share";

// Share a listing or store to the apps people in the Maldives trade on.
// The link opens a preview card (photo, title, price) in each of them.
export default function ShareSheet({
  visible,
  onClose,
  payload,
  title = "Share",
  subtitle,
  dismissLabel = "Cancel",
}: {
  visible: boolean;
  onClose: () => void;
  payload: SharePayload | null;
  title?: string;
  subtitle?: string;
  // "Cancel" like every other sheet; "Not now" when we're inviting them to share.
  dismissLabel?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();

  const run = (fn: (p: SharePayload) => unknown, after?: string, failApp?: string) => () => {
    if (!payload) return;
    try {
      Promise.resolve(fn(payload))
        .then(() => after && toast.success(after))
        .catch(() => toast.error(failApp ? `Couldn't open ${failApp}. Is it installed on this device?` : "Couldn't share this."));
    } catch {
      toast.error("Couldn't share this.");
    }
    onClose();
  };

  const targets = [
    { key: "whatsapp", label: "WhatsApp", bg: WHATSAPP_GREEN, icon: <WhatsAppIcon size={26} color="#fff" />, onPress: run(shareToWhatsApp, undefined, "WhatsApp") },
    { key: "viber", label: "Viber", bg: VIBER_PURPLE, icon: <ViberIcon size={26} color="#fff" />, onPress: run(shareToViber, undefined, "Viber") },
    { key: "facebook", label: "Facebook", bg: FACEBOOK_BLUE, icon: <FacebookIcon size={26} color="#fff" />, onPress: run(shareToFacebook, undefined, "Facebook") },
    {
      key: "instagram",
      label: "Instagram",
      bg: INSTAGRAM_PINK,
      icon: <InstagramIcon size={24} color="#fff" />,
      onPress: run(shareToInstagram, canShareNatively() ? undefined : "Link copied. Paste it in an Instagram message.", "Instagram"),
    },
    { key: "copy", label: "Copy link", bg: colors.background, icon: <Link2 size={24} color={colors.text} />, onPress: run(copyLink, "Link copied. Paste it anywhere to share.") },
    ...(canShareNatively()
      ? [{ key: "more", label: "More", bg: colors.background, icon: <Share2 size={22} color={colors.text} />, onPress: run(shareNatively) }]
      : []),
  ];

  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      <View style={styles.grid}>
        {targets.map((t) => (
          <Tap key={t.key} style={styles.target} onPress={t.onPress} scaleTo={0.92} accessibilityLabel={`Share on ${t.label}`}>
            <View style={[styles.circle, { backgroundColor: t.bg }]}>{t.icon}</View>
            <Text style={styles.label} numberOfLines={1}>
              {t.label}
            </Text>
          </Tap>
        ))}
      </View>
      <Tap style={styles.cancel} onPress={onClose} scaleTo={0.98}>
        <Text style={styles.cancelText}>{dismissLabel}</Text>
      </Tap>
    </Sheet>
  );
}

const useStyles = makeStyles((colors) => ({
  subtitle: { fontSize: fontSize.sm, color: colors.textMuted, paddingHorizontal: spacing.lg, marginTop: -spacing.xs, marginBottom: spacing.sm, lineHeight: 20 },
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  target: { width: "33.33%", alignItems: "center", gap: spacing.xs, paddingVertical: spacing.sm },
  circle: { width: 56, height: 56, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  label: { fontSize: fontSize.caption, color: colors.text, fontWeight: fontWeight.medium },
  cancel: { marginHorizontal: spacing.md, marginTop: spacing.xs, minHeight: 50, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  cancelText: { fontSize: fontSize.md, color: colors.text, fontWeight: fontWeight.medium },
}));
