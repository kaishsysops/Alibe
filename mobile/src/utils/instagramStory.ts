import { Linking, Platform } from "react-native";

// Straight into Instagram's Story editor with the picture as the background
// (phone apps). Instagram only accepts this from apps registered with Meta,
// so it needs EXPO_PUBLIC_FACEBOOK_APP_ID (a Meta app id, free at
// developers.facebook.com). Without it, or without Instagram, or in Expo Go
// (which doesn't carry the share module), it returns false and the caller
// falls back to the share menu.
const APP_ID = process.env.EXPO_PUBLIC_FACEBOOK_APP_ID ?? "";

function shareModule(): typeof import("react-native-share").default | null {
  try {
    return require("react-native-share").default;
  } catch {
    return null;
  }
}

export async function instagramStoriesReady() {
  if (!APP_ID) return false;
  const Share = shareModule();
  if (!Share) return false;
  try {
    if (Platform.OS === "ios") return await Linking.canOpenURL("instagram-stories://share");
    return (await Share.isPackageInstalled("com.instagram.android")).isInstalled;
  } catch {
    return false;
  }
}

export async function postInstagramStory(imageUri: string, link: string) {
  const Share = shareModule();
  if (!Share || !APP_ID) return false;
  const { Social } = require("react-native-share");
  await Share.shareSingle({
    social: Social.InstagramStories,
    appId: APP_ID,
    backgroundImage: imageUri,
    attributionURL: link,
    linkUrl: link,
  });
  return true;
}
