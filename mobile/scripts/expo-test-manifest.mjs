// Makes a phone build of the app openable in Expo Go from the live site, so
// staff can try the latest version on a phone anywhere (Admin > Test on
// phone shows the QR). Run in Dockerfile.web after
//   expo export --platform ios --platform android --output-dir <dir>
//   expo config --type public --json > <dir>/expo-config.json
// It writes <dir>/manifest-ios.json and <dir>/manifest-android.json: the
// expo-updates manifest Expo Go asks for, pointing at the exported files
// under <baseUrl> (https://alibe.online/expo-test/<secret>). nginx serves the
// right one for the phone that asks.
//
// Usage: node scripts/expo-test-manifest.mjs <dir> <baseUrl>
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dir, baseUrl] = process.argv.slice(2);
if (!dir || !baseUrl) {
  console.error("Usage: node scripts/expo-test-manifest.mjs <dir> <baseUrl>");
  process.exit(1);
}

const metadata = JSON.parse(readFileSync(join(dir, "metadata.json"), "utf8"));
const expoClient = JSON.parse(readFileSync(join(dir, "expo-config.json"), "utf8"));
const sdk = expoClient.sdkVersion;
if (!sdk) throw new Error("expo config has no sdkVersion");

const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", ttf: "font/ttf", otf: "font/otf", json: "application/json", mp3: "audio/mpeg", wav: "audio/wav", mp4: "video/mp4" };
// expo-updates wants the SHA-256 of each file, base64url.
const sha256 = (file) => createHash("sha256").update(readFileSync(join(dir, file))).digest("base64url");
const url = (file) => `${baseUrl}/${file}`;
const createdAt = new Date().toISOString();
// The app's settings as Expo Go reads them. Resolved values only: Expo Go
// wants runtimeVersion as text, not app.json's {"policy": ...}, and no
// hostUri (that marks a development server, which Expo Go then tries to
// connect to). Build-time-only settings left out.
const { hostUri: _h, plugins: _p, ...client } = expoClient;
client.runtimeVersion = `exposdk:${sdk}`;
const scopeKey = `@anonymous/${expoClient.slug ?? "alibe"}-${createHash("sha256").update(baseUrl).digest("hex").slice(0, 12)}`;

for (const platform of ["ios", "android"]) {
  const meta = metadata.fileMetadata?.[platform];
  if (!meta) throw new Error(`No ${platform} build in metadata.json`);
  const manifest = {
    id: randomUUID(),
    createdAt,
    // Expo Go runs any update made for its SDK.
    runtimeVersion: `exposdk:${sdk}`,
    launchAsset: { hash: sha256(meta.bundle), key: "bundle", contentType: "application/javascript", fileExtension: ".bundle", url: url(meta.bundle) },
    assets: meta.assets.map((a) => ({
      hash: sha256(a.path),
      // The file's name is the hash the bundle asks for it by.
      key: a.path.split("/").pop(),
      contentType: TYPES[a.ext] ?? "application/octet-stream",
      fileExtension: `.${a.ext}`,
      url: url(a.path),
    })),
    metadata: {},
    extra: {
      expoClient: client,
      // Expo Go keeps each app's storage (sign-in, drafts) under this key; it
      // refuses a manifest without one. Same for every deploy, so testers
      // stay signed in between builds.
      scopeKey: scopeKey,
    },
  };
  writeFileSync(join(dir, `manifest-${platform}.json`), JSON.stringify(manifest));
  console.log(`${platform}: ${manifest.assets.length} assets, bundle ${meta.bundle}`);
}
