import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Alert, DevSettings, I18nManager, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DV, DV_PATTERNS } from "./dv";
import * as Font from "expo-font";
import { NotoSansThaana_400Regular, NotoSansThaana_500Medium, NotoSansThaana_600SemiBold } from "@expo-google-fonts/noto-sans-thaana";
import { useSite } from "../api/SiteContext";
import { SITE } from "../site";

// English or Dhivehi, per device. The whole app is written in English; with
// Dhivehi on, every piece of text drawn through i18n/Text is looked up in
// i18n/dv.ts (anything not translated yet stays English rather than breaking).
// On the web Dhivehi also turns the page right-to-left and loads a Thaana font.
// On iPhone and Android the layout direction is fixed when the app starts, so
// switching asks the person to reopen Alibe once (see applyNative).
export type Lang = "en" | "dv";
const KEY = "alibe.lang";

let current: Lang = "en";

// Works outside React too (toasts, alerts, share text).
export function tr<T>(s: T): T {
  if (current !== "dv" || typeof s !== "string") return s;
  const key = s.trim();
  if (!key) return s;
  const hit = DV[key];
  if (hit) return s.replace(key, hit) as unknown as T;
  for (const [re, fn] of DV_PATTERNS) {
    const m = key.match(re);
    if (m) return s.replace(key, fn(m)) as unknown as T;
  }
  // Lines built from facts joined by " · " ("2 deliveries · 3 days on Alibe"):
  // translate each piece on its own.
  if (key.includes(" · ")) return s.replace(key, key.split(" · ").map((part) => tr(part)).join(" · ")) as unknown as T;
  return s;
}

function applyWeb(lang: Lang) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const html = document.documentElement;
  html.lang = lang === "dv" ? "dv" : "en";
  html.dir = lang === "dv" ? "rtl" : "ltr";
  if (lang === "dv" && !document.getElementById("thaana-font")) {
    const link = document.createElement("link");
    link.id = "thaana-font";
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Noto+Sans+Thaana:wght@400;500;600;700;800&display=swap";
    document.head.appendChild(link);
    const style = document.createElement("style");
    // Thaana first; Latin (prices, names) falls through to the usual fonts.
    // Arrows and chevrons point the other way when reading right to left.
    style.textContent =
      'html[lang="dv"] body, html[lang="dv"] input, html[lang="dv"] textarea { font-family: "Noto Sans Thaana", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important; }' +
      ' html[dir="rtl"] svg.lucide-chevron-right, html[dir="rtl"] svg.lucide-chevron-left, html[dir="rtl"] svg.lucide-arrow-right, html[dir="rtl"] svg.lucide-arrow-left { transform: scaleX(-1); }';
    document.head.appendChild(style);
  }
}

// Phones: right to left for Dhivehi. React Native only applies a direction
// change on the next launch, so the caller says whether to tell the person.
function applyNative(lang: Lang, fromSwitch: boolean) {
  if (Platform.OS === "web") return;
  const rtl = lang === "dv";
  if (I18nManager.isRTL === rtl) return;
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  if (!fromSwitch) return;
  if (__DEV__) return DevSettings.reload();
  Alert.alert(
    rtl ? "ދިވެހިން ފުރިހަމަކުރަން" : "Finish switching to English",
    rtl ? "Alibe ބަންދުކޮށް އަލުން ހުޅުވާ. ދެން ހުރިހާ ސްކްރީނެއް ކަނާތުން ވާތަށް ފެންނާނެ." : "Close Alibe and open it again to finish switching the layout."
  );
}

// `available`: admins have switched Dhivehi on (Admin > Features). While it's
// off everyone sees English, but a person's choice is kept for when it's back.
type LanguageState = { lang: Lang; setLang: (l: Lang) => void; isDv: boolean; available: boolean };
const LanguageContext = createContext<LanguageState>({ lang: "en", setLang: () => {}, isDv: false, available: false });

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  // The staff console stays English.
  const available = !!useSite().features?.dhivehi && SITE === "main";
  const [chosen, setChosen] = useState<Lang>("en");

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => v === "dv" && setChosen("dv"))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const lang: Lang = available ? chosen : "en";
  // Set before children render, so tr() outside React agrees with the screen.
  current = lang;
  useEffect(() => applyWeb(lang), [lang]);
  // Thaana's own font, fetched only once someone switches to Dhivehi.
  useEffect(() => {
    if (lang !== "dv") return;
    Font.loadAsync({ NotoSansThaana_400Regular, NotoSansThaana_500Medium, NotoSansThaana_600SemiBold }).catch(() => {});
  }, [lang]);
  // On launch: line the layout up with the saved language, quietly.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (loaded) applyNative(lang, false);
  }, [lang, loaded]);

  const setLang = useCallback((l: Lang) => {
    setChosen(l);
    AsyncStorage.setItem(KEY, l)
      .catch(() => {})
      .finally(() => applyNative(l, true));
  }, []);

  const value = useMemo(() => ({ lang, setLang, isDv: lang === "dv", available }), [lang, setLang, available]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
