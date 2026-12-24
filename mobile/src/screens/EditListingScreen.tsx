import QuantityStepper from "../components/QuantityStepper";
import FormScroll from "../components/FormScroll";
import React, { useEffect, useMemo, useState } from "react";
import { View, ScrollView, ActivityIndicator, Image, KeyboardAvoidingView, Platform } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { Plus, Star, X, Trash2, Check, PackageSearch } from "lucide-react-native";
import { api, Atoll, Category, DeliveryOption, errorMessage, Listing, ListingAttributes, mediaUrl, uploadMedia } from "../api/client";
import CategoryPicker, { AttributeFields } from "../components/CategoryPicker";
import { buildCategoryTree } from "../utils/categoryTree";
import { useAuth, DRAFT_PREFIX } from "../api/AuthContext";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import EmptyState from "../components/EmptyState";
import { useAppAlert } from "../components/AppAlertProvider";
import { Skeleton, SkeletonGroup } from "../components/Skeleton";
import { useToast } from "../components/Toast";
import Tap from "../components/Tap";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, controlHeight, contentWidth } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { usePersistentState } from "../hooks/usePersistentState";
import { IslandField } from "../components/IslandPicker";
import PostAsPicker from "../components/PostAsPicker";
import { useSellerStanding } from "../components/PremiumPromo";
import { isLocalPhoto, rememberPicked, STALE_PHOTOS_MESSAGE, stalePhotos, uploadNow } from "../utils/pickedPhotos";

const CONDITIONS: Array<{ value: Listing["condition"]; label: string }> = [
  { value: "NEW", label: "New" },
  { value: "LIKE_NEW", label: "Like new" },
  { value: "GOOD", label: "Good" },
  { value: "FAIR", label: "Fair" },
];
const DELIVERY: Array<{ value: DeliveryOption; label: string }> = [
  { value: "PICKUP", label: "Pickup" },
  { value: "FERRY", label: "Ferry cargo" },
  { value: "COURIER", label: "Courier" },
];

type Form = {
  loaded: boolean;
  images: string[];
  title: string;
  price: string;
  // Left to sell; only sent when changed (0 = sold out).
  quantity: number;
  startQuantity: number;
  acceptsOffers?: boolean;
  deliveryFee?: string;
  description: string;
  condition: Listing["condition"];
  categoryId: string;
  attributes?: ListingAttributes;
  islandId: string;
  deliveryOptions: DeliveryOption[];
  deliveryNote: string;
  asStore?: boolean;
};

const EMPTY: Form = { loaded: false, images: [], title: "", price: "", quantity: 1, startQuantity: 1, description: "", condition: "GOOD", categoryId: "", islandId: "", deliveryOptions: ["PICKUP"], deliveryNote: "" };

export default function EditListingScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const showAlert = useAppAlert();
  const { user } = useAuth();
  const { isDesktopWeb } = useResponsive();
  const id: string = route.params.id;
  const [categories, setCategories] = useState<Category[]>([]);
  const [atolls, setAtolls] = useState<Atoll[]>([]);
  const [missing, setMissing] = useState(false);
  // Unsaved edits survive leaving the screen; cleared once saved.
  const [form, setForm, { hydrated, clear }] = usePersistentState<Form>(`${DRAFT_PREFIX}edit.${id}`, EMPTY);
  const tree = useMemo(() => buildCategoryTree(categories), [categories]);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  // Photos per item: 12 with Premium.
  const MAX_IMAGES = useSellerStanding()?.premium ? 12 : 6;

  useEffect(() => {
    api.categories().then(setCategories).catch(() => {});
    api.atolls().then(setAtolls).catch(() => {});
  }, []);

  useEffect(() => {
    if (!hydrated || form.loaded) return;
    api
      .listing(id)
      .then((l) =>
        setForm({
          loaded: true,
          images: l.images,
          title: l.title,
          price: String(l.price),
          quantity: l.quantity ?? 1,
          startQuantity: l.quantity ?? 1,
          acceptsOffers: l.acceptsOffers ?? true,
          deliveryFee: l.deliveryFee != null ? String(l.deliveryFee) : "",
          description: l.description,
          condition: l.condition,
          categoryId: l.category.id,
          attributes: l.attributes ?? {},
          islandId: l.island.id,
          deliveryOptions: l.deliveryOptions?.length ? l.deliveryOptions : ["PICKUP"],
          deliveryNote: l.deliveryNote ?? "",
          asStore: !!l.storeId,
        })
      )
      .catch(() => setMissing(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, id]);

  const addPhotos = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return toast.error("Allow photo access in Settings to add listing images.");
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, MAX_IMAGES - form.images.length),
      quality: 0.7,
    });
    if (result.canceled) return;
    const picked = result.assets.slice(0, Math.max(0, MAX_IMAGES - form.images.length));
    rememberPicked(picked.map((a) => a.uri));
    set({ images: [...form.images, ...picked.map((a) => a.uri)] });
    // On the website, upload each photo now so the saved draft survives a
    // reload (utils/pickedPhotos.ts). One that fails is tried again on Save.
    for (const asset of picked) {
      if (!uploadNow(asset.uri)) continue;
      uploadMedia(asset.uri, asset.mimeType ?? "image/jpeg")
        .then(({ url }) => setForm((f) => ({ ...f, images: f.images.map((x) => (x === asset.uri ? url : x)) })))
        .catch(() => {});
    }
  };

  // A draft restored after the website reloaded can hold photos that are gone.
  useEffect(() => {
    if (!hydrated) return;
    const stale = stalePhotos(form.images);
    if (!stale.length) return;
    setForm((f) => ({ ...f, images: f.images.filter((x) => !stale.includes(x)) }));
    toast.info(STALE_PHOTOS_MESSAGE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  const [save, saving] = useSingleFlight(async () => {
    if (!user) return;
    if (form.title.trim().length < 3) return toast.error("Give your item a title of at least 3 characters.");
    if (!form.price) return toast.error("Add a price. Use 0 if you're giving it away.");
    if (!form.images.length) return toast.error("Keep at least one photo.");
    try {
      const images: string[] = [];
      for (const uri of form.images) {
        if (!isLocalPhoto(uri)) images.push(uri);
        else images.push((await uploadMedia(uri, uri.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg")).url);
      }
      await api.updateListing(id, user.id, {
        title: form.title.trim(),
        price: Number(form.price),
        ...(form.quantity !== form.startQuantity ? { quantity: form.quantity } : {}),
        acceptsOffers: form.acceptsOffers ?? true,
        deliveryFee: form.deliveryFee ? Number(form.deliveryFee) : null,
        description: form.description.trim() || "No description provided.",
        condition: form.condition,
        categoryId: form.categoryId,
        attributes: form.attributes ?? {},
        islandId: form.islandId,
        images,
        deliveryOptions: form.deliveryOptions,
        deliveryNote: form.deliveryNote.trim() || null,
        ...(form.asStore !== undefined ? { asStore: form.asStore } : {}),
      });
      clear();
      toast.success("Listing updated.");
      navigation.goBack();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save your changes. They're kept here, so try again."));
    }
  });

  const [doDelete, deleting] = useSingleFlight(async () => {
    if (!user) return;
    try {
      await api.deleteListing(id, user.id);
      clear();
      toast.success("Listing deleted.");
      navigation.navigate("MyListings");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't delete the listing."));
    }
  });

  const confirmDelete = () =>
    showAlert({
      title: "Delete this listing?",
      message: "It will be removed from Alibe along with its chats and saves. This can't be undone.",
      kind: "error",
      buttons: [{ text: "Keep it", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => doDelete() }],
    });

  const header = isDesktopWeb ? <WebNavBar active="mylistings" /> : <ScreenHeader title="Edit listing" />;

  if (missing) {
    return (
      <View style={styles.container}>
        {header}
        <EmptyState mascot="oops" icon={PackageSearch} title="Listing not found" message="It may already have been deleted." actionLabel="My listings" onAction={() => navigation.navigate("MyListings")} />
      </View>
    );
  }

  if (!form.loaded) {
    return (
      <View style={styles.container}>
        {header}
        <SkeletonGroup>
          <View style={{ padding: spacing.md, gap: spacing.md, maxWidth: contentWidth.form, width: "100%", alignSelf: "center" }}>
            {[110, 200, 140, 120].map((h, i) => (
              <Skeleton key={i} height={h} rounded={radius.lg} />
            ))}
          </View>
        </SkeletonGroup>
      </View>
    );
  }

  const chip = (label: string, active: boolean, onPress: () => void) => (
    <Tap key={label} style={[styles.chip, active && styles.chipActive]} onPress={onPress} scaleTo={0.92}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Tap>
  );

  return (
    <View style={styles.container}>
      {header}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <FormScroll showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Photos</Text>
            <Text style={styles.helper}>The first photo is the cover. Tap a photo to make it the cover.</Text>
            <View style={styles.photoGrid}>
              {form.images.map((uri, i) => (
                <Tap key={uri + i} style={[styles.photo, i === 0 && styles.photoCover]} onPress={() => set({ images: [uri, ...form.images.filter((_, j) => j !== i)] })} scaleTo={0.94}>
                  <Image source={{ uri: mediaUrl(uri) }} style={{ width: "100%", height: "100%" }} />
                  {i === 0 && (
                    <View style={styles.coverBadge}>
                      <Star size={11} color="#fff" fill="#fff" />
                    </View>
                  )}
                  <Tap nested style={styles.removeBadge} onPress={() => set({ images: form.images.filter((_, j) => j !== i) })} hitSlop={8} scaleTo={0.8} accessibilityLabel="Remove photo">
                    <X size={12} color="#fff" strokeWidth={3} />
                  </Tap>
                </Tap>
              ))}
              {form.images.length < MAX_IMAGES && (
                <Tap style={styles.addPhoto} onPress={addPhotos} scaleTo={0.94}>
                  <Plus size={22} color={colors.primaryText} />
                  <Text style={styles.addPhotoText}>Add</Text>
                </Tap>
              )}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Title</Text>
            <TextInput style={styles.input} value={form.title} onChangeText={(t) => set({ title: t })} maxLength={80} placeholderTextColor={colors.textMuted} />
            <Text style={styles.label}>Price (MVR)</Text>
            <TextInput style={styles.input} value={form.price} onChangeText={(t) => set({ price: t.replace(/\D/g, "") })} keyboardType="number-pad" maxLength={9} placeholderTextColor={colors.textMuted} />
            <Text style={styles.label}>In stock</Text>
            <QuantityStepper value={form.quantity} onChange={(n) => set({ quantity: n })} min={0} label="How many are left" />
            <Text style={styles.hint}>
              {form.quantity === 0 ? "Sold out. Add stock to put it back on sale." : form.startQuantity === 0 && form.quantity > 0 ? "Saving puts it back on sale." : "How many you still have to sell."}
            </Text>
            <Text style={styles.label}>Description</Text>
            <TextInput style={[styles.input, styles.textArea]} value={form.description} onChangeText={(t) => set({ description: t })} multiline maxLength={2000} placeholderTextColor={colors.textMuted} />
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Category</Text>
            <CategoryPicker
              categories={categories}
              value={form.categoryId || undefined}
              onChange={(categoryId, suggested) => {
                const keys = new Set(tree.attributesOf(tree.byId.get(categoryId)?.slug).map((a) => a.key));
                const kept = Object.fromEntries(Object.entries(form.attributes ?? {}).filter(([k]) => keys.has(k)));
                set({ categoryId, attributes: { ...(suggested ?? {}), ...kept } });
              }}
            />
            <AttributeFields defs={tree.attributesOf(tree.byId.get(form.categoryId)?.slug)} value={form.attributes ?? {}} onChange={(attributes) => set({ attributes })} />
            <PostAsPicker asStore={!!form.asStore} onChange={(asStore) => set({ asStore })} style={{ marginTop: spacing.md }} />
            <Text style={styles.label}>Condition</Text>
            <View style={styles.chipGrid}>{CONDITIONS.map((c) => chip(c.label, form.condition === c.value, () => set({ condition: c.value })))}</View>
            <Text style={styles.label}>Island</Text>
            <IslandField atolls={atolls} value={form.islandId} onChange={(id) => set({ islandId: id })} />
            <Text style={styles.label}>Delivery</Text>
            <View style={styles.chipGrid}>
              {DELIVERY.map((d) =>
                chip(d.label, form.deliveryOptions.includes(d.value), () => {
                  const next = form.deliveryOptions.includes(d.value) ? form.deliveryOptions.filter((x) => x !== d.value) : [...form.deliveryOptions, d.value];
                  if (next.length) set({ deliveryOptions: next });
                  else toast.info("Keep at least one way for buyers to get the item.");
                })
              )}
            </View>
            {form.deliveryOptions.some((d) => d !== "PICKUP") && (
              <>
                <TextInput style={[styles.input, { marginTop: spacing.sm }]} value={form.deliveryNote} onChangeText={(t) => set({ deliveryNote: t })} placeholder="Delivery note (optional)" placeholderTextColor={colors.textMuted} maxLength={200} />
                <Text style={styles.label}>Delivery fee, MVR (optional)</Text>
                <TextInput style={styles.input} value={form.deliveryFee ?? ""} onChangeText={(t) => set({ deliveryFee: t.replace(/\D/g, "") })} keyboardType="number-pad" placeholder="0 for free delivery" placeholderTextColor={colors.textMuted} maxLength={6} />
              </>
            )}
            <Text style={styles.label}>Offers</Text>
            <View style={styles.chipGrid}>
              {chip("Open to offers", form.acceptsOffers !== false, () => set({ acceptsOffers: true }))}
              {chip("Fixed price", form.acceptsOffers === false, () => set({ acceptsOffers: false }))}
            </View>
          </View>

          <Tap style={styles.deleteButton} onPress={confirmDelete} disabled={deleting}>
            {deleting ? <ActivityIndicator color={colors.danger} /> : <Trash2 size={16} color={colors.danger} />}
            <Text style={styles.deleteText}>Delete listing</Text>
          </Tap>
        </FormScroll>
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.sm) + spacing.xs }]}>
          <Tap style={styles.saveButton} onPress={() => save()} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : (
              <>
                <Check size={18} color="#fff" strokeWidth={2.6} />
                <Text style={styles.saveText}>Save changes</Text>
              </>
            )}
          </Tap>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md, width: "100%", maxWidth: contentWidth.form, alignSelf: "center" },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, ...cardShadow },
  sectionTitle: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  helper: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 2, marginBottom: spacing.sm },
  hint: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 6 },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text, marginBottom: 6, marginTop: spacing.sm },
  input: { height: controlHeight.input, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, fontSize: fontSize.md, color: colors.text, backgroundColor: colors.background, outlineStyle: "none" as any },
  textArea: { height: 120, paddingTop: spacing.sm + 2, textAlignVertical: "top" },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  photo: { width: 92, height: 92, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.skeleton },
  photoCover: { borderWidth: 2.5, borderColor: colors.primary },
  coverBadge: { position: "absolute", left: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  removeBadge: { position: "absolute", right: 6, top: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(20,20,20,0.55)", alignItems: "center", justifyContent: "center" },
  addPhoto: { width: 92, height: 92, borderRadius: radius.md, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.primaryLight, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
  addPhotoText: { fontSize: fontSize.caption, color: colors.primaryText, fontWeight: fontWeight.bold },
  chipGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { paddingHorizontal: spacing.md, height: 38, justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill },
  chipText: { color: colors.text, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  chipTextActive: { color: "#fff" },
  deleteButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs + 2, height: controlHeight.secondary },
  deleteText: { color: colors.danger, fontWeight: fontWeight.semibold, fontSize: fontSize.sm },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.sm + 2, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  saveButton: { flexDirection: "row", gap: spacing.xs, backgroundColor: colors.primaryFill, borderRadius: radius.pill, height: controlHeight.primary, alignItems: "center", justifyContent: "center", width: "100%", maxWidth: contentWidth.form, alignSelf: "center" },
  saveText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.lg },
}));
