import { useCallback } from "react";
import { useAuth } from "../api/AuthContext";
import { navigationRef } from "../navigation/navigationRef";

// Guests can look around; anything that needs an account (message, offer,
// save, follow, sell) sends them to sign in first.
export function openSignIn() {
  if (navigationRef.isReady()) (navigationRef as any).navigate("Onboarding");
}

export function useSignInGate() {
  const { user } = useAuth();
  return useCallback(<T extends unknown[]>(action: (...args: T) => unknown) => (...args: T) => (user ? action(...args) : openSignIn()), [user]);
}
