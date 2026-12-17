// Web stand-in for expo-notifications (see expoNotifications.ts). The app's
// web paths never call these; they exist so shared code still imports.
export const AndroidImportance = { MIN: 1, LOW: 2, DEFAULT: 3, HIGH: 4, MAX: 5 } as const;
const denied = { status: "denied", granted: false, canAskAgain: false, expires: "never" } as const;
export const setNotificationHandler = (_handler: unknown) => {};
export const getPermissionsAsync = async () => denied;
export const requestPermissionsAsync = async () => denied;
export const setNotificationChannelAsync = async (..._args: unknown[]) => null;
export const getExpoPushTokenAsync = async (..._args: unknown[]): Promise<{ data: string }> => {
  throw new Error("Push isn't available on the web.");
};
export const scheduleNotificationAsync = async (..._args: unknown[]) => "";
export const setBadgeCountAsync = async (_count: number) => false;
export const addNotificationResponseReceivedListener = (_listener: (response: any) => void) => ({ remove() {} });
