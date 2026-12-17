import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import Switch from "../components/Switch";
import { ArrowUp, ArrowDown, RotateCcw, Save } from "lucide-react-native";
import { Text } from "../i18n/Text";
import { api, errorMessage } from "../api/client";
import { DEFAULT_HOME_LAYOUT, HOME_SECTION_INFO, HomeLayout, normalizeHomeLayout } from "../content/homeLayout";
import { useToast } from "../components/Toast";
import StaffOnly from "../components/StaffOnly";
import Tap from "../components/Tap";
import { RowSkeleton } from "../components/Skeleton";
import { animateLayout } from "../components/Motion";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";
import { useConsolePage } from "./layout";

// Admin > Home layout: the order of Home's sections and which are on. The top
// of Home (greeting, search, category tiles) and the goodbye at the bottom stay
// put. Saved changes reach the app within a few minutes.
function HomeLayoutInner() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const page = useConsolePage();
  const [saved, setSaved] = useState<HomeLayout | null>(null);
  const [layout, setLayout] = useState<HomeLayout | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .adminHomeLayout()
      .then((r) => {
        const l = normalizeHomeLayout(r.layout);
        setSaved(l);
        setLayout(l);
      })
      .catch((e) => toast.error(errorMessage(e)));
  }, [toast]);

  const same = (a: HomeLayout, b: HomeLayout) => JSON.stringify(a) === JSON.stringify(b);
  const dirty = !!layout && !!saved && !same(layout, saved);
  const isRecommended = !!layout && same(layout, DEFAULT_HOME_LAYOUT);

  const move = (i: number, by: number) => {
    if (!layout) return;
    const j = i + by;
    if (j < 0 || j >= layout.length) return;
    animateLayout();
    const next = [...layout];
    [next[i], next[j]] = [next[j], next[i]];
    setLayout(next);
  };
  const flip = (i: number, on: boolean) => {
    if (layout) setLayout(layout.map((s, k) => (k === i ? { ...s, on } : s)));
  };
  const reset = () => {
    animateLayout();
    setLayout(DEFAULT_HOME_LAYOUT);
  };
  const save = () => {
    if (!layout) return;
    setSaving(true);
    api
      .saveAdminHomeLayout(layout)
      .then((r) => {
        const l = normalizeHomeLayout(r.layout);
        setSaved(l);
        setLayout(l);
        toast.success("Saved. Home shows the new order within a few minutes.");
      })
      .catch((e) => toast.error(errorMessage(e)))
      .finally(() => setSaving(false));
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[{ padding: spacing.md, gap: spacing.sm, paddingBottom: 110 }, page]}>
        <View style={styles.head}>
          <Text style={[styles.help, { flex: 1 }]}>
            Top to bottom, the sections under the search bar and category tiles. Move them with the arrows, switch off what you don't want, then save. Sections with nothing to show (no ad running, nobody followed) skip themselves.
          </Text>
          <Tap style={[styles.reset, isRecommended && { opacity: 0.45 }]} onPress={reset} disabled={isRecommended} scaleTo={0.96} accessibilityLabel="Reset to the recommended order">
            <RotateCcw size={15} color={colors.text} />
            <Text style={styles.resetText}>Recommended order</Text>
          </Tap>
        </View>
        {!layout ? (
          <RowSkeleton count={6} />
        ) : (
          layout.map((s, i) => {
            const info = HOME_SECTION_INFO[s.key];
            return (
              <View key={s.key} style={[styles.row, !s.on && styles.rowOff]}>
                <Text style={styles.num}>{i + 1}</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.title, !s.on && { color: colors.textMuted }]}>{info.title}</Text>
                  <Text style={styles.text}>{info.text}</Text>
                </View>
                <View style={styles.arrows}>
                  <Tap style={[styles.arrow, i === 0 && styles.arrowOff]} onPress={() => move(i, -1)} disabled={i === 0} scaleTo={0.9} accessibilityLabel={`Move ${info.title} up`}>
                    <ArrowUp size={16} color={colors.text} />
                  </Tap>
                  <Tap style={[styles.arrow, i === layout.length - 1 && styles.arrowOff]} onPress={() => move(i, 1)} disabled={i === layout.length - 1} scaleTo={0.9} accessibilityLabel={`Move ${info.title} down`}>
                    <ArrowDown size={16} color={colors.text} />
                  </Tap>
                </View>
                <Switch value={s.on} onValueChange={(v) => flip(i, v)} trackColor={{ true: colors.primary, false: colors.border }} thumbColor="#fff" accessibilityLabel={`Show ${info.title}`} />
              </View>
            );
          })
        )}
      </ScrollView>
      {dirty && (
        <View style={styles.saveBar}>
          <Text style={styles.saveHint}>You have unsaved changes</Text>
          <Tap style={styles.saveButton} onPress={save} disabled={saving} scaleTo={0.97}>
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Save size={16} color="#fff" />
                <Text style={styles.saveText}>Save</Text>
              </>
            )}
          </Tap>
        </View>
      )}
    </View>
  );
}

export default function HomeLayoutScreen() {
  return (
    <StaffOnly title="Home layout">
      <HomeLayoutInner />
    </StaffOnly>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, flexWrap: "wrap", marginBottom: spacing.xs },
  help: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.45, minWidth: 240 },
  reset: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  resetText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  rowOff: { backgroundColor: colors.background },
  num: { width: 22, textAlign: "center", fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, color: colors.textMuted, fontVariant: ["tabular-nums"] },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  text: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.4 },
  arrows: { flexDirection: "row", gap: 6 },
  arrow: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  arrowOff: { opacity: 0.3 },
  saveBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.md, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  saveHint: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textMuted },
  saveButton: { flexDirection: "row", gap: spacing.sm, minWidth: 140, height: 44, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg },
  saveText: { color: "#fff", fontWeight: fontWeight.extrabold, fontSize: fontSize.base },
}));
