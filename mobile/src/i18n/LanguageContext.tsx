import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DV, DV_PATTERNS } from "./dv";
import { useSite } from "../api/SiteContext";
import { SITE } from "../site";

// English or Dhivehi, per device. The whole app is written in English; with
// Dhivehi on, every piece of text drawn through i18n/Text is looked up in
// i18n/dv.ts (anything not translated yet stays English rather than breaking).
// On the web Dhivehi also turns the page right-to-left and loads a Thaana font.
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
      .catch(() => {});
  }, []);

  const lang: Lang = available ? chosen : "en";
  // Set before children render, so tr() outside React agrees with the screen.
  current = lang;
  useEffect(() => applyWeb(lang), [lang]);

  const setLang = useCallback((l: Lang) => {
    setChosen(l);
    AsyncStorage.setItem(KEY, l).catch(() => {});
  }, []);

  const value = useMemo(() => ({ lang, setLang, isDv: lang === "dv", available }), [lang, setLang, available]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
