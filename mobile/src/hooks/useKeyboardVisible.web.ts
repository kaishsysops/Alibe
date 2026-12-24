import { useEffect, useState } from "react";

// Website, on phones: the on-screen keyboard doesn't shrink the page. It
// slides over it, and iOS scrolls the whole page up to reach the field. So
// the bottom of every screen (the Sell button, chat box, tab bar) ends up
// under the keyboard and the field being typed in can be hidden.
//
// While the keyboard is open this fits the app into the part of the screen
// that's still visible (window.visualViewport). Screens then lay out as they
// do in the phone apps: footers sit just above the keyboard, lists shrink, and
// the field in use is scrolled into view. One listener for the whole app;
// screens and the tab bar read it through useKeyboardVisible().

const listeners = new Set<(open: boolean) => void>();
let open = false;
let installed = false;

function editing() {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || el.isContentEditable) return true;
  if (tag !== "INPUT") return false;
  const type = ((el as HTMLInputElement).type || "text").toLowerCase();
  return !["button", "checkbox", "radio", "range", "file", "submit", "reset", "color", "image"].includes(type);
}

function fit() {
  const vv = window.visualViewport;
  const root = document.getElementById("root");
  if (!vv || !root) return;
  // A keyboard takes well over 120px; anything less is the browser's bars.
  const next = editing() && window.innerHeight - vv.height > 120;
  if (next) {
    root.style.position = "relative";
    root.style.top = `${Math.max(0, vv.offsetTop)}px`;
    root.style.height = `${vv.height}px`;
    root.style.flex = "none";
  } else if (open) {
    root.style.position = "";
    root.style.top = "";
    root.style.height = "";
    root.style.flex = "";
  }
  if (next !== open) {
    open = next;
    listeners.forEach((l) => l(open));
  }
  if (next) {
    // After the screen has re-laid out for the smaller space, bring the field
    // back into view inside its own scrolling list.
    const el = document.activeElement as HTMLElement | null;
    setTimeout(() => el?.scrollIntoView?.({ block: "nearest", inline: "nearest" }), 60);
  }
}

export function installWebKeyboard() {
  if (installed || typeof window === "undefined" || !window.visualViewport) return;
  installed = true;
  let frame = 0;
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  };
  window.visualViewport.addEventListener("resize", schedule);
  window.visualViewport.addEventListener("scroll", schedule);
  // Focus moving between fields, or away (keyboard closing on some phones
  // without a resize event).
  document.addEventListener("focusin", () => setTimeout(schedule, 50));
  document.addEventListener("focusout", () => setTimeout(schedule, 50));
}

export function useKeyboardVisible() {
  const [visible, setVisible] = useState(open);
  useEffect(() => {
    installWebKeyboard();
    listeners.add(setVisible);
    setVisible(open);
    return () => {
      listeners.delete(setVisible);
    };
  }, []);
  return visible;
}
