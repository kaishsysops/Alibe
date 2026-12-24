import React, { forwardRef } from "react";
import { ScrollView, ScrollViewProps, TurboModuleRegistry } from "react-native";

// Phone apps: a ScrollView for screens with text fields. While the keyboard
// is open it keeps the field being typed in (and the caret of a long
// description as it grows) above the keyboard. Uses react-native-keyboard-
// controller when the app was built with it; in an older build or Expo Go
// without it, it's a plain ScrollView and the screen's own keyboard handling
// carries on as before.
const native = TurboModuleRegistry.get("KeyboardController") != null;
let Aware: React.ComponentType<any> | null = null;
let Provider: React.ComponentType<{ children: React.ReactNode }> | null = null;
if (native) {
  try {
    const kc = require("react-native-keyboard-controller");
    Aware = kc.KeyboardAwareScrollView;
    Provider = kc.KeyboardProvider;
  } catch {
    Aware = null;
    Provider = null;
  }
}

// Wraps the app once (App.tsx).
export function KeyboardRoot({ children }: { children: React.ReactNode }) {
  return Provider ? <Provider>{children}</Provider> : <>{children}</>;
}

// bottomOffset: space kept between the field and the keyboard (room for a
// footer button that rides above the keyboard).
const FormScroll = forwardRef<any, ScrollViewProps & { bottomOffset?: number }>(function FormScroll({ bottomOffset = 24, ...props }, ref) {
  if (Aware) return <Aware ref={ref} bottomOffset={bottomOffset} keyboardShouldPersistTaps="handled" {...props} />;
  return <ScrollView ref={ref} keyboardShouldPersistTaps="handled" {...props} />;
});

export default FormScroll;
