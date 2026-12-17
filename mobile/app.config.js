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

module.exports = ({ config }) => {
  if (process.env.ALIBE_FREE_SIGNING !== "1") return config;
  return {
    ...config,
    ios: { ...config.ios, bundleIdentifier: process.env.ALIBE_TEST_BUNDLE_ID || "online.alibe.phonetest" },
    plugins: [...(config.plugins || []).filter((p) => (Array.isArray(p) ? p[0] : p) !== "expo-notifications"), withoutPush],
  };
};
