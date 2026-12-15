import { openSignIn } from "../hooks/useSignInGate";
import React, { useEffect, useState } from "react";
import { Text } from "../i18n/Text";
import { Check, Plus } from "lucide-react-native";
import { api, errorMessage } from "../api/client";
import { useAuth } from "../api/AuthContext";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { radius, fontSize, fontWeight, spacing } from "../theme/theme";
import { useToast } from "./Toast";
import Tap from "./Tap";
import { haptics } from "../utils/haptics";

// Who the signed-in person follows, shared by every Follow button on screen
// (loaded once, kept in step after each tap).
let followed: Set<string> | null = null;
let loading: Promise<void> | null = null;
let loadedFor: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function loadFollowed(userId: string) {
  if (loadedFor === userId && (followed || loading)) return loading ?? Promise.resolve();
  loadedFor = userId;
  loading = api
    .following(userId)
    .then((f) => {
      followed = new Set(f.sellers.map((s) => s.id));
      emit();
    })
    .catch(() => {})
    .finally(() => (loading = null));
  return loading;
}

export function useFollowing(sellerId: string) {
  const { user } = useAuth();
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    if (user) void loadFollowed(user.id);
    return () => void listeners.delete(l);
  }, [user?.id]);
  return !!followed?.has(sellerId);
}

// Follow / Following. `onChange` gets the new follower count.
export default function FollowButton({ sellerId, name, onChange, compact }: { sellerId: string; name: string; onChange?: (followers: number) => void; compact?: boolean }) {
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles();
  const toast = useToast();
  const following = useFollowing(sellerId);
  const [busy, setBusy] = useState(false);
  if (user?.id === sellerId) return null;

  const toggle = async () => {
    if (!user) return openSignIn();
    if (busy) return;
    haptics.select();
    setBusy(true);
    const next = !following;
    // Show it straight away; undo if the server says no.
    followed = new Set(followed ?? []);
    next ? followed.add(sellerId) : followed.delete(sellerId);
    emit();
    try {
      const r = next ? await api.follow(user.id, sellerId) : await api.unfollow(user.id, sellerId);
      onChange?.(r.followers);
      if (next) toast.success(`You'll see ${name}'s new items first.`);
    } catch (e) {
      next ? followed.delete(sellerId) : followed.add(sellerId);
      emit();
      toast.error(errorMessage(e, "Couldn't update that. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Tap
      style={[styles.btn, compact && styles.compact, following ? styles.on : styles.off]}
      onPress={toggle}
      scaleTo={0.95}
      accessibilityRole="button"
      accessibilityState={{ selected: following }}
      accessibilityLabel={following ? `Following ${name}. Tap to unfollow` : `Follow ${name}`}
    >
      {following ? <Check size={15} color={colors.text} strokeWidth={2.6} /> : <Plus size={15} color="#fff" strokeWidth={2.6} />}
      <Text style={[styles.text, { color: following ? colors.text : "#fff" }]}>{following ? "Following" : "Follow"}</Text>
    </Tap>
  );
}

const useStyles = makeStyles((colors) => ({
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  compact: { height: 34, paddingHorizontal: spacing.sm + 4 },
  off: { backgroundColor: colors.primaryFill },
  on: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  text: { fontSize: fontSize.sm, fontWeight: fontWeight.bold },
}));
