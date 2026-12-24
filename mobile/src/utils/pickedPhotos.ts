import { Platform } from "react-native";

// On the website a picked photo is a "blob:" link that lives only as long as
// the page. Drafts are saved, but a home-screen web app on iPhone reloads
// often (switching away, iOS closing it in the background), and after that a
// saved blob link points at nothing: publishing failed and kept failing. So
// screens upload web photos as soon as they're picked (the saved draft then
// holds the uploaded copy), and photos whose link died are dropped from a
// restored draft with a note to add them again. Phone apps use files, which
// last, so none of this applies there.

const pickedThisSession = new Set<string>();

// Call with the uris the picker just returned.
export function rememberPicked(uris: string[]) {
  for (const uri of uris) if (uri.startsWith("blob:")) pickedThisSession.add(uri);
}

// Photos that haven't reached the server yet.
export const isLocalPhoto = (uri: string) => !(uri.startsWith("/uploads/") || uri.startsWith("http"));

// Should this photo be uploaded right away? (A website photo, not yet uploaded.)
export const uploadNow = (uri: string) => Platform.OS === "web" && isLocalPhoto(uri);

// The photos in a restored draft that can no longer be read.
export function stalePhotos(uris: string[]) {
  if (Platform.OS !== "web") return [];
  return uris.filter((uri) => uri.startsWith("blob:") && !pickedThisSession.has(uri));
}

export const STALE_PHOTOS_MESSAGE = "Some photos were lost when the app reloaded. Please add them again.";
