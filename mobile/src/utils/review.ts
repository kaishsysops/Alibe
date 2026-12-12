// What sellers are told when a post waits for a quick check by the Alibe team.
// The reasons come from the server (backend/src/postRisk.ts, photoHash.ts and
// listings.ts); keep the two in step when a rule changes.

// How long a check usually takes, said the same way everywhere.
export const REVIEW_TIME = "usually within a few hours";

// When posts are checked, in the seller's words (Help, the Sell screen).
export const REVIEW_RULES = [
  "It mentions paying before getting the item, gift cards or crypto",
  "It has a link or a bank account number in it",
  "Your account is under 3 days old and you're selling phones, electronics, vehicles or property, or anything worth MVR 10,000 or more",
  "Your account or one of your listings was reported, or a post of yours was turned down in the last month",
  "Its photos look like another seller's listing",
];

const REASONS: Record<string, string> = {
  "Asks for payment up front": "It mentions paying before getting the item. Buyers should only pay once they have it, so we check these first.",
  "Mentions gift cards or crypto": "It mentions gift cards or crypto, which scammers often ask for, so we check these first.",
  "Contains a link": "It has a link in it. Keep everything on Alibe: buyers can message you in the app.",
  "Contains a bank account number": "It has a bank account number in it. Share payment details in chat once you've agreed a sale.",
  "The seller has open reports": "Someone reported your account or a listing. Until our team has looked, your new posts get a quick check.",
  "A recent post from this seller was turned down": "One of your posts was turned down this month, so new posts get a quick check for now.",
  "New account, item over MVR 10,000": "Your account is less than 3 days old and this item is worth MVR 10,000 or more.",
  "New account selling in a category scammers target": "Your account is less than 3 days old. Phones, electronics, vehicles and property from new accounts get a quick check.",
  "Its photos match another seller's listing": "Its photos look like another seller's listing. If they're your own photos, there's nothing to do.",
  "Edited after being turned down": "You changed it after it was turned down, so it's checked again.",
};

// The seller-facing reason a post is in review.
export function reviewReason(holdReason?: string | null) {
  return (holdReason && REASONS[holdReason]) || "Our team is giving it a quick check.";
}
