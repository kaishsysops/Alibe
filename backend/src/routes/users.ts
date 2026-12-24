import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { safeRouter, sendValidationError, PHONE_REGEX, normalizePhone, normalizeEmail } from "../http.js";
import { checkCode, respondToCheck, sendCode } from "../otp.js";
import { deliveryMethods, sendEmailCode, sendSmsCode } from "../messaging.js";
import { publicUser, ratingsFor } from "../serializers.js";
import { deliveredCount, DELIVERIES_TO_VERIFY } from "./orders.js";
import { sellerBadges } from "../sellers.js";
import { trustFor } from "../trust.js";
import { CLOSED_ACCOUNT_ERROR, isBannedContact } from "../moderation.js";
import { deleteAccount } from "../accounts.js";
import { WEB_PUSH_PREFIX } from "../push.js";

export const usersRouter = safeRouter();

// Seller search for the global Search screen: matches name or @username only
// (never phone or email). Banned and system accounts are left out; sellers with
// more for sale come first.
const SELLER_SEARCH_LIMIT = 12;
usersRouter.get("/", async (req, res) => {
  const q = String(req.query.q ?? "").trim().replace(/^@/, "").slice(0, 40);
  if (q.length < 2) return res.json([]);
  const users = await prisma.user.findMany({
    where: {
      isSystem: false,
      bannedAt: null,
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { username: { contains: q, mode: "insensitive" } },
        // Stores are found by their business name too.
        { store: { status: "APPROVED", name: { contains: q, mode: "insensitive" } } },
      ],
    },
    include: { _count: { select: { listings: { where: { status: "ACTIVE" } } } } },
    orderBy: [{ listings: { _count: "desc" } }, { createdAt: "asc" }],
    take: SELLER_SEARCH_LIMIT,
  });
  const [ratings, badges] = await Promise.all([ratingsFor(users.map((u) => u.id)), sellerBadges(users.map((u) => u.id))]);
  // Only what was searched for: a person found by their name or @username
  // shows as that person, a store found by its name as that store. The two
  // are never joined here, so a store can stay apart from its owner (a store
  // result carries nothing about the person behind it).
  const needle = q.toLowerCase();
  const has = (v: string | null | undefined) => !!v && v.toLowerCase().includes(needle);
  const stores = users.flatMap((u) => {
    const b = badges.get(u.id);
    if (!b?.store || !has(b.store.name)) return [];
    return [{
      id: `store:${b.store.slug}`,
      name: b.store.name,
      username: null,
      avatarUrl: null,
      avatarColor: null,
      verified: b.verified,
      createdAt: u.createdAt,
      activeListingsCount: u._count.listings,
      rating: ratings.get(u.id) ?? { average: 0, count: 0 },
      badge: b.badge,
      store: b.store,
    }];
  });
  const people = users
    .filter((u) => has(u.name) || has(u.username))
    .map((u) => {
      const b = badges.get(u.id);
      return {
        ...publicUser(u),
        activeListingsCount: u._count.listings,
        rating: ratings.get(u.id) ?? { average: 0, count: 0 },
        // The store badge would point at their store; as a person they show
        // only what's theirs (Premium, verified).
        badge: b?.badge === "STORE" ? (b.verified ? "VERIFIED" : null) : b?.badge ?? null,
        store: null,
      };
    });
  // Stores first: someone typing a shop's name wants the shop.
  res.json([...stores, ...people].slice(0, SELLER_SEARCH_LIMIT));
});

usersRouter.get("/:id", async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { listings: { where: { status: "ACTIVE" } } } } },
  });
  if (!user || user.isSystem) return res.status(404).json({ error: "We couldn't find that seller." });
  const [ratings, badges] = await Promise.all([ratingsFor([user.id]), sellerBadges([user.id])]);
  const b = badges.get(user.id);
  res.json({
    ...publicUser(user),
    bio: user.bio,
    activeListingsCount: user._count.listings,
    rating: ratings.get(user.id) ?? { average: 0, count: 0 },
    deliveredCount: await deliveredCount(user.id),
    followers: await prisma.follow.count({ where: { followerId: { not: user.id }, sellerId: user.id } }),
    badge: b?.badge ?? null,
    store: b?.store ?? null,
  });
});

// Public trust summary shown on listings, chats and profiles.
usersRouter.get("/:id/trust", async (req, res) => {
  const trust = await trustFor(req.params.id);
  if (!trust) return res.status(404).json({ error: "We couldn't find that seller." });
  res.json(trust);
});

const fullInclude = { island: { include: { atoll: true } } } as const;

// Full profile for the signed-in user (includes private fields).
usersRouter.get("/:id/me", async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, include: fullInclude });
  if (!user) return res.status(404).json({ error: "Your account couldn't be found. Please sign in again." });
  res.json(user);
});

const phoneField = z
  .string()
  .transform(normalizePhone)
  .refine((v) => v === "" || PHONE_REGEX.test(v), { message: "invalid" });

const updateSchema = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  username: z.string().trim().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/).nullable().optional(),
  bio: z.string().trim().max(160).nullable().optional(),
  avatarColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
  // Only photos uploaded to this server, never outside links.
  interests: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(20).optional(),
  avatarUrl: z.string().regex(/^\/uploads\/[0-9a-f-]+\.(jpg|png|webp|heic|gif)$/).nullable().optional(),
  themeColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
  islandId: z.string().nullable().optional(),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER"]).nullable().optional(),
  promoOptIn: z.boolean().optional(),
  showPhone: z.boolean().optional(),
  whatsappEnabled: z.boolean().optional(),
  whatsappNumber: phoneField.nullable().optional(),
  viberEnabled: z.boolean().optional(),
  viberNumber: phoneField.nullable().optional(),
  // Away mode: back on this date (null: here). Up to 90 days ahead.
  awayUntil: z.coerce.date().refine((d) => d.getTime() < Date.now() + 91 * 86_400_000, "away").nullable().optional(),
  awayNote: z.string().trim().max(140).nullable().optional(),
});

usersRouter.patch("/:id", async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    if (field === "whatsappNumber" || field === "viberNumber") {
      return res.status(400).json({ error: `Please enter a valid ${field === "viberNumber" ? "Viber" : "WhatsApp"} number, e.g. +960 7771234.` });
    }
    return sendValidationError(res, parsed.error);
  }
  const data = { ...parsed.data };
  if (data.username?.toLowerCase() === "ibay") return res.status(409).json({ error: "That username is already taken." });
  if (data.whatsappNumber === "") data.whatsappNumber = null;
  if (data.viberNumber === "") data.viberNumber = null;
  try {
    const user = await prisma.user.update({ where: { id: req.params.id }, data, include: fullInclude });
    res.json(user);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return res.status(409).json({ error: "That username is already taken." });
    }
    throw e;
  }
});

// Adding or changing a sign-in method: request a code for the new phone/email,
// then verify it. The code only works for this account and this exact value.
const phoneSchema = z.object({ phone: z.string().transform(normalizePhone) });
const emailSchema = z.object({ email: z.string().transform(normalizeEmail).pipe(z.string().email()) });
const phoneTaken = "That number is already linked to another Alibe account.";
const emailTaken = "That email is already linked to another Alibe account.";

usersRouter.post("/:id/phone/request", async (req, res) => {
  if (!deliveryMethods().phone) return res.status(403).json({ error: "Adding a phone number isn't available yet." });
  const parsed = phoneSchema.safeParse(req.body);
  if (!parsed.success || !PHONE_REGEX.test(parsed.data.phone)) {
    return res.status(400).json({ error: "Please enter a valid phone number, e.g. +960 7771234." });
  }
  const { phone } = parsed.data;
  const owner = await prisma.user.findUnique({ where: { phone } });
  if (owner && owner.id !== req.params.id) return res.status(409).json({ error: phoneTaken });
  if (owner?.id === req.params.id) return res.status(400).json({ error: "That's already your current number." });
  if (await isBannedContact(phone)) return res.status(403).json({ error: CLOSED_ACCOUNT_ERROR });
  await sendCode(res, `change:${req.params.id}:phone:${phone}`, (code) => sendSmsCode(phone, code));
});

const verifyPhoneSchema = z.object({ phone: z.string().transform(normalizePhone), code: z.string() });

usersRouter.post("/:id/phone/verify", async (req, res) => {
  const parsed = verifyPhoneSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please enter the code we sent you." });
  const { phone, code } = parsed.data;
  if (!respondToCheck(res, await checkCode(`change:${req.params.id}:phone:${phone}`, code))) return;
  try {
    res.json(await prisma.user.update({ where: { id: req.params.id }, data: { phone }, include: fullInclude }));
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return res.status(409).json({ error: phoneTaken });
    throw e;
  }
});

usersRouter.post("/:id/email/request", async (req, res) => {
  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please enter a valid email address." });
  const { email } = parsed.data;
  const owner = await prisma.user.findUnique({ where: { email } });
  if (owner && owner.id !== req.params.id) return res.status(409).json({ error: emailTaken });
  if (owner?.id === req.params.id) return res.status(400).json({ error: "That's already your current email." });
  if (await isBannedContact(email)) return res.status(403).json({ error: CLOSED_ACCOUNT_ERROR });
  await sendCode(res, `change:${req.params.id}:email:${email}`, (code) => sendEmailCode(email, code, "change-email"));
});

const verifyEmailSchema = z.object({ email: z.string().transform(normalizeEmail), code: z.string() });

usersRouter.post("/:id/email/verify", async (req, res) => {
  const parsed = verifyEmailSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please enter the code we sent you." });
  const { email, code } = parsed.data;
  if (!respondToCheck(res, await checkCode(`change:${req.params.id}:email:${email}`, code))) return;
  try {
    res.json(await prisma.user.update({ where: { id: req.params.id }, data: { email }, include: fullInclude }));
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return res.status(409).json({ error: emailTaken });
    throw e;
  }
});

// Permanently deletes the account and everything that hangs off it: the
// user's listings (and chats/favourites on those listings), their own
// favourites, and every conversation they took part in.
usersRouter.delete("/:id", async (req, res) => {
  await deleteAccount(req.params.id);
  res.status(204).send();
});

// Verification is earned, not requested: a seller becomes verified after
// DELIVERIES_TO_VERIFY buyer-verified deliveries (see routes/orders.ts).
usersRouter.get("/:id/verification", async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: { verificationStatus: true, verifiedAt: true } });
  if (!user) return res.status(404).json({ error: "Your account couldn't be found. Please sign in again." });
  res.json({ ...user, delivered: await deliveredCount(req.params.id), required: DELIVERIES_TO_VERIFY });
});

// An Expo token, or a browser's web push subscription ("webpush:" + its JSON).
const isWebPushToken = (t: string) => {
  if (!t.startsWith(WEB_PUSH_PREFIX)) return false;
  try {
    const sub = JSON.parse(t.slice(WEB_PUSH_PREFIX.length));
    return typeof sub?.endpoint === "string" && sub.endpoint.startsWith("https://") && typeof sub?.keys?.p256dh === "string" && typeof sub?.keys?.auth === "string";
  } catch {
    return false;
  }
};
const pushTokenSchema = z.object({
  token: z.string().min(10).max(2000).refine((t) => t.length <= 200 || isWebPushToken(t), "That notification token isn't valid."),
});

usersRouter.post("/:id/push-tokens", async (req, res) => {
  const parsed = pushTokenSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: { pushTokens: true } });
  if (!user) return res.status(404).json({ error: "Your account couldn't be found. Please sign in again." });
  // A token belongs to one account at a time (shared device, new sign-in).
  await prisma.$executeRaw`UPDATE "User" SET "pushTokens" = array_remove("pushTokens", ${parsed.data.token}) WHERE id <> ${req.params.id}`;
  if (!user.pushTokens.includes(parsed.data.token)) {
    await prisma.user.update({ where: { id: req.params.id }, data: { pushTokens: { push: parsed.data.token } } });
  }
  res.status(204).send();
});

usersRouter.delete("/:id/push-tokens", async (req, res) => {
  const token = String(req.query.token ?? "");
  await prisma.$executeRaw`UPDATE "User" SET "pushTokens" = array_remove("pushTokens", ${token}) WHERE id = ${req.params.id}`;
  res.status(204).send();
});
