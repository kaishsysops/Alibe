import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { useArt, useScreenActive } from "./art";
import type { LottieArtProps } from "./LottieArt";

// The website's player: lottie-web's light build (SVG, no eval), so it runs
// under the site's content security policy. Loaded on first use.
type Player = { play(): void; pause(): void; destroy(): void; goToAndStop(v: number, isFrame?: boolean): void; totalFrames: number; addEventListener(e: string, f: () => void): void };
let lib: Promise<any> | null = null;
const loadLib = () => (lib ??= import("lottie-web/build/player/lottie_light").then((m: any) => m.default ?? m));

export default function LottieArt({ name, palette, style, loop = true, still = 0.6, fit = "contain", onFinish }: LottieArtProps) {
  const data = useArt(name, palette);
  const reduceMotion = useReducedMotion();
  const active = useScreenActive();
  const box = useRef<any>(null);
  const player = useRef<Player | null>(null);
  const finish = useRef(onFinish);
  finish.current = onFinish;
  useEffect(() => {
    if (!data) return;
    let gone = false;
    loadLib().then((lottie) => {
      const el = box.current as unknown as HTMLElement | null;
      if (gone || !el) return;
      const p: Player = lottie.loadAnimation({
        container: el,
        renderer: "svg",
        loop: !reduceMotion && loop,
        autoplay: false,
        animationData: data,
        rendererSettings: { preserveAspectRatio: fit === "cover" ? "xMidYMid slice" : "xMidYMid meet", progressiveLoad: true },
      });
      p.addEventListener("complete", () => finish.current?.());
      player.current = p;
      if (reduceMotion) p.goToAndStop(Math.floor((p.totalFrames - 1) * still), true);
      else if (active) p.play();
    });
    return () => {
      gone = true;
      player.current?.destroy();
      player.current = null;
    };
  }, [data, reduceMotion, loop, fit]);
  useEffect(() => {
    const p = player.current;
    if (!p || reduceMotion) return;
    if (active) p.play();
    else p.pause();
  }, [active]);
  return <View ref={box} style={style} pointerEvents="none" aria-hidden />;
}
