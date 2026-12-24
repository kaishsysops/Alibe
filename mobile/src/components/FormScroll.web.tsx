import React, { forwardRef } from "react";
import { ScrollView, ScrollViewProps } from "react-native";

// Website: a plain ScrollView. The page is fitted above the keyboard and the
// field scrolled into view globally (hooks/useKeyboardVisible.web.ts).
export function KeyboardRoot({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

const FormScroll = forwardRef<any, ScrollViewProps & { bottomOffset?: number }>(function FormScroll({ bottomOffset: _b, ...props }, ref) {
  return <ScrollView ref={ref} keyboardShouldPersistTaps="handled" {...props} />;
});

export default FormScroll;
