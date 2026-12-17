import React, { useEffect, useRef, useState } from "react";
import { View, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { Image } from "expo-image";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Store, Building2, CheckCircle2, AlertTriangle, ArrowRight, Clock, Link2, BadgeCheck, Infinity as InfinityIcon, Users, Check, IdCard, Pencil } from "lucide-react-native";
import { api, errorMessage, mediaUrl, SellerMe } from "../api/client";
import { useAuth } from "../api/AuthContext";
import { useToast } from "../components/Toast";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import PhotoSlot from "../components/PhotoSlot";
import IdForm, { emptyId, idPayload, idMissing, missingMessage, IdDraft } from "../components/IdForm";
import { Skeleton, SkeletonGroup } from "../components/Skeleton";
import Tap from "../components/Tap";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, controlHeight, fonts } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";
import { rtlFlip } from "../utils/rtl";
import StorefrontPreview from "../components/StorefrontPreview";
import Doodles from "../components/Doodles";
import { FadeIn } from "../components/Motion";
import { haptics } from "../utils/haptics";

// Register a business as a store. It opens on a short intro (a preview of
// their own store page, what a store gets, the price and how it goes), then
// one screen per step: the business, the owner's ID (skipped when they're
// already verified), and a review before sending. A Seller approver checks it.
// While it's being checked, or once approved, the page shows where it stands.
// Every perk named is real; nothing is promised that isn't.
const PERKS = [
  { Icon: Link2, title: "Your own page", text: "Your logo, banner and every item, on one link to share" },
  { Icon: BadgeCheck, title: "The Store badge", text: "On every post, so buyers know it's a business" },
  { Icon: InfinityIcon, title: "No post limit", text: "Individuals stop at 30 new posts a month" },
  { Icon: Users, title: "Followers", text: "They see your new items in their Following feed" },
];
const JOURNEY = ["Apply, free", "We check it", "Choose a plan", "Your page opens"];
type Stage = "intro" | "business" | "owner" | "review";

export default function StoreApplyScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { updateUser } = useAuth();
  const { isDesktopWeb, gutter } = useResponsive();
  const [me, setMe] = useState<SellerMe | null>(null);
  const [stage, setStage] = useState<Stage>("intro");
  const [name, setName] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [reg, setReg] = useState("");
  const [id, setId] = useState<IdDraft>(emptyId);
  // Set once it's sent, so leaving for Seller account isn't caught as "back a step".
  const leaving = useRef(false);

  useEffect(() => {
    api
      .sellerMe()
      .then((m) => {
        setMe(m);
        if (m.store) {
          setName(m.store.name);
          setLogo(m.store.logoUrl);
          setReg(m.store.registrationNumber);
        }
      })
      .catch((e) => toast.error(errorMessage(e)));
  }, [toast]);

  const needsId = !!me && !me.verified;
  const steps: Stage[] = needsId ? ["business", "owner", "review"] : ["business", "review"];
  const stepIndex = steps.indexOf(stage);
  const businessMissing = [...(!logo ? ["the logo"] : []), ...(name.trim().length < 2 ? ["the business name"] : []), ...(reg.trim().length < 3 ? ["the registration number"] : [])];
  const ownerMissing = needsId ? idMissing(id) : [];

  // Back (button, Android back, iOS swipe) walks back through the steps first.
  useEffect(
    () =>
      navigation.addListener("beforeRemove", (e: any) => {
        if (stage === "intro" || leaving.current) return;
        e.preventDefault();
        setStage(stepIndex > 0 ? steps[stepIndex - 1] : "intro");
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, stage, stepIndex, needsId]
  );

  const next = () => {
    const missing = stage === "business" ? businessMissing : stage === "owner" ? ownerMissing : [];
    if (missing.length) {
      haptics.error();
      return toast.error(missingMessage(missing));
    }
    haptics.select();
    setStage(steps[stepIndex + 1]);
  };

  const [submit, submitting] = useSingleFlight(async () => {
    const missing = [...businessMissing, ...ownerMissing];
    if (missing.length) return toast.error(missingMessage(missing));
    try {
      await api.applyStore({ name: name.trim(), logoUrl: logo!, registrationNumber: reg.trim(), ...(needsId ? idPayload(id) : {}) });
      updateUser({ sellerKind: "STORE" });
      haptics.success();
      toast.success("Sent. We'll tell you once your store is approved.");
      leaving.current = true;
      navigation.replace("SellerAccount");
    } catch (e) {
      haptics.error();
      toast.error(errorMessage(e));
    }
  });

  const pending = me?.storeApplication?.status === "PENDING";
  const approved = me?.store?.status === "APPROVED";
  const rejected = me?.store?.status === "REJECTED";
  const journeyAt = me?.storeLive ? 3 : approved ? 2 : pending ? 1 : 0;
  const monthly = me?.prices.storeMonthly ?? 0;
  const yearly = me?.prices.storeYearly ?? 0;
  const yearSave = monthly && yearly && yearly < monthly * 12 ? Math.round((1 - yearly / (monthly * 12)) * 100) : 0;
  const header = isDesktopWeb ? <WebNavBar active="profile" /> : <ScreenHeader title={stage === "intro" ? "Register a store" : "Your store application"} />;

  if (!me) {
    return (
      <View style={styles.container}>
        {header}
        <View style={[styles.scroll, { paddingHorizontal: gutter }]}>
          <SkeletonGroup>
            <Skeleton width="100%" height={300} rounded={radius.lg} />
            <Skeleton width="100%" height={160} rounded={radius.lg} style={{ marginTop: spacing.md }} />
          </SkeletonGroup>
        </View>
      </View>
    );
  }

  // ---- the intro, and where an application stands ----------------------------
  const journey = (
    <View style={styles.journey} accessibilityLabel={`Step ${journeyAt + 1} of 4: ${JOURNEY[journeyAt]}`}>
      {JOURNEY.map((label, i) => {
        const done = i < journeyAt;
        const now = i === journeyAt;
        return (
          <View key={label} style={styles.journeyStep}>
            <View style={[styles.journeyDot, done && styles.journeyDone, now && styles.journeyNow]}>{done ? <Check size={13} color="#fff" strokeWidth={3} /> : <Text style={[styles.journeyNum, now && { color: "#fff" }]}>{i + 1}</Text>}</View>
            <Text style={[styles.journeyLabel, (done || now) && { color: colors.text }]} numberOfLines={2}>
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );

  const intro = (
    <>
      <View style={[styles.hero, isDesktopWeb && styles.heroWide]}>
        <Doodles color={colors.primaryText} opacity={0.07} cell={60} seed={14} />
        <View style={[styles.heroCopy, isDesktopWeb && { flex: 1, alignSelf: "center" }]}>
          <Text style={styles.title}>Your shop,{"\n"}on every island.</Text>
          <Text style={styles.lead}>For registered businesses: a page with your name and logo, the Store badge, and room for everything you sell.</Text>
        </View>
        <StorefrontPreview name={name} logoUri={logo} width={isDesktopWeb ? 290 : 260} />
      </View>

      {approved ? (
        <View style={styles.doneCard}>
          <View style={styles.doneIcon}>
            <CheckCircle2 size={30} color={colors.success} />
          </View>
          <Text style={styles.doneTitle}>{me.store!.name} is approved</Text>
          <Text style={styles.doneText}>{me.storeLive ? "Your store page is open." : "One last step: choose a Store plan. Your store page opens as soon as we've confirmed the payment."}</Text>
        </View>
      ) : pending ? (
        <View style={[styles.status, { backgroundColor: colors.primaryTint }]}>
          <Clock size={20} color={colors.primaryText} />
          <View style={{ flex: 1 }}>
            <Text style={styles.statusTitle}>Your store is being checked</Text>
            <Text style={styles.statusText}>You'll get a notification and an email with the result. Nothing else to do for now.</Text>
          </View>
        </View>
      ) : rejected ? (
        <View style={[styles.status, { backgroundColor: `${colors.danger}12` }]}>
          <AlertTriangle size={20} color={colors.danger} />
          <View style={{ flex: 1 }}>
            <Text style={styles.statusTitle}>Last time it wasn't approved</Text>
            <Text style={styles.statusText}>{me.store?.rejectReason ?? "The details couldn't be checked."} Fix it and send it again.</Text>
          </View>
        </View>
      ) : null}

      {journey}

      {!approved && !pending && (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>What a store gets</Text>
            {PERKS.map(({ Icon, title, text }) => (
              <View key={title} style={styles.perk}>
                <View style={styles.perkIcon}>
                  <Icon size={18} color={colors.primaryText} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.perkTitle}>{title}</Text>
                  <Text style={styles.perkText}>{text}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.price}>
            <View style={styles.priceRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.priceBig}>
                  MVR {monthly.toLocaleString("en-US")}
                  <Text style={styles.pricePer}> a month</Text>
                </Text>
                <Text style={styles.priceAlt}>or MVR {yearly.toLocaleString("en-US")} a year</Text>
              </View>
              {yearSave > 0 && (
                <View style={styles.saveTag}>
                  <Text style={styles.saveText}>Save {yearSave}% yearly</Text>
                </View>
              )}
            </View>
            <Text style={styles.feeText}>Applying is free. You pay only once your store is approved.</Text>
          </View>

          <View style={styles.need}>
            <Text style={styles.needTitle}>Have these ready</Text>
            <Text style={styles.needText}>Your logo, the business registration number{needsId ? ", and photos of both sides of the owner's ID card" : ""}. It takes about two minutes.</Text>
          </View>
        </>
      )}
    </>
  );

  // ---- the steps ---------------------------------------------------------------
  const progress = (
    <View style={styles.progress}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${((stepIndex + 1) / steps.length) * 100}%` }]} />
      </View>
      <Text style={styles.progressText}>
        Step {stepIndex + 1} of {steps.length}
      </Text>
    </View>
  );

  const business = (
    <FadeIn key="business" style={{ gap: spacing.md }}>
      {progress}
      <Text style={styles.stepTitle}>Your business</Text>
      <Text style={styles.stepLead}>This is how your store shows on Alibe. You can add a banner, about and the store's numbers once it's approved.</Text>
      <View style={styles.card}>
        <View style={styles.logoRow}>
          <PhotoSlot label="Logo" hint="Square works best" value={logo} onChange={setLogo} Icon={Store} square style={styles.logoSlot} />
          <View style={styles.logoFields}>
            <View>
              <Text style={styles.label}>Business name</Text>
              <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Coral Electronics" placeholderTextColor={colors.textMuted} maxLength={60} accessibilityLabel="Business name" />
            </View>
            <View>
              <Text style={styles.label}>Registration number</Text>
              <View style={styles.inputRow}>
                <Building2 size={17} color={colors.textMuted} />
                <TextInput style={styles.inputBare} value={reg} onChangeText={(t) => setReg(t.toUpperCase())} placeholder="e.g. C-1234/2024" placeholderTextColor={colors.textMuted} autoCapitalize="characters" maxLength={40} accessibilityLabel="Registration number" />
              </View>
            </View>
          </View>
        </View>
      </View>
      <View style={{ alignItems: "center" }}>
        <StorefrontPreview name={name} logoUri={logo} width={240} float={false} />
      </View>
    </FadeIn>
  );

  const owner = (
    <FadeIn key="owner" style={{ gap: spacing.md }}>
      {progress}
      <Text style={styles.stepTitle}>The owner's ID</Text>
      <Text style={styles.stepLead}>So we know a real person stands behind the store. Only staff checking it can see the photos, and approving the store verifies you too.</Text>
      <View style={styles.card}>
        <IdForm value={id} onChange={setId} />
      </View>
    </FadeIn>
  );

  const reviewRow = (Icon: typeof Store, title: string, value: string, goTo: Stage) => (
    <View style={styles.reviewRow}>
      <Icon size={18} color={colors.textMuted} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.reviewLabel}>{title}</Text>
        <Text style={styles.reviewValue} numberOfLines={1}>
          {value}
        </Text>
      </View>
      <Tap onPress={() => setStage(goTo)} scaleTo={0.95} accessibilityLabel={`Change ${title.toLowerCase()}`} style={styles.reviewEdit}>
        <Pencil size={15} color={colors.primaryText} />
        <Text style={styles.link}>Change</Text>
      </Tap>
    </View>
  );

  const review = (
    <FadeIn key="review" style={{ gap: spacing.md }}>
      {progress}
      <Text style={styles.stepTitle}>Check and send</Text>
      <View style={styles.card}>
        <View style={styles.reviewHead}>
          <View style={styles.reviewLogo}>{logo ? <Image source={{ uri: mediaUrl(logo) }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <Store size={22} color={colors.primaryText} />}</View>
          <Text style={styles.reviewName} numberOfLines={2}>
            {name.trim()}
          </Text>
        </View>
        <View style={styles.divider} />
        {reviewRow(Store, "Business", name.trim(), "business")}
        {reviewRow(Building2, "Registration number", reg.trim(), "business")}
        {needsId ? reviewRow(IdCard, "Owner's ID", `${id.idNumber} · both sides added`, "owner") : (
          <View style={styles.reviewRow}>
            <CheckCircle2 size={18} color={colors.success} />
            <Text style={[styles.reviewValue, { flex: 1 }]}>You're verified, so no ID photos needed.</Text>
          </View>
        )}
      </View>
      <View style={styles.warning}>
        <AlertTriangle size={17} color={colors.goldText} />
        <Text style={styles.warningText}>Selling for a business? It has to be a store. Staff remove businesses that sell as individuals.</Text>
      </View>
      <Text style={[styles.feeText, { textAlign: "center" }]}>Free to send. Nothing to pay until you're approved.</Text>
    </FadeIn>
  );

  // ---- the bottom bar: one clear next action -------------------------------------
  let primary: { label: string; onPress: () => void; busy?: boolean } | null = null;
  if (stage === "intro") {
    if (approved && !me.storeLive) primary = { label: "Choose your Store plan", onPress: () => navigation.navigate("SellerAccount", { focus: "store-plan" }) };
    else if (approved && me.storeLive && me.store) primary = { label: "See your store page", onPress: () => navigation.navigate("Store", { slug: me.store!.slug }) };
    else if (!pending) primary = { label: rejected ? "Fix and send again" : "Start", onPress: () => setStage("business") };
  } else if (stage === "review") primary = { label: "Send for approval", onPress: () => submit(), busy: submitting };
  else primary = { label: "Next", onPress: next };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {header}
      <ScrollView contentContainerStyle={[styles.scroll, { paddingHorizontal: gutter }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {stage === "intro" ? intro : stage === "business" ? business : stage === "owner" ? owner : review}
      </ScrollView>
      {primary && (
        <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.md), paddingHorizontal: gutter }]}>
          <View style={styles.barInner}>
            {stage !== "intro" && (
              <Tap style={styles.back} onPress={() => setStage(stepIndex > 0 ? steps[stepIndex - 1] : "intro")} scaleTo={0.97}>
                <Text style={styles.backText}>Back</Text>
              </Tap>
            )}
            <Tap style={[styles.button, { flex: 1 }, primary.busy && { opacity: 0.7 }]} onPress={primary.onPress} disabled={primary.busy} scaleTo={0.97}>
              {primary.busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Text style={styles.buttonText}>{primary.label}</Text>
                  {stage !== "review" && <ArrowRight size={19} color="#fff" style={rtlFlip} />}
                </>
              )}
            </Tap>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingVertical: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md, width: "100%", maxWidth: 640, alignSelf: "center", flexGrow: 1 },
  hero: { alignItems: "center", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg + 4, backgroundColor: colors.scheme === "dark" ? colors.card : colors.primaryTint, overflow: "hidden" },
  heroWide: { flexDirection: "row", padding: spacing.xl },
  heroCopy: { gap: spacing.xs + 2, alignSelf: "stretch" },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 35, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.8 },
  lead: { fontSize: fontSize.base, color: colors.textMuted, lineHeight: 21, maxWidth: 420 },
  journey: { flexDirection: "row", gap: spacing.xs, paddingVertical: spacing.xs },
  journeyStep: { flex: 1, alignItems: "center", gap: 6 },
  journeyDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  journeyDone: { backgroundColor: colors.success, borderColor: colors.success },
  journeyNow: { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill },
  journeyNum: { fontSize: fontSize.caption, fontWeight: fontWeight.extrabold, color: colors.textMuted },
  journeyLabel: { fontSize: fontSize.caption, fontWeight: fontWeight.semibold, color: colors.textMuted, textAlign: "center" },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md + 4, gap: spacing.md, ...cardShadow },
  cardTitle: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  perk: { flexDirection: "row", gap: spacing.sm + 4, alignItems: "flex-start" },
  perkIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
  perkTitle: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  perkText: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: 18, marginTop: 1 },
  price: { padding: spacing.md + 4, borderRadius: radius.lg, backgroundColor: colors.card, gap: spacing.sm, borderWidth: 1.5, borderColor: colors.primaryFill },
  priceRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  priceBig: { fontFamily: fonts.display, fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.5 },
  pricePer: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.textMuted, letterSpacing: 0 },
  priceAlt: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2 },
  saveTag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: `${colors.success}1F` },
  saveText: { fontSize: fontSize.caption, fontWeight: fontWeight.extrabold, color: colors.success },
  feeText: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: 19 },
  need: { gap: 4, paddingHorizontal: spacing.xs },
  needTitle: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  needText: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: 19 },
  progress: { gap: 6 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 3, backgroundColor: colors.primaryFill },
  progressText: { fontSize: fontSize.caption, fontWeight: fontWeight.bold, color: colors.textMuted },
  stepTitle: { fontFamily: fonts.display, fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.text, marginTop: spacing.xs },
  stepLead: { fontSize: fontSize.base, color: colors.textMuted, lineHeight: 21, marginTop: -8 },
  logoRow: { flexDirection: "row", gap: spacing.md, flexWrap: "wrap", alignItems: "flex-start" },
  logoSlot: { flexGrow: 0, flexBasis: "auto", width: 120, minWidth: 0 },
  logoFields: { flexGrow: 1, flexBasis: 220, gap: spacing.sm + 4 },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text, marginBottom: 6 },
  input: { height: controlHeight.input, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: spacing.md, fontSize: fontSize.md, color: colors.text, backgroundColor: colors.background, outlineStyle: "none" as any },
  inputRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: controlHeight.input, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: spacing.md, backgroundColor: colors.background },
  inputBare: { flex: 1, height: "100%", fontSize: fontSize.md, color: colors.text, outlineStyle: "none" as any },
  reviewHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  reviewLogo: { width: 56, height: 56, borderRadius: 16, overflow: "hidden", backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
  reviewName: { flex: 1, fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text },
  divider: { height: 1, backgroundColor: colors.border },
  reviewRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4 },
  reviewLabel: { fontSize: fontSize.caption, color: colors.textMuted },
  reviewValue: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text, marginTop: 1 },
  reviewEdit: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 6, paddingHorizontal: 4 },
  link: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primaryText },
  warning: { flexDirection: "row", gap: spacing.sm, alignItems: "center", padding: spacing.sm + 4, borderRadius: radius.md, backgroundColor: `${colors.gold}14` },
  warningText: { flex: 1, fontSize: fontSize.sm, color: colors.text, lineHeight: 19 },
  doneCard: { alignItems: "center", gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: `${colors.success}55`, ...cardShadow },
  doneIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: `${colors.success}1A`, alignItems: "center", justifyContent: "center" },
  doneTitle: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text, textAlign: "center" },
  doneText: { fontSize: fontSize.base, color: colors.textMuted, textAlign: "center", lineHeight: 21, maxWidth: 400 },
  status: { flexDirection: "row", gap: spacing.sm + 4, padding: spacing.md, borderRadius: radius.lg, alignItems: "flex-start" },
  statusTitle: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  statusText: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: 19 },
  bar: { paddingTop: spacing.sm + 4, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border },
  barInner: { flexDirection: "row", gap: spacing.sm, width: "100%", maxWidth: 640, alignSelf: "center" },
  back: { height: controlHeight.primary, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  backText: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  button: { flexDirection: "row", gap: spacing.sm, height: controlHeight.primary, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontWeight: fontWeight.extrabold, fontSize: fontSize.md },
}));
