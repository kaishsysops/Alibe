import { I18nManager, Platform } from "react-native";

// Arrows and chevrons point the other way when the app reads right to left
// (Dhivehi). Phones only: the web flips them with CSS (i18n/LanguageContext).
// The direction is fixed for the app's lifetime, so a constant is enough.
export const rtlFlip = Platform.OS !== "web" && I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined;

// Rows that must read left to right even in Dhivehi (code boxes, the tab bar
// order). Phones take a `direction` style; the web takes a `dir` attribute
// (it doesn't know the style, and the page itself is dir="rtl" in Dhivehi).
export const ltrStyle = Platform.OS !== "web" ? ({ direction: "ltr" } as const) : {};
export const ltrProps: Record<string, string> = Platform.OS === "web" ? { dir: "ltr" } : {};
