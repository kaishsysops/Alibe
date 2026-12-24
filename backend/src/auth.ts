import crypto from "node:crypto";
import { NextFunction, Request, Response } from "express";
import { prisma } from "./db.js";

// Session auth. Signing in returns a random token; the app sends it as
// `Authorization: Bearer <token>` and the server works out who the caller is
// from that, never from ids in the request.
//
// The routes still receive ids like `userId` / `sellerId` in bodies, queries
// and paths (so handlers didn't need rewriting), but `authenticate` rejects
// any request where such an id isn't the signed-in user. That check lives
// here, in one place, so it's easy to audit.

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
      // Signed in through the staff sign-in (username + password).
      staffSession?: boolean;
    }
  }
}

// A device that hasn't been used for this long has to sign in again.
const SESSION_IDLE_MS = 90 * 24 * 3600_000;
// Staff sign-ins (admin/portal) need signing in again after a quiet week.
const STAFF_IDLE_MS = 7 * 24 * 3600_000;

const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

// Creates a session and returns the raw token. Only its hash is stored, so a
// database leak doesn't hand out working logins.
export async function createSession(userId: string, staff = false) {
  const token = crypto.randomBytes(32).toString("base64url");
  await prisma.session.create({ data: { tokenHash: hash(token), userId, staff } });
  return token;
}

export async function deleteSession(token: string) {
  await prisma.session.deleteMany({ where: { tokenHash: hash(token) } });
}

function bearer(req: Request) {
  const header = req.headers.authorization ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : null;
}

// Readable without signing in: browsing, public profiles, reviews, photos,
// and the sign-in endpoints themselves.
const PUBLIC: Array<[string, RegExp]> = [
  ["GET", /^\/health$/],
  ["GET", /^\/status$/],
  ["GET", /^\/brand\/[\w.-]+$/],
  // Link previews and the sitemap (bots, never signed in).
  ["GET", /^\/share\/((listing|category|store|seller)\/[^/]+|listing\/[^/]+\/story\.png|home|sitemap\.xml)$/],
  ["GET", /^\/categories\/?$/],
  ["GET", /^\/atolls\/?$/],
  ["GET", /^\/listings\/?$/],
  ["GET", /^\/listings\/(?!mine\/)[^/]+$/],
  ["GET", /^\/users\/?$/],
  ["GET", /^\/users\/[^/]+$/],
  ["GET", /^\/users\/[^/]+\/trust$/],
  ["GET", /^\/reviews\/seller\/[^/]+$/],
  ["GET", /^\/uploads\/.+/],
  // Signed, expiring links handed out to staff; the signature is the check.
  ["GET", /^\/slips\/[^/]+$/],
  ["GET", /^\/ids\/[^/]+$/],
  ["GET", /^\/stores\/[^/]+$/],
  // BML Connect's payment notifications (verified by looking them up).
  ["POST", /^\/payments\/bml\/webhook$/],
  ["GET", /^\/site\/now$/],
  // Paid ads show to guests too (and a guest's tap counts as a click).
  ["GET", /^\/ads\/?$/],
  // The search page's suggestions (terms several people searched, no one's own).
  ["GET", /^\/search\/popular$/],
  ["POST", /^\/ads\/[^/]+\/click$/],
  ["POST", /^\/auth\/(otp|email)\/(request|verify)$/],
  ["POST", /^\/auth\/create$/],
  ["POST", /^\/auth\/google$/],
  ["GET", /^\/auth\/methods$/],
  ["POST", /^\/auth\/staff$/],
  // One-time staff sign-in links (the token is the check).
  ["GET", /^\/auth\/staff\/invite\/[^/]+$/],
  ["POST", /^\/auth\/staff\/invite$/],
];

// Body/query fields that name the person *doing* the action. If present they
// must be the signed-in user. (Fields naming someone else, like blockedId or
// reportedUserId, aren't listed.)
const ACTOR_FIELDS = ["userId", "sellerId", "buyerId", "fromId", "senderId", "reporterId", "reviewerId", "blockerId", "viewerId"];

// Path segments that name the caller: /orders/mine/:userId, /users/:id/me...
// Each pattern's first capture group must be the signed-in user.
const SELF_PATHS: Array<[string | null, RegExp]> = [
  [null, /^\/conversations\/mine\/([^/]+)/],
  [null, /^\/orders\/mine\/([^/]+)/],
  [null, /^\/listings\/mine\/([^/]+)/],
  [null, /^\/favorites\/([^/]+)/],
  [null, /^\/follows\/([^/]+)/],
  [null, /^\/notifications\/([^/]+)/],
  [null, /^\/blocks\/([^/]+)/],
  ["GET", /^\/saved-searches\/([^/]+)$/],
  // Everything under /users/:id except the public profile and trust summary.
  [null, /^\/users\/([^/]+)\/(?!trust$).+/],
  ["PATCH", /^\/users\/([^/]+)$/],
  ["DELETE", /^\/users\/([^/]+)$/],
];

// Express matches routes case-insensitively and ignores trailing slashes, so
// /USERS/<id>/ reaches the same handler as /users/<id>. The checks here must
// see paths the same way, or such a spelling would skip them.
export function routePath(raw: string) {
  return raw.replace(/\/{2,}/g, "/").replace(/(.)\/+$/, "$1");
}
const ci = (re: RegExp) => new RegExp(re.source, re.flags.includes("i") ? re.flags : `${re.flags}i`);
const SELF_PATHS_CI = SELF_PATHS.map(([method, re]) => [method, ci(re)] as const);

// The user a "this must be you" path names (/users/:id/..., /orders/mine/:id),
// or null when the path names nobody. `path` is already routePath()-ed.
export function selfPathOwner(method: string, path: string): string | null {
  for (const [m, re] of SELF_PATHS_CI) {
    if (m && m !== method) continue;
    const match = path.match(re);
    if (match) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return "";
      }
    }
  }
  return null;
}

const unauthorized = (res: Response) => res.status(401).json({ error: "Please sign in again.", code: "SIGNED_OUT" });
const forbidden = (res: Response) => res.status(403).json({ error: "You can't do that from this account." });

// Sellers' phone, WhatsApp and Viber numbers (the ones they chose to show)
// go only to signed-in people, so they can't be scraped by bots or anyone
// passing by. For a visitor who isn't signed in, each person in the answer
// (the shape of serializers.ts publicUser, which has avatarColor) gets those
// three as null. Sign-in answers are left alone: they carry the visitor's own
// account. Works on a copy, so cached answers shared with others are untouched.
const CONTACT_KEYS = new Set(["phone", "whatsapp", "viber"]);
function hideContactsFromGuests(req: Request, res: Response) {
  if (req.path.startsWith("/auth/")) return;
  const json = res.json.bind(res);
  res.json = (body?: unknown) => {
    if (body === null || typeof body !== "object") return json(body);
    const people = new WeakSet<object>();
    const text = JSON.stringify(body, function (this: Record<string, unknown>, key, value) {
      if (key === "" || !this || typeof this !== "object") return value;
      if ("avatarColor" in this) people.add(this);
      return CONTACT_KEYS.has(key) && people.has(this) && typeof value === "string" ? null : value;
    });
    if (!res.get("Content-Type")) res.type("application/json");
    return res.send(text);
  };
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const token = bearer(req);
    if (token) {
      const session = await prisma.session.findUnique({ where: { tokenHash: hash(token) }, select: { userId: true, lastUsedAt: true, staff: true } });
      if (session && Date.now() - session.lastUsedAt.getTime() > (session.staff ? STAFF_IDLE_MS : SESSION_IDLE_MS)) {
        await deleteSession(token);
      } else if (session) {
        req.userId = session.userId;
        req.staffSession = session.staff;
        // Touch at most once an hour; it's only for spotting stale sessions.
        if (Date.now() - session.lastUsedAt.getTime() > 3600_000) {
          prisma.session.updateMany({ where: { tokenHash: hash(token) }, data: { lastUsedAt: new Date() } }).catch(() => {});
        }
      }
    }

    const path = routePath(req.path);
    const isPublic = PUBLIC.some(([method, re]) => method === req.method && re.test(path));
    if (!req.userId) {
      // A public read that names a viewer still needs proof of who that is.
      const namesSomeone = ACTOR_FIELDS.some((f) => req.query?.[f] !== undefined || req.body?.[f] !== undefined);
      if (!isPublic || namesSomeone) return unauthorized(res);
      hideContactsFromGuests(req, res);
      return next();
    }

    for (const field of ACTOR_FIELDS) {
      for (const value of [req.body?.[field], req.query?.[field]]) {
        if (value !== undefined && value !== req.userId) return forbidden(res);
      }
    }
    const owner = selfPathOwner(req.method, path);
    if (owner !== null && owner !== req.userId) return forbidden(res);
    next();
  } catch (e) {
    next(e);
  }
}
