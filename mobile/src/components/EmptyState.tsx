import React from "react";
import { View } from "react-native";
import { Text } from "../i18n/Text";
import { LucideIcon } from "lucide-react-native";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";
import Tap from "./Tap";
import { FadeIn, Float } from "./Motion";
import Mascot, { MascotPose } from "./Mascot";

// Every "nothing here" moment gets an illustration, a reason, and a way
// forward — a screen is never just blank.
export default function EmptyState({
  icon: Icon,
  mascot,
  title,
  message,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  tone = "muted",
  compact,
}: {
  icon?: LucideIcon;
  // The Alibe mascot instead of an icon. Errors get its "oops" pose unless
  // another is asked for.
  mascot?: MascotPose;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  tone?: "muted" | "error";
  compact?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const accent = tone === "error" ? colors.danger : colors.primary;
  const pose: MascotPose | undefined = mascot ?? (tone === "error" ? "oops" : undefined);
  // Under white text, and as small text: the readable shades (DESIGN.md Ink Rule).
  // The button stays in the app colour on errors too: "Try again" is the safe
  // way forward, and a red button reads as "this deletes something".
  const fill = colors.primaryFill;
  const ink = colors.primaryText;
  return (
    <FadeIn style={[styles.container, !compact && styles.fill, compact && { paddingVertical: spacing.lg }]}>
      {pose ? (
        <Mascot pose={pose} size={compact ? 96 : 128} />
      ) : Icon ? (
        <Float>
          <View style={[styles.halo, { backgroundColor: `${accent}0D` }]}>
            <View style={[styles.iconBadge, { backgroundColor: `${accent}1A` }]}>
              <Icon size={30} color={tone === "error" ? colors.danger : ink} strokeWidth={1.75} />
            </View>
          </View>
        </Float>
      ) : null}
      <Text style={styles.title}>{title}</Text>
      {!!message && <Text style={styles.message}>{message}</Text>}
      {!!actionLabel && !!onAction && (
        <Tap style={[styles.button, { backgroundColor: fill }]} onPress={onAction}>
          <Text style={styles.buttonText}>{actionLabel}</Text>
        </Tap>
      )}
      {!!secondaryLabel && !!onSecondary && (
        <Tap style={styles.secondary} onPress={onSecondary}>
          <Text style={[styles.secondaryText, { color: ink }]}>{secondaryLabel}</Text>
        </Tap>
      )}
    </FadeIn>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { alignItems: "center", justifyContent: "center", paddingVertical: spacing.xl * 1.5, paddingHorizontal: spacing.xl },
  // Fills the space it's in (lists stretch to the screen), so "nothing here"
  // sits in the middle while real content starts at the top.
  fill: { flexGrow: 1 },
  halo: { width: 104, height: 104, borderRadius: 52, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  iconBadge: { width: 68, height: 68, borderRadius: 34, alignItems: "center", justifyContent: "center" },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text, textAlign: "center" },
  message: { fontSize: fontSize.base, color: colors.textMuted, textAlign: "center", marginTop: spacing.xs, lineHeight: fontSize.base * 1.4, maxWidth: 320 },
  button: { borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 4, marginTop: spacing.lg },
  buttonText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.base },
  secondary: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginTop: spacing.xs },
  secondaryText: { fontWeight: fontWeight.semibold, fontSize: fontSize.sm },
}));
