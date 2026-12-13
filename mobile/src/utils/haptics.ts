import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

// Small, platform-native taps of feedback for moments that change something:
// saving an item, following a seller, a sale going through. Web has none.
const native = Platform.OS === "ios" || Platform.OS === "android";

export const haptics = {
  // A toggle flipped (save, follow, a chip picked).
  select() {
    if (native) Haptics.selectionAsync().catch(() => {});
  },
  // Something finished well (posted, paid, order confirmed).
  success() {
    if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
  // Something was refused.
  error() {
    if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  },
};
