import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Text } from "../i18n/Text";
import { ImagePlus, Link2, Share2 } from "lucide-react-native";
import { Sheet } from "./Sheet";
import Tap from "./Tap";
import { useToast } from "./Toast";
import { FacebookIcon, InstagramIcon, ViberIcon, WhatsAppIcon, FACEBOOK_BLUE, INSTAGRAM_PINK, VIBER_PURPLE, WHATSAPP_GREEN } from "./BrandIcons";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";
import Mascot from "./Mascot";
import {
  SharePayload,
  canShareNatively,
  copyLink,
  shareNatively,
  shareToFacebook,
  shareToInstagram,
  shareToViber,
  shareToWhatsApp,
  loadStoryFile,
  shareStory,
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
  storyImage,
  celebrate,
}: {
  visible: boolean;
  onClose: () => void;
  payload: SharePayload | null;
  title?: string;
  subtitle?: string;
  // "Cancel" like every other sheet; "Not now" when we're inviting them to share.
  dismissLabel?: string;
  // Listings: their Status/Story picture (storyImageUrl), offered first.
  storyImage?: string;
  // Straight after posting: the mascot cheers above the options.
  celebrate?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [storyFile, setStoryFile] = useState<File | null>(null);
  useEffect(() => {
    if (!visible || !storyImage) return;
    let live = true;
    loadStoryFile(storyImage).then((f) => live && setStoryFile(f));
    return () => {
      live = false;
    };
  }, [visible, storyImage]);

  const postStory = () => {
    if (!payload || !storyImage) return;
    shareStory(payload, storyImage, storyFile)
      .then((r) => r === "saved" && toast.success("Picture saved. Post it to your WhatsApp Status or Instagram Story."))
      .catch(() => toast.error("Couldn't make the picture. Try again."));
    onClose();
  };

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
      {celebrate && (
        <View style={{ alignItems: "center", marginTop: -spacing.sm }}>
          <Mascot pose="celebrate" size={96} />
        </View>
      )}
      {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      {!!storyImage && (
        <Tap style={styles.story} onPress={postStory} scaleTo={0.98} accessibilityLabel="Post to your WhatsApp Status or Instagram Story">
          <View style={[styles.storyIcon, { backgroundColor: colors.primaryTint }]}>
            <ImagePlus size={22} color={colors.primaryText} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.storyTitle}>Post to your Status or Story</Text>
            <Text style={styles.storyText}>A ready-made picture with the photo, price and link</Text>
          </View>
        </Tap>
      )}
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
  story: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginHorizontal: spacing.md, marginTop: spacing.xs, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  storyIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  storyTitle: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  storyText: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  target: { width: "33.33%", alignItems: "center", gap: spacing.xs, paddingVertical: spacing.sm },
  circle: { width: 56, height: 56, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  label: { fontSize: fontSize.caption, color: colors.text, fontWeight: fontWeight.medium },
  cancel: { marginHorizontal: spacing.md, marginTop: spacing.xs, minHeight: 50, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  cancelText: { fontSize: fontSize.md, color: colors.text, fontWeight: fontWeight.medium },
}));
