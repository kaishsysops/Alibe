import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Text } from "../i18n/Text";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation } from "@react-navigation/native";
import { Lightbulb, X } from "lucide-react-native";
import { useAuth } from "../api/AuthContext";
import Tap from "./Tap";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight } from "../theme/theme";
import type { HelpTopicKey } from "../help/topics";

// A tip shown the first time someone opens a screen, with a link to the help
// topic. Dismissed for good per account (stored on the device).
export default function FirstTimeTip({ id, title, text, topic, style }: { id: string; title: string; text: string; topic?: HelpTopicKey; style?: object }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const key = `alibe.tip.${id}.${user?.id ?? "guest"}`;
  const [show, setShow] = useState(false);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(key)
      .then((v) => alive && setShow(!v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);

  if (!show) return null;
  const dismiss = () => {
    setShow(false);
    AsyncStorage.setItem(key, "1").catch(() => {});
  };

  return (
    <View style={[styles.card, style]} accessibilityRole="summary">
      <View style={styles.head}>
        <Lightbulb size={15} color={colors.primaryText} strokeWidth={2.4} />
        <Text style={styles.title}>{title}</Text>
        <Tap onPress={dismiss} hitSlop={10} scaleTo={0.9} accessibilityLabel="Dismiss tip" style={{ marginLeft: "auto" }}>
          <X size={15} color={colors.textMuted} />
        </Tap>
      </View>
      <Text style={styles.text}>{text}</Text>
      <View style={styles.actions}>
        <Tap onPress={dismiss} scaleTo={0.96} hitSlop={8}>
          <Text style={styles.gotItText}>Got it</Text>
        </Tap>
        {topic && (
          <Tap onPress={() => (dismiss(), navigation.navigate("Help", { topic }))} scaleTo={0.96} hitSlop={8}>
            <Text style={styles.more}>Learn more</Text>
          </Tap>
        )}
      </View>
    </View>
  );
}

// Quiet on purpose: a tip sits above the page's real content, so it reads
// as a note, not a banner competing with it.
const useStyles = makeStyles((colors) => ({
  card: { gap: 6, paddingVertical: spacing.sm + 4, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text, flexShrink: 1 },
  text: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: 19 },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.md + 4, marginTop: 2 },
  gotItText: { color: colors.primaryText, fontSize: fontSize.sm, fontWeight: fontWeight.extrabold },
  more: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textMuted },
}));
