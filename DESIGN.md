---
name: Alibe
description: Every island. One marketplace. A calm, bright place to buy and sell across the Maldives.
colors:
  sunset: "#FF6A00"
  sunset-ink: "#B84C00"
  ocean: "#1E7BE0"
  lagoon: "#00A3A3"
  reef: "#16A34A"
  hibiscus: "#E0336E"
  twilight: "#7347E6"
  sand-page: "#F7F7F5"
  card-white: "#FFFFFF"
  night-page: "#121214"
  night-card: "#1C1C1F"
  ink: "#1A1A1A"
  ink-muted: "#5E5E5B"
  night-ink: "#F2F2EF"
  night-ink-muted: "#A3A3A0"
  line: "#DAD7CF"
  night-line: "#2E2E33"
  premium-gold: "#F2A93B"
  gold-ink: "#9A6200"
  on-gold: "#3A2500"
  success: "#157F44"
  danger: "#D63A3F"
  verified-blue: "#1D9BF0"
  pay-green: "#0E2D1F"
typography:
  display:
    fontFamily: "System (SF Pro on iOS, Roboto on Android, system-ui on web)"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.2
  headline:
    fontFamily: "System"
    fontSize: "24px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.5px"
  title:
    fontFamily: "System"
    fontSize: "20px"
    fontWeight: 800
    lineHeight: 1.2
  subtitle:
    fontFamily: "System"
    fontSize: "17px"
    fontWeight: 800
    lineHeight: 1.4
  body-strong:
    fontFamily: "System"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "System"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "System"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
  caption:
    fontFamily: "System"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
  micro:
    fontFamily: "System"
    fontSize: "10px"
    fontWeight: 800
    lineHeight: 1.2
  thaana:
    fontFamily: "Noto Sans Thaana"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: "10px"
  md: "16px"
  lg: "24px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.sunset}"
    textColor: "{colors.card-white}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.pill}"
    height: "56px"
  button-tonal:
    backgroundColor: "#FFF0E5"
    textColor: "{colors.sunset-ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.pill}"
    height: "56px"
  button-premium:
    backgroundColor: "{colors.premium-gold}"
    textColor: "{colors.on-gold}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "40px"
  input:
    backgroundColor: "{colors.sand-page}"
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "52px"
    padding: "0 16px"
  chip:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "36px"
    padding: "0 16px"
  chip-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.card-white}"
  card:
    backgroundColor: "{colors.card-white}"
    rounded: "{rounded.lg}"
    padding: "16px"
  tip:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  tab-bar:
    backgroundColor: "{colors.card-white}"
    rounded: "{rounded.pill}"
    height: "64px"
---

# Design System: Alibe

## Overview

**Creative North Star: "The Harbour Market"**

Alibe is the market by the jetty: bright daylight, goods laid out cleanly, and the people selling them easy to see. The page is warm sand, and the cards are white tables. One sunset accent marks what you can act on. Everything else stays quiet so the photos of the things for sale do the talking. Trust is built in the open with plain labels ("Alibe holds the money", "New to Alibe", "Pay only when it's in your hands"), not hidden in fine print.

It's bright without being loud. Colour comes from the islands (sunset, ocean, lagoon, reef, hibiscus) and is spent on category tiles, the user's chosen accent and a few status marks. It is never spent on urgency. The app rejects four things by name: the dense, banner-heavy classifieds page; the flashing countdowns and red badges of bargain apps; the grey formality of a bank app; and the purple-gradient, glassy look of generic startup templates.

On phones the app speaks each platform's language: iOS pushes and swipes back like iOS, Android dims on press and honours system Back, and both use the system typeface. The brand comes through the accent, the shapes and the voice.

**Key Characteristics:**
- Warm off-white page, white cards, one accent colour the user picks
- Soft rounded shapes: pill buttons and chips, 24px cards, 16px inputs
- System fonts, heavy weights (800) for titles and prices, regular for body
- Quiet tips, with at most one promo before the first row of items
- Light and dark are equal; Dhivehi (Thaana) mirrors right to left

## Colors

A bright island palette on calm neutrals: one accent at a time, with colour as a signal, not wallpaper.

### Primary
- **Sunset** (#FF6A00): the default accent and the brand colour (splash, icon, wordmark). Fills primary buttons, the Sell button and selected states. Users can swap it for Ocean (#1E7BE0), Lagoon (#00A3A3), Reef (#16A34A), Hibiscus (#E0336E) or Twilight (#7347E6), and every accent role is derived from the chosen colour.
- **Sunset Ink** (#B84C00 for Sunset; derived per accent as `primaryText`): the accent when it is text or a small icon on the page, such as links, "See all", "Edit" and "Got it". Computed to reach 4.5:1 on the page background.
- **Accent Tint** (accent mixed 92% toward white, 82% toward the card in dark): selected rows and chips, and tonal buttons such as Offer.

### Secondary
- **Premium Gold** (#F2A93B): Premium only (crown, badge, Premium card border and button). **Gold Ink** (#9A6200) is gold used as text on the page. **On Gold** (#3A2500) is text and icons on a gold fill.
- **Pay Green** (#0E2D1F surface, deepening to #0A1A13, with mint #46E0A0 accents): the Alibe Pay sub-brand card. It appears only where Alibe Pay is being explained.
- **Verified Blue** (#1D9BF0): the verified badge icon. Use #0B78C2 when it is text in light mode.

### Neutral
- **Sand Page** (#F7F7F5) / **Night Page** (#121214): the screen background.
- **Card White** (#FFFFFF) / **Night Card** (#1C1C1F): cards, sheets, the tab bar and inputs on cards.
- **Ink** (#1A1A1A) / **Night Ink** (#F2F2EF): body and titles. **Ink Muted** (#5E5E5B) / (#A3A3A0): meta text, helper text and timestamps.
- **Line** (#DAD7CF) / **Night Line** (#2E2E33): borders and dividers. The light value is deliberately firm, because softer lines vanished on the sand page.
- **Status:** Success (#157F44 light, #22A45D dark), Danger (#D63A3F light, #E5484D dark).

### Named Rules
**The Ink Rule.** Accent-coloured text uses `primaryText`, never the raw accent. Raw Sunset is 2.9:1 on the page, which is too faint for 13px links. The raw accent is for fills, large type and the logo.

**The One Accent Rule.** At most one accent plus gold (Premium) and green (Pay) on a screen. Category colours live only on category tiles.

## Typography

**Display / Body Fonts:** The platform system face (SF Pro on iOS, Roboto on Android, system-ui on web). Noto Sans Thaana sets Dhivehi.

The voice comes from weight, not from a typeface: extrabold (800) titles and prices over regular (400) body, tight tracking (-0.5px) only on the wordmark and page headers.

### Hierarchy
- **Display** (800, 28px, 1.2): onboarding hero and the Alibe Pay headline only.
- **Headline** (800, 24px, 1.2): page headers ("Search", "Chats") and the wordmark.
- **Title** (800, 20px, 1.2): in-screen sections ("Description", "Where your money is").
- **Subtitle** (800, 17px, 1.4): rail titles, card titles and prices on cards.
- **Body Strong** (600, 15px, 1.4): button labels and input text. Focusing an input never zooms the page on iOS web (the viewport is locked in `mobile/App.tsx`).
- **Body** (400, 14px, 1.4): descriptions, list rows and card titles.
- **Label** (600, 13px): chips, form labels above inputs and secondary buttons.
- **Caption** (400, 12px): location, time, counts and helper text.
- **Micro** (800, 10px): discount ribbons and "NEW" badges only. Never body text.

## Layout

A single column on phones with a 16px gutter. On desktop web, forms are capped at 560px and lists and detail pages at 720px, with a category sidebar on Home. Item grids are two columns on phones and always fill the width evenly.

Spacing follows a 4/8/16/24/32 scale. Groups sit 8px apart, and separate sections sit 16 to 24px apart, with more space above a title than below it (a rail has 16px above its title and 10px below). Scroll content on tab screens ends with 100px of padding so it clears the floating tab bar. Controls share heights: 56px primary buttons, 50px secondary buttons and 52px inputs.

## Elevation & Depth

Mostly flat with tonal layering: white cards on a sand page carry most of the depth. A soft ambient shadow lifts cards and floating controls.

**Shadow Vocabulary**
- **card** (`0 4px 12px rgba(0,0,0,0.06)`, Android elevation 2): cards, the search bar and floating buttons over photos.
- **tab-bar** (`0 10px 30px rgba(20,20,30,0.16)`, Android elevation 10): the floating tab bar only.

**The Daylight Rule.** Shadows are soft and offset downward, as if lit from above. No coloured glows and no hard offset shadows.

## Shapes

Soft and friendly. Buttons, chips, search fields and the tab bar are pills (999px). Cards and promos are 24px. Inputs, tips, photo tiles and category tiles are 16px. Small controls are 10px. Borders are 1px in Line, or 1.5px in the accent for a selected option card. Photos are clipped to their card's radius.

## Components

### Buttons
Big, rounded and unmistakable.
- **Primary:** an accent fill, white Body Strong label, a 56px pill. Pressing it springs to 96% on iOS and web and dims to 85% on Android.
- **Tonal:** an Accent Tint fill with a `primaryText` label (Offer, Edit, Mark as available).
- **Premium:** a gold fill with an On Gold label and a chevron (40px).
- **Disabled:** 50% opacity. **Loading:** a spinner replaces the label at the same size.

### Chips
Pills with a 1px Line border on Card White. When selected they become an Ink fill with an inverse label. Condition chips are tinted with the condition colour, and their text uses the readable shade from `conditionInk`.

### Cards
White with a 24px radius, 16px padding and the card shadow. Never put a card inside a card.

### Inputs
52px with a 16px radius, a 1px Line border and Sand Page fill on cards. The label always sits above the field, never only as a placeholder. Helper text and character counts go below in Caption.

### Navigation
- **Floating tab bar:** a white pill 64px tall that floats above the content, with a sliding tinted bubble behind the active tab and an accent Sell button in the centre. It is a signature element and must not be redesigned.
- **Screen header:** a back chevron and a 17px title. iOS uses the native push with edge-swipe back; Android and web slide in from the right.

### Signature Components
- **Alibe Pay card:** a deep green surface, mint accents, a four-step "You pay → Alibe holds → You get it → Seller paid" timeline and the handover-code boxes.
- **First-time tip:** a small white note with a bulb icon, a two-line explanation, and "Got it" and "Learn more". It is dismissible, and only one shows per screen.
- **Category tile:** a colour gradient square with a white icon and the name. Icons and colours are fixed per category.

## Do's and Don'ts

### Do:
- **Do** use `colors.primaryText` for accent text and small icons, and `colors.primary` for fills, large type and the wordmark.
- **Do** put text on gold in On Gold (#3A2500), and gold text on the page in Gold Ink (#9A6200).
- **Do** keep at most one promo (Alibe Pay, a tip or Premium) above the first row of items on Home.
- **Do** design and check every screen in light, dark and Dhivehi (right to left).
- **Do** use the platform's own patterns: haptics on save, follow, success and error; native switches; system Back on Android; edge-swipe back on iOS.
- **Do** keep labels above inputs and write copy that is plain, short and free of em dashes.

### Don't:
- **Don't** look like a cluttered classifieds site: no stacks of banners, tiny dense text or walls of boxes before the content.
- **Don't** use bargain-app pressure: no countdown timers, flashing deals or red urgency badges.
- **Don't** go cold and grey like a bank app, or use purple gradients and glassy cards like a startup template.
- **Don't** put small text in raw Sunset (#FF6A00) or white text on gold. Both fail contrast.
- **Don't** add small uppercase labels above headings, decorative blobs, or a coloured bar down one side of a card.
- **Don't** change the logo, the mark, the category icons or the floating tab bar.
