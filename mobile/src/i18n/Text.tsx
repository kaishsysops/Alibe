import React, { forwardRef } from "react";
import { Text as RNText, TextInput as RNTextInput, TextProps, TextInputProps } from "react-native";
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

type TextRef = React.ElementRef<typeof RNText>;
type TextInputRef = React.ElementRef<typeof RNTextInput>;

export const Text = forwardRef<TextRef, TextProps>(function Text(props, ref) {
  const { isDv } = useLanguage();
  if (!isDv) return <RNText ref={ref} {...props} />;
  return (
    <RNText ref={ref} {...props} accessibilityLabel={tr(props.accessibilityLabel)}>
      {translateChildren(props.children)}
    </RNText>
  );
});
export type Text = TextRef;

export const TextInput = forwardRef<TextInputRef, TextInputProps>(function TextInput(props, ref) {
  const { isDv } = useLanguage();
  if (!isDv) return <RNTextInput ref={ref} {...props} />;
  return <RNTextInput ref={ref} {...props} placeholder={tr(props.placeholder)} accessibilityLabel={tr(props.accessibilityLabel)} />;
});
export type TextInput = TextInputRef;
