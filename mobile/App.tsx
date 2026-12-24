import React, { useState } from "react";
import { Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider, useTheme } from "./src/theme/ThemeContext";
import { ToastProvider } from "./src/components/Toast";
import { AuthProvider } from "./src/api/AuthContext";
import { SiteProvider } from "./src/api/SiteContext";
import { LanguageProvider } from "./src/i18n/LanguageContext";
import { FavoritesProvider } from "./src/api/FavoritesContext";
import { AppAlertProvider } from "./src/components/AppAlertProvider";
import { NotificationsProvider } from "./src/api/NotificationsContext";
import { ActionSheetProvider } from "./src/components/Sheet";
import RootNavigator from "./src/navigation/RootNavigator";
import ConsoleApp from "./src/console/ConsoleApp";
import { SITE } from "./src/site";
import AnimatedSplash from "./src/components/AnimatedSplash";
import { ConfettiProvider } from "./src/components/Confetti";
import InstallPrompt from "./src/components/InstallPrompt";
import EdgeSwipeBack from "./src/components/EdgeSwipeBack";
import { KeyboardRoot } from "./src/components/FormScroll";
import { installWebKeyboard } from "./src/hooks/useKeyboardVisible";
// Ride Along's background location task must be defined when the app loads.
import "./src/components/rideAlong/sharing";
import MaintenanceOverlay from "./src/components/MaintenanceOverlay";
import ConnectionBanner from "./src/components/ConnectionBanner";
import { useAuth } from "./src/api/AuthContext";
import { EntranceGate } from "./src/components/Motion";
import { useFonts } from "expo-font";
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque";

function Screens() {
  const { isLoading } = useAuth();
  // Alibe's heading face. The splash waits for it (or for it to fail), so
  // headings never flash in the system font first.
  const [fontsLoaded, fontError] = useFonts({ BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold });
  const [splashLifting, setSplashLifting] = useState(false);
  return (
    <EntranceGate.Provider value={splashLifting}>
      {SITE === "main" ? (
        <ConnectionBanner>
          <RootNavigator />
        </ConnectionBanner>
      ) : (
        <ConsoleApp />
      )}
      <AnimatedSplash ready={!isLoading && (fontsLoaded || !!fontError)} onExit={() => setSplashLifting(true)} />
      <MaintenanceOverlay />
    </EntranceGate.Provider>
  );
}

// The web version: no scroll bars anywhere (the phone apps turn them off per list).
// On touch screens, text boxes are at least 16px: iPhone Safari zooms the whole
// page into any smaller input when the keyboard opens (the chat box did this).
// This keeps pinch-zoom working, unlike a maximum-scale viewport.
// A hello for anyone who opens the browser console.
if (Platform.OS === "web" && typeof console !== "undefined" && !(globalThis as any).__alibeHello) {
  (globalThis as any).__alibeHello = true;
  console.log(
    "%c\n   ___\n  (o o)   Kihineh! Alibe here.\n  /|_|\\   Peeking under the hood? We like you already.\n   d b    Buy and sell across every island.\n",
    "font: 600 13px ui-monospace, Menlo, monospace; color: #FF6A00;"
  );
}

if (Platform.OS === "web" && typeof document !== "undefined") {
  const style = document.createElement("style");
  style.textContent =
    "* { scrollbar-width: none; -ms-overflow-style: none; } *::-webkit-scrollbar { display: none; width: 0; height: 0; }" +
    " @media (pointer: coarse) { input, textarea, select { font-size: 16px !important; } }";
  document.head.appendChild(style);
  // Fit the app above the on-screen keyboard (see useKeyboardVisible.web).
  installWebKeyboard();
}

function ThemedStatusBar() {
  const { scheme } = useTheme();
  const { user, isLoading } = useAuth();
  // Splash and welcome screens sit on the brand colour: white status bar there.
  const onBrand = SITE === "main" && (isLoading || !user);
  return <StatusBar style={onBrand || scheme === "dark" ? "light" : "dark"} />;
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <KeyboardRoot>
    <SafeAreaProvider>
      <ThemeProvider>
        <ConfettiProvider>
        <ToastProvider>
          <AuthProvider>
            <SiteProvider>
            <LanguageProvider>
            <NotificationsProvider>
              <FavoritesProvider>
                <AppAlertProvider>
                  <ActionSheetProvider>
                    <ThemedStatusBar />
                    <Screens />
                    <InstallPrompt />
                    <EdgeSwipeBack />
                  </ActionSheetProvider>
                </AppAlertProvider>
              </FavoritesProvider>
            </NotificationsProvider>
            </LanguageProvider>
            </SiteProvider>
          </AuthProvider>
        </ToastProvider>
        </ConfettiProvider>
      </ThemeProvider>
    </SafeAreaProvider>
    </KeyboardRoot>
    </GestureHandlerRootView>
  );
}
