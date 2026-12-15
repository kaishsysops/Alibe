import React, { forwardRef } from "react";
import { Platform, StyleSheet, Text as RNText, TextInput as RNTextInput, TextProps, TextInputProps, TextStyle } from "react-native";
import { tr, useLanguage } from "./LanguageContext";

// Drop-in replacements for React Native's Text and TextInput: the same props,
// but their words follow the app language (i18n/LanguageContext). In English
// they're exactly React Native's own.

function translateChildren(children: React.ReactNode): React.ReactNode {
  if (typeof children === "string") return tr(children);
  if (Array.isArray(children)) {
    // A sentence split by {values}: try it whole first, then piece by piece.
    if (children.every((c) => typeof c === "string" || typeof c === "number")) {
      const whole = children.join("");
      const t = tr(whole);
      if (t !== whole) return t;
    }
    return children.map((c) => (typeof c === "string" ? tr(c) : c));
  }
  return children;
}

// Thaana needs its own type setting to read well: it has marks (fili) above
// and below every letter, so it wants more line height than Latin, a slightly
// larger size, and less weight (Noto Sans Thaana at 800 turns to blobs).
// Applied to any text that has Thaana in it, in the phone apps and on the web.
const THAANA = /[\u0780-\u07BF]/;
const hasThaana = (n: React.ReactNode): boolean =>
  typeof n === "string" ? THAANA.test(n) : Array.isArray(n) ? n.some((c) => typeof c === "string" && THAANA.test(c)) : false;
const family = (name: string) => (Platform.OS === "web" ? `${name}, "Noto Sans Thaana", system-ui, sans-serif` : name);
export const THAANA_FONTS = {
  regular: family("NotoSansThaana_400Regular"),
  medium: family("NotoSansThaana_500Medium"),
  semibold: family("NotoSansThaana_600SemiBold"),
};
function thaanaStyle(style: TextProps["style"]): TextStyle {
  const f = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  // Small Thaana needs the biggest lift; headings already have room.
  const base = f.fontSize ?? 14;
  const size = base * (base < 16 ? 1.2 : base < 22 ? 1.14 : 1.08);
  const w = Number(f.fontWeight ?? 400);
  return {
    fontFamily: w >= 700 ? THAANA_FONTS.semibold : w >= 500 ? THAANA_FONTS.medium : THAANA_FONTS.regular,
    fontWeight: "normal",
    fontSize: size,
    lineHeight: Math.max((f.lineHeight ?? 0) * (size / base), size * 1.7),
    letterSpacing: 0,
  };
}

type TextRef = React.ElementRef<typeof RNText>;
type TextInputRef = React.ElementRef<typeof RNTextInput>;

export const Text = forwardRef<TextRef, TextProps>(function Text(props, ref) {
  const { isDv } = useLanguage();
  if (!isDv) return <RNText ref={ref} {...props} />;
  const children = translateChildren(props.children);
  return (
    <RNText ref={ref} {...props} style={hasThaana(children) ? [props.style, thaanaStyle(props.style)] : props.style} accessibilityLabel={tr(props.accessibilityLabel)}>
      {children}
    </RNText>
  );
});
export type Text = TextRef;

export const TextInput = forwardRef<TextInputRef, TextInputProps>(function TextInput(props, ref) {
  const { isDv } = useLanguage();
  if (!isDv) return <RNTextInput ref={ref} {...props} />;
  return <RNTextInput ref={ref} {...props} style={[props.style, { fontFamily: THAANA_FONTS.regular }]} placeholder={tr(props.placeholder)} accessibilityLabel={tr(props.accessibilityLabel)} />;
});
export type TextInput = TextInputRef;
