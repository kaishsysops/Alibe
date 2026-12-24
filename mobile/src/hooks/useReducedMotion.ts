import { useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform } from "react-native";

// Mirrors the OS "Reduce Motion" setting so press springs, skeleton pulses and
// toast slides can fall back to static.
//
// One shared answer for the whole app: asked once, with one listener. (Each
// button used to ask on its own and re-render when the answer came back, so
// a long list did hundreds of extra renders just after it opened.)
let reduced = Platform.OS === "web" && typeof window !== "undefined" ? !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches : false;
const listeners = new Set<() => void>();
const set = (v: boolean) => {
  if (v === reduced) return;
  reduced = v;
  listeners.forEach((l) => l());
};
AccessibilityInfo.isReduceMotionEnabled()
  .then(set)
  .catch(() => {});
AccessibilityInfo.addEventListener("reduceMotionChanged", set);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => reduced;

export function useReducedMotion() {
  return useSyncExternalStore(subscribe, get, get);
}

/** The current setting, outside React (animation helpers). */
export const isReducedMotion = get;
