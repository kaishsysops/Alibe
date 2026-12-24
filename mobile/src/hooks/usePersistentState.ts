import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

// useState that survives unmounts, navigation and app restarts. Used for
// in-progress forms so going back never throws away what the user typed.
// `initial` may be a function: it's called again for every fresh start (on
// clear), so values meant to be new each time, like a form's one-off request
// id, really are new. A fixed object would hand the next form the last id,
// and the server would treat the next listing as a repeat of the last one.
export function usePersistentState<T>(key: string, initial: T | (() => T)) {
  const makeRef = useRef<() => T>(typeof initial === "function" ? (initial as () => T) : () => initial);
  const [value, setValue] = useState<T>(() => makeRef.current());
  const [hydrated, setHydrated] = useState(false);
  const initialRef = { get current() { return makeRef.current(); } };

  useEffect(() => {
    let cancelled = false;
    setHydrated(false);
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (cancelled) return;
        setValue(raw ? { ...initialRef.current, ...JSON.parse(raw) } : initialRef.current);
      })
      .catch(() => {})
      .finally(() => !cancelled && setHydrated(true));
    return () => {
      cancelled = true;
    };
  }, [key]);

  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [key, value, hydrated]);

  const clear = useCallback(() => {
    setValue(initialRef.current);
    AsyncStorage.removeItem(key).catch(() => {});
  }, [key]);

  return [value, setValue, { hydrated, clear }] as const;
}
