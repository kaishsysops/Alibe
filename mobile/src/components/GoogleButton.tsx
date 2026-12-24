import React, { useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import Constants from "expo-constants";
import { Text } from "../i18n/Text";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { radius, fontSize, fontWeight, controlHeight } from "../theme/theme";
import { GoogleIcon } from "./BrandIcons";
import Tap from "./Tap";
import { useToast } from "./Toast";

// "Continue with Google" in the phone apps: Google's own sign-in sheet
// (@react-native-google-signin), drawn in Alibe's button style. It's asked for
// a token meant for the website's client id (webClientId), the one the server
// already checks (backend/src/google.ts), so nothing changes server-side.
//
// iPhone also needs its own iOS client id, set in app.json (extra.googleIosClientId,
// and googleIosClientIdTest for the free-signing copy); app.config.js adds the
// matching URL scheme. Android needs its signing key registered with Google;
// extra.googleAndroid turns the button on there once that's done. Without
// those, or inside Expo Go (no native module), the button stays hidden.

type Extra = { googleIosClientId?: string; googleAndroid?: boolean };
const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

// The library's native half is missing in Expo Go; loading it there throws.
let lib: typeof import("@react-native-google-signin/google-signin") | null = null;
try {
  lib = require("@react-native-google-signin/google-signin");
} catch {
  lib = null;
}

export const googleAvailable = () =>
  !!lib && (Platform.OS === "ios" ? !!extra.googleIosClientId : Platform.OS === "android" ? !!extra.googleAndroid : false);

export default function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (credential: string) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const signIn = async () => {
    if (!lib || busy) return;
    const { GoogleSignin, statusCodes } = lib;
    setBusy(true);
    try {
      GoogleSignin.configure({ webClientId: clientId, iosClientId: extra.googleIosClientId });
      if (Platform.OS === "android") await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      // Always show the account picker, not the last account silently.
      await GoogleSignin.signOut().catch(() => {});
      const res = await GoogleSignin.signIn();
      if (res.type !== "success") return; // closed the sheet
      if (!res.data.idToken) throw new Error("no id token");
      onCredential(res.data.idToken);
    } catch (e: any) {
      if (e?.code === statusCodes.SIGN_IN_CANCELLED || e?.code === statusCodes.IN_PROGRESS) return;
      if (e?.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) toast.error("Google sign-in needs Google Play services. Use your email instead.");
      else toast.error("Google sign-in didn't work. Please try again or use your email.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Tap style={styles.button} onPress={signIn} scaleTo={0.97} accessibilityRole="button" accessibilityLabel="Continue with Google" disabled={busy}>
      {busy ? (
        <ActivityIndicator color={colors.text} />
      ) : (
        <View style={styles.row}>
          <GoogleIcon size={20} />
          <Text style={styles.text}>Continue with Google</Text>
        </View>
      )}
    </Tap>
  );
}

const useStyles = makeStyles((colors) => ({
  button: { alignSelf: "stretch", height: controlHeight.primary, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  text: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
}));
