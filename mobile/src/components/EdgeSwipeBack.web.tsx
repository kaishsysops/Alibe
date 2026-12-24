import { useEffect } from "react";
import { navigationRef } from "../navigation/navigationRef";
import { isReducedMotion } from "../hooks/useReducedMotion";

// Swipe in from the left edge to go back, like the iPhone app. Only in the
// home-screen web app: Safari and desktop browsers have their own back
// gestures and buttons. The page follows the finger; let go past a third of
// the way (or flick) and it goes back, otherwise it slides home again.
// Styles are set on the page directly, not through React, so the drag never
// re-renders the app.
const EDGE = 24; // px from the left edge where a swipe can start
const COMMIT = 0.33; // share of the screen width that goes back on release
const FLICK = 0.5; // px per ms that goes back even when short of COMMIT

function installed() {
  return (window.navigator as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
}

export default function EdgeSwipeBack() {
  useEffect(() => {
    if (!installed()) return;
    const page = document.getElementById("root");
    if (!page) return;

    let startX = 0;
    let startY = 0;
    let startT = 0;
    let dx = 0;
    let tracking = false; // a touch began at the edge on a screen that can go back
    let dragging = false; // it has turned into a sideways drag

    const settle = (to: number, after?: () => void) => {
      const reduce = isReducedMotion();
      page.style.transition = reduce ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
      page.style.transform = to ? `translate3d(${to}px,0,0)` : "";
      const done = () => {
        page.style.transition = "";
        after?.();
      };
      if (reduce) done();
      else setTimeout(done, 230);
    };

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      tracking = e.touches.length === 1 && t.clientX <= EDGE && navigationRef.isReady() && navigationRef.canGoBack();
      dragging = false;
      if (!tracking) return;
      startX = t.clientX;
      startY = t.clientY;
      startT = e.timeStamp;
      dx = 0;
    };

    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const t = e.touches[0];
      dx = Math.max(0, t.clientX - startX);
      const dy = Math.abs(t.clientY - startY);
      if (!dragging) {
        if (dy > 10 && dy > dx) {
          tracking = false; // it's a scroll
          return;
        }
        if (dx < 8) return;
        dragging = true;
        page.style.transition = "";
        page.style.willChange = "transform";
      }
      e.preventDefault(); // keep the list underneath from scrolling while dragging
      page.style.transform = `translate3d(${dx}px,0,0)`;
    };

    const onEnd = (e: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      if (!dragging) return;
      dragging = false;
      page.style.willChange = "";
      const width = window.innerWidth;
      const speed = dx / Math.max(1, e.timeStamp - startT);
      if (dx > width * COMMIT || (speed > FLICK && dx > 40)) {
        // Slide the page off, go back, then put the (new) page in place; the
        // stack's own fade brings the previous screen in.
        settle(width, () => {
          if (navigationRef.canGoBack()) navigationRef.goBack();
          page.style.transform = "";
        });
      } else {
        settle(0);
      }
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
      page.style.transform = "";
    };
  }, []);

  return null;
}
