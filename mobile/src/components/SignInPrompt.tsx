import React from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { LucideIcon } from "lucide-react-native";
import EmptyState from "./EmptyState";
import type { MascotPose } from "./Mascot";
import { openSignIn } from "../hooks/useSignInGate";
import { useTheme } from "../theme/ThemeContext";

// What a guest sees on a tab that needs an account (Profile, Chats, Sell):
// one clear reason, a way in, and a way back to browsing.
export default function SignInPrompt({ icon, mascot = "wave", title, message }: { icon: LucideIcon; mascot?: MascotPose; title: string; message: string }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.background }}>
      <EmptyState
        icon={icon}
        mascot={mascot}
        title={title}
        message={message}
        actionLabel="Sign in or sign up"
        onAction={openSignIn}
        secondaryLabel="Keep looking around"
        onSecondary={() => navigation.navigate("Tabs", { screen: "HomeTab" })}
      />
    </View>
  );
}
