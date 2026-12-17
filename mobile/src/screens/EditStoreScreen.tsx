import React, { useEffect, useState } from "react";
import { View, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, ExternalLink, MapPin, Phone, Store as StoreIcon } from "lucide-react-native";
import { api, errorMessage, mediaUrl, StoreProfile, StoreRecord, uploadMedia } from "../api/client";
import { useToast } from "../components/Toast";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import Tap from "../components/Tap";
import Doodles from "../components/Doodles";
import { Skeleton, SkeletonGroup } from "../components/Skeleton";
import { WhatsAppIcon, ViberIcon } from "../components/BrandIcons";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, cardShadow, fontSize, fontWeight, controlHeight, fonts } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { haptics } from "../utils/haptics";

const ABOUT_MAX = 400;
const EMPTY: StoreProfile = { logoUrl: null, bannerUrl: null, about: null, address: null, phone: null, whatsapp: null, viber: null };

// Seller account > Edit store: the store's own face and contacts. The page is
// laid out like the store page itself, so the banner and logo are edited in
// place. Its numbers are the store's: the owner's personal ones never show.
export default function EditStoreScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { isDesktopWeb, gutter } = useResponsive();
  const [store, setStore] = useState<StoreRecord | null>(null);
  const [form, setForm] = useState<StoreProfile>(EMPTY);
  const [uploading, setUploading] = useState<"logo" | "banner" | null>(null);
  const set = (patch: Partial<StoreProfile>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    api
      .sellerMe()
      .then((m) => {
        if (!m.store) return navigation.replace("StoreApply");
        setStore(m.store);
        const s = m.store;
        setForm({ logoUrl: s.logoUrl, bannerUrl: s.bannerUrl, about: s.about, address: s.address, phone: s.phone, whatsapp: s.whatsapp, viber: s.viber });
      })
      .catch((e) => toast.error(errorMessage(e)));
  }, [navigation, toast]);

  const pick = async (kind: "logo" | "banner") => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return toast.error("Allow photo access to choose a picture.");
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
        allowsEditing: true,
        aspect: kind === "logo" ? [1, 1] : [3, 1],
      });
      if (result.canceled || !result.assets[0]) return;
      setUploading(kind);
      const asset = result.assets[0];
      const { url } = await uploadMedia(asset.uri, asset.mimeType ?? "image/jpeg");
      set(kind === "logo" ? { logoUrl: url } : { bannerUrl: url });
    } catch (e) {
      toast.error(errorMessage(e, "That photo didn't upload. Please try again."));
    } finally {
      setUploading(null);
    }
  };

  const [save, saving] = useSingleFlight(async () => {
    try {
      const updated = await api.updateStore(form);
      setStore(updated);
      haptics.success();
      toast.success("Your store page is updated.");
      navigation.goBack();
    } catch (e) {
      haptics.error();
      toast.error(errorMessage(e));
    }
  });

  const header = isDesktopWeb ? <WebNavBar active="profile" /> : <ScreenHeader title="Edit store" />;
  if (!store) {
    return (
      <View style={styles.container}>
        {header}
        <View style={[styles.scroll, { paddingHorizontal: gutter }]}>
          <SkeletonGroup>
            <Skeleton width="100%" height={180} rounded={radius.lg} />
            <Skeleton width="100%" height={200} rounded={radius.lg} style={{ marginTop: spacing.md }} />
          </SkeletonGroup>
        </View>
      </View>
    );
  }

  const contactField = (key: "phone" | "whatsapp" | "viber", label: string, icon: React.ReactNode, extra?: React.ReactNode) => (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {extra}
      </View>
      <View style={styles.inputRow}>
        {icon}
        <TextInput
          style={styles.inputBare}
          value={form[key] ?? ""}
          onChangeText={(t) => set({ [key]: t } as Partial<StoreProfile>)}
          placeholder="e.g. 7771234"
          placeholderTextColor={colors.textMuted}
          keyboardType="phone-pad"
          maxLength={20}
          accessibilityLabel={`Store ${label} number`}
        />
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {header}
      <ScrollView contentContainerStyle={[styles.scroll, { paddingHorizontal: gutter }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* The store page's own header, edited in place. */}
        <View style={styles.face}>
          <Tap style={styles.banner} onPress={() => pick("banner")} disabled={!!uploading} scaleTo={0.99} accessibilityLabel={form.bannerUrl ? "Change the banner" : "Add a banner"}>
            {form.bannerUrl ? (
              <Image source={{ uri: mediaUrl(form.bannerUrl) }} style={StyleFill} contentFit="cover" />
            ) : (
              <View style={[StyleFill, { backgroundColor: colors.primaryTint }]}>
                <Doodles color={colors.primaryText} opacity={0.12} cell={56} seed={7} />
              </View>
            )}
            <View style={styles.bannerChip}>
              {uploading === "banner" ? <ActivityIndicator size="small" color="#fff" /> : <Camera size={15} color="#fff" />}
              <Text style={styles.bannerChipText}>{form.bannerUrl ? "Change banner" : "Add a banner"}</Text>
            </View>
          </Tap>
          <View style={styles.faceRow}>
            <Tap style={styles.logo} onPress={() => pick("logo")} disabled={!!uploading} scaleTo={0.96} accessibilityLabel="Change the logo">
              {form.logoUrl ? <Image source={{ uri: mediaUrl(form.logoUrl) }} style={StyleFill} contentFit="cover" /> : <StoreIcon size={30} color={colors.primaryText} />}
              <View style={styles.logoBadge}>{uploading === "logo" ? <ActivityIndicator size="small" color="#fff" /> : <Camera size={13} color="#fff" />}</View>
            </Tap>
            <View style={{ flex: 1, minWidth: 0, paddingTop: spacing.sm }}>
              <Text style={styles.name} numberOfLines={2}>
                {store.name}
              </Text>
              <Text style={styles.nameHint}>To rename the store, contact support.</Text>
            </View>
          </View>
          <Text style={styles.faceHint}>Banner: a wide picture, 3 by 1, like your shop front or products. Logo: square.</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>About the store</Text>
          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>About</Text>
              <Text style={styles.counter}>
                {(form.about ?? "").length}/{ABOUT_MAX}
              </Text>
            </View>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={form.about ?? ""}
              onChangeText={(t) => set({ about: t })}
              placeholder="What you sell, opening hours, delivery to other islands…"
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={ABOUT_MAX}
              textAlignVertical="top"
              accessibilityLabel="About the store"
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Address</Text>
            <View style={styles.inputRow}>
              <MapPin size={17} color={colors.textMuted} />
              <TextInput style={styles.inputBare} value={form.address ?? ""} onChangeText={(t) => set({ address: t })} placeholder="e.g. Majeedhee Magu, Malé" placeholderTextColor={colors.textMuted} maxLength={100} accessibilityLabel="Store address" />
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>How customers reach you</Text>
          <Text style={styles.cardText}>The store's own numbers, shown on your store page. Your personal number and profile stay private. Leave any of them empty to hide it.</Text>
          {contactField("phone", "Phone", <Phone size={17} color={colors.textMuted} />)}
          {contactField(
            "whatsapp",
            "WhatsApp",
            <WhatsAppIcon size={18} />,
            !!form.phone && form.whatsapp !== form.phone ? (
              <Tap onPress={() => set({ whatsapp: form.phone })} scaleTo={0.95} accessibilityLabel="Use the phone number for WhatsApp">
                <Text style={styles.link}>Same as phone</Text>
              </Tap>
            ) : null
          )}
          {contactField(
            "viber",
            "Viber",
            <ViberIcon size={18} />,
            !!form.phone && form.viber !== form.phone ? (
              <Tap onPress={() => set({ viber: form.phone })} scaleTo={0.95} accessibilityLabel="Use the phone number for Viber">
                <Text style={styles.link}>Same as phone</Text>
              </Tap>
            ) : null
          )}
        </View>

        <Tap style={styles.viewPage} onPress={() => navigation.navigate("Store", { slug: store.slug })} scaleTo={0.98}>
          <ExternalLink size={16} color={colors.primaryText} />
          <Text style={styles.link}>See your store page</Text>
        </Tap>
      </ScrollView>
      <View style={[styles.saveBar, { paddingBottom: Math.max(insets.bottom, spacing.md), paddingHorizontal: gutter }]}>
        <Tap style={[styles.save, (saving || !!uploading) && { opacity: 0.6 }]} onPress={() => save()} disabled={saving || !!uploading} scaleTo={0.97}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save changes</Text>}
        </Tap>
      </View>
    </KeyboardAvoidingView>
  );
}

const StyleFill = { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingVertical: spacing.md, paddingBottom: spacing.xl, gap: spacing.md, width: "100%", maxWidth: 640, alignSelf: "center" },
  face: { gap: spacing.sm },
  banner: { aspectRatio: 3, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.primaryTint, justifyContent: "flex-end", alignItems: "flex-end", padding: spacing.sm },
  bannerChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.55)" },
  bannerChipText: { color: "#fff", fontSize: fontSize.sm, fontWeight: fontWeight.bold },
  faceRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, marginTop: -44, paddingHorizontal: spacing.md },
  logo: { width: 88, height: 88, borderRadius: 24, backgroundColor: colors.card, borderWidth: 4, borderColor: colors.background, alignItems: "center", justifyContent: "center", overflow: "hidden", ...cardShadow },
  logoBadge: { position: "absolute", right: 4, bottom: 4, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text, marginTop: 44 },
  nameHint: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 2 },
  faceHint: { fontSize: fontSize.caption, color: colors.textMuted, lineHeight: 17, paddingHorizontal: spacing.xs },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md + 4, gap: spacing.md, ...cardShadow },
  cardTitle: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  cardText: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: -8, lineHeight: 19 },
  field: { gap: 6 },
  labelRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: spacing.sm },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  counter: { fontSize: fontSize.caption, color: colors.textMuted, fontVariant: ["tabular-nums"] },
  link: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primaryText },
  input: { minHeight: controlHeight.input, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: spacing.md, fontSize: fontSize.md, color: colors.text, backgroundColor: colors.background, outlineStyle: "none" as any },
  multiline: { height: 156, paddingTop: 14, paddingBottom: 14, lineHeight: 21 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: controlHeight.input, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: spacing.md, backgroundColor: colors.background },
  inputBare: { flex: 1, height: "100%", fontSize: fontSize.md, color: colors.text, outlineStyle: "none" as any },
  viewPage: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingVertical: spacing.sm },
  saveBar: { paddingTop: spacing.sm + 4, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border },
  save: { height: controlHeight.primary, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center", width: "100%", maxWidth: 640, alignSelf: "center" },
  saveText: { color: "#fff", fontWeight: fontWeight.extrabold, fontSize: fontSize.md },
}));
