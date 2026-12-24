import QuantityStepper from "../components/QuantityStepper";
import FormScroll from "../components/FormScroll";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Image, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform, BackHandler } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tabBarTop } from "../components/FloatingTabBar";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import { ImagePlus, ChevronLeft, ChevronRight, Check, TrendingUp, Star, X, Plus, Phone, ShieldCheck, Pencil } from "lucide-react-native";
import { api, ApiError, Category, Atoll, Island, newClientId, errorMessage, Listing, ListingAttributes, DeliveryOption, uploadMedia, mediaUrl, SellerMe } from "../api/client";
import { useAuth, DRAFT_PREFIX } from "../api/AuthContext";
import { haptics } from "../utils/haptics";
import { useToast } from "../components/Toast";
import WebNavBar from "../components/WebNavBar";
import Tap from "../components/Tap";
import Mascot from "../components/Mascot";
import EmptyState from "../components/EmptyState";
import { Skeleton, SkeletonGroup } from "../components/Skeleton";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, cardShadow, tabBarClearance, fontSize, fontWeight, controlHeight, contentWidth, fonts } from "../theme/theme";
import CategoryPicker, { AttributeFields } from "../components/CategoryPicker";
import { buildCategoryTree } from "../utils/categoryTree";
import { reviewReason, REVIEW_TIME } from "../utils/review";
import { useAppAlert } from "../components/AppAlertProvider";
import { useResponsive } from "../hooks/useResponsive";
import { usePersistentState } from "../hooks/usePersistentState";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { useKeyboardVisible } from "../hooks/useKeyboardVisible";
import IslandPicker, { defaultIslandId, findIsland } from "../components/IslandPicker";
import { useAuthMethods } from "../hooks/useAuthMethods";
import PremiumPromo from "../components/PremiumPromo";
import FirstTimeTip from "../components/FirstTimeTip";
import PostAsPicker from "../components/PostAsPicker";
import { SiteBanners } from "../components/Seasonal";
import { rtlFlip } from "../utils/rtl";
import { isLocalPhoto, rememberPicked, STALE_PHOTOS_MESSAGE, stalePhotos, uploadNow } from "../utils/pickedPhotos";

const CONDITIONS: Array<{ value: Listing["condition"]; label: string; hint: string }> = [
  { value: "NEW", label: "New", hint: "Unused, in original packaging" },
  { value: "LIKE_NEW", label: "Like new", hint: "Used once or twice, no marks" },
  { value: "GOOD", label: "Good", hint: "Normal wear, works perfectly" },
  { value: "FAIR", label: "Fair", hint: "Visible wear or minor faults" },
];
// Photos per item: 12 with Premium (backend/src/routes/listings.ts).
const photoLimit = (premium?: boolean) => (premium ? 12 : 6);
const DELIVERY: Array<{ value: DeliveryOption; label: string; hint: string }> = [
  { value: "PICKUP", label: "Pickup", hint: "Buyer collects from you" },
  { value: "FERRY", label: "Ferry cargo", hint: "Send to another island" },
  { value: "COURIER", label: "Courier", hint: "Local delivery on your island" },
];
const MAX_FORM_WIDTH = contentWidth.form;
// Five short steps; the last is a full review on its own screen, so nothing
// waits at the bottom of a long page where it could be missed.
const STEPS = ["Photos", "Details", "Category", "Location", "Review"];

type Draft = {
  step: number;
  images: string[];
  coverIndex: number;
  title: string;
  description: string;
  price: string;
  // How many the seller has.
  quantity?: number;
  acceptsOffers?: boolean;
  deliveryFee?: string;
  condition: Listing["condition"];
  categoryId?: string;
  // Answers to the category's questions (brand, storage, year...).
  attributes?: ListingAttributes;
  islandId?: string;
  deliveryOptions: DeliveryOption[];
  deliveryNote: string;
  // Generated once per draft: a double-tapped or retried publish reuses it,
  // so the backend can never create the same listing twice.
  requestId: string;
};

const emptyDraft = (): Draft => ({
  step: 0,
  images: [],
  coverIndex: 0,
  title: "",
  description: "",
  price: "",
  quantity: 1,
  condition: "GOOD",
  deliveryOptions: ["PICKUP"],
  deliveryNote: "",
  requestId: newClientId(),
});

// Sellers need a verified number: it's what makes a ban for scamming stick.
export default function SellScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const { isDesktopWeb } = useResponsive();
  const { phone: phoneSignIn } = useAuthMethods();
  // Only while phone sign-in is on (it isn't yet): then sellers need a number.
  if (phoneSignIn && user && !user.phone) {
    return (
      <View style={{ flex: 1 }}>
        {isDesktopWeb && <WebNavBar />}
        <EmptyState
          icon={Phone}
          title="Add your phone number to sell"
          message="Buyers feel safer when every seller has a confirmed number. It only takes a minute, and you can hide it from your listings."
          actionLabel="Add my number"
          onAction={() => navigation.navigate("ChangePhone")}
        />
      </View>
    );
  }
  return <SellForm />;
}

function SellForm() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const { isDesktopWeb, gutter } = useResponsive();
  const [categories, setCategories] = useState<Category[]>([]);
  const [atolls, setAtolls] = useState<Atoll[]>([]);
  const [priceHint, setPriceHint] = useState<{ min: number; max: number } | null>(null);
  const [draft, setDraft, { hydrated, clear }] = usePersistentState<Draft>(`${DRAFT_PREFIX}sell.${user?.id}`, emptyDraft);
  // "Sell another like this": start from one of the seller's listings, without its photos.
  const copyFrom: string | undefined = (useRoute() as any).params?.copyFrom;
  useEffect(() => {
    if (!hydrated || !copyFrom) return;
    api
      .listing(copyFrom)
      .then((l) => {
        setDraft({
          ...emptyDraft(),
          title: l.title,
          description: l.description,
          price: String(l.price),
          condition: l.condition,
          categoryId: l.category.id,
          attributes: l.attributes ?? {},
          islandId: l.island.id,
          deliveryOptions: l.deliveryOptions?.length ? l.deliveryOptions : ["PICKUP"],
          deliveryNote: l.deliveryNote ?? "",
          acceptsOffers: l.acceptsOffers ?? true,
          deliveryFee: l.deliveryFee != null ? String(l.deliveryFee) : "",
        });
        toast.success("Copied. Add photos and it's ready to post.");
      })
      .catch(() => {})
      .finally(() => (navigation as any).setParams({ copyFrom: undefined }));
  }, [hydrated, copyFrom]);
  // The reason Continue didn't work, shown next to the field it's about.
  const [fieldError, setFieldError] = useState<{ field: "photos" | "title" | "price" | "category" | "island"; text: string } | null>(null);
  const update = (patch: Partial<Draft>) => {
    setFieldError(null);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const { step, images, coverIndex, title, description, price, condition, categoryId, islandId } = draft;
  const attributes = draft.attributes ?? {};
  const categoryTree = useMemo(() => buildCategoryTree(categories), [categories]);
  const selectedPath = categoryTree.pathOf(categoryTree.byId.get(categoryId ?? "")?.slug);
  const categoryQuestions = categoryTree.attributesOf(selectedPath[selectedPath.length - 1]?.slug);

  useEffect(() => {
    api.categories().then(setCategories).catch(() => toast.error("Couldn't load categories. Check your connection."));
    api.atolls().then(setAtolls).catch(() => {});
  }, [toast]);

  // Start on the seller's own island (from onboarding), or Malé.
  useEffect(() => {
    if (!hydrated || islandId || !atolls.length) return;
    update({ islandId: (user?.islandId && findIsland(atolls, user.islandId) ? user.islandId : defaultIslandId(atolls)) ?? undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, atolls.length]);

  useEffect(() => {
    const category = categories.find((c) => c.id === categoryId);
    if (!category) return setPriceHint(null);
    api
      // The newest 60 in the category are a fair sample of current prices.
      .listingsPage({ categorySlug: category.slug }, 0, 60)
      .then(({ items: listings }) => {
        if (listings.length < 3) return setPriceHint(null);
        const prices = listings.map((l) => l.price).sort((a, b) => a - b);
        setPriceHint({ min: prices[Math.floor(prices.length * 0.2)], max: prices[Math.floor(prices.length * 0.8)] });
      })
      .catch(() => setPriceHint(null));
  }, [categoryId, categories]);

  const goBack = useCallback(() => {
    if (step === 0) return false;
    setDraft((d) => ({ ...d, step: d.step - 1 }));
    return true;
  }, [step, setDraft]);

  // Android hardware back steps back through the form instead of leaving it.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", goBack);
      return () => sub.remove();
    }, [goBack])
  );

  const islands: Island[] = atolls.flatMap((a) => a.islands);
  const selectedCategory = categories.find((c) => c.id === categoryId);
  const selectedIsland = islands.find((i) => i.id === islandId);

  const pickImages = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast.error("Allow photo access in Settings to add listing images.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, MAX_IMAGES - images.length),
      quality: 0.7,
    });
    if (result.canceled) return;
    const picked = result.assets.slice(0, Math.max(0, MAX_IMAGES - images.length));
    rememberPicked(picked.map((a) => a.uri));
    update({ images: [...images, ...picked.map((a) => a.uri)] });
    // On the website, upload each photo now so the saved draft survives a
    // reload (utils/pickedPhotos.ts). One that fails is tried again on Publish.
    for (const asset of picked) {
      if (!uploadNow(asset.uri)) continue;
      uploadMedia(asset.uri, asset.mimeType ?? "image/jpeg")
        .then(({ url }) => setDraft((d) => ({ ...d, images: d.images.map((x) => (x === asset.uri ? url : x)) })))
        .catch(() => {});
    }
  };

  // A draft restored after the website reloaded can hold photos that are gone.
  useEffect(() => {
    if (!hydrated) return;
    const stale = stalePhotos(draft.images);
    if (!stale.length) return;
    setDraft((d) => {
      const cover = d.images[d.coverIndex];
      const kept = d.images.filter((x) => !stale.includes(x));
      return { ...d, images: kept, coverIndex: Math.max(0, kept.indexOf(cover)) };
    });
    toast.info(STALE_PHOTOS_MESSAGE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  const removeImage = (index: number) =>
    setDraft((d) => ({
      ...d,
      images: d.images.filter((_, i) => i !== index),
      coverIndex: index === d.coverIndex ? 0 : index < d.coverIndex ? d.coverIndex - 1 : d.coverIndex,
    }));

  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [standing, setStanding] = useState<SellerMe | null>(null);
  const showAlert = useAppAlert();
  // Store owners choose: under the store (default) or as themselves.
  const [asStore, setAsStore] = useState(true);
  const hasStore = standing?.store?.status === "APPROVED";
  const MAX_IMAGES = photoLimit(standing?.premium);
  useFocusEffect(
    useCallback(() => {
      if (user) api.sellerMe().then(setStanding).catch(() => {});
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id])
  );
  const [publish, publishing] = useSingleFlight(async () => {
    if (!user || !categoryId || !islandId) return;
    try {
      // Photos picked on this device are uploaded first so every buyer can
      // see them. Already-uploaded paths are remembered in the draft, so a
      // retry after a failure doesn't upload them again.
      const ordered = [images[coverIndex], ...images.filter((_, i) => i !== coverIndex)];
      const uploaded: string[] = [];
      for (const [i, uri] of ordered.entries()) {
        if (!isLocalPhoto(uri)) {
          uploaded.push(uri);
          continue;
        }
        setUploadProgress(`Uploading photo ${i + 1} of ${ordered.length}`);
        const result = await uploadMedia(uri, uri.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");
        uploaded.push(result.url);
        setDraft((d) => ({ ...d, images: d.images.map((x) => (x === uri ? result.url : x)) }));
      }
      setUploadProgress("Publishing");
      const input = {
        title: title.trim(),
        description: description.trim() || "No description provided.",
        price: Number(price),
        quantity: draft.quantity ?? 1,
        acceptsOffers: draft.acceptsOffers ?? true,
        deliveryFee: draft.deliveryFee ? Number(draft.deliveryFee) : null,
        condition,
        categoryId,
        attributes,
        islandId,
        sellerId: user.id,
        images: uploaded,
        deliveryOptions: (draft.deliveryOptions?.length ? draft.deliveryOptions : ["PICKUP"]) as DeliveryOption[],
        deliveryNote: draft.deliveryNote?.trim() || null,
        ...(hasStore ? { asStore } : {}),
      };
      let listing: Listing;
      try {
        listing = await api.createListing({ ...input, clientRequestId: draft.requestId });
      } catch (e) {
        // A draft saved by an older version can carry the last listing's
        // request id; the server says so (409) and this sends it once more
        // with a fresh one.
        if (!(e instanceof ApiError && e.status === 409)) throw e;
        listing = await api.createListing({ ...input, clientRequestId: newClientId() });
      }
      clear();
      if (listing.status === "PENDING") {
        api.sellerMe().then(setStanding).catch(() => {});
        navigation.navigate("MyListings", { tab: "REVIEW" });
        showAlert({
          title: "Posted. It's getting a quick check",
          kind: "info",
          message: `${reviewReason(listing.holdReason)}\n\nIt goes live once our team has looked, ${REVIEW_TIME}. We'll let you know either way. Verified sellers and stores are never held.`,
          buttons: [
            ...(standing && !standing.verified && !standing.storeLive ? [{ text: "Get verified", onPress: () => navigation.navigate("Verify") }] : []),
            { text: "OK", style: "cancel" as const },
          ],
        });
        return;
      }
      // The listing opens with the share sheet ("Your listing is live").
      navigation.navigate("ProductDetail", { id: listing.id, justPosted: "1" });
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't publish. Your draft is saved, so try again."));
    } finally {
      setUploadProgress(null);
    }
  });

  const stepError = (): NonNullable<typeof fieldError> | null => {
    if (step === 0 && images.length === 0) return { field: "photos", text: "Add at least one photo so buyers know what they're getting." };
    if (step === 1 && title.trim().length < 3) return { field: "title", text: "Give your item a title of at least 3 characters." };
    if (step === 1 && !price) return { field: "price", text: "Add a price. Use 0 if you're giving it away." };
    if (step === 2 && !categoryId) return { field: "category", text: "Pick a category." };
    if (step === 3 && !islandId) return { field: "island", text: "Pick the island buyers will collect from." };
    return null;
  };

  const errorFor = (field: NonNullable<typeof fieldError>["field"]) =>
    fieldError?.field === field ? (
      <Text style={styles.fieldError} accessibilityRole="alert">
        {fieldError.text}
      </Text>
    ) : null;

  const goNext = () => {
    const error = stepError();
    if (error) {
      setFieldError(error);
      return haptics.error();
    }
    if (step === STEPS.length - 1) return publish();
    update({ step: step + 1 });
  };

  const hintText =
    priceHint && price
      ? Number(price) > priceHint.max
        ? "Your price is above what similar items go for."
        : Number(price) < priceHint.min
        ? "Your price is lower than most, so it should sell fast."
        : "Your price is right in the usual range."
      : null;

  let stepContent: React.ReactNode;
  if (!hydrated) {
    stepContent = (
      <SkeletonGroup>
        <Skeleton width={200} height={26} />
        <Skeleton width="70%" height={14} style={{ marginTop: spacing.sm }} />
        <Skeleton width="100%" height={180} rounded={radius.lg} style={{ marginTop: spacing.lg }} />
      </SkeletonGroup>
    );
  } else if (step === 0) {
    stepContent = (
      <View>
        <Text style={styles.header}>Add photos</Text>
        <Text style={styles.subheader}>
          {images.length > 0 ? "Tap a photo to make it the cover. Buyers see the cover first." : `Up to ${MAX_IMAGES} photos${standing?.premium ? "" : " (12 with Premium)"}. Bright, clear shots sell faster.`}
        </Text>
        {errorFor("photos")}
        <View style={styles.photoGrid}>
          {images.map((uri, i) => (
            <Tap key={uri + i} style={[styles.photoTile, i === coverIndex && styles.photoTileCover]} onPress={() => update({ coverIndex: i })} scaleTo={0.94}>
              <ImageTile uri={uri} />
              <View style={[styles.coverBadge, i !== coverIndex && styles.coverBadgeMuted]}>
                <Star size={11} color="#fff" fill={i === coverIndex ? "#fff" : "transparent"} />
              </View>
              <Tap nested style={styles.removeBadge} onPress={() => removeImage(i)} hitSlop={8} scaleTo={0.8} accessibilityLabel="Remove photo">
                <X size={12} color="#fff" strokeWidth={3} />
              </Tap>
            </Tap>
          ))}
          {images.length < MAX_IMAGES && (
            <Tap style={styles.photoTileAdd} onPress={pickImages} scaleTo={0.94}>
              {images.length === 0 ? <ImagePlus size={28} color={colors.primaryText} /> : <Plus size={24} color={colors.primaryText} />}
              <Text style={styles.photoTileText}>{images.length === 0 ? "Add photos" : "Add more"}</Text>
            </Tap>
          )}
        </View>
        {images.length === 0 && (
          // While the grid is empty: three quick tips, from the mascot.
          <View style={styles.photoTips}>
            <Mascot pose="phone" size={84} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.photoTipsTitle}>Photos that sell</Text>
              {["Daylight, by a window", "A plain background", "Show any marks or wear"].map((t) => (
                <View key={t} style={styles.photoTip}>
                  <View style={styles.photoTipDot} />
                  <Text style={styles.photoTipText}>{t}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </View>
    );
  } else if (step === 1) {
    stepContent = (
      <View>
        <Text style={styles.header}>Describe it</Text>
        <Text style={styles.subheader}>The key details buyers ask about first.</Text>
        <Text style={styles.fieldLabel}>Title</Text>
        <TextInput style={[styles.input, fieldError?.field === "title" && styles.inputError]} value={title} onChangeText={(t) => update({ title: t })} placeholder="e.g. iPhone 13 Pro 256GB" placeholderTextColor={colors.textMuted} maxLength={80} returnKeyType="next" />
        {errorFor("title")}
        <Text style={styles.fieldLabel}>Price</Text>
        <View style={[styles.priceField, fieldError?.field === "price" && styles.inputError]}>
          <Text style={styles.currency}>MVR</Text>
          <TextInput style={styles.priceInput} value={price} onChangeText={(t) => update({ price: t.replace(/\D/g, "") })} keyboardType="number-pad" placeholder="0" placeholderTextColor={colors.textMuted} maxLength={9} />
        </View>
        {errorFor("price")}
        {hintText && <Text style={styles.helper}>{hintText}</Text>}
        <Text style={styles.fieldLabel}>How many do you have?</Text>
        <QuantityStepper value={draft.quantity ?? 1} onChange={(n) => update({ quantity: n })} label="How many do you have" />
        {(draft.quantity ?? 1) > 1 && <Text style={styles.helper}>Buyers can order until all {draft.quantity} are gone. The price is for one.</Text>}
        <Text style={styles.fieldLabel}>Offers</Text>
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          {[
            { on: true, label: "Open to offers" },
            { on: false, label: "Fixed price" },
          ].map((o) => {
            const active = (draft.acceptsOffers ?? true) === o.on;
            return (
              <Tap key={o.label} style={[styles.offerChip, active && styles.offerChipOn]} onPress={() => update({ acceptsOffers: o.on })} scaleTo={0.96} accessibilityRole="radio" accessibilityState={{ selected: active }}>
                <Text style={[styles.offerChipText, active && { color: colors.primaryText }]}>{o.label}</Text>
              </Tap>
            );
          })}
        </View>
        <Text style={styles.fieldLabel}>Description</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={description}
          onChangeText={(t) => update({ description: t })}
          multiline
          placeholder="Condition, what's included, reason for selling"
          placeholderTextColor={colors.textMuted}
          maxLength={2000}
        />
        <Text style={styles.counter}>{description.length}/2000</Text>
      </View>
    );
  } else if (step === 2) {
    stepContent = (
      <View>
        <Text style={styles.header}>Category and condition</Text>
        <Text style={styles.subheader}>Helps the right buyers find it.</Text>
        {errorFor("category")}
        <Text style={styles.fieldLabel}>Category</Text>
        <CategoryPicker
          categories={categories}
          value={categoryId}
          title={title}
          description={description}
          // A new category asks its own questions: keep only the answers it still asks.
          onChange={(id, suggested) => {
            const keys = new Set(categoryTree.attributesOf(categoryTree.byId.get(id)?.slug).map((a) => a.key));
            const kept = Object.fromEntries(Object.entries(attributes).filter(([k]) => keys.has(k)));
            update({ categoryId: id, attributes: { ...(suggested ?? {}), ...kept } });
          }}
        />
        <AttributeFields defs={categoryQuestions} value={attributes} onChange={(next) => update({ attributes: next })} />
        {priceHint && selectedCategory && (
          <View style={styles.priceHintCard}>
            <TrendingUp size={16} color={colors.primaryText} />
            <Text style={styles.priceHintText}>
              {selectedCategory.name} usually sells for{" "}
              <Text style={styles.priceHintStrong}>
                MVR {priceHint.min.toLocaleString("en-US")} to {priceHint.max.toLocaleString("en-US")}
              </Text>
              .
            </Text>
          </View>
        )}
        <Text style={[styles.fieldLabel, { marginTop: spacing.lg }]}>Condition</Text>
        <View style={{ gap: spacing.sm }}>
          {CONDITIONS.map((c) => {
            const active = condition === c.value;
            return (
              <Tap key={c.value} style={[styles.option, active && styles.optionActive]} onPress={() => update({ condition: c.value })} scaleTo={0.98}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optionLabel, active && { color: colors.primaryText }]}>{c.label}</Text>
                  <Text style={styles.optionHint}>{c.hint}</Text>
                </View>
                <View style={[styles.radio, active && styles.radioActive]}>{active && <Check size={13} color="#fff" strokeWidth={3} />}</View>
              </Tap>
            );
          })}
        </View>
      </View>
    );
  } else if (step === 3) {
    stepContent = (
      <View>
        <Text style={styles.header}>Where is it?</Text>
        <Text style={styles.subheader}>Pick the island buyers will collect from.</Text>
        {errorFor("island")}
        <View style={{ marginBottom: spacing.lg }}>
          <IslandPicker atolls={atolls} value={islandId} onChange={(id) => update({ islandId: id })} mapHeight={360} />
        </View>
        <Text style={styles.fieldLabel}>How can buyers get it?</Text>
        <View style={{ gap: spacing.sm }}>
          {DELIVERY.map((d) => {
            const active = draft.deliveryOptions.includes(d.value);
            return (
              <Tap
                key={d.value}
                style={[styles.option, active && styles.optionActive]}
                onPress={() =>
                  setDraft((prev) => {
                    const has = prev.deliveryOptions.includes(d.value);
                    const next = has ? prev.deliveryOptions.filter((x) => x !== d.value) : [...prev.deliveryOptions, d.value];
                    // At least one way to get the item must stay selected.
                    return next.length ? { ...prev, deliveryOptions: next } : prev;
                  })
                }
                scaleTo={0.98}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optionLabel, active && { color: colors.primaryText }]}>{d.label}</Text>
                  <Text style={styles.optionHint}>{d.hint}</Text>
                </View>
                <View style={[styles.checkbox, active && styles.radioActive]}>{active && <Check size={13} color="#fff" strokeWidth={3} />}</View>
              </Tap>
            );
          })}
        </View>
        {(draft.deliveryOptions.includes("FERRY") || draft.deliveryOptions.includes("COURIER")) && (
          <TextInput
            style={[styles.input, { marginTop: spacing.sm }]}
            value={draft.deliveryNote}
            onChangeText={(t) => update({ deliveryNote: t })}
            placeholder="Delivery note, e.g. buyer pays the ferry cargo fee"
            placeholderTextColor={colors.textMuted}
            maxLength={200}
          />
        )}
        {(draft.deliveryOptions.includes("FERRY") || draft.deliveryOptions.includes("COURIER")) && (
          <>
            <Text style={styles.fieldLabel}>Delivery fee (optional)</Text>
            <View style={styles.priceField}>
              <Text style={styles.currency}>MVR</Text>
              <TextInput style={styles.priceInput} value={draft.deliveryFee ?? ""} onChangeText={(t) => update({ deliveryFee: t.replace(/\D/g, "") })} keyboardType="number-pad" placeholder="0 for free delivery" placeholderTextColor={colors.textMuted} maxLength={6} />
            </View>
          </>
        )}

      </View>
    );
  } else {
    // Each line opens the step where it's set, to change it.
    const edit = (to: number) => () => update({ step: to });
    stepContent = (
      <View>
        <Text style={styles.header}>Check and publish</Text>
        <Text style={styles.subheader}>This is what buyers will see. Tap anything to change it.</Text>
        <View style={styles.reviewCard}>
          {images.length > 0 && (
            <Tap style={styles.reviewPhotoRow} onPress={edit(1)} scaleTo={0.99} accessibilityLabel="Change the title or price">
              <ImageTile uri={images[coverIndex]} style={styles.reviewPhoto} />
              <View style={{ flex: 1 }}>
                <Text style={styles.reviewTitle} numberOfLines={2}>
                  {title || "Untitled"}
                </Text>
                <Text style={styles.reviewPrice}>MVR {Number(price || 0).toLocaleString("en-US")}</Text>
              </View>
              <Pencil size={16} color={colors.textMuted} />
            </Tap>
          )}
          {(
            [
              ["Photos", `${images.length}`, 0],
              ["Category", selectedPath.map((c) => c.name).join(" › ") || undefined, 2],
              ["Condition", CONDITIONS.find((c) => c.value === condition)?.label, 1],
              ["Island", selectedIsland?.name, 3],
              ["Delivery", draft.deliveryOptions.map((o) => DELIVERY.find((d) => d.value === o)?.label).join(", "), 3],
            ] as [string, string | undefined, number][]
          ).map(([label, value, to]) => (
            <Tap key={label} style={styles.reviewRow} onPress={edit(to)} scaleTo={0.99} accessibilityLabel={`${label}: ${value ?? "not set"}. Change`}>
              <Text style={styles.reviewLabel}>{label}</Text>
              <Text style={styles.reviewValue}>{value ?? "Not set"}</Text>
              <ChevronRight size={15} color={colors.textMuted} style={rtlFlip} />
            </Tap>
          ))}
        </View>
      </View>
    );
  }

  // First visit: how selling works.
  if (step === 0) {
    stepContent = (
      <>
        <SiteBanners place="seller" style={{ marginBottom: spacing.md }} />
        <FirstTimeTip
          id="sell"
          title="How selling works"
          text="Your post goes live straight away. Now and then we check one first."
          topic="selling"
          style={{ marginBottom: spacing.md }}
        />
        {stepContent}
      </>
    );
  }

  // Where this post stands under the posting rules (src/sellers.ts on the server).
  if (step === 0 && standing) {
    const full = standing.monthlyLimit !== null && standing.postedThisMonth >= standing.monthlyLimit;
    const nearFull = standing.monthlyLimit !== null && standing.monthlyLimit - standing.postedThisMonth <= 5;
    const note = full
      ? { title: `You've posted ${standing.monthlyLimit} items this month`, text: "That's the most without Premium. Premium or a Store plan has no limit.", to: "SellerAccount", tone: "danger" as const }
      : nearFull
        ? { title: `${standing.monthlyLimit! - standing.postedThisMonth} posts left this month`, text: "Premium or a Store plan has no monthly limit.", to: "SellerAccount", tone: "info" as const }
        : null;
    if (note) {
      const danger = note.tone === "danger";
      stepContent = (
        <>
          <Tap style={[styles.reviewBanner, danger && styles.reviewBannerFull]} onPress={() => navigation.navigate(note.to)} scaleTo={0.98}>
            <View style={[styles.reviewIcon, danger && { backgroundColor: `${colors.danger}22` }]}>
              <ShieldCheck size={18} color={danger ? colors.danger : colors.primaryText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.limitTitle}>{note.title}</Text>
              <Text style={styles.limitText}>{note.text}</Text>
            </View>
            <ChevronRight size={16} color={colors.textMuted} style={rtlFlip} />
          </Tap>
          {stepContent}
        </>
      );
    }
  }

  // The last step: store owners pick who it's posted as.
  if (step === STEPS.length - 1 && hasStore) {
    stepContent = (
      <>
        {stepContent}
        <PostAsPicker asStore={asStore} onChange={setAsStore} style={{ marginTop: spacing.lg }} />
      </>
    );
  }

  // The last step: how posts go live, so a quick check is never a surprise.
  if (step === STEPS.length - 1 && standing && !standing.approved) {
    stepContent = (
      <>
        {stepContent}
        <Tap style={styles.reviewNote} onPress={() => navigation.navigate("Help", { topic: "selling" })} scaleTo={0.98} accessibilityLabel="How posts go live">
          <Text style={styles.reviewNoteText}>
            Most posts go live straight away. A few get a quick check by our team first, for example from accounts under 3 days old selling phones, vehicles or property, or posts with a link or bank number.{" "}
            <Text style={styles.reviewNoteLink}>How it works</Text>
          </Text>
        </Tap>
      </>
    );
  }

  // The last step: a word about Premium before they publish.
  if (step === STEPS.length - 1 && standing && !standing.premium) {
    stepContent = (
      <>
        {stepContent}
        <PremiumPromo variant="banner" style={{ marginTop: spacing.lg }} />
      </>
    );
  }

  const isLastStep = step === STEPS.length - 1;
  const footer = (
    <View style={[styles.footerWrap, { paddingHorizontal: gutter, paddingBottom: isDesktopWeb ? spacing.md : keyboardVisible ? spacing.sm : tabBarTop(insets.bottom) + spacing.md }]}>
      <Tap style={styles.nextButton} onPress={goNext} disabled={publishing || !hydrated}>
        {publishing ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
            <ActivityIndicator color="#fff" />
            {uploadProgress && <Text style={styles.nextButtonText}>{uploadProgress}</Text>}
          </View>
        ) : (
          <>
            <Text style={styles.nextButtonText}>{isLastStep ? "Publish listing" : `Continue to ${STEPS[step + 1].toLowerCase()}`}</Text>
            {isLastStep && <Check size={18} color="#fff" strokeWidth={2.6} />}
          </>
        )}
      </Tap>
    </View>
  );

  const body = (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.topBar, { paddingHorizontal: gutter - spacing.xs }]}>
        {step > 0 ? (
          <Tap onPress={goBack} style={styles.backButton} hitSlop={10} scaleTo={0.88} accessibilityLabel="Previous step">
            <ChevronLeft size={22} color={colors.text} style={rtlFlip} />
          </Tap>
        ) : (
          <View style={styles.backButton} />
        )}
        <Text style={styles.stepCounter}>
          Step {step + 1} of {STEPS.length}: {STEPS[step]}
        </Text>
        {images.length > 0 || title ? (
          <Tap
            style={styles.discard}
            onPress={() => {
              clear();
              toast.info("Draft cleared.");
            }}
            hitSlop={8}
          >
            <Text style={styles.discardText}>Clear</Text>
          </Tap>
        ) : (
          <View style={styles.backButton} />
        )}
      </View>
      <View style={[styles.progressRow, { paddingHorizontal: gutter }]}>
        {STEPS.map((label, i) => (
          <View key={label} style={[styles.progressSegment, i <= step && styles.progressSegmentDone]} />
        ))}
      </View>
      <FormScroll showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.stepScroll, { paddingHorizontal: gutter }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {stepContent}
      </FormScroll>
      {footer}
    </KeyboardAvoidingView>
  );

  if (isDesktopWeb) {
    return (
      <View style={styles.container}>
        <WebNavBar />
        <View style={{ width: "100%", maxWidth: MAX_FORM_WIDTH, alignSelf: "center", flex: 1 }}>{body}</View>
      </View>
    );
  }
  return <View style={[styles.container, { paddingTop: insets.top }]}>{body}</View>;
}

function ImageTile({ uri, style }: { uri: string; style?: object }) {
  const styles = useStyles();
  return <Image source={{ uri: mediaUrl(uri) }} style={style ?? styles.photoImage} />;
}

const useStyles = makeStyles((colors) => ({
  reviewNote: { marginTop: spacing.lg, padding: spacing.sm + 4, borderRadius: radius.md, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  reviewNoteText: { fontSize: fontSize.caption, color: colors.textMuted, lineHeight: 18 },
  reviewNoteLink: { color: colors.primaryText, fontWeight: fontWeight.semibold },
  reviewBanner: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, padding: spacing.sm + 4, borderRadius: radius.lg, backgroundColor: colors.primaryTint, marginBottom: spacing.md },
  reviewBannerFull: { backgroundColor: `${colors.danger}12` },
  reviewIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  limitTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  limitText: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 2 },
  container: { flex: 1, backgroundColor: colors.background },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  backButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  stepCounter: { fontSize: fontSize.sm, color: colors.textMuted, fontWeight: fontWeight.semibold },
  discard: { height: 40, paddingHorizontal: spacing.sm, justifyContent: "center" },
  discardText: { color: colors.textMuted, fontWeight: fontWeight.semibold, fontSize: fontSize.sm },
  progressRow: { flexDirection: "row", gap: spacing.xs, marginTop: spacing.xs },
  progressSegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  progressSegmentDone: { backgroundColor: colors.primary },
  stepScroll: { paddingTop: spacing.lg, paddingBottom: spacing.xl, flexGrow: 1 },
  header: { fontFamily: fonts.display, fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.3 },
  subheader: { fontSize: fontSize.base, color: colors.textMuted, marginTop: 4, marginBottom: spacing.lg, lineHeight: fontSize.base * 1.4 },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  photoTile: { width: 104, height: 104, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.skeleton },
  photoTips: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.xl, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.primaryTint },
  photoTipsTitle: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  photoTip: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  photoTipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primaryText },
  photoTipText: { fontSize: fontSize.sm, color: colors.text },
  photoTileCover: { borderWidth: 2.5, borderColor: colors.primary },
  photoTileAdd: {
    width: 104,
    height: 104,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    borderWidth: 1.5,
    borderColor: colors.primaryLight,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  photoImage: { width: "100%", height: "100%" },
  photoTileText: { fontSize: fontSize.caption, color: colors.primaryText, fontWeight: fontWeight.bold, marginTop: 4 },
  coverBadge: { position: "absolute", left: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  coverBadgeMuted: { backgroundColor: "rgba(20,20,20,0.4)" },
  removeBadge: { position: "absolute", right: 6, top: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(20,20,20,0.55)", alignItems: "center", justifyContent: "center" },
  fieldError: { fontSize: fontSize.sm, color: colors.danger, marginTop: spacing.xs + 2, fontWeight: fontWeight.semibold },
  inputError: { borderColor: colors.danger, borderWidth: 1.5 },
  fieldLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text, marginBottom: spacing.sm, marginTop: spacing.md },
  groupLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textMuted, marginBottom: spacing.sm },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    height: controlHeight.input,
    fontSize: fontSize.md,
    color: colors.text,
    outlineStyle: "none" as any,
  },
  textArea: { height: 130, paddingTop: spacing.sm + 4, textAlignVertical: "top" },
  counter: { fontSize: fontSize.caption, color: colors.textMuted, alignSelf: "flex-end", marginTop: 4 },
  offerChip: { flex: 1, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  offerChipOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  offerChipText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  priceField: { flexDirection: "row", alignItems: "center", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, height: 50, paddingHorizontal: spacing.md },
  currency: { fontSize: fontSize.md, color: colors.textMuted, fontWeight: fontWeight.semibold, marginRight: spacing.sm },
  priceInput: { flex: 1, height: "100%", fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text, outlineStyle: "none" as any },
  helper: { fontSize: fontSize.caption, color: colors.primaryText, marginTop: spacing.xs + 2, fontWeight: fontWeight.medium },
  chipGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.md, height: 40, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill },
  chipText: { color: colors.text, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  chipTextActive: { color: "#fff" },
  priceHintCard: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, backgroundColor: colors.primaryTint, borderRadius: radius.md, padding: spacing.sm + 4, marginTop: spacing.md },
  priceHintText: { flex: 1, fontSize: fontSize.sm, color: colors.text, lineHeight: fontSize.sm * 1.45 },
  priceHintStrong: { fontWeight: fontWeight.bold },
  option: { flexDirection: "row", alignItems: "center", backgroundColor: colors.card, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  optionActive: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  optionLabel: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  optionHint: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  radioActive: { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  reviewCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, ...cardShadow },
  reviewPhotoRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, paddingBottom: spacing.sm + 4, marginBottom: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.border },
  reviewPhoto: { width: 64, height: 64, borderRadius: radius.sm, backgroundColor: colors.skeleton },
  reviewTitle: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text },
  reviewPrice: { fontFamily: fonts.display, fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: colors.text, marginTop: 2 },
  reviewRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44, paddingVertical: 6 },
  reviewLabel: { fontSize: fontSize.sm, color: colors.textMuted },
  reviewValue: { flex: 1, textAlign: "right", fontSize: fontSize.sm, color: colors.text, fontWeight: fontWeight.semibold },
  footerWrap: { paddingTop: spacing.sm + 4, backgroundColor: colors.background },
  nextButton: { backgroundColor: colors.primaryFill, borderRadius: radius.pill, height: controlHeight.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs },
  nextButtonText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.lg },
}));
