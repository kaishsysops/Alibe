# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

One Expo (React Native) codebase ships to the web (alibe.online), iPhone and Android. The brand is shared, but each OS should follow its own conventions: iOS screens feel like iOS, Android screens feel like Android, and the web build is the third target.

## Users

Two primary audiences, weighted equally:

- **Everyday islanders** buying and selling new and used things, often between islands, usually on a phone. They browse, chat, make offers, arrange delivery by ferry or courier, and pay by Alibe Pay, bank transfer or cash.
- **Stores and small businesses** (including people who sell on Instagram) who want a real shop: a store page, stock, Premium or Store plans, boosts, card sales and a sales summary.

Secondary audiences:

- **Guests** who open a shared WhatsApp or Instagram link and browse before signing up.
- **Staff** using admin.alibe.online and portal.alibe.online: admins, seller and post approvers, moderators and support.

## Product Purpose

Alibe is a marketplace for the whole Maldives: every island in one place. People list items, find them through search and categories, talk in in-app chat, agree a price, and complete an order with delivery and payment tracked in the app. Success means people trust a stranger on another island enough to finish a sale, and sellers come back to sell again.

## Positioning

Compared with iBay and with selling in Facebook or Instagram groups, Alibe stands for two things:

1. **Safer trading.** Sellers can be verified. Chats warn about scam phrases and payment tricks. Orders have disputes that staff settle. Ferry orders need cargo-receipt proof. Alibe Pay holds card payments until delivery, then pays the seller straight away, minus a fee.
2. **Modern and easy.** A fast, clean app with chat, offers, saved searches, follows and notifications, compared with iBay's dated website and messy group posts.

## Operating Context

- Mostly phones, on mobile data, often on small islands. People arrive from links shared on WhatsApp, Viber, Facebook and Instagram.
- Goods move between islands by ferry or courier, and sellers set a delivery fee. Many people still pay by bank transfer (BML) or cash.
- Sellers manage listings, stock, away mode and orders from the same app buyers use.
- Staff moderate reports, approve posts and sellers, settle disputes and send payouts.

## Capabilities and Constraints

- **Built:** listings with photos, video and Status/Story pictures; a category tree; search with atoll and island filters; chat with offers and quick replies; orders with receipts; stock quantities; follows; away mode; fixed price; delivery fees; saved items and searches; price-drop and back-in-stock alerts; reviews; seller badges; store pages; Store and Premium plans with boosts; promotions; a help centre; light and dark mode with a choice of app colour; English and Dhivehi.
- **Alibe Pay** is card payment through the BML Payment Gateway v2. Payment is held until delivery, and the seller is paid instantly minus a fee banded by price. Alibe must never lose money on a payout. Automatic payouts need BML's separate bank-transfer API; until then staff send them from Admin > Payments.
- **iBay catalogue:** iBay items may appear beside Alibe's own, always badged "On iBay", at Alibe's price (the seller's price plus a margin). This is switched off by default, pending iBay's agreement or legal advice.
- **Sign-in:** email codes and Google on the web. Phone sign-in waits for an SMS gateway.
- Guests can browse items, sellers, stores and search. Messaging, offers, saving, following and selling ask them to sign in.
- **Undecided:** the permanent app id (`com.alibe.app` for now); whether to merge the categories "Boats & Marine" and "Vehicles & boats"; final legal text for the Terms and Privacy policy.

## Brand Commitments

- Name: **Alibe**. Domain: alibe.online. Support: help@alibe.online.
- The logo and mark are in `mobile/assets/brand/` (`alibe-mark.svg`, `alibe-icon.svg`, `alibe-icon-flat.svg`), and the app icons are in `mobile/assets/`. The splash and icon background is orange `#FF6A00`.
- Voice: plain, calm and short. Say what happened and what to do next. No em dashes, no hype, no alarming banners. Labels go above inputs. Tips are quiet notes, not big banners.
- Payment card logos and the BML / Alibe Pay naming appear on payment screens.

## Evidence on Hand

- Video ads (Remotion) in `ad/`, in vertical and widescreen versions of 30, 15 and 6 seconds. `ad/public/maldives.jpg` is an aerial photo used under the Unsplash License. The line "Every island. One marketplace." comes from the ad.
- Product facts and test results are in `REPORT.md` and `TASKS.md`.
- **Do not make up** user numbers, testimonials, reviews, sales figures, press, partner logos or payout times beyond what the code does. There are no real users or testimonials yet.

## Product Principles

1. **Trust first.** Every screen in a sale should make it safer and clearer to deal with a stranger: who the seller is, what happens to the money, and what to do if something goes wrong.
2. **Let people look first.** Show what's there before asking for an account, and ask only at the moment of action.
3. **Calm and clear beats clever.** Plain words, quiet tips, and no pressure or alarm. Destructive actions are hard to trigger by accident.
4. **Islands are the default.** Location, delivery between islands and ferry realities are built into the main flows, not added on.
5. **Equal care for both sides.** Casual sellers and stores both get a complete, respectful experience. Buyers are not sold Premium plans.

## Accessibility & Inclusion

- English and Dhivehi. Dhivehi is written in Thaana, right to left, so layouts must mirror correctly.
- Light and dark mode, with enough contrast in both. Recent work fixed contrast in light mode.
- Focusing an input must not zoom the page on iOS web.
- Many users are on small phones and slow mobile data.
