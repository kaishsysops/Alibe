import React from "react";
import { View } from "react-native";
import { Copy, Share2 } from "lucide-react-native";
import { InstagramIcon } from "./BrandIcons";
import { Text } from "../i18n/Text";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";
import { canShareNatively, copyLink, sellerUrl, shareNatively, storeUrl } from "../utils/share";
import { haptics } from "../utils/haptics";
import { useToast } from "./Toast";
import Tap from "./Tap";

// The seller's own link (their store page, or their profile) to put in an
// Instagram or Facebook bio, so followers land on Alibe to buy, with chat,
// Buy now and Alibe Pay, instead of in DMs.
export default function ShopLinkCard({ userId, name, store }: { userId: string; name: string; store?: { name: string; slug: string } | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const url = store ? storeUrl(store.slug) : sellerUrl(userId);
  const payload = { title: store?.name ?? name, text: `Shop ${store?.name ?? name} on Alibe`, url };
  const shown = url.replace(/^https?:\/\//, "");
  const copy = () =>
    copyLink(payload)
      .then(() => {
        haptics.success();
        toast.success("Link copied. Paste it in your Instagram bio.");
      })
      .catch(() => toast.error("Couldn't copy the link."));
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: colors.primaryTint }]}>
          <InstagramIcon size={20} color={colors.primaryText} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{store ? "Your store link" : "Your shop link"}</Text>
          <Text style={styles.text}>Put it in your Instagram or Facebook bio. Followers can see everything you sell, chat, and buy safely here.</Text>
        </View>
      </View>
      <Tap style={styles.link} onPress={copy} scaleTo={0.98} accessibilityLabel={`Copy ${shown}`}>
        <Text style={styles.linkText} numberOfLines={1}>
          {shown}
        </Text>
        <Copy size={16} color={colors.textMuted} />
      </Tap>
      <View style={styles.row}>
        <Tap style={[styles.button, styles.primary]} onPress={copy} scaleTo={0.97}>
          <Copy size={16} color="#fff" />
          <Text style={styles.primaryText}>Copy link</Text>
        </Tap>
        {canShareNatively() && (
          <Tap style={[styles.button, styles.secondary]} onPress={() => shareNatively(payload).catch(() => {})} scaleTo={0.97}>
            <Share2 size={16} color={colors.primaryText} />
            <Text style={[styles.secondaryText, { color: colors.primaryText }]}>Share</Text>
          </Tap>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm + 4, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  text: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: 19 },
  link: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.background },
  linkText: { flex: 1, fontSize: fontSize.base, color: colors.text, fontWeight: fontWeight.semibold },
  row: { flexDirection: "row", gap: spacing.sm },
  button: { flex: 1, height: 44, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  primary: { backgroundColor: colors.primaryFill },
  primaryText: { color: "#fff", fontSize: fontSize.base, fontWeight: fontWeight.bold },
  secondary: { backgroundColor: colors.primaryTint },
  secondaryText: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
}));
