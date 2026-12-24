// Reads app.json as usual. With ALIBE_FREE_SIGNING=1 (scripts/iphone-free.sh)
// it makes a build a free Apple ID can sign: its own app id, and no push
// notifications (free accounts can't use them). Store builds are unchanged.
const { withEntitlementsPlist } = require("expo/config-plugins");

// expo-notifications adds the push entitlement even when its plugin isn't
// listed; take it back out.
const withoutPush = (config) =>
  withEntitlementsPlist(config, (c) => {
    delete c.modResults["aps-environment"];
    return c;
  });

// "Continue with Google" on iPhone: Google's sign-in needs the app's iOS
// client id (extra.googleIosClientId in app.json; the free-signing copy uses
// googleIosClientIdTest if set, else the same one) and that id reversed as a URL
// scheme. No id, no plugin: the button just stays hidden (GoogleButton.tsx).
const withGoogle = (config, iosClientId) => {
  if (!iosClientId) return { ...config, extra: { ...config.extra, googleIosClientId: undefined } };
  const scheme = "com.googleusercontent.apps." + iosClientId.replace(/\.apps\.googleusercontent\.com$/, "");
  return {
    ...config,
    extra: { ...config.extra, googleIosClientId: iosClientId },
    plugins: [...(config.plugins || []), ["@react-native-google-signin/google-signin", { iosUrlScheme: scheme }]],
  };
};

module.exports = ({ config }) => {
  if (process.env.ALIBE_FREE_SIGNING !== "1") return withGoogle(config, config.extra?.googleIosClientId);
  return withGoogle(
    {
      ...config,
      ios: { ...config.ios, bundleIdentifier: process.env.ALIBE_TEST_BUNDLE_ID || "online.alibe.phonetest" },
      plugins: [...(config.plugins || []).filter((p) => (Array.isArray(p) ? p[0] : p) !== "expo-notifications"), withoutPush],
    },
    config.extra?.googleIosClientIdTest ?? config.extra?.googleIosClientId
  );
};
