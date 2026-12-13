import { z } from "zod";
import { prisma } from "./db.js";
import { cached, invalidate } from "./cache.js";
import { moneySettings } from "./money.js";

// Alibe Pay: what people see of card payments for item sales (src/orderCard.ts).
// Buyer pays Alibe by card, Alibe holds it until they have the item, then pays
// the seller; cancelled or not as described, the buyer gets it back.
//
// It isn't on for everyone until admins launch it (Admin > Payments > Alibe
// Pay). Before then nobody sees it except Alibe staff, who can try the whole
// flow. Launching starts the marketing: a "New" card on Home for the first
// LAUNCH_PROMO_DAYS, the seller pitch, the /alibe-pay page and Help.
export const ALIBE_PAY_KEY = "alibePay";
const CACHE = "alibePay";
export const LAUNCH_PROMO_DAYS = 30;

export const alibePaySchema = z.object({
  launched: z.boolean().default(false),
  // Every ID-verified seller can offer it, not only Premium sellers and stores.
  verifiedSellers: z.boolean().default(false),
});
export type AlibePaySettings = z.infer<typeof alibePaySchema> & { launchedAt: string | null };

const DEFAULTS: AlibePaySettings = { launched: false, verifiedSellers: false, launchedAt: null };

export const alibePaySettings = () =>
  cached(CACHE, 60_000, async (): Promise<AlibePaySettings> => {
    const row = await prisma.appSetting.findUnique({ where: { key: ALIBE_PAY_KEY } });
    return row ? { ...DEFAULTS, ...JSON.parse(row.value) } : DEFAULTS;
  });

// Saves the switches. The launch date is set the first time it's switched on
// (and kept if it's switched off and on again, so the promo doesn't restart).
export async function saveAlibePay(input: z.infer<typeof alibePaySchema>) {
  const current = await alibePaySettings();
  const next: AlibePaySettings = { ...input, launchedAt: current.launchedAt ?? (input.launched ? new Date().toISOString() : null) };
  const value = JSON.stringify(next);
  await prisma.appSetting.upsert({ where: { key: ALIBE_PAY_KEY }, update: { value }, create: { key: ALIBE_PAY_KEY, value } });
  invalidate(CACHE);
  return next;
}

// What the app needs to know (public): whether to show Alibe Pay at all, and
// whether the launch promo is still running.
// The fee bands are public too: the Alibe Pay page works out a seller's
// payout from them, so it always matches what admins set.
export async function alibePayPublic() {
  const [s, m] = await Promise.all([alibePaySettings(), moneySettings()]);
  const since = s.launchedAt ? Date.now() - new Date(s.launchedAt).getTime() : Infinity;
  return {
    launched: s.launched,
    promo: s.launched && since < LAUNCH_PROMO_DAYS * 86_400_000,
    verifiedSellers: s.verifiedSellers,
    feeTiers: m.cardFeeTiers,
    feeMinimum: m.cardFeeMinimum,
  };
}
