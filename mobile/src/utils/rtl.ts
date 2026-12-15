import { I18nManager, Platform } from "react-native";

// Arrows and chevrons point the other way when the app reads right to left
// (Dhivehi). Phones only: the web flips them with CSS (i18n/LanguageContext).
// The direction is fixed for the app's lifetime, so a constant is enough.
export const rtlFlip = Platform.OS !== "web" && I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined;
