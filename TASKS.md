# Alibe – open tasks

Status as of 2026-11-02. Cut down to what matters before launch; everything else is under "Parked".

## Done since 2026-10-02
Order detail screen, order banner in chat, "Sell to this buyer", order notifications open the order, saved searches, recently viewed, bell on Home, seller reviews, profile rows, dark mode toggle, Report/Block in chat, session auth. Expo SDK 58 upgrade + animated tab bar, merged to main.

Built 2026-11-02: email sign-in, real one-time codes, new onboarding, report queue with auto-hide and bans, verified phone before selling, new-account limits, prohibited items filter, price drop alerts, photo zoom, private iBay catalogue. Scam phrase/link/bank/handover-code warnings and trust levels were already in place.

Built 2026-11-23: admin.alibe.online and portal.alibe.online with roles (admin, seller approver, post approver, moderator, support; admins add staff by email), seller types (individual / store), optional ID verification with private photos deleted after review, post review for unverified sellers (5-item limit), Store and Premium plans (monthly/yearly, free Premium boosts), badges on cards/profiles/details, store pages (/store/:slug), "business posing as individual" report reason, plan renewal reminders. UI pass on Boost, Notifications, Saved items, My listings, Orders, Advertise, onboarding (feature carousel, seller step). Back button on Terms/Privacy.

- [ ] DNS: re-add the `www` A record (deploys skip names without DNS until it's back).
- Staff sites use username + password logins made by admins (no Google or email codes there).

### Push notifications
- [ ] Push no longer works in Expo Go (SDK 53+): needs a development build. Run `npx eas init` (free Expo account) so the app gets a project id; real lock-screen push then works automatically (token registration + server sending are built).
- [ ] Test on a physical device. Until then, phones get in-app banners and local notifications only while the app is running.

### Verification pass not done
- [ ] Tap through on web + iOS simulator: offers (send/accept/counter/withdraw), photo/video messages, unread badges, chat filters, edit/delete listing, delivery options in the sell flow, share links, block/unblock, light and dark mode on every screen.
- [ ] Re-run the taste-skill checklist on the new screens (copy has no em-dashes, labels above inputs, contrast in dark mode).

### Housekeeping
- [x] Production stack (2026-11-12): `docker-compose.prod.yml` + `./deploy.sh`. Compiled backend, Prisma migrations, static web app on nginx, generated DB password, CORS, daily backups, rate limits, photo compression, private payment slips. See README.
- [x] Domain + HTTPS (alibe.online, www, beta): automatic in `./deploy.sh` (adds an nginx site + certbot on this VPS). After the first setup, deploys don't need sudo.
- [x] Production sign-in switch is automatic: with RESEND_API_KEY in `.env` and the MAIL_FROM domain verified in Resend, `./deploy.sh` turns test mode off and codes go by email. Sign-in is email only (2026-11-14): phone sign-in, adding a phone number and the phone-before-selling rule are off until an SMS gateway is connected in `sendSmsCode` and `PHONE_SIGN_IN=true` is set. Accounts made with only a phone number during testing can't sign in until then.
- [ ] Uploaded files live in the `alibe-uploads` Docker volume on one machine. Move to object storage (e.g. Cloudflare R2) before hosting.
- [x] Google sign-in on the web (2026-11-15): add `GOOGLE_CLIENT_ID` to the VPS `.env` (steps in README) and deploy. Phone apps: needs iOS/Android client ids once the store builds exist.
- [x] Decided 2026-12-15: sign-in stays email-only. No SMS gateway (SMS codes aren't secure enough). The phone code paths stay switched off (`PHONE_SIGN_IN` unset).
- [ ] Email sending: set `RESEND_API_KEY` and verify the `MAIL_FROM` domain. Never exercised against the real service yet.
- [x] Per-IP limits (`backend/src/rateLimit.ts`): 10 code requests / 15 min, uploads, new listings, all writes. Set `TRUST_PROXY=1` once behind nginx.
- [ ] Copy `./backups` off the VPS regularly (another machine or object storage).

- [x] Demo/test data (2026-11-14): demo seeding is gone; the first deploy on a server removes the old demo accounts with their listings/orders/reviews (`prisma/remove-demo.ts`, by their known phone numbers) and sign-ups that never got past the code step. Test mode (codes shown in the app) no longer exists in production: deploys require a working Resend key. Status page at /status.

## Categories, search and AI (2026-11-14)
- Category tree: 15 main categories, ~200 subcategories, any depth, fixed order (`backend/src/categoryTree.ts` is the starting set; staff edit it in Profile > Categories afterwards). Bump `TREE_VERSION` to push a new starting set; existing listings and iBay items are re-placed automatically.
- [ ] AI (optional, free tier): add `CF_ACCOUNT_ID` and `CF_AI_TOKEN` (Cloudflare dashboard > My Profile > API Tokens > "Workers AI" template) to the VPS `.env`, then `./deploy.sh`. Without them, auto-categorise and search understanding use keyword rules.
- [ ] Ferry: link "Check ferry times" to https://followme.mv on ferry listings/orders (user shared the site; confirm what they want).

## Phone app release (prepared 2026-11-14)
- Done: `mobile/eas.json` (development / preview / production builds pointing at alibe.online), store-ready `app.json` (deep links `alibe://`, permission texts, no-encryption flag, microphone blocked, iOS icon without transparency), Privacy policy and Terms pages (in app, /privacy and /terms, linked from sign-in and Profile).
- [ ] Expo account + `npx eas-cli init` (also enables real push), Apple Developer and Google Play accounts. Steps in README > Releasing the phone apps.
- [ ] Decide the app id (`com.alibe.app` now; permanent after first upload).
- [ ] Review the Privacy policy and Terms text (drafts in `mobile/src/screens/LegalScreen.tsx`); get legal advice before launch.
- [ ] Store screenshots and description.

## Launch blockers
- [ ] SMS gateway, email provider, hosting and photo storage (see Housekeeping). Nobody outside the network can use the app without them.
- [x] Second, empty accounts (2026-11-14): a code for an unknown phone/email no longer creates an account. The app asks "new, or used Alibe before?" and links the new contact to the existing account.

## Staff accounts
- [ ] Change the `kaish` password before hosting anywhere public: `ADMIN_PASSWORD='...' ./scripts/admin.sh set-admin kaish`

- Staff sign in on admin./portal. with username + password logins (the old staff number in the phone field is gone).

## iBay catalogue
- [ ] Get iBay's agreement or legal advice before hosting the public showcase. Only the robots.txt rules were followed so far. Admin > iBay items has the on/off switch; a new database starts with it off.
- Category mapping lives in `backend/src/ibayCategories.ts`. iBay's Wanted and Announcements sections are never shown. Location and delivery filters can't apply: iBay's cards don't give them.
- Home and Search mix iBay items with Alibe's own (`mix=1` on `/listings`), always badged "On iBay". Taking turns for newest; merged by price for price sorts.
- iBay items show Alibe's price everywhere: seller's price plus 15% (`backend/src/money.ts`, changeable in Payments and prices). The seller's price and the margin only reach staff screens, and the price is labelled as Alibe's.
- Money: boosts, ads and buy-for-you are paid by bank transfer plus slip, approved in Profile > Payments and prices. Nothing is live until staff approve.
- [ ] Enter real bank details and prices in the admin screen. Prices are placeholders; payments stay off until the bank details are in.
- [ ] Before taking real money: business registration, tax and advice on reselling. Add a card/BML gateway later if volume justifies it.
- [x] Payment slips move to private storage on submit; staff open them via signed links that expire in an hour.
- [ ] Item pages are read live from iBay the first time someone opens them (cached 6 hours). Watch this once there's real traffic.
- [x] Phone numbers in iBay titles are stripped, including +960 / 960 prefixes.
- Refresh: `./scripts/admin.sh import-ibay` (progress: `./scripts/admin.sh ibay-log`)

## Next if real users ask for it
- [x] Ferry proof: a cargo receipt photo is required to mark a ferry order as sent; the buyer sees it on the order.
- [x] Buyers see "Never pay in full before you have the item" in each chat until they close it.
- [x] Dispute flow: buyer and seller add evidence (text + photo) on the order; staff settle it in Profile > Disputes (sale stands / refund buyer).
- [x] Duplicate/stolen photos: every listing photo is fingerprinted (dHash); a near match with another seller's photo files a report to staff.

## Parked (decided 2026-11-02: not needed before there are real users)
Alibe Pay and escrow (licensing, holding other people's money), Stories, atoll map, bundles, seller dashboard, offer from card, confetti and other delight effects, morphing icons, parallax, collapsing headers, optional ID check, price anomaly flags, delivery deadlines, simulator tap control.

## Maybe (ideas to weigh later, nothing decided)
- [ ] **Ferry timetables and live boat tracking** (raised 2026-12-17), to improve ferry delivery later.
  - Timetables: there's no official API. RTL publishes its schedule at rtl.mv (schedule details) and the RTL Travel app; Southern Transport Link is at stl.mtcc.mv; the older routes (301–309, Maafushi area) only exist as MTCC PDFs and blog copies. Best path: ask MTCC for an official feed or export. Meanwhile, a staff-managed timetable in the console (routes, stops, days, times, "last checked"), seeded from RTL and the MTCC PDFs. Remember: most ferries don't run on Fridays, and times change in Ramadan and bad weather.
  - Live tracking: FollowMe (followme.mv) GPS-tracks boats that carry its device. It has a paid developer API (v6, credits per request, key from My Account > Billing > API Management): `GET /api/v6/public/{key}/` returns public vessels with name, type, time, lat, lon, speed, course and location; public vessels are also on m.followme.mv/public. Its terms say the public API "must not be used in a paid website, app, or service without prior written approval from FollowMe" and must not be the sole source for safety-critical decisions, so Alibe needs their written OK first (contact 7901617, facebook.com/followme.mv). No ferry timetables there. Would give "your parcel's boat is 20 minutes away", useful for cargo boats and launches that aren't on RTL. (An older task above, "Check ferry times" linking to followme.mv, belongs with this.)
  - In the app: when a seller picks Ferry, suggest the next sailing from their island to the buyer's, and show the buyer an estimated arrival and sailing-day reminders.
