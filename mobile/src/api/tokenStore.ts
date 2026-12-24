import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

// Where the sign-in token lives. On phones: the iOS Keychain / Android
// Keystore (encrypted, this app only, not in backups). On the web there is no
// such store: localStorage, guarded by the site's Content-Security-Policy
// (mobile/nginx-headers.conf).
//
// Older app versions kept the token in AsyncStorage; it moves over on first
// read and the plain copy is deleted.
const KEY = "alibe.token";
const SECURE_KEY = "alibe_token"; // SecureStore keys allow only [A-Za-z0-9._-]
const native = Platform.OS !== "web";

export async function readToken(): Promise<string | null> {
  if (!native) return AsyncStorage.getItem(KEY);
  const secure = await SecureStore.getItemAsync(SECURE_KEY).catch(() => null);
  if (secure) return secure;
  const legacy = await AsyncStorage.getItem(KEY).catch(() => null);
  if (legacy) {
    await SecureStore.setItemAsync(SECURE_KEY, legacy, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }).catch(() => {});
    await AsyncStorage.removeItem(KEY).catch(() => {});
  }
  return legacy;
}

export async function saveToken(token: string) {
  if (!native) return AsyncStorage.setItem(KEY, token);
  await SecureStore.setItemAsync(SECURE_KEY, token, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
}

export async function clearToken() {
  await AsyncStorage.removeItem(KEY).catch(() => {});
  if (native) await SecureStore.deleteItemAsync(SECURE_KEY).catch(() => {});
}
