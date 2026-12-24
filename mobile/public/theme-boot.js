// Runs before the app loads (index.html). A file, not an inline script, so the
// site's Content-Security-Policy can forbid inline scripts (nginx-headers.conf).
(function () {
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
