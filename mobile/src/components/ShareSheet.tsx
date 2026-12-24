import React, { useEffect, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { Image } from "expo-image";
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
  shareInstagramStory,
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
  // Four looks for the Story picture (backend/src/storyImage.ts), previewed
  // small; the chosen one is shared full size.
  const [style, setStyle] = useState<StoryStyle>("classic");
  const styleUrl = (st: StoryStyle, w?: number) => (storyImage ? `${storyImage}?style=${st}${w ? `&w=${w}` : ""}` : "");
  const [storyFile, setStoryFile] = useState<globalThis.File | null>(null);
  useEffect(() => {
    if (!visible || !storyImage) return;
    let live = true;
    setStoryFile(null);
    loadStoryFile(styleUrl(style)).then((f) => live && setStoryFile(f));
    return () => {
      live = false;
    };
  }, [visible, storyImage, style]);

  const postStory = () => {
    if (!payload || !storyImage) return;
    const fail = () => toast.error("Couldn't make the picture. Try again.");
    // Web: share straight from the tap (Safari requires it). Phones: close
    // this sheet first, so the system share menu isn't opened over it.
    if (Platform.OS === "web") {
      shareStory(payload, styleUrl(style), storyFile)
        .then((r) => r === "saved" && toast.success("Picture saved. Post it to your WhatsApp Status or Instagram Story."))
        .catch(fail);
      onClose();
      return;
    }
    onClose();
    setTimeout(() => {
      toast.success("Link copied. Add it as a link sticker on your Story.");
      shareStory(payload, styleUrl(style), null).catch(fail);
    }, 350);
  };

  // Instagram: a Story needs a picture, not a link. With a listing's Story
  // picture: the phone apps open Instagram's Story editor directly when they
  // can (that needs Instagram and the Meta app id); otherwise the picture
  // goes to the share menu, where Instagram offers Story. The link is copied
  // for the link sticker. Without a picture (stores, profiles): the link.
  const instagram = () => {
    if (!payload) return;
    if (!storyImage) return run(shareToInstagram, canShareNatively() ? undefined : "Link copied. Paste it in an Instagram message.", "Instagram")();
    if (Platform.OS === "web") return postStory();
    onClose();
    setTimeout(() => {
      shareInstagramStory(payload, styleUrl(style))
        .then((r) => {
          if (r === "shared") toast.success("Link copied. Add it as a link sticker on your Story.");
          else {
            toast.success("Pick Instagram, then Story. The link is copied for the link sticker.");
            return shareStory(payload, styleUrl(style), null);
          }
        })
        .catch(() => toast.error("Couldn't make the picture. Try again."));
    }, 350);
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
      onPress: instagram,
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
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.styles} accessibilityRole="radiogroup">
          {STORY_STYLES.map((st) => {
            const on = style === st.key;
            return (
              <Tap key={st.key} onPress={() => setStyle(st.key)} scaleTo={0.95} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${st.label} style`} style={styles.styleItem}>
                <View style={[styles.styleFrame, on && { borderColor: colors.primaryFill }]}>
                  <Image source={{ uri: styleUrl(st.key, 240) }} style={styles.stylePreview} contentFit="cover" transition={120} />
                </View>
                <Text style={[styles.styleLabel, on && { color: colors.text, fontWeight: fontWeight.bold }]}>{st.label}</Text>
              </Tap>
            );
          })}
        </ScrollView>
      )}
      {!!storyImage && (
        <Tap style={styles.story} onPress={postStory} scaleTo={0.98} accessibilityLabel="Post to your WhatsApp Status or Instagram Story">
          <View style={[styles.storyIcon, { backgroundColor: colors.primaryTint }]}>
            <ImagePlus size={22} color={colors.primaryText} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.storyTitle}>Post to your Status or Story</Text>
            <Text style={styles.storyText}>The picture above, with the price and where to find it</Text>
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

type StoryStyle = "classic" | "bold" | "night" | "tag";
const STORY_STYLES: { key: StoryStyle; label: string }[] = [
  { key: "classic", label: "Classic" },
  { key: "bold", label: "Bold" },
  { key: "night", label: "Night" },
  { key: "tag", label: "Price tag" },
];

const useStyles = makeStyles((colors) => ({
  styles: { paddingHorizontal: spacing.md, gap: spacing.sm + 4, paddingTop: spacing.xs, paddingBottom: spacing.sm },
  styleItem: { alignItems: "center", gap: 6 },
  styleFrame: { width: 78, height: 139, borderRadius: radius.sm + 2, borderWidth: 2, borderColor: "transparent", padding: 2 },
  stylePreview: { flex: 1, borderRadius: radius.sm - 1, backgroundColor: colors.border },
  styleLabel: { fontSize: fontSize.caption, color: colors.textMuted, fontWeight: fontWeight.semibold },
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
