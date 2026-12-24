import express from "express";
import os from "node:os";
import path from "node:path";
import { prisma } from "./db.js";
import { webPushPublicKey } from "./push.js";
import { deliveryMethods } from "./messaging.js";
import cors from "cors";
import { categoriesRouter } from "./routes/categories.js";
import { searchRouter, pruneSearchEvents } from "./routes/search.js";
import { atollsRouter } from "./routes/atolls.js";
import { listingsRouter } from "./routes/listings.js";
import { authRouter } from "./routes/auth.js";
import { adminRouter } from "./routes/admin.js";
import { ibayRouter } from "./routes/ibay.js";
import { adsRouter, purchasesRouter } from "./routes/purchases.js";
import { favoritesRouter } from "./routes/favorites.js";
import { followsRouter } from "./routes/follows.js";
import { conversationsRouter } from "./routes/conversations.js";
import { usersRouter } from "./routes/users.js";
import { reviewsRouter, reportsRouter, blocksRouter } from "./routes/trust.js";
import { savedSearchesRouter, notificationsRouter } from "./routes/engagement.js";
import { uploadsRouter, UPLOAD_DIR } from "./routes/uploads.js";
import { ordersRouter } from "./routes/orders.js";
import { rideAlongRouter, sweepRideAlong } from "./routes/rideAlong.js";
import { startReminders } from "./reminders.js";
import { startPayoutSender } from "./payouts.js";
import { authenticate } from "./auth.js";
import { alibePayPublic } from "./alibePay.js";
import { features } from "./features.js";
import { homeLayout, DEFAULT_HOME_LAYOUT } from "./homeLayout.js";
import { shareRouter } from "./routes/share.js";
import { sellersRouter, storesRouter } from "./routes/sellers.js";
import { bmlWebhook } from "./routes/purchases.js";
import { bmlWebhookSigned } from "./bml.js";
import { promotionsNow } from "./promotions.js";
import { staffRouter } from "./routes/staff.js";
import { ipCeiling, accountLimits } from "./rateLimit.js";
import { slipsRouter, idsRouter, moveSlipsOutOfPublicUploads } from "./routes/slips.js";

const app = express();
// Behind nginx (TRUST_PROXY=1) the visitor's IP comes from X-Forwarded-For.
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.disable("x-powered-by");
// Browsers use the type we send and never guess it (the web nginx in front
// adds the other security headers, see mobile/nginx-headers.conf).
app.use((_req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  next();
});
// CORS_ORIGINS (or WEB_ORIGIN, the app's own web address) limits which websites
// may call the API from a browser. Native apps send no Origin and aren't affected.
const allowedOrigins = (process.env.CORS_ORIGINS || process.env.WEB_ORIGIN)?.split(",").map((o) => o.trim()).filter(Boolean);
// X-Has-More tells paged lists (listings) whether to ask for another page.
app.use(cors({ ...(allowedOrigins?.length ? { origin: allowedOrigins } : {}), exposedHeaders: ["X-Has-More", "X-Total"] }));
app.use(ipCeiling);
app.use(express.json({ limit: "1mb" }));
app.use(authenticate);
app.use(accountLimits);

app.get("/health", (_req, res) => res.json({ ok: true, service: "alibe-backend" }));

// The key browsers need to sign up for web push (null = web push is off).
app.get("/push/web-key", (_req, res) => res.json({ key: webPushPublicKey }));

// Public status for alibe.online/status. Nothing secret: whether each part is
// working, how fast the database answers, and which version is running.
const startedAt = new Date();
app.get("/status", async (_req, res) => {
  const t = Date.now();
  let database: { ok: boolean; latencyMs: number | null } = { ok: false, latencyMs: null };
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = { ok: true, latencyMs: Date.now() - t };
  } catch {
    // reported as down below
  }
  const email = deliveryMethods().email;
  res.setHeader("Cache-Control", "no-store");
  res.status(database.ok ? 200 : 503).json({
    ok: database.ok && email,
    version: process.env.APP_VERSION ?? "dev",
    startedAt,
    uptimeSeconds: Math.round(process.uptime()),
    replica: os.hostname().slice(0, 12),
    api: { ok: true },
    database,
    signInEmail: { ok: email },
  });
});
app.use("/categories", categoriesRouter);
app.use("/search", searchRouter);
app.use("/atolls", atollsRouter);
app.use("/listings", listingsRouter);
app.use("/auth", authRouter);
app.use("/admin", adminRouter);
app.use("/ibay", ibayRouter);
app.use("/purchases", purchasesRouter);
app.use("/ads", adsRouter);
app.use("/favorites", favoritesRouter);
app.use("/follows", followsRouter);
app.use("/conversations", conversationsRouter);
app.use("/users", usersRouter);
app.use("/reviews", reviewsRouter);
app.use("/reports", reportsRouter);
app.use("/blocks", blocksRouter);
app.use("/saved-searches", savedSearchesRouter);
app.use("/notifications", notificationsRouter);
app.use("/orders", rideAlongRouter);
app.use("/orders", ordersRouter);
app.use("/slips", slipsRouter);
app.use("/ids", idsRouter);
app.use("/sellers", sellersRouter);
app.use("/stores", storesRouter);
app.use("/staff", staffRouter);
// BML Connect calls this when a card payment changes (src/bml.ts). Public:
// the transaction is looked up with BML before anything happens.
// What's on: banners (filtered by audience in the app), events, discounts and
// the seasonal look. Public and cached.
app.get("/site/now", async (_req, res, next) => {
  const now = await promotionsNow().catch(next);
  if (!now) return;
  res.set("Cache-Control", "public, max-age=60");
  const alibePay = await alibePayPublic().catch(() => ({ launched: false, promo: false, verifiedSellers: false }));
  const feats = await features().catch(() => ({ dhivehi: false }));
  const layout = await homeLayout().catch(() => DEFAULT_HOME_LAYOUT);
  res.json({ banners: now.banners, events: now.events, discounts: now.discounts.map(({ label, percent, appliesTo, endsOn }) => ({ label, percent, appliesTo, endsOn })), season: now.season, alibePay, features: feats, homeLayout: layout });
});

app.post("/payments/bml/webhook", (req, res) => {
  const signed = bmlWebhookSigned({ nonce: req.get("x-signature-nonce"), timestamp: req.get("x-signature-timestamp"), signature: req.get("x-signature") });
  // Unsigned calls are still only a hint: the transaction is looked up with BML.
  if (!signed) console.warn("[bml] webhook without a valid signature");
  void bmlWebhook(req.body);
  res.status(200).json({ ok: true });
});
app.use("/share", shareRouter);
// The logo in emails (email apps need a plain PNG at a public address).
app.use("/brand", express.static(path.resolve("assets"), { maxAge: "30d" }));
// Uploaded files can never run as a page: no scripts, no loading anything,
// sandboxed (on top of nosniff), whatever someone managed to upload.
const uploadHeaders: express.RequestHandler = (_req, res, next) => {
  res.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
  next();
};
app.use("/uploads", uploadHeaders, uploadsRouter, express.static(UPLOAD_DIR, { maxAge: "30d", immutable: true }));

app.use((_req, res) => res.status(404).json({ error: "We couldn't find what you were looking for." }));

// Last-resort handler: log the real error, give the app a sentence it can show.
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  if (err instanceof SyntaxError) return res.status(400).json({ error: "That request was malformed. Please try again." });
  res.status(500).json({ error: "Something went wrong on our side. Please try again." });
});

const port =process.env.PORT ? Number(process.env.PORT) : 4000;
const server = app.listen(port, "0.0.0.0", () => {
  startReminders();
  // Alibe Pay payouts that are due and safe to send automatically.
  startPayoutSender();
  // Ride Along sharing that outlived its order or its time limit.
  setInterval(() => sweepRideAlong().catch((e) => console.error("Ride Along sweep:", e)), 5 * 60_000).unref();
  // Search words older than a month aren't needed for "Popular right now".
  setInterval(() => pruneSearchEvents().catch(() => {}), 24 * 60 * 60_000).unref();
  moveSlipsOutOfPublicUploads().catch((e) => console.error("Couldn't move payment slips:", e));
  console.log(`Alibe backend listening on http://0.0.0.0:${port}`);
});

// nginx keeps connections to each replica open and reuses them (upstream
// keepalive_timeout 30s). Node must hold them longer, or it can close one just
// as nginx sends a request on it, which nginx sees as a failed replica.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
