# Overnight report

Last updated: 13 Dec, after credits reset. Everything below is pushed to `main`.

## Do these 3 things first

1. **Make the GitHub repo private.** GitHub → kaishsysops/Alibe → Settings → General → Danger Zone → Change visibility. Right now anyone can read the code.
2. **Run `./deploy.sh`.** Nothing from tonight is live until you do. It also applies database updates 12 to 16, which add instant payouts, payment choice, stock, follows, away mode, fixed price, delivery fees and the still-selling nudges.
3. **When BML gives you keys,** put these in the server's `.env`:
   ```
   BML_API_KEY=sk_...        (the secret key from the BML merchant portal)
   BML_APP_ID=...            (if they give you one)
   BML_MODE=sandbox          (test first, then change to production)
   ```
   Redeploy, then pay once with a BML test card. If that works, change it to `BML_MODE=production`.

## New features

| Feature | What it does |
|---|---|
| **Stock** | Sellers set "How many do you have?" Every order takes one, and the item stays on sale until the last one goes. Cancelling an order puts the stock back. Buyers see "Only 2 left" and "12 sold". Sellers choose how many when they sell from a chat. |
| **Follow sellers and stores** | A Follow button on seller and store pages. Home gets a "From sellers you follow" row. Followers get a notification when that seller posts something new, at most once every 6 hours. |
| **Back in stock alerts** | Anyone who saved a sold-out item gets a notification when the seller restocks it. |
| **Away mode** | Sellers on a break pick 3 days, 1 week, 2 weeks or 1 month in Seller account. Buyers see "Away until 20 Dec" on the item, the profile and in chat. |
| **Fixed price** | A seller can mark an item "Fixed price". The Offer button disappears, and the server refuses offers on it too. |
| **Delivery fee** | Sellers can add a ferry or courier fee, or 0 for free delivery. It shows on the item page. |
| **Pay choice on orders** | Buyers pick Alibe Pay, bank transfer (the seller's bank details, with copy buttons) or cash. The seller then confirms the money arrived. |
| **Branded emails** | Every email now has the Alibe logo and one clean layout. |
| **Browse without an account** | Visitors can look at items, sellers, stores and search before signing up, and shared WhatsApp links open the item instead of a sign-in wall. Message, offer, save, follow and sell ask them to sign in. The welcome screen has "Look around first". This is the biggest lesson from successful marketplaces: let people see what's there first. |
| **Order receipts** | Delivered orders show a receipt. Print it or save it as a PDF on the web, or share it on a phone. |
| **Sales summary** | My listings shows this month's sales against last month's, plus a "2 to send" shortcut. |
| **"Still selling it?" nudges** | Listings nobody has touched in a month send their seller one push asking them to mark it sold or lower the price. A store gets one push, not one per item. |
| **Smarter chat quick replies** | Buyers also get "Can you send more photos?" and "Can you deliver to my island?". Fixed-price items drop "What's your best price?". |
| **Sell another like this** | On your own item, one tap starts a new post with the same details. You just add photos. |

## Look and feel fixes

- Tips are now small quiet notes with short text, not big peach banners on every page.
- Settings open with your name and photo, and the app colour is last.
- Buyers no longer get a Premium sales pitch on their profile. Only sellers see it.
- Fixed:
  - order times breaking onto three lines;
  - "No username yet" in the profile header;
  - a username placeholder that looked like a real person;
  - two Back buttons on desktop.
- Five staff-added categories (Beauty, Boats, Fishing, Music, Sports) now have proper icons and colours instead of the same orange bag.
- Admin Reports: "Ban account" is a smaller outlined button instead of a big red one, so a slip doesn't ban someone. It still asks to confirm.
- Your own item page no longer warns you to "take extra care" with yourself.
- Search page: category tiles on phones had the icon sitting on top of the name. The icon is now in the corner.
- Item grids everywhere (Search, Home, saved, stores) left an empty strip down the right edge on phones. They now fill the width evenly.
- Matching categories in search results no longer show a "0" count.

**Worth a look:** there are two similar categories, "Boats & Marine" and "Vehicles & boats". I didn't merge them because that's your call. Admin → Categories.

## BML (Alibe Pay)

- I updated our code to BML's current payment gateway API (v2). It creates the payment, sends the buyer to BML's card page, and BML tells us when it changes.
- We never trust that message from BML on its own. We always ask BML directly whether the payment went through, and for the right amount.
- BML's notifications are also signature-checked.
- Without keys, nothing changes: the test checkout still works for testing, and buyers can still pay by bank transfer or cash.
- **Paying sellers automatically needs a separate BML bank-transfer API.** Their card gateway can't send money out. Until you have it, payouts wait in Admin → Payments for one click.

## Security

- 🔴 The repo is public. See step 1.
- 🟠 The safety headers only go live when you deploy. See step 2.
- ✅ No passwords or keys anywhere in the code or git history.
- ✅ The server can't be reached by skipping Cloudflare.
- ✅ Admin pages are locked to staff.
- ✅ People can only act as themselves: I tested forged follow, offer and order requests, and all were refused.
- ✅ Two buyers can't both buy the last one in stock (tested).
- ✅ Payments can't be faked from the app side.
- ✅ Fixed tonight: public item data was showing internal moderation notes. Only the seller and staff see them now.
- ✅ Blocked people can't follow each other.

## Tests run tonight

- Stock: 8 out of 8 checks passed. They covered selling out, a third buyer being refused, a cancel restocking, a race for the last one, and deliveries marking it sold.
- Follow and away mode: tested live, including requests forged from another account.
- Instant payouts (from earlier): 20 out of 20 checks passed.
- Both apps type-check with no errors.
