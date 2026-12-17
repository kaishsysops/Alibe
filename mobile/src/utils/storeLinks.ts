import { Platform } from "react-native";
import type { StorePin, StoreSocial } from "../api/client";

// Directions to a store's pin: Apple Maps on iPhones, Google Maps elsewhere
// (the web link opens the Google Maps app when it's installed).
export function directionsUrl({ lat, lng }: StorePin) {
  if (Platform.OS === "ios") return `https://maps.apple.com/?daddr=${lat},${lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export type SocialKey = keyof StoreSocial;

export function socialUrl(key: SocialKey, value: string) {
  switch (key) {
    case "instagram":
      return `https://instagram.com/${value}`;
    case "tiktok":
      return `https://www.tiktok.com/@${value}`;
    case "facebook":
      return `https://facebook.com/${value}`;
    case "website":
      return value;
  }
}

// What the chip says: "@redwave.mv", "Facebook", "redwave.mv".
export function socialLabel(key: SocialKey, value: string) {
  if (key === "instagram" || key === "tiktok") return `@${value}`;
  if (key === "facebook") return value.startsWith("profile.php") ? "Facebook" : value;
  return value.replace(/^https?:\/\/(www\.)?/, "");
}
