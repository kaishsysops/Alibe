import React, { useEffect, useState } from "react";
import { View, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform, Linking } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, ExternalLink, Globe, Landmark, LocateFixed, MapPin, MapPinned, Phone, Pin, Store as StoreIcon } from "lucide-react-native";
import { FacebookIcon, InstagramIcon, TikTokIcon } from "../components/BrandIcons";
import { directionsUrl } from "../utils/storeLinks";
import { api, errorMessage, Listing, mediaUrl, StoreBank, StorePin, StoreProfile, StoreRecord, StoreSocial, uploadMedia } from "../api/client";
import Switch from "../components/Switch";
import { ListingImage } from "../components/ListingCard";
import { DAY_NAMES, HOURS_PATTERN } from "../utils/storeHours";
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
const BANKS = ["BML", "MIB", "CBM", "SBI", "HBL", "MCB"];
type Day = { open: boolean; from: string; to: string };
const DEFAULT_DAY: Day = { open: true, from: "09:00", to: "22:00" };
const MAX_PINS = 3;
const SOCIAL_FIELDS: Array<{ key: keyof StoreSocial; label: string; placeholder: string; Icon: React.ComponentType<{ size?: number; color?: string }> }> = [
  { key: "instagram", label: "Instagram", placeholder: "@yourstore", Icon: InstagramIcon },
  { key: "tiktok", label: "TikTok", placeholder: "@yourstore", Icon: TikTokIcon },
  { key: "facebook", label: "Facebook page", placeholder: "facebook.com/yourstore", Icon: FacebookIcon },
  { key: "website", label: "Website", placeholder: "yourstore.mv", Icon: Globe },
];
// The browser can find the owner; the native apps would need a location
// permission the app doesn't ask for, so they use the map link instead.
const canLocate = Platform.OS === "web" && typeof navigator !== "undefined" && !!navigator.geolocation;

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
  const [hoursOn, setHoursOn] = useState(false);
  const [days, setDays] = useState<Day[]>(() => DAY_NAMES.map(() => ({ ...DEFAULT_DAY })));
  const setDay = (i: number, patch: Partial<Day>) => setDays((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  // Transfers: "keep" what's saved, "edit" a new account, or "remove" it.
  const [bankMode, setBankMode] = useState<"keep" | "edit" | "remove">("keep");
  const [bank, setBank] = useState<StoreBank>({ bankName: "BML", accountName: "", accountNumber: "" });
  const [items, setItems] = useState<Listing[]>([]);
  const [pins, setPins] = useState<string[]>([]);
  const [pin, setPin] = useState<StorePin | null>(null);
  const [pinLink, setPinLink] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [social, setSocial] = useState<StoreSocial>({ instagram: null, tiktok: null, facebook: null, website: null });

  const findPin = async () => {
    if (!pinLink.trim() || pinBusy) return;
    setPinBusy(true);
    try {
      setPin(await api.storeMapPin(pinLink.trim()));
      setPinLink("");
      haptics.success();
    } catch (e) {
      haptics.error();
      toast.error(errorMessage(e, "Couldn't read that link. Please try again."));
    } finally {
      setPinBusy(false);
    }
  };
  const useHere = () => {
    setPinBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPinBusy(false);
        const here = { lat: p.coords.latitude, lng: p.coords.longitude };
        if (here.lat < -1.5 || here.lat > 8.5 || here.lng < 71.5 || here.lng > 74.5) return toast.error("You don't seem to be in the Maldives right now. Paste your shop's Google Maps link instead.");
        setPin(here);
        haptics.success();
      },
      () => {
        setPinBusy(false);
        toast.error("Couldn't get your location. Allow location for Alibe in your browser, or paste a Google Maps link.");
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  useEffect(() => {
    api
      .sellerMe()
      .then((m) => {
        if (!m.store) return navigation.replace("StoreApply");
        setStore(m.store);
        const s = m.store;
        setForm({ logoUrl: s.logoUrl, bannerUrl: s.bannerUrl, about: s.about, address: s.address, phone: s.phone, whatsapp: s.whatsapp, viber: s.viber });
        if (s.hours?.length === 7) {
          setHoursOn(true);
          setDays(s.hours.map((h) => (h ? { open: true, from: h.slice(0, 5), to: h.slice(6, 11) } : { ...DEFAULT_DAY, open: false })));
        }
        setPins(s.pinnedListingIds ?? []);
        if (s.latitude != null && s.longitude != null) setPin({ lat: s.latitude, lng: s.longitude });
        setSocial({ instagram: s.instagram, tiktok: s.tiktok, facebook: s.facebook, website: s.website });
        // The store's items, to pick pins from (only once its page is open).
        api.storePage(s.slug).then((p) => setItems(p.listings)).catch(() => {});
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
    if (hoursOn && days.some((d) => d.open && (!HOURS_PATTERN.test(d.from) || !HOURS_PATTERN.test(d.to)))) {
      haptics.error();
      return toast.error("Write opening times as 24-hour time, like 09:00 and 22:00.");
    }
    try {
      const updated = await api.updateStore({
        ...form,
        hours: hoursOn ? days.map((d) => (d.open ? `${d.from}-${d.to}` : null)) : null,
        pinnedListingIds: pins,
        location: pin,
        ...social,
        ...(bankMode === "edit" ? { bank } : bankMode === "remove" ? { bank: null } : {}),
      });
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
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Where to find you</Text>
          <View style={styles.field}>
            <Text style={styles.label}>Address</Text>
            <View style={styles.inputRow}>
              <MapPin size={17} color={colors.textMuted} />
              <TextInput style={styles.inputBare} value={form.address ?? ""} onChangeText={(t) => set({ address: t })} placeholder="e.g. Majeedhee Magu, Malé" placeholderTextColor={colors.textMuted} maxLength={100} accessibilityLabel="Store address" />
            </View>
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Map pin</Text>
            {pin ? (
              <View style={styles.account}>
                <MapPinned size={18} color={colors.success} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.accountText}>Pin set</Text>
                  <Text style={styles.hint}>Buyers get a Directions button.</Text>
                </View>
                <Tap onPress={() => Linking.openURL(directionsUrl(pin)).catch(() => {})} scaleTo={0.95}>
                  <Text style={styles.link}>Check</Text>
                </Tap>
                <Tap onPress={() => setPin(null)} scaleTo={0.95}>
                  <Text style={[styles.link, { color: colors.danger }]}>Remove</Text>
                </Tap>
              </View>
            ) : (
              <View style={{ gap: spacing.sm }}>
                <Text style={styles.hint}>In Google Maps, tap your shop, then Share, then Copy link, and paste it here.</Text>
                <View style={styles.inputRow}>
                  <MapPin size={17} color={colors.textMuted} />
                  <TextInput style={styles.inputBare} value={pinLink} onChangeText={setPinLink} onSubmitEditing={findPin} placeholder="Paste a Google Maps link" placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} returnKeyType="done" accessibilityLabel="Google Maps link to your shop" />
                  {!!pinLink.trim() && (
                    <Tap onPress={findPin} scaleTo={0.95} disabled={pinBusy}>
                      {pinBusy ? <ActivityIndicator size="small" color={colors.primaryText} /> : <Text style={styles.link}>Add pin</Text>}
                    </Tap>
                  )}
                </View>
                {canLocate && (
                  <Tap style={styles.secondaryButton} onPress={useHere} scaleTo={0.97} disabled={pinBusy}>
                    <LocateFixed size={17} color={colors.text} />
                    <Text style={styles.secondaryText}>Use where I am now</Text>
                  </Tap>
                )}
              </View>
            )}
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

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Find us online</Text>
          <Text style={styles.cardText}>Shown as links on your store page. Paste a name or a link, either works.</Text>
          {SOCIAL_FIELDS.map(({ key, label, placeholder, Icon }) => (
            <View key={key} style={styles.field}>
              <Text style={styles.label}>{label}</Text>
              <View style={styles.inputRow}>
                <Icon size={17} color={key === "tiktok" || key === "website" ? colors.text : undefined} />
                <TextInput style={styles.inputBare} value={social[key] ?? ""} onChangeText={(t) => setSocial((x) => ({ ...x, [key]: t }))} placeholder={placeholder} placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} keyboardType={key === "website" ? "url" : "default"} maxLength={300} accessibilityLabel={label} />
              </View>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Opening hours</Text>
              <Text style={styles.hint}>Buyers see "Open now" or when you open next, in Maldives time.</Text>
            </View>
            <Switch value={hoursOn} onValueChange={setHoursOn} trackColor={{ true: colors.primary, false: colors.border }} thumbColor="#fff" accessibilityLabel="Show opening hours" />
          </View>
          {hoursOn && (
            <View style={{ gap: spacing.sm }}>
              {days.map((d, i) => (
                <View key={DAY_NAMES[i]} style={styles.dayRow}>
                  <Text style={styles.dayName}>{DAY_NAMES[i].slice(0, 3)}</Text>
                  <Switch value={d.open} onValueChange={(open) => setDay(i, { open })} trackColor={{ true: colors.primary, false: colors.border }} thumbColor="#fff" accessibilityLabel={`Open on ${DAY_NAMES[i]}`} />
                  {d.open ? (
                    <View style={styles.times}>
                      <TextInput style={styles.time} value={d.from} onChangeText={(from) => setDay(i, { from })} maxLength={5} placeholder="09:00" placeholderTextColor={colors.textMuted} keyboardType="numbers-and-punctuation" accessibilityLabel={`${DAY_NAMES[i]} opening time`} />
                      <Text style={styles.hint}>to</Text>
                      <TextInput style={styles.time} value={d.to} onChangeText={(to) => setDay(i, { to })} maxLength={5} placeholder="22:00" placeholderTextColor={colors.textMuted} keyboardType="numbers-and-punctuation" accessibilityLabel={`${DAY_NAMES[i]} closing time`} />
                    </View>
                  ) : (
                    <Text style={[styles.hint, { flex: 1 }]}>Closed</Text>
                  )}
                </View>
              ))}
              <Tap onPress={() => setDays((all) => all.map((x) => (x.open ? { ...x, from: days.find((y) => y.open)?.from ?? x.from, to: days.find((y) => y.open)?.to ?? x.to } : x)))} scaleTo={0.96} style={{ alignSelf: "flex-start" }}>
                <Text style={styles.link}>Copy {DAY_NAMES[Math.max(0, days.findIndex((y) => y.open))]}'s times to every open day</Text>
              </Tap>
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Bank transfers</Text>
          <Text style={styles.cardText}>The account buyers pay when they choose bank transfer for a store item. They see it only on their order, never on your store page. Leave it empty to use your own account.</Text>
          {bankMode === "edit" ? (
            <View style={{ gap: spacing.sm }}>
              <View style={styles.chips}>
                {BANKS.map((b) => (
                  <Tap key={b} style={[styles.chip, bank.bankName === b && styles.chipOn]} onPress={() => setBank((x) => ({ ...x, bankName: b }))} scaleTo={0.95} accessibilityState={{ selected: bank.bankName === b }}>
                    <Text style={[styles.chipText, bank.bankName === b && styles.chipTextOn]}>{b}</Text>
                  </Tap>
                ))}
              </View>
              <TextInput style={styles.input} value={bank.accountName} onChangeText={(accountName) => setBank((x) => ({ ...x, accountName }))} placeholder="Name on the account" placeholderTextColor={colors.textMuted} autoCapitalize="words" accessibilityLabel="Name on the store's account" />
              <TextInput style={styles.input} value={bank.accountNumber} onChangeText={(accountNumber) => setBank((x) => ({ ...x, accountNumber }))} placeholder="Account number" placeholderTextColor={colors.textMuted} keyboardType="number-pad" accessibilityLabel="Store account number" />
              <Tap onPress={() => setBankMode("keep")} scaleTo={0.96} style={{ alignSelf: "flex-start" }}>
                <Text style={styles.link}>Cancel</Text>
              </Tap>
            </View>
          ) : store.bankAccountNumber && bankMode === "keep" ? (
            <View style={styles.account}>
              <Landmark size={18} color={colors.textMuted} />
              <Text style={styles.accountText} numberOfLines={1}>
                {store.bankName} · {store.bankAccountName} · {store.bankAccountNumber}
              </Text>
              <Tap onPress={() => (setBank({ bankName: store.bankName ?? "BML", accountName: store.bankAccountName ?? "", accountNumber: "" }), setBankMode("edit"))} scaleTo={0.95}>
                <Text style={styles.link}>Change</Text>
              </Tap>
              <Tap onPress={() => setBankMode("remove")} scaleTo={0.95}>
                <Text style={[styles.link, { color: colors.danger }]}>Remove</Text>
              </Tap>
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {bankMode === "remove" && <Text style={styles.hint}>Removed when you save. Buyers will see your own account.</Text>}
              <Tap style={styles.secondaryButton} onPress={() => setBankMode("edit")} scaleTo={0.97}>
                <Landmark size={17} color={colors.text} />
                <Text style={styles.secondaryText}>Add the store's account</Text>
              </Tap>
            </View>
          )}
        </View>

        {items.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Pinned items</Text>
            <Text style={styles.cardText}>Pick up to {MAX_PINS} items to show first on your store page, like your best sellers or this week's deal.</Text>
            <View style={styles.pinGrid}>
              {items.map((l) => {
                const at = pins.indexOf(l.id);
                const on = at >= 0;
                return (
                  <Tap
                    key={l.id}
                    style={[styles.pinItem, on && styles.pinItemOn]}
                    onPress={() => {
                      if (on) return setPins((p) => p.filter((x) => x !== l.id));
                      if (pins.length >= MAX_PINS) return toast.info(`You can pin ${MAX_PINS} items. Unpin one first.`);
                      haptics.select();
                      setPins((p) => [...p, l.id]);
                    }}
                    scaleTo={0.96}
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${on ? "Unpin" : "Pin"} ${l.title}`}
                  >
                    <ListingImage uri={l.images[0]} style={styles.pinImage} width={200} />
                    {on && (
                      <View style={styles.pinBadge}>
                        <Text style={styles.pinBadgeText}>{at + 1}</Text>
                      </View>
                    )}
                    <Text style={styles.pinTitle} numberOfLines={1}>
                      {l.title}
                    </Text>
                  </Tap>
                );
              })}
            </View>
            {pins.length > 0 && (
              <View style={styles.pinCount}>
                <Pin size={14} color={colors.primaryText} />
                <Text style={styles.hint}>
                  {pins.length} of {MAX_PINS} pinned
                </Text>
              </View>
            )}
          </View>
        )}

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
  hint: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: 19 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  dayRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, minHeight: 44 },
  dayName: { width: 40, fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  times: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  time: { flex: 1, minWidth: 0, width: 0, height: 40, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.border, textAlign: "center", fontSize: fontSize.base, color: colors.text, backgroundColor: colors.background, fontVariant: ["tabular-nums"], outlineStyle: "none" as any },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, justifyContent: "center", backgroundColor: colors.card },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  chipText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  chipTextOn: { color: colors.primaryText },
  account: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, padding: spacing.sm + 4, borderRadius: radius.md, backgroundColor: colors.background },
  accountText: { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text },
  secondaryButton: { flexDirection: "row", gap: spacing.sm, height: controlHeight.secondary, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  secondaryText: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  pinGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  pinItem: { width: "31%", flexGrow: 1, maxWidth: 160, gap: 4, padding: 4, borderRadius: radius.md, borderWidth: 2, borderColor: "transparent" },
  pinItemOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  pinImage: { width: "100%", aspectRatio: 1, borderRadius: radius.sm },
  pinBadge: { position: "absolute", top: 8, right: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  pinBadgeText: { color: "#fff", fontSize: fontSize.caption, fontWeight: fontWeight.extrabold },
  pinTitle: { fontSize: fontSize.caption, fontWeight: fontWeight.semibold, color: colors.text, paddingHorizontal: 2 },
  pinCount: { flexDirection: "row", alignItems: "center", gap: 6 },
  viewPage: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingVertical: spacing.sm },
  saveBar: { paddingTop: spacing.sm + 4, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border },
  save: { height: controlHeight.primary, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center", width: "100%", maxWidth: 640, alignSelf: "center" },
  saveText: { color: "#fff", fontWeight: fontWeight.extrabold, fontSize: fontSize.md },
}));
