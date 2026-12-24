import React from "react";
import { ScrollView, View } from "react-native";
import { Text } from "../i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Mascot, { MascotPose } from "../components/Mascot";
import Doodles from "../components/Doodles";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import { Pop } from "../components/Motion";
import { useResponsive } from "../hooks/useResponsive";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts } from "../theme/theme";

// alibe.online/mascot: a secret page (search "mascot") to meet the bag with
// legs and every pose it strikes around the app. Tap one to make it hop.
const POSES: { pose: MascotPose; name: string; when: string }[] = [
  { pose: "wave", name: "Hello", when: "Welcomes you and says hi on empty screens." },
  { pose: "search", name: "On the hunt", when: "Looks for things when a search comes up empty." },
  { pose: "phone", name: "Chatting", when: "Keeps you in touch with buyers and sellers." },
  { pose: "bag", name: "Shopping", when: "Carries your saved and listed things." },
  { pose: "delivery", name: "Island delivery", when: "Brings orders across the atolls by dhoni." },
  { pose: "celebrate", name: "Party", when: "Cheers when you sell or get something." },
  { pose: "sleep", name: "Napping", when: "Dozes when a seller is away, or it's very late." },
  { pose: "oops", name: "Oops", when: "Scratches its head when something goes wrong." },
  { pose: "love", name: "Love it", when: "Holds on to the things you save." },
  { pose: "camera", name: "Say cheese", when: "Helps you take good photos of what you sell." },
  { pose: "safe", name: "Safe hands", when: "Keeps your money safe until the item's with you." },
  { pose: "paid", name: "Paid", when: "Waves the money in when a sale is done." },
];

export default function MascotScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { isDesktopWeb, gutter, width } = useResponsive();
  const cols = width >= 1100 ? 4 : width >= 700 ? 3 : 2;
  const inner = Math.min(width, 1200) - gutter * 2;
  const cardW = (inner - spacing.md * (cols - 1)) / cols;
  return (
    <View style={styles.container}>
      {isDesktopWeb ? <WebNavBar /> : <ScreenHeader title="Meet the mascot" />}
      <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: insets.bottom + spacing.xl * 2, maxWidth: 1200, width: "100%", alignSelf: "center" }}>
        <View style={styles.hero}>
          <Doodles color={colors.primaryText} opacity={0.09} />
          <Mascot pose="wave" size={132} />
          <Text style={styles.h1}>Hi, I'm the Alibe bag.</Text>
          <Text style={styles.lead}>I pop up around the app when something's worth a moment. Tap me anywhere. Tap me five times quickly, and see what happens.</Text>
        </View>
        <View style={styles.grid}>
          {POSES.map(({ pose, name, when }, i) => (
            <Pop key={pose} delay={80 + i * 60} from={0.85}>
              <View style={[styles.card, { width: cardW }]}>
                <View style={styles.stage}>
                  <Mascot pose={pose} size={Math.min(120, cardW * 0.62)} />
                </View>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.when}>{when}</Text>
              </View>
            </Pop>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  hero: { marginTop: spacing.md, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.primaryTint, alignItems: "center", padding: spacing.xl, gap: spacing.sm },
  h1: { fontFamily: fonts.display, fontSize: 30, lineHeight: 34, fontWeight: fontWeight.extrabold, color: colors.text, textAlign: "center", letterSpacing: -0.6 },
  lead: { fontSize: fontSize.base, color: colors.textMuted, textAlign: "center", lineHeight: fontSize.base * 1.5, maxWidth: 440 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginTop: spacing.lg },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, gap: 4 },
  stage: { alignItems: "center", justifyContent: "flex-end", height: 150, borderRadius: radius.md, backgroundColor: colors.background, marginBottom: spacing.sm, paddingBottom: spacing.xs },
  name: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  when: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.4 },
}));
