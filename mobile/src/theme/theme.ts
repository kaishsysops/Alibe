// Accent colours the user can pick on the welcome screen (and later in Edit
// Profile). Everything brand-coloured in the app derives from the chosen one.
export const ACCENTS = [
  { name: "Sunset", hex: "#FF6A00" },
  { name: "Ocean", hex: "#1E7BE0" },
  { name: "Lagoon", hex: "#00A3A3" },
  { name: "Reef", hex: "#16A34A" },
  { name: "Hibiscus", hex: "#E0336E" },
  { name: "Twilight", hex: "#7347E6" },
] as const;

export const DEFAULT_ACCENT = ACCENTS[0].hex;

function hexToRgb(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Linear mix of `hex` toward `target` by `amount` (0 = hex, 1 = target).
export function mix(hex: string, target: string, amount: number) {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  const out = a.map((v, i) => Math.round(v + (b[i] - v) * amount));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// The closest shade of `hex` that reaches `target` contrast on `bg`: darkened
// on light pages, lightened on dark ones. Used for accent-coloured text, so
// every app colour (Sunset orange included) stays readable at small sizes.
export function readableOn(hex: string, bg: string, target = 4.5) {
  const toward = luminance(bg) > 0.5 ? "#000000" : "#FFFFFF";
  let out = hex;
  for (let amount = 0.04; contrast(out, bg) < target && amount <= 1; amount += 0.04) out = mix(hex, toward, amount);
  return out;
}

// The same, but readable on every one of `bgs` (the page, cards and tinted
// chips all carry accent text, and dark cards are lighter than the page).
export function readableOnAll(hex: string, bgs: string[], target = 4.5) {
  const toward = luminance(bgs[0]) > 0.5 ? "#000000" : "#FFFFFF";
  const worst = (c: string) => Math.min(...bgs.map((b) => contrast(c, b)));
  let out = hex;
  for (let amount = 0.04; worst(out) < target && amount <= 1; amount += 0.04) out = mix(hex, toward, amount);
  return out;
}

export type Scheme = "light" | "dark";

export function buildColors(accent: string, scheme: Scheme = "light") {
  const dark = scheme === "dark";
  const background = dark ? "#121214" : "#F7F7F5";
  const card = dark ? "#1C1C1F" : "#FFFFFF";
  const primaryTint = dark ? mix(accent, card, 0.87) : mix(accent, "#FFFFFF", 0.92);
  return {
    scheme,
    primary: accent,
    // The accent as text or a small icon: links, "See all", "Edit", tinted
    // labels. Raw Sunset orange is only 2.9:1 on the page; this reaches 4.5:1.
    primaryText: readableOnAll(accent, [background, card, primaryTint]),
    // The accent as a fill under white text or icons (buttons, chips, the send
    // button, my chat bubbles): darkened just enough for white to reach 4.5:1.
    // Raw `primary` stays for the brand moments: wordmark, tab bar, big type.
    primaryFill: readableOn(accent, "#FFFFFF"),
    primaryDark: mix(accent, "#000000", 0.18),
    primaryLight: dark ? mix(accent, background, 0.55) : mix(accent, "#FFFFFF", 0.7),
    // Soft accent wash for selected rows/chips; mixed into the surface colour
    // so it reads correctly in both themes.
    primaryTint,
    // Behind an item with no photo. Softer than the tint in dark mode, where a
    // big accent-washed block read as a brown slab.
    photoWell: dark ? mix(accent, card, 0.965) : mix(accent, "#FFFFFF", 0.93),
    accent: "#FF3D55",
    gold: "#F2A93B",
    // Ink drawn on a gold fill (Premium buttons and badges): white on gold
    // fails contrast, a deep brown passes.
    onGold: "#3A2500",
    // Gold used as text or a small icon on the page: darker in light mode
    // so it stays readable on white.
    goldText: dark ? "#F2A93B" : "#9A6200",
    background,
    card,
    // Raised surfaces that float over photos (back/heart buttons).
    floating: dark ? "rgba(28,28,31,0.92)" : "rgba(255,255,255,0.94)",
    text: dark ? "#F2F2EF" : "#1A1A1A",
    textMuted: dark ? "#A3A3A0" : "#5E5E5B",
    // Text drawn on a `text`-coloured background (selected dark chips).
    inverseText: dark ? "#121214" : "#FFFFFF",
    // Light mode needs a firmer line: #E7E5E0 vanished on the off-white page.
    border: dark ? "#2E2E33" : "#DAD7CF",
    skeleton: dark ? "#26262A" : "#ECEBE7",
    danger: dark ? "#EF5A5F" : "#D63A3F",
    // Deeper green in light mode so small green text stays readable on white.
    success: dark ? "#22A45D" : "#157F44",
    verified: "#1D9BF0",
    // Verified blue as text (the badge itself is an icon and can stay bright).
    verifiedText: dark ? "#1D9BF0" : "#0B78C2",
    price: mix(accent, "#000000", 0.08),
  };
}

export type Colors = ReturnType<typeof buildColors>;

export const conditionColors: Record<string, string> = {
  NEW: "#22A45D",
  LIKE_NEW: "#1E7BE0",
  GOOD: "#E39A1F",
  FAIR: "#E5484D",
};

// A condition colour as text on the page ("Good" on the item page).
export function conditionInk(condition: string, colors: { background: string }) {
  return readableOn(conditionColors[condition] ?? "#5E5E5B", colors.background);
}

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };

// A single consistent type scale — every text style in the app should pull
// from here rather than using ad-hoc numbers, per standard UI type-scale
// practice (e.g. 12/14/16/18/24/32).
export const fontSize = {
  micro: 11, // ultra-compact badges/ribbons only (e.g. "-23%", "NEW"), never body copy. 11px is the legibility floor.
  caption: 12, // meta text: ratings, sold count, location, timestamps, hints, helper text
  sm: 13, // secondary labels, chip text, form field labels
  base: 14, // default body text, card titles, list rows
  md: 15, // emphasized body / primary input text
  lg: 17, // card prices, subheadings, section item titles
  xl: 20, // in-screen section titles ("Description", "My Listings")
  xxl: 24, // screen/page headers ("Sell an item", "Browse listings")
  display: 28, // hero headline (onboarding, home hero banner)
} as const;

// Alibe's own face for headings and prices: Bricolage Grotesque. Body text
// stays the system font. On the web the stack falls back to Noto Sans Thaana,
// so Dhivehi headings still get a proper Thaana face.
const webStack = (f: string) => `${f}, "Noto Sans Thaana", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const onWeb = typeof document !== "undefined";
export const fonts = {
  display: onWeb ? webStack("BricolageGrotesque_800ExtraBold") : "BricolageGrotesque_800ExtraBold",
  displayBold: onWeb ? webStack("BricolageGrotesque_700Bold") : "BricolageGrotesque_700Bold",
};

export const fontWeight = {
  regular: "400" as const,
  medium: "500" as const,
  semibold: "600" as const,
  bold: "700" as const,
  extrabold: "800" as const,
};

// Multipliers — multiply by the paired fontSize to get an absolute lineHeight.
export const lineHeight = {
  tight: 1.2,
  normal: 1.4,
  relaxed: 1.6,
};

// One size per kind of control, so buttons and fields line up across screens.
export const controlHeight = { primary: 56, secondary: 50, input: 52 };

// Page widths on desktop web: single-column forms, and lists or detail pages.
export const contentWidth = { form: 560, list: 720 };

// Shared soft-elevation shadow for cards/floating elements — used instead of
// hard borders per the card-based, shadow-over-border style direction.
export const cardShadow = {
  shadowColor: "#000",
  shadowOpacity: 0.06,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};

// Extra bottom padding for scroll content on tab screens so it doesn't sit
// behind the floating pill tab bar.
export const tabBarClearance = 100;

// Background colours for avatars without a photo (onboarding and profile).
export const AVATAR_COLORS = ["#FF6A00", "#1E7BE0", "#E0336E", "#16A34A", "#7347E6", "#E39A1F", "#00A3A3", "#8E5A3D"];
