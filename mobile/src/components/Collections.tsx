import React from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Text } from "../i18n/Text";
import { COLLECTIONS, Collection } from "../content/photos";
import { makeStyles } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts } from "../theme/theme";
import Tap from "./Tap";
import { Reveal } from "./Motion";
import { CardRow } from "./HomeContent";

// "Shop by moment": photo cards for the things people here look for at
// certain times (dive season, a new flat, school starting). Each opens its
// category. Content between the item rails, so Home isn't only grids.
export default function Collections({ onOpen, horizontalPadding, cardWidth = 150, grid }: { onOpen: (c: Collection) => void; horizontalPadding: number; cardWidth?: number; grid?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { paddingHorizontal: horizontalPadding }]}>Shop by moment</Text>
      <CardRow
        items={COLLECTIONS}
        grid={grid}
        pad={horizontalPadding}
        cardWidth={cardWidth}
        minWidth={140}
        render={(c, i, width) => (
          <Reveal key={c.key} from="right" delay={i * 70}>
          <Tap style={[styles.card, { width, height: Math.round(width * 1.25) }]} onPress={() => onOpen(c)} scaleTo={0.96} accessibilityRole="link" accessibilityLabel={`${c.title}. ${c.text}`}>
            <Image source={c.photo} style={styles.photo} contentFit="cover" transition={150} accessible={false} />
            <View style={styles.fade} pointerEvents="none">
              <Svg width="100%" height="100%" preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id={`col-${c.key}`} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#000" stopOpacity={0} />
                    <Stop offset="0.3" stopColor="#000" stopOpacity={0.35} />
                    <Stop offset="0.6" stopColor="#000" stopOpacity={0.72} />
                    <Stop offset="1" stopColor="#000" stopOpacity={0.9} />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="100%" height="100%" fill={`url(#col-${c.key})`} />
              </Svg>
            </View>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {c.title}
            </Text>
            <Text style={styles.cardText} numberOfLines={2}>
              {c.text}
            </Text>
          </Tap>
          </Reveal>
        )}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { marginTop: spacing.md, marginBottom: spacing.md },
  title: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text, marginBottom: spacing.sm + 2 },
  card: { borderRadius: radius.md, overflow: "hidden", justifyContent: "flex-end", padding: spacing.sm + 4, backgroundColor: colors.border },
  photo: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "80%" },
  cardTitle: { color: "#fff", textShadowColor: "rgba(0,0,0,0.55)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6, fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, lineHeight: fontSize.lg * 1.15, letterSpacing: -0.3 },
  cardText: { color: "rgba(255,255,255,0.94)", textShadowColor: "rgba(0,0,0,0.55)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6, fontSize: fontSize.sm, lineHeight: fontSize.sm * 1.3, marginTop: 3, fontWeight: fontWeight.semibold },
}));
