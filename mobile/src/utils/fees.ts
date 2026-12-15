// Alibe's fee on an Alibe Pay (card) sale, as the app shows it. The bands come
// from the server (useSite().alibePay, set in Admin > Payments), so every
// screen quotes what admins actually set. Mirrors alibeFee() in
// backend/src/money.ts: keep the two in step.

export type FeeTier = { upTo: number | null; percent: number };

const mvr = (n: number) => `MVR ${n.toLocaleString("en-US")}`;

export function feeFor(amount: number, tiers: FeeTier[], minimum: number) {
  const sorted = [...tiers].sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
  const tier = sorted.find((t) => t.upTo === null || amount <= t.upTo) ?? sorted[sorted.length - 1];
  const fee = Math.min(Math.max(Math.round((amount * (tier?.percent ?? 0)) / 100), minimum), amount);
  return { fee, percent: tier?.percent ?? 0, payout: amount - fee };
}

// "5% up to MVR 1,000, 3% up to MVR 10,000, 2% above that, at least MVR 5"
export function feeBandsText(tiers: FeeTier[], minimum: number) {
  const sorted = [...tiers].sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
  const bands =
    sorted.length === 1
      ? `${sorted[0].percent}%`
      : sorted.map((t, i) => `${t.percent}%${t.upTo !== null ? ` up to ${mvr(t.upTo)}` : i ? " above that" : ""}`).join(", ");
  return minimum ? `${bands}, at least ${mvr(minimum)}` : bands;
}

// The line a seller sees before agreeing a sale at `amount`, when the item
// takes Alibe Pay. Null when the bands aren't known.
export function payoutNote(amount: number, tiers: FeeTier[] | undefined, minimum = 0) {
  if (!tiers?.length || !amount) return null;
  const { fee, payout } = feeFor(amount, tiers, minimum);
  return `If they pay with Alibe Pay, you get ${mvr(payout)} after Alibe's ${mvr(fee)} fee. Cash or bank transfer: you keep it all.`;
}

// A short version for an offer card: "With Alibe Pay you get MVR 950".
export function payoutShort(amount: number, tiers: FeeTier[] | undefined, minimum = 0) {
  if (!tiers?.length || !amount) return null;
  return `With Alibe Pay you get ${mvr(feeFor(amount, tiers, minimum).payout)}`;
}
