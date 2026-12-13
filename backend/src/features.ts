import { z } from "zod";
import { prisma } from "./db.js";
import { cached, invalidate } from "./cache.js";

// Admin feature switches (Admin > Features). Each is off until an admin turns
// it on, so a new feature never reaches people by accident. Public: the app
// reads them from /site/now.
export const FEATURES_KEY = "features";
const CACHE = "features";

export const featuresSchema = z.object({
  // People can switch the app to Dhivehi (Thaana, right to left) for themselves.
  dhivehi: z.boolean().default(false),
});
export type Features = z.infer<typeof featuresSchema>;

export async function features(): Promise<Features> {
  return cached(CACHE, 60_000, async () => {
    const row = await prisma.appSetting.findUnique({ where: { key: FEATURES_KEY } });
    try {
      return featuresSchema.parse(row ? JSON.parse(row.value) : {});
    } catch {
      return featuresSchema.parse({});
    }
  });
}

export async function saveFeatures(input: Features) {
  const value = JSON.stringify(featuresSchema.parse(input));
  await prisma.appSetting.upsert({ where: { key: FEATURES_KEY }, update: { value }, create: { key: FEATURES_KEY, value } });
  invalidate(CACHE);
  return features();
}
