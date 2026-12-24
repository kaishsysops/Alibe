import { Linking, Platform, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { Listing } from "../api/client";
import { instagramStoriesReady, postInstagramStory } from "./instagramStory";

// Public web address of the app, used in share links. Set
// EXPO_PUBLIC_WEB_URL once it's hosted. Locally the web build is served by
// the same machine as the API (Metro on :8081), so derive it from that.
export function webBase() {
  if (process.env.EXPO_PUBLIC_WEB_URL) return process.env.EXPO_PUBLIC_WEB_URL.replace(/\/$/, "");
  if (Platform.OS === "web" && typeof window !== "undefined") return window.location.origin;
  const api = process.env.EXPO_PUBLIC_API_BASE_URL || "http://localhost:4000";
  return api.replace(/\/api\/?$/, "").replace(/:4000\/?$/, ":8081");
}

export function listingUrl(id: string) {
  return `${webBase()}/listing/${id}`;
}

export function storeUrl(slug: string) {
  return `${webBase()}/store/${slug}`;
}

export function sellerUrl(id: string) {
  return `${webBase()}/seller/${id}`;
}

// What gets shared: a line of text and the link (which shows a preview card
// with the photo in WhatsApp, Viber and Facebook, see backend/src/routes/share.ts).
export type SharePayload = { title: string; text: string; url: string };

export function listingPayload(listing: Pick<Listing, "id" | "title" | "price">): SharePayload {
  return { title: listing.title, text: `${listing.title} for MVR ${listing.price.toLocaleString("en-US")} on Alibe`, url: listingUrl(listing.id) };
}

export function storePayload(store: { name: string; slug: string }): SharePayload {
  return { title: store.name, text: `${store.name} on Alibe`, url: storeUrl(store.slug) };
}

// Web: links open in a new tab, called straight from the tap so popup
// blockers allow it. Apps (viber://) replace nothing: the browser hands them
// to the installed app. Phones: the OS opens the app or the browser.
function open(url: string) {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    if (/^https?:/.test(url)) window.open(url, "_blank", "noopener");
    else window.location.href = url;
    return Promise.resolve();
  }
  return Linking.openURL(url);
}

export function shareToWhatsApp(p: SharePayload) {
  return open(`https://wa.me/?text=${encodeURIComponent(`${p.text}\n${p.url}`)}`);
}

export function shareToViber(p: SharePayload) {
  return open(`viber://forward?text=${encodeURIComponent(`${p.text}\n${p.url}`)}`);
}

// Facebook's own share box: the person picks their timeline, a group or a page.
export function shareToFacebook(p: SharePayload) {
  return open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(p.url)}`);
}

// Instagram has no "share a link" address. On phones the system share menu
// lists Instagram (story, message), so that's what opens; the link is also
// copied for pasting. On a computer: copy, then open Instagram's messages.
// (Opening instagram.com in a tab on a phone looked like "nothing happened".)
export async function shareToInstagram(p: SharePayload) {
  const copied = copyLink(p).catch(() => {});
  if (canShareNatively()) {
    await shareNatively(p);
  } else {
    await open("https://www.instagram.com/direct/inbox/");
  }
  await copied;
}

export function copyLink(p: SharePayload) {
  return Clipboard.setStringAsync(p.url);
}

// The phone's own share menu (or the browser's, where there is one).
export function canShareNatively() {
  if (Platform.OS !== "web") return true;
  return typeof navigator !== "undefined" && typeof (navigator as any).share === "function";
}

export async function shareNatively(p: SharePayload): Promise<"shared" | "dismissed"> {
  if (Platform.OS === "web") {
    try {
      await (navigator as any).share({ title: p.title, text: p.text, url: p.url });
      return "shared";
    } catch {
      return "dismissed";
    }
  }
  const result = await Share.share(Platform.OS === "ios" ? { message: p.text, url: p.url } : { message: `${p.text}\n${p.url}` });
  return result.action === Share.dismissedAction ? "dismissed" : "shared";
}

// ---- Story picture (WhatsApp Status / Instagram Story) -----------------------

async function downloadStory(imageUrl: string) {
  const local = new File(Paths.cache, `alibe-story-${Date.now()}.png`);
  return File.downloadFileAsync(imageUrl, local, { idempotent: true });
}

// Phone apps: open Instagram's Story editor with the picture in it. The link
// is copied for the link sticker. "unavailable" when Instagram (or the Meta
// app id it needs) isn't there, so the caller can use the share menu instead.
export async function shareInstagramStory(p: SharePayload, imageUrl: string): Promise<"shared" | "unavailable"> {
  if (Platform.OS === "web" || !(await instagramStoriesReady())) return "unavailable";
  copyLink(p).catch(() => {});
  const downloaded = await downloadStory(imageUrl);
  return (await postInstagramStory(downloaded.uri, p.url)) ? "shared" : "unavailable";
}

// Fetched ahead of the tap: iPhone Safari only allows sharing straight from a
// tap, and waiting on a download first makes it refuse.
export async function loadStoryFile(imageUrl: string): Promise<globalThis.File | null> {
  if (Platform.OS !== "web" || typeof File === "undefined") return null;
  try {
    const r = await fetch(imageUrl);
    if (!r.ok) return null;
    return new globalThis.File([await r.blob()], "alibe-story.png", { type: "image/png" });
  } catch {
    return null;
  }
}

// The app: the picture is downloaded into the app's own cache (never the
// person's photos) and handed straight to the share menu, where Instagram
// offers Story and WhatsApp offers Status. The link is copied too, for
// Instagram's link sticker. Phones on the web: the browser's share menu with
// the picture. Computers: download it.
export async function shareStory(p: SharePayload, imageUrl: string, file: globalThis.File | null): Promise<"shared" | "saved" | "dismissed"> {
  if (Platform.OS !== "web") {
    copyLink(p).catch(() => {});
    const downloaded = await downloadStory(imageUrl);
    await Sharing.shareAsync(downloaded.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: p.title });
    return "shared";
  }
  const nav = navigator as any;
  if (file && typeof nav.canShare === "function" && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], text: `${p.text}\n${p.url}` });
      return "shared";
    } catch {
      return "dismissed";
    }
  }
  const a = document.createElement("a");
  a.href = file ? URL.createObjectURL(file) : imageUrl;
  a.download = "alibe-story.png";
  document.body.appendChild(a);
  a.click();
  a.remove();
  return "saved";
}
