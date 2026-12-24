import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { useTheme } from "../theme/ThemeContext";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { haptics } from "../utils/haptics";

// The Alibe bag, with arms and legs. Four poses, each for a moment that means
// something: "wave" says hello (sign-in, empty chats), "phone" is selling and
// staying in touch (empty listings, alerts), "bag" is an order on its way, and
// "celebrate" is a real milestone (a first post, a finished sale).
// Source artwork: assets/brand/mascot-*.svg (the first four). "search",
// "oops", "sleep" and "delivery" (on a dhoni) were drawn here in the same line,
// and so were "love" (a heart: saved things), "camera" (adding photos),
// "safe" (a shield: Alibe Pay, staying safe) and "paid" (a note: money in).
//
// Motion: a few gentle cycles when it appears, then it rests (no endless
// loops). Tap it and it hops; tap it five times quickly and it celebrates.
// Reduce Motion: it stands still and only the hop's haptic remains.

export type MascotPose = "wave" | "phone" | "bag" | "celebrate" | "search" | "oops" | "sleep" | "delivery" | "love" | "camera" | "safe" | "paid";
type Face = "happy" | "look" | "worry" | "sleep";
const FACE: Record<MascotPose, Face> = { wave: "happy", phone: "happy", bag: "happy", celebrate: "happy", search: "look", oops: "worry", sleep: "sleep", delivery: "happy", love: "happy", camera: "look", safe: "happy", paid: "happy" };
// Where the eyes sit, as a share of the drawing, so a blink squashes them in place.
const EYES = "50% 39.7%";

const VB = "-22 22 276 282";
const RATIO = 282 / 276;
// Shoulders, as a share of the drawing, for rotating the arms around them.
const RIGHT_SHOULDER = "71.7% 42.6%";
const LEFT_SHOULDER = "31.2% 42.6%";
const useNativeDriver = Platform.OS !== "web";

// A four-point sparkle centred on (x, y) with arm length r.
const sparkle = (x: number, y: number, r: number) =>
  `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z`;

function Body({ color }: { color: string }) {
  return (
    <G fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
      <G strokeWidth={10}>
        <Path d="M104 204 V240 H88" />
        <Path d="M136 204 V240 H152" />
      </G>
      <G strokeWidth={12}>
        <Path d="M74 100 L64 162 Q62 192 92 192 H101 Q120 206 139 192 H148 Q178 192 176 162 L166 100" />
        <Path d="M54 100 H186" />
        <Path d="M87 100 Q87 50 120 50 Q153 50 153 100" />
      </G>
      <Path d="M89 82 Q120 92 151 82" strokeWidth={8.5} />
    </G>
  );
}

// The mouth (and brows) for each mood. Eyes are drawn separately so they can blink.
function Mouth({ face, color }: { face: Face; color: string }) {
  return (
    <G fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={8.5}>
      {face === "happy" && <Path d="M103 154 Q120 170 137 154" />}
      {face === "look" && <Path d="M110 156 Q124 166 138 155" />}
      {face === "worry" && (
        <>
          <Path d="M104 160 q8 -8 16 0 q8 8 16 0" strokeWidth={7.5} />
          <Path d="M90 116 l14 -6 M150 116 l-14 -6" strokeWidth={7} />
        </>
      )}
      {face === "sleep" && <Circle cx={120} cy={158} r={5.5} strokeWidth={6.5} />}
    </G>
  );
}

function Eyes({ face, color }: { face: Face; color: string }) {
  if (face === "sleep") return <Path d="M92 133 q9 7 18 0 M130 133 q9 7 18 0" fill="none" stroke={color} strokeWidth={7} strokeLinecap="round" />;
  const [l, r] = face === "look" ? [[109, 131], [147, 131]] : [[101, 134], [139, 134]];
  return <Path d={`M${l[0]} ${l[1]} h0 M${r[0]} ${r[1]} h0`} stroke={color} strokeWidth={11} strokeLinecap="round" />;
}

const Arm = ({ d, hand, color }: { d: string; hand: [number, number]; color: string }) => (
  <>
    <Path d={d} fill="none" stroke={color} strokeWidth={10} strokeLinecap="round" />
    <Circle cx={hand[0]} cy={hand[1]} r={10} fill={color} />
  </>
);

// One full-size layer, stacked over the others with the same viewBox so the
// parts line up; only its transform moves.
function Layer({ size, style, children }: { size: number; style?: any; children: React.ReactNode }) {
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width={size} height={size * RATIO} viewBox={VB}>
        {children}
      </Svg>
    </Animated.View>
  );
}

// `party` dresses it for New Year: a striped party hat, and a sparkler in the
// waving hand. Colours come from the season.
export type MascotParty = { hat: string; stripe: string; spark: string };
export default function Mascot({ pose = "wave", size = 120, color, crown, party }: { pose?: MascotPose; size?: number; color?: string; crown?: string; party?: MascotParty }) {
  const { colors } = useTheme();
  const ink = color ?? colors.primary;
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState<MascotPose>(pose);
  useEffect(() => setShown(pose), [pose]);

  const t = useRef(new Animated.Value(0)).current; // idle cycle, 0..1..0
  const hop = useRef(new Animated.Value(0)).current; // 0 rest, 1 top of a hop
  const taps = useRef<number[]>([]);
  const blink = useRef(new Animated.Value(1)).current;
  const face = FACE[shown];

  // Every few seconds, a blink. Sleeping eyes stay shut; Reduce Motion, still.
  useEffect(() => {
    if (reduceMotion || face === "sleep") return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        if (!alive) return;
        Animated.sequence([
          Animated.timing(blink, { toValue: 0.1, duration: 70, useNativeDriver }),
          Animated.timing(blink, { toValue: 1, duration: 110, useNativeDriver }),
        ]).start(next);
      }, 2200 + Math.random() * 3200);
    };
    next();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [reduceMotion, face, blink]);

  const play = useCallback(
    (cycles: number) => {
      if (reduceMotion) return;
      t.setValue(0);
      const half = shown === "celebrate" ? 360 : shown === "sleep" ? 1400 : shown === "delivery" ? 900 : shown === "oops" ? 260 : 520;
      Animated.loop(
        Animated.sequence([
          Animated.timing(t, { toValue: 1, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver }),
          Animated.timing(t, { toValue: 0, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver }),
        ]),
        { iterations: cycles }
      ).start();
    },
    [reduceMotion, shown, t]
  );

  useEffect(() => {
    play(shown === "celebrate" ? 4 : shown === "sleep" || shown === "delivery" ? 6 : 3);
    return () => t.stopAnimation();
  }, [play, shown, t]);

  const onPress = () => {
    haptics.select();
    const now = Date.now();
    taps.current = [...taps.current.filter((x) => now - x < 2000), now];
    if (taps.current.length >= 5 && shown !== "celebrate") {
      // Found it: a little party, then back to the pose it was asked for.
      taps.current = [];
      haptics.success();
      setShown("celebrate");
      setTimeout(() => setShown(pose), 2600);
    }
    if (reduceMotion) return;
    hop.stopAnimation();
    Animated.sequence([
      Animated.timing(hop, { toValue: 1, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver }),
      Animated.spring(hop, { toValue: 0, speed: 14, bounciness: 10, useNativeDriver }),
    ]).start();
    play(2);
  };

  const height = size * RATIO;
  const lift = shown === "celebrate" ? 0.05 : 0.018;
  const bodyY = Animated.add(
    t.interpolate({ inputRange: [0, 1], outputRange: [0, -size * lift] }),
    hop.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.09] })
  );
  const shadowScale = Animated.add(
    t.interpolate({ inputRange: [0, 1], outputRange: [1, shown === "celebrate" ? 0.82 : 0.94] }),
    hop.interpolate({ inputRange: [0, 1], outputRange: [0, -0.25] })
  );
  const rot = (from: number, to: number) => ({ rotate: t.interpolate({ inputRange: [0, 1], outputRange: [`${from}deg`, `${to}deg`] }) });
  const twinkle = {
    opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
    transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.08] }) }],
  };

  return (
    <Pressable onPress={onPress} accessible={false} style={{ width: size, height }}>
      {shown !== "delivery" && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ scaleX: shadowScale }] }]}>
        <Svg width={size} height={height} viewBox={VB}>
          <Ellipse cx={120} cy={246} rx={56} ry={6} fill={ink} opacity={0.16} />
        </Svg>
      </Animated.View>}
      {shown === "delivery" && (
        // The sea, sliding gently under the boat.
        <Layer size={size} style={{ transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.06] }) }] }}>
          <Path d="M-10 284 q15 -9 30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0" fill="none" stroke={ink} strokeWidth={6} strokeLinecap="round" opacity={0.45} />
        </Layer>
      )}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          shown === "delivery"
            ? { transformOrigin: "50% 85%", transform: [rot(-2.5, 2.5), { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.09] }) }] }
            : { transform: [{ translateY: bodyY }] },
        ]}
      >
        <View style={StyleSheet.absoluteFill}>
          <Svg width={size} height={height} viewBox={VB}>
            <Body color={ink} />
            <Mouth face={face} color={ink} />
            {!!crown && (
              // Premium: a little crown, tipped on the hat. `crown` is its colour.
              <G transform="rotate(-8 120 48)">
                <Path d="M100 58 L102 36 L113 47 L120 31 L127 47 L138 36 L140 58 Z" fill={crown} stroke={crown} strokeWidth={4} strokeLinejoin="round" />
                <Circle cx={120} cy={30} r={4.5} fill={crown} />
              </G>
            )}
            {!!party && !crown && (
              // A party hat sat on top of the handle, tipped to one side, with a
              // pom-pom. Drawn over the handle so it reads at small sizes.
              <G transform="rotate(16 120 58)">
                <Path d="M94 60 L120 26 L146 60 Q120 70 94 60 Z" fill={party.hat} stroke={party.hat} strokeWidth={5} strokeLinejoin="round" />
                <Path d="M103 49 Q120 55 137 49 M111 38 Q120 41 129 38" fill="none" stroke={party.stripe} strokeWidth={5.5} strokeLinecap="round" />
                <Circle cx={120} cy={27} r={6.5} fill={party.stripe} />
              </G>
            )}
            {shown === "search" && <Arm d="M64 142 Q36 158 34 186" hand={[34, 192]} color={ink} />}
            {shown === "oops" && <Arm d="M64 142 Q36 158 34 186" hand={[34, 192]} color={ink} />}
            {shown === "sleep" && (
              <>
                <Arm d="M64 142 Q46 164 52 186" hand={[52, 190]} color={ink} />
                <Arm d="M176 142 Q194 164 188 186" hand={[188, 190]} color={ink} />
              </>
            )}
            {shown === "delivery" && (
              <>
                <Arm d="M64 142 Q36 158 34 186" hand={[34, 192]} color={ink} />
                {/* A dhoni: low hull with the bow curling up at the front. */}
                <G fill="none" stroke={ink} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M30 242 H206 Q226 236 232 206" strokeWidth={9} />
                  <Path d="M30 242 Q44 268 74 268 H184 Q206 266 214 240" strokeWidth={9} />
                  <Path d="M96 254 h0 M124 254 h0 M152 254 h0" strokeWidth={9} />
                </G>
              </>
            )}
            {shown === "wave" && <Arm d="M64 142 Q36 158 34 186" hand={[34, 192]} color={ink} />}
            {shown === "phone" && <Arm d="M176 142 Q204 148 190 170" hand={[188, 172]} color={ink} />}
            {shown === "bag" && <Arm d="M64 142 Q36 158 34 186" hand={[34, 192]} color={ink} />}
            {(shown === "love" || shown === "camera" || shown === "safe" || shown === "paid") && <Arm d="M64 142 Q36 158 34 186" hand={[34, 192]} color={ink} />}
          </Svg>
        </View>

        {shown === "wave" && (
          <>
            <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(-10, 12)] }}>
              <Arm d="M176 142 Q214 134 218 92" hand={[218, 86]} color={ink} />
              {!!party && (
                // A sparkler held up in the waving hand.
                <>
                  <Path d="M218 84 L227 54" stroke={ink} strokeWidth={5} strokeLinecap="round" />
                  <Path d="M228 48 l0 -12 M228 48 l11 -6 M228 48 l12 4 M228 48 l-11 -6 M228 48 l-12 4 M228 48 l7 10 M228 48 l-7 10" stroke={party.spark} strokeWidth={4.5} strokeLinecap="round" />
                  <Circle cx={228} cy={48} r={4.5} fill={party.spark} />
                </>
              )}
            </Layer>
            <Layer size={size} style={{ opacity: twinkle.opacity }}>
              {party ? (
                <>
                  <Path d={sparkle(244, 34, 6)} fill={party.spark} />
                  <Path d={sparkle(206, 30, 5)} fill={party.stripe} />
                </>
              ) : (
                <Path d="M234 74 l8 -7 M238 94 l11 0 M232 112 l7 7" stroke={ink} strokeWidth={6} strokeLinecap="round" />
              )}
            </Layer>
          </>
        )}

        {shown === "phone" && (
          <>
            <Layer size={size} style={{ transformOrigin: LEFT_SHOULDER, transform: [rot(4, -5)] }}>
              <Rect x={-12} y={58} width={46} height={82} rx={11} fill="none" stroke={ink} strokeWidth={8} />
              <Path d="M4 70 h14" stroke={ink} strokeWidth={6} strokeLinecap="round" />
              <Rect x={-1} y={84} width={24} height={16} rx={4} fill={ink} opacity={0.35} />
              <Rect x={-1} y={106} width={24} height={12} rx={4} fill={ink} opacity={0.35} />
              <Arm d="M64 142 Q40 160 22 138" hand={[18, 132]} color={ink} />
            </Layer>
            <Layer size={size} style={twinkle}>
              <Path d={sparkle(36, 44, 9)} fill={ink} />
              <Path d={sparkle(54, 28, 6)} fill={ink} />
            </Layer>
          </>
        )}

        {shown === "bag" && (
          <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(-7, 6)] }}>
            <Arm d="M176 142 Q208 160 205 192" hand={[205, 198]} color={ink} />
            <G fill="none" stroke={ink} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M192 212 Q205 186 218 212" />
              <Path d="M186 212 H224 L228 256 Q228 260 223 260 H187 Q182 260 182 256 Z" />
            </G>
            <Path d="M198 232 Q205 240 212 232" fill="none" stroke={ink} strokeWidth={6} strokeLinecap="round" />
          </Layer>
        )}

        <Layer size={size} style={{ transformOrigin: EYES, transform: [{ scaleY: blink }] }}>
          <Eyes face={face} color={ink} />
        </Layer>

        {shown === "love" && (
          <>
            <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(-6, 6)] }}>
              <Arm d="M176 142 Q210 138 214 108" hand={[214, 102]} color={ink} />
              <Path d="M222 96 C204 84 198 70 208 63 C215 58 222 63 222 70 C222 63 229 58 236 63 C246 70 240 84 222 96 Z" fill={ink} stroke={ink} strokeWidth={4} strokeLinejoin="round" />
            </Layer>
            <Layer size={size} style={twinkle}>
              <Path d={sparkle(246, 48, 7)} fill={ink} />
              <Path d={sparkle(196, 46, 5)} fill={ink} />
            </Layer>
          </>
        )}

        {shown === "camera" && (
          <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(-4, 4)] }}>
            <Arm d="M176 142 Q206 150 204 128" hand={[204, 122]} color={ink} />
            <G fill="none" stroke={ink} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round">
              <Rect x={188} y={90} width={56} height={38} rx={7} />
              <Path d="M200 90 l5 -8 h16 l5 8" strokeWidth={7} />
              <Circle cx={216} cy={109} r={10} strokeWidth={7} />
            </G>
            <Path d="M236 100 h0" stroke={ink} strokeWidth={7} strokeLinecap="round" />
          </Layer>
        )}

        {shown === "safe" && (
          <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(-4, 4)] }}>
            <Arm d="M176 142 Q206 152 206 132" hand={[206, 126]} color={ink} />
            <Path d="M222 76 L248 85 V108 Q248 130 222 142 Q196 130 196 108 V85 Z" fill="none" stroke={ink} strokeWidth={8} strokeLinejoin="round" />
            <Path d="M210 108 l8 8 l15 -17" fill="none" stroke={ink} strokeWidth={7.5} strokeLinecap="round" strokeLinejoin="round" />
          </Layer>
        )}

        {shown === "paid" && (
          <>
            <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(-10, 12)] }}>
              <Arm d="M176 142 Q214 134 218 98" hand={[218, 92]} color={ink} />
              <G fill="none" stroke={ink} strokeLinecap="round" strokeLinejoin="round">
                <Rect x={202} y={52} width={48} height={30} rx={5} strokeWidth={7} />
                <Circle cx={226} cy={67} r={6.5} strokeWidth={6} />
              </G>
            </Layer>
            <Layer size={size} style={twinkle}>
              <Circle cx={192} cy={44} r={7} fill="none" stroke={ink} strokeWidth={5.5} />
              <Path d={sparkle(246, 104, 7)} fill={ink} />
            </Layer>
          </>
        )}

        {shown === "search" && (
          <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(-8, 8)] }}>
            <Arm d="M176 142 Q204 132 200 104" hand={[200, 100]} color={ink} />
            <G fill="none" stroke={ink} strokeLinecap="round">
              <Path d="M203 96 L214 80" strokeWidth={10} />
              <Circle cx={226} cy={62} r={21} strokeWidth={8} />
              <Path d="M214 56 q4 -8 12 -9" strokeWidth={5} opacity={0.6} />
            </G>
          </Layer>
        )}

        {shown === "oops" && (
          <>
            <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(-5, 5)] }}>
              <Arm d="M176 142 Q214 116 176 80" hand={[172, 76]} color={ink} />
            </Layer>
            <Layer size={size} style={twinkle}>
              <Path d="M202 52 q0 -16 16 -16 q16 0 16 15 q0 11 -16 16 v8" fill="none" stroke={ink} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
              <Path d="M218 92 h0" stroke={ink} strokeWidth={9} strokeLinecap="round" />
            </Layer>
          </>
        )}

        {shown === "sleep" && (
          <Layer size={size} style={{ opacity: twinkle.opacity, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [4, -6] }) }] }}>
            <G fill="none" stroke={ink} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M184 62 h20 l-20 22 h20" strokeWidth={7} />
              <Path d="M214 30 h14 l-14 15 h14" strokeWidth={5.5} opacity={0.7} />
            </G>
          </Layer>
        )}

        {shown === "delivery" && (
          <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(-3, 3)] }}>
            <Arm d="M176 142 Q204 152 204 172" hand={[204, 176]} color={ink} />
            <G fill="none" stroke={ink} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round">
              <Rect x={192} y={140} width={42} height={36} rx={4} />
              <Path d="M213 140 v36 M192 152 h42" strokeWidth={6} />
            </G>
          </Layer>
        )}

        {shown === "celebrate" && (
          <>
            <Layer size={size} style={{ transformOrigin: RIGHT_SHOULDER, transform: [rot(8, -10)] }}>
              <Arm d="M176 142 Q214 130 216 92" hand={[216, 86]} color={ink} />
            </Layer>
            <Layer size={size} style={{ transformOrigin: LEFT_SHOULDER, transform: [rot(-8, 10)] }}>
              <Arm d="M64 142 Q26 130 24 92" hand={[24, 86]} color={ink} />
            </Layer>
            <Layer size={size} style={twinkle}>
              <Path d={sparkle(236, 60, 12)} fill={ink} />
              <Path d={sparkle(4, 58, 12)} fill={ink} />
              <Path d={sparkle(244, 112, 7)} fill={ink} />
              <Path d={sparkle(-4, 110, 7)} fill={ink} />
              <Path d={sparkle(120, 26, 9)} fill={ink} />
            </Layer>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}
