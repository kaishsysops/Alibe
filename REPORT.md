# Overnight report

Last updated: 13 Dec, early morning. Everything below is pushed to `main`.

## Do these 3 things first

1. **Make the GitHub repo private.** GitHub → kaishsysops/Alibe → Settings → General → Danger Zone → Change visibility. Right now anyone can read the code.
2. **Run `./deploy.sh`.** Nothing from tonight is live until you do. It also applies database updates 12 to 15, which add instant payouts, payment choice, stock, follows, away mode, fixed price and delivery fees.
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

## Tests run tonight

- Stock: 8 out of 8 checks passed. They covered selling out, a third buyer being refused, a cancel restocking, a race for the last one, and deliveries marking it sold.
- Follow and away mode: tested live, including requests forged from another account.
- Instant payouts (from earlier): 20 out of 20 checks passed.
- Both apps type-check with no errors.
