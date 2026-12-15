import React, { useEffect, useState } from "react";
import { View, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { useNavigation } from "@react-navigation/native";
import { Store, Building2, CheckCircle2, AlertTriangle, ArrowRight, Clock, Link2, BadgeCheck, Infinity as InfinityIcon, Users, Check } from "lucide-react-native";
import { api, errorMessage, SellerMe } from "../api/client";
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
import { Reveal } from "../components/Motion";

// Register a business as a store: name, logo, registration number, and the
// owner's ID (skipped if they're already verified). A Seller approver checks it.
// The page opens with the pitch: a preview of their own store page that fills
// in as they type, what a store gets, the four steps (the current one lit),
// and the price. Every perk named is real; nothing is promised that isn't.
const PERKS = [
  { Icon: Link2, title: "Your own page", text: "Your logo, every item, one link to share" },
  { Icon: BadgeCheck, title: "The Store badge", text: "On every post, so buyers know it's a business" },
  { Icon: InfinityIcon, title: "No post limit", text: "Individuals stop at 30 new posts a month" },
  { Icon: Users, title: "Followers", text: "They see your new items in their Following feed" },
];
const STEPS = ["Apply, free", "We check it", "Choose a plan", "Your page opens"];
export default function StoreApplyScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const toast = useToast();
  const { updateUser } = useAuth();
  const { isDesktopWeb, gutter } = useResponsive();
  const [me, setMe] = useState<SellerMe | null>(null);
  const [name, setName] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [reg, setReg] = useState("");
  const [id, setId] = useState<IdDraft>(emptyId);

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
  const missing = [
    ...(name.trim().length < 2 ? ["the business name"] : []),
    ...(!logo ? ["the logo"] : []),
    ...(reg.trim().length < 3 ? ["the registration number"] : []),
    ...(needsId ? idMissing(id) : []),
  ];
  const ready = missing.length === 0;

  const [submit, submitting] = useSingleFlight(async () => {
    if (!ready) return toast.error(missingMessage(missing));
    try {
      await api.applyStore({ name: name.trim(), logoUrl: logo!, registrationNumber: reg.trim(), ...(needsId ? idPayload(id) : {}) });
      updateUser({ sellerKind: "STORE" });
      toast.success("Sent. We'll tell you once your store is approved.");
      navigation.replace("SellerAccount");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  });

  const pending = me?.storeApplication?.status === "PENDING";
  const approved = me?.store?.status === "APPROVED";
  const step = me?.storeLive ? 3 : approved ? 2 : pending ? 1 : 0;
  const monthly = me?.prices.storeMonthly ?? 0;
  const yearly = me?.prices.storeYearly ?? 0;
  const yearSave = monthly && yearly && yearly < monthly * 12 ? Math.round((1 - yearly / (monthly * 12)) * 100) : 0;

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {isDesktopWeb ? <WebNavBar active="profile" /> : <ScreenHeader title="Register a store" />}
      <ScrollView contentContainerStyle={[styles.scroll, { paddingHorizontal: gutter }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[styles.hero, isDesktopWeb && styles.heroWide]}>
          <Doodles color={colors.primaryText} opacity={0.07} cell={60} seed={14} />
          <View style={[styles.heroCopy, isDesktopWeb && { flex: 1, alignSelf: "center" }]}>
            <Text style={styles.kicker}>For registered businesses</Text>
            <Text style={styles.title}>Your shop,{"\n"}on every island.</Text>
            <Text style={styles.lead}>A page with your name and logo, the Store badge, and room for everything you sell. This is how it will look.</Text>
          </View>
          <StorefrontPreview name={name} logoUri={logo} width={isDesktopWeb ? 290 : 270} />
        </View>

        <View style={styles.steps} accessibilityLabel={`Step ${step + 1} of 4: ${STEPS[step]}`}>
          {STEPS.map((label, i) => {
            const done = i < step;
            const now = i === step;
            return (
              <View key={label} style={styles.step}>
                <View style={[styles.stepDot, done && styles.stepDone, now && styles.stepNow]}>
                  {done ? <Check size={13} color="#fff" strokeWidth={3} /> : <Text style={[styles.stepNum, now && { color: "#fff" }]}>{i + 1}</Text>}
                </View>
                <Text style={[styles.stepLabel, (done || now) && { color: colors.text }]} numberOfLines={2}>
                  {label}
                </Text>
              </View>
            );
          })}
        </View>

        <View style={styles.perks}>
          {PERKS.map(({ Icon, title, text }, i) => (
            <Reveal key={title} delay={80 + i * 80} style={styles.perkWrap}>
              <View style={styles.perk}>
                <View style={styles.perkIcon}>
                  <Icon size={18} color={colors.primaryText} />
                </View>
                <Text style={styles.perkTitle}>{title}</Text>
                <Text style={styles.perkText}>{text}</Text>
              </View>
            </Reveal>
          ))}
        </View>

        {me && (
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
            <Text style={styles.feeText}>Applying is free. You pay only once your store is approved, and your page opens as soon as the payment is confirmed.</Text>
          </View>
        )}

        {!me ? (
          <SkeletonGroup>
            <Skeleton width="100%" height={320} rounded={radius.lg} />
          </SkeletonGroup>
        ) : approved ? (
          <View style={styles.doneCard}>
            <View style={styles.doneIcon}>
              <CheckCircle2 size={30} color={colors.success} />
            </View>
            <Text style={styles.doneTitle}>{me.store!.name} is approved</Text>
            <Text style={styles.doneText}>One last step: choose a Store plan. Your store page opens as soon as we've confirmed the payment.</Text>
            <Tap style={styles.bigButton} onPress={() => navigation.navigate("SellerAccount", { focus: "store-plan" })} scaleTo={0.97} accessibilityLabel="Choose your Store plan">
              <Text style={styles.bigButtonText}>Choose your Store plan</Text>
              <ArrowRight size={20} color="#fff" style={rtlFlip} />
            </Tap>
          </View>
        ) : pending ? (
          <View style={[styles.status, { backgroundColor: colors.primaryTint }]}>
            <Clock size={20} color={colors.primaryText} />
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>Your store is being checked</Text>
              <Text style={styles.statusText}>You'll get a notification and an email with the result. Nothing else to do for now.</Text>
            </View>
          </View>
        ) : (
          <>
            {me.store?.status === "REJECTED" && (
              <View style={[styles.status, { backgroundColor: `${colors.danger}12` }]}>
                <AlertTriangle size={20} color={colors.danger} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.statusTitle}>Last time it wasn't approved</Text>
                  <Text style={styles.statusText}>{me.store.rejectReason ?? "The details couldn't be checked."} Fix it below and send again.</Text>
                </View>
              </View>
            )}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Your business</Text>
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

            {needsId ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>The owner's ID</Text>
                <Text style={styles.cardText}>So we know a real person stands behind the store. Approving the store verifies you too.</Text>
                <IdForm value={id} onChange={setId} />
              </View>
            ) : (
              <View style={[styles.status, { backgroundColor: `${colors.success}14` }]}>
                <CheckCircle2 size={20} color={colors.success} />
                <Text style={[styles.statusText, { flex: 1, color: colors.text }]}>You're already verified, so no ID photos needed.</Text>
              </View>
            )}

            <View style={styles.warning}>
              <AlertTriangle size={17} color={colors.goldText} />
              <Text style={styles.warningText}>Selling for a business? It has to be a store. Staff remove businesses that sell as individuals.</Text>
            </View>

            <Tap style={[styles.button, !ready && { opacity: 0.5 }]} onPress={() => submit()} disabled={submitting} scaleTo={0.97}>
              {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Send for approval</Text>}
            </Tap>
            <Text style={[styles.feeText, { textAlign: "center" }]}>Free to send. Nothing to pay until you're approved.</Text>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingVertical: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.md, width: "100%", maxWidth: 760, alignSelf: "center", flexGrow: 1 },
  hero: { alignItems: "center", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg + 4, backgroundColor: colors.scheme === "dark" ? colors.card : colors.primaryTint, overflow: "hidden" },
  heroWide: { flexDirection: "row", padding: spacing.xl },
  heroCopy: { gap: spacing.xs + 2, alignSelf: "stretch" },
  kicker: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, color: colors.primaryText },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 35, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.8 },
  lead: { fontSize: fontSize.base, color: colors.textMuted, lineHeight: 21, maxWidth: 420 },
  steps: { flexDirection: "row", gap: spacing.xs, paddingVertical: spacing.sm },
  step: { flex: 1, alignItems: "center", gap: 6 },
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  stepDone: { backgroundColor: colors.success, borderColor: colors.success },
  stepNow: { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill },
  stepNum: { fontSize: fontSize.caption, fontWeight: fontWeight.extrabold, color: colors.textMuted },
  stepLabel: { fontSize: fontSize.caption, fontWeight: fontWeight.semibold, color: colors.textMuted, textAlign: "center" },
  perks: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  perkWrap: { width: "48%", flexGrow: 1 },
  perk: { height: "100%", padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, gap: 4, ...cardShadow },
  perkIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  perkTitle: { fontFamily: fonts.display, fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: colors.text },
  perkText: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: 18 },
  price: { padding: spacing.md + 4, borderRadius: radius.lg, backgroundColor: colors.card, gap: spacing.sm, borderWidth: 1.5, borderColor: colors.primaryFill },
  priceRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  priceBig: { fontFamily: fonts.display, fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.5 },
  pricePer: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.textMuted, letterSpacing: 0 },
  priceAlt: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2 },
  saveTag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: `${colors.success}1F` },
  saveText: { fontSize: fontSize.caption, fontWeight: fontWeight.extrabold, color: colors.success },
  warning: { flexDirection: "row", gap: spacing.sm, alignItems: "center", padding: spacing.sm + 4, borderRadius: radius.md, backgroundColor: `${colors.gold}14` },
  warningText: { flex: 1, fontSize: fontSize.sm, color: colors.text, lineHeight: 19 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md + 4, gap: spacing.md, ...cardShadow },
  cardTitle: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  cardText: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: -8, lineHeight: 19 },
  logoRow: { flexDirection: "row", gap: spacing.md, flexWrap: "wrap", alignItems: "flex-start" },
  logoSlot: { flexGrow: 0, flexBasis: "auto", width: 128, minWidth: 0 },
  logoFields: { flexGrow: 1, flexBasis: 240, gap: spacing.sm + 4 },
  feeText: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: 19 },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text, marginBottom: 6 },
  input: { height: controlHeight.input, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: spacing.md, fontSize: fontSize.md, color: colors.text, backgroundColor: colors.background, outlineStyle: "none" as any },
  inputRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: controlHeight.input, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: spacing.md, backgroundColor: colors.background },
  inputBare: { flex: 1, height: "100%", fontSize: fontSize.md, color: colors.text, outlineStyle: "none" as any },
  doneCard: { alignItems: "center", gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: `${colors.success}55`, ...cardShadow },
  doneIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: `${colors.success}1A`, alignItems: "center", justifyContent: "center" },
  doneTitle: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text, textAlign: "center" },
  doneText: { fontSize: fontSize.base, color: colors.textMuted, textAlign: "center", lineHeight: 21, maxWidth: 400 },
  bigButton: { flexDirection: "row", gap: spacing.sm, alignSelf: "stretch", height: controlHeight.primary, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  bigButtonText: { color: "#fff", fontWeight: fontWeight.extrabold, fontSize: fontSize.md },
  status: { flexDirection: "row", gap: spacing.sm + 4, padding: spacing.md, borderRadius: radius.lg, alignItems: "flex-start" },
  statusTitle: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  statusText: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: 19 },
  button: { height: controlHeight.primary, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.md },
}));
