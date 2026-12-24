import React, { useCallback, useEffect, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { Text } from "../i18n/Text";
import { ExternalLink, Activity } from "lucide-react-native";
import { api, MonitorState, MonitoringReport } from "../api/client";
import StaffOnly from "../components/StaffOnly";
import EmptyState from "../components/EmptyState";
import Tap from "../components/Tap";
import { RowSkeleton } from "../components/Skeleton";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow } from "../theme/theme";
import { useConsolePage } from "./layout";

// Admin > Status: what Uptime Kuma sees (docker-compose.monitor.yml). Kuma
// itself is at status.alibe.online, behind its own login, and keeps running
// and alerting (ntfy) even when Alibe is down; this page is the quick look.
const LABEL: Record<MonitorState, string> = { up: "Up", down: "Down", pending: "Retrying", maintenance: "Maintenance", unknown: "No checks yet" };

function ago(iso: string | null) {
  if (!iso) return "";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

function StatusInner() {
  const styles = useStyles();
  const { colors } = useTheme();
  const page = useConsolePage();
  const [report, setReport] = useState<MonitoringReport | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    api
      .adminMonitoring()
      .then((r) => {
        setReport(r);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const tone = (s: MonitorState) => (s === "up" ? colors.success : s === "down" ? colors.danger : s === "unknown" ? colors.border : "#C98A00");
  const openKuma = () => report && Linking.openURL(report.siteUrl);

  if (failed && !report) {
    return <EmptyState tone="error" title="Can't load the status" message="Check your connection and try again." actionLabel="Try again" onAction={load} />;
  }
  if (!report) {
    return (
      <View style={[{ padding: spacing.md }, page]}>
        <RowSkeleton count={4} />
      </View>
    );
  }
  if (!report.reachable) {
    return (
      <EmptyState
        tone="error"
        icon={Activity}
        title="Can't reach the monitor"
        message="Alibe couldn't get the checks from Uptime Kuma. It may be restarting. Its own site keeps working when Alibe doesn't."
        actionLabel="Try again"
        onAction={load}
        secondaryLabel={`Open ${report.siteUrl.replace(/^https?:\/\//, "")}`}
        onSecondary={openKuma}
      />
    );
  }

  const down = report.monitors.filter((m) => m.state === "down");
  const retrying = report.monitors.filter((m) => m.state === "pending");
  const summary = down.length
    ? `${down.length} down: ${down.map((m) => m.name).join(", ")}`
    : retrying.length
      ? `Checking again: ${retrying.map((m) => m.name).join(", ")}`
      : `All ${report.monitors.length} checks are working`;
  const summaryTone = down.length ? colors.danger : retrying.length ? "#C98A00" : colors.success;

  return (
    <ScrollView contentContainerStyle={[{ padding: spacing.md, gap: spacing.sm }, page]}>
      <View style={styles.head}>
        <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
            <View style={[styles.dot, { backgroundColor: summaryTone }]} />
            <Text style={styles.summary}>{summary}</Text>
          </View>
          <Text style={styles.text}>Checked every minute. Alerts go to the ntfy app on your phone. Updates here every 30 seconds.</Text>
        </View>
        <Tap style={styles.link} onPress={openKuma} scaleTo={0.97} accessibilityRole="link" accessibilityLabel="Open Uptime Kuma">
          <Text style={styles.linkText}>{report.siteUrl.replace(/^https?:\/\//, "")}</Text>
          <ExternalLink size={16} color={colors.primaryText} />
        </Tap>
      </View>

      {report.monitors.map((m) => (
        <View key={m.id} style={styles.row}>
          <View style={styles.rowTop}>
            <View style={[styles.dot, { backgroundColor: tone(m.state) }]} />
            <Text style={styles.name} numberOfLines={1}>
              {m.name}
            </Text>
            <Text style={[styles.state, { color: m.state === "down" ? colors.danger : m.state === "up" ? colors.success : colors.textMuted }]}>{LABEL[m.state]}</Text>
          </View>
          <Text style={styles.text}>
            {[
              m.checkedAt && `Checked ${ago(m.checkedAt)}`,
              m.responseMs != null && m.state === "up" && `${m.responseMs} ms`,
              m.uptime24h != null && `${(m.uptime24h * 100).toFixed(m.uptime24h === 1 ? 0 : 2)}% up in 24 h`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {m.state !== "up" && !!m.message && <Text style={[styles.text, { color: m.state === "down" ? colors.danger : colors.textMuted }]}>{m.message}</Text>}
          {m.recent.length > 1 && (
            <View style={styles.history} accessibilityLabel={`Last ${m.recent.length} checks: ${m.recent.filter((s) => s === "down").length} down`}>
              {m.recent.map((s, i) => (
                <View key={i} style={[styles.tick, { backgroundColor: tone(s) }]} />
              ))}
            </View>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

export default function StatusScreen() {
  return (
    <StaffOnly title="Status">
      <StatusInner />
    </StaffOnly>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.md, paddingBottom: spacing.sm },
  summary: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text, flexShrink: 1 },
  link: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  linkText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primaryText },
  row: { gap: 4, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  rowTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { flex: 1, fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  state: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  text: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.45 },
  history: { flexDirection: "row", gap: 2, marginTop: 6, height: 18 },
  tick: { flex: 1, maxWidth: 8, borderRadius: 2 },
}));
