import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { NavigationContext } from "@react-navigation/native";
import React from "react";
import { ArtName, loadArtFile } from "./artSource";

export type { ArtName };

// Recolour an animation to a season's palette: every coloured fill and stroke
// takes the next palette colour (by distinct colour, so a light string stays
// a pattern); greys, whites and blacks keep theirs.
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
function isNeutral([r, g, b]: number[]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max - min < 0.12;
}
function recolor(data: object, palette: string[]) {
  const pal = palette.map(hex);
  const seen = new Map<string, number[]>();
  const swap = (k: number[]) => {
    if (k.length < 3 || isNeutral(k)) return k;
    const key = k.slice(0, 3).map((v) => v.toFixed(2)).join(",");
    if (!seen.has(key)) seen.set(key, pal[seen.size % pal.length]);
    return [...seen.get(key)!, ...(k.length > 3 ? [k[3]] : [])];
  };
  const walk = (o: any) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== "object") return;
    if ((o.ty === "fl" || o.ty === "st") && o.c) {
      if (o.c.a === 1 && Array.isArray(o.c.k)) o.c.k.forEach((f: any) => f.s && (f.s = swap(f.s)));
      else if (Array.isArray(o.c.k) && typeof o.c.k[0] === "number") o.c.k = swap(o.c.k);
    }
    Object.values(o).forEach(walk);
  };
  const copy = JSON.parse(JSON.stringify(data));
  walk(copy);
  return copy;
}

const cache = new Map<string, object>();

// The animation, in the palette when one is given (null until loaded, or if
// it couldn't be loaded: decoration never blocks anything).
export function useArt(name: ArtName | undefined, palette?: string[]) {
  const key = name ? `${name}|${palette?.join(",") ?? ""}` : "";
  const [data, setData] = useState<object | null>(() => (key ? cache.get(key) ?? null : null));
  useEffect(() => {
    if (!name) return setData(null);
    const hit = cache.get(key);
    if (hit) return setData(hit);
    let live = true;
    loadArtFile(name)
      .then((raw) => {
        const out = palette?.length ? recolor(raw, palette) : raw;
        cache.set(key, out);
        if (live) setData(out);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key]);
  return data;
}

// Whether this screen is the one showing and the app is open: animations
// pause behind other screens and in the background, to spare the battery.
// Works outside navigation too (always "active" there).
export function useScreenActive() {
  const navigation = React.useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  useEffect(() => {
    if (!navigation) return;
    setFocused(navigation.isFocused());
    const a = navigation.addListener("focus", () => setFocused(true));
    const b = navigation.addListener("blur", () => setFocused(false));
    return () => {
      a();
      b();
    };
  }, [navigation]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setForeground(s !== "background"));
    return () => sub.remove();
  }, []);
  return focused && foreground;
}
