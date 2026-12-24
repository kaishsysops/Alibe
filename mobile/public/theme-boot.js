// Runs before the app loads (index.html). A file, not an inline script, so the
// site's Content-Security-Policy can forbid inline scripts (nginx-headers.conf).
(function () {
  // Installed on the home screen, pinching shouldn't zoom the whole app like
  // a web page (a native app doesn't). The phone's own Zoom and text-size
  // settings still work. In Safari the page zooms as usual.
  try {
    var installed = window.navigator.standalone || window.matchMedia("(display-mode: standalone)").matches;
    if (installed) {
      document.addEventListener("gesturestart", function (e) { e.preventDefault(); }, { passive: false });
    }
  } catch (e) {}
  try {
    var mode = localStorage.getItem("alibe.themeMode");
    var dark = mode === "dark" || (mode !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.style.backgroundColor = dark ? "#121214" : "#F7F7F5";
    if (!dark) return;
    var bar = document.createElement("meta");
    bar.name = "apple-mobile-web-app-status-bar-style";
    bar.content = "black-translucent";
    document.head.appendChild(bar);
    if (window.navigator.standalone) document.documentElement.className += " translucent-bar";
  } catch (e) {}
})();
