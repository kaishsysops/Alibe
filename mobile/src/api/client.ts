// In the Docker/Expo Go setup, Metro injects the host machine's LAN IP via
// EXPO_PUBLIC_API_BASE_URL (see docker-compose.yml -> mobile.environment).
// Falls back to localhost for the web/simulator case.
import { Platform } from "react-native";
import { shrinkImage } from "../utils/shrinkImage";

const BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || "http://localhost:4000";

// Every failed request surfaces as an ApiError whose `message` is already a
// sentence that's safe to show a user — never a status code or JSON blob.
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// While a deploy restarts the backend, the web server answers 503 with
// code MAINTENANCE. MaintenanceOverlay listens and covers the app until
// /health answers again.
type MaintenanceListener = () => void;
const maintenanceListeners = new Set<MaintenanceListener>();
export function onMaintenance(listener: MaintenanceListener) {
  maintenanceListeners.add(listener);
  return () => {
    maintenanceListeners.delete(listener);
  };
}
export async function apiIsUp() {
  try {
    return (await fetch(`${BASE_URL}/health`, { cache: "no-store" })).ok;
  } catch {
    return false;
  }
}

// For the status page: the server's own report plus how long the round trip
// took. Never throws: "can't reach" and "updating" are answers too.
export type SystemStatus = {
  reachable: boolean;
  updating?: boolean;
  roundTripMs?: number;
  ok?: boolean;
  version?: string;
  startedAt?: string;
  uptimeSeconds?: number;
  replica?: string;
  database?: { ok: boolean; latencyMs: number | null };
  signInEmail?: { ok: boolean };
};
export async function fetchSystemStatus(): Promise<SystemStatus> {
  const started = Date.now();
  try {
    const res = await fetch(`${BASE_URL}/status`, { cache: "no-store" });
    const body = await res.json().catch(() => ({}));
    const roundTripMs = Date.now() - started;
    if (body?.code === "MAINTENANCE") return { reachable: true, updating: true, roundTripMs };
    return { reachable: true, roundTripMs, ...body };
  } catch {
    return { reachable: false };
  }
}

const OFFLINE_MESSAGE = "Can't reach Alibe right now. Check your connection and try again.";

function fallbackMessage(status: number) {
  if (status === 404) return "We couldn't find that. It may have been removed.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "Something went wrong. Please try again.";
}

// Session token from sign-in, sent on every request. AuthContext owns it.
let authToken: string | null = null;
let onSignedOut: (() => void) | null = null;
// Last push token this device registered, so sign-out can unregister it.
let devicePushToken: string | null = null;

export function hasAuthToken() {
  return !!authToken;
}

export function setAuthToken(token: string | null) {
  authToken = token;
}
export function setSignedOutHandler(handler: (() => void) | null) {
  onSignedOut = handler;
}

function authHeaders(): Record<string, string> {
  return authToken ? { Authorization: `Bearer ${authToken}` } : {};
}

// Connection state, learned from the requests themselves: a request that
// can't reach the server means offline, any answer means online again.
// ConnectionBanner shows it, so a weak signal on an island isn't mistaken
// for "no chats" or "no matches".
type ConnectionListener = (online: boolean) => void;
const connectionListeners = new Set<ConnectionListener>();
let online = true;
function setOnline(next: boolean) {
  if (next === online) return;
  online = next;
  connectionListeners.forEach((l) => l(next));
}
export function isOnline() {
  return online;
}
export function onConnectionChange(listener: ConnectionListener) {
  connectionListeners.add(listener);
  return () => {
    connectionListeners.delete(listener);
  };
}
// Checked by the banner while offline; an answer flips the app back online.
export async function checkConnection() {
  try {
    await fetch(`${BASE_URL}/health`, { cache: "no-store" });
    setOnline(true);
    return true;
  } catch {
    return false;
  }
}

// True when a request failed because the server couldn't be reached, not
// because it said no. Screens use it to show "can't connect" instead of an
// empty list.
export function isNetworkError(e: unknown) {
  return e instanceof ApiError && e.status === 0;
}

// Reads (GET) that fail to connect are tried again twice, after a short
// pause, because mobile data drops for a second or two all the time. Writes
// are never retried here: sending an order or a payment twice is worse than
// asking the person to tap again.
const RETRY_DELAYS_MS = [700, 1800];
// A request that hangs on a dead connection gives up after this long.
const TIMEOUT_MS = 25000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchOnce(url: string, init: RequestInit): Promise<Response> {
  if (init.signal || typeof AbortController === "undefined") return fetch(url, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Sends a request and turns any failure into an ApiError; returns the raw
// response so callers can read headers (paging) as well as the body.
async function send(path: string, options?: RequestInit): Promise<Response> {
  const init: RequestInit = {
    ...options,
    headers: { "Content-Type": "application/json", ...authHeaders(), ...(options?.headers as Record<string, string>) },
  };
  const isRead = !options?.method || options.method.toUpperCase() === "GET";
  let res!: Response;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetchOnce(`${BASE_URL}${path}`, init);
      break;
    } catch {
      if (!isRead || attempt >= RETRY_DELAYS_MS.length) {
        setOnline(false);
        throw new ApiError(0, OFFLINE_MESSAGE);
      }
      await wait(RETRY_DELAYS_MS[attempt]);
    }
  }
  setOnline(true);
  if (!res.ok) {
    let message = fallbackMessage(res.status);
    try {
      const body = await res.json();
      if (typeof body?.error === "string") message = body.error;
      if (res.status === 503 && body?.code === "MAINTENANCE") maintenanceListeners.forEach((l) => l());
      // The session expired or was revoked: drop back to the sign-in screen.
      if (res.status === 401 && body?.code === "SIGNED_OUT" && authToken) onSignedOut?.();
    } catch {
      // non-JSON error body — keep the generic sentence
    }
    throw new ApiError(res.status, message);
  }
  return res;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await send(path, options);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export type Page<T> = { items: T[]; hasMore: boolean };

const listingFetches = new Map<string, { at: number; p: Promise<Listing> }>();

// Lists the server sends a page at a time (X-Has-More says if there's more).
async function requestPage<T>(path: string): Promise<Page<T>> {
  const res = await send(path);
  return { items: (await res.json()) as T[], hasMore: res.headers.get("X-Has-More") === "1" };
}

const query = (params: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();

// Files the API serves come back as server-relative paths: photos
// (/uploads/…), payment slips (/slips/…) and ID card photos (/ids/…, signed
// links for approvers). Resolve them against the API, which on the web is
// /api on the same site.
const API_FILE_PATHS = ["/uploads/", "/slips/", "/ids/"];
export function mediaUrl(uri: string | null | undefined) {
  if (!uri) return undefined;
  return API_FILE_PATHS.some((p) => uri.startsWith(p)) ? `${BASE_URL}${uri}` : uri;
}

// A small copy of an uploaded photo, for cards, lists and avatars: the server
// makes it on first ask (backend/src/routes/uploads.ts). Widths: 200, 400, 800.
// Anything else (videos, other hosts, private files) gets the normal URL.
export function thumbUrl(uri: string | null | undefined, width: 200 | 400 | 800 = 400) {
  if (!uri) return undefined;
  const m = /^\/uploads\/([\w-]+\.(?:jpe?g|png|webp))$/i.exec(uri);
  return m ? `${BASE_URL}/uploads/w/${width}/${m[1]}` : mediaUrl(uri);
}

// A listing drawn as a 1080x1920 picture for WhatsApp Status / Instagram Stories.
export const storyImageUrl = (listingId: string) => `${BASE_URL}/share/listing/${encodeURIComponent(listingId)}/story.png`;

// Admin feature switches (backend/src/features.ts).
export type Features = { dhivehi: boolean };
export type MonitorState = "up" | "down" | "pending" | "maintenance" | "unknown";
export type MonitoringReport = {
  reachable: boolean;
  siteUrl: string;
  monitors: Array<{ id: number; name: string; state: MonitorState; checkedAt: string | null; message: string; responseMs: number | null; uptime24h: number | null; recent: MonitorState[] }>;
};

export type UploadedMedia = { url: string; type: "IMAGE" | "VIDEO"; size: number };

// Uploads one local photo/video (picker URI) and returns its server path.
export async function uploadMedia(localUri: string, mimeType: string, onProgress?: (fraction: number) => void): Promise<UploadedMedia> {
  // Camera-sized photos are shrunk on the phone first (see shrinkImage).
  ({ uri: localUri, mime: mimeType } = await shrinkImage(localUri, mimeType));
  const ext = mimeType.split("/")[1]?.replace("quicktime", "mov").replace("jpeg", "jpg") ?? "bin";
  const form = new FormData();
  if (Platform.OS === "web") {
    // A website photo is a page-lifetime "blob:" link; once it has gone
    // (the page reloaded) say so plainly instead of the general error.
    let blob: Blob;
    try {
      blob = await (await fetch(localUri)).blob();
    } catch {
      throw new ApiError(0, "A photo couldn't be read. Remove it and add it again.");
    }
    form.append("file", new File([blob], `upload.${ext}`, { type: mimeType }));
  } else {
    form.append("file", { uri: localUri, name: `upload.${ext}`, type: mimeType } as any);
  }
  // XHR rather than fetch so we can report upload progress.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BASE_URL}/uploads`);
    if (authToken) xhr.setRequestHeader("Authorization", `Bearer ${authToken}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      setOnline(true);
      let body: any = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300 && body?.url) resolve(body);
      else reject(new ApiError(xhr.status, typeof body?.error === "string" ? body.error : "That upload didn't work. Please try again."));
    };
    xhr.onerror = () => {
      setOnline(false);
      reject(new ApiError(0, OFFLINE_MESSAGE));
    };
    xhr.send(form);
  });
}

export function errorMessage(e: unknown, fallback = "Something went wrong. Please try again.") {
  return e instanceof ApiError ? e.message : fallback;
}

// Short random id used as an idempotency key, so a retried or double-tapped
// request is recognised by the backend instead of creating a duplicate.
export function newClientId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// A question a category asks (Sell) and filters by (Search). Children inherit them.
export type AttributeDef = { key: string; label: string; type: "select" | "number"; options?: string[]; unit?: string };
export type Category = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  // The tree: any depth. Siblings are shown in sortOrder.
  parentId?: string | null;
  sortOrder?: number;
  keywords?: string[];
  attributes?: AttributeDef[] | null;
  // Everything for sale in this category and all its subcategories.
  listingCount?: number;
  photo?: string | null;
};
export type AdminCategory = Category & { hidden: boolean; ownCount: number };
export type CategorySuggestion = { slug: string; id: string; path: Array<{ slug: string; name: string }>; leaf: boolean; attributes: ListingAttributes };
export type ListingAttributes = Record<string, string | number>;
// {"brand":["Apple"],"year":{"min":2015}}
export type AttrFilters = Record<string, string[] | { min?: number; max?: number }>;
export type SearchUnderstanding = {
  filters: { q?: string; categorySlug?: string; atollId?: string; minPrice?: number; maxPrice?: number; condition?: Listing["condition"] } | null;
  categoryPath: string[] | null;
  atollName: string | null;
  source: "ai" | "rules";
};
export type HomeFeed = { latest: Listing[]; rails: Array<{ category: Category; items: Listing[] }> };
export type Island = { id: string; name: string; atollId: string };
export type Atoll = { id: string; name: string; code: string; islands: Island[] };
export type SellerRating = { average: number; count: number };
export type DeliveryOption = "PICKUP" | "FERRY" | "COURIER";
export type PublicSeller = {
  id: string;
  name: string;
  // Away mode (only while it's on).
  away?: { until: string; note: string | null } | null;
  verified?: boolean;
  rating?: SellerRating;
  username?: string | null;
  avatarColor?: string | null;
  avatarUrl?: string | null;
  createdAt?: string;
  // Each contact channel is null unless the seller has switched it on.
  phone: string | null;
  whatsapp: string | null;
  viber: string | null;
  // Verified / Store / Premium, and the store when its page is open.
  badge?: SellerBadge;
  store?: StoreSummary | null;
};
export type Listing = {
  id: string;
  title: string;
  description: string;
  price: number;
  condition: "NEW" | "LIKE_NEW" | "GOOD" | "FAIR";
  // PENDING: waiting for a Post approver; REJECTED: turned down (rejectReason).
  status: "ACTIVE" | "RESERVED" | "SOLD" | "DRAFT" | "PENDING" | "REJECTED";
  rejectReason?: string | null;
  // Why a risk check held it for review (shown to Post approvers).
  holdReason?: string | null;
  // Posted under the seller's store (null: as themselves).
  storeId?: string | null;
  // My listings only: views and saves (Premium; null otherwise).
  stats?: { views: number; saves: number } | null;
  bumpedAt?: string | null;
  images: string[];
  deliveryOptions: DeliveryOption[];
  deliveryNote: string | null;
  category: Category;
  island: Island & { atoll?: Atoll };
  seller: PublicSeller;
  createdAt: string;
  // Set after a real price drop: shown as "was MVR X".
  previousPrice?: number | null;
  // Stock: left to sell, and delivered so far.
  quantity?: number;
  soldCount?: number;
  // false: fixed price (no offers). deliveryFee: MVR when sent, 0 = free.
  acceptsOffers?: boolean;
  deliveryFee?: number | null;
  hiddenAt?: string | null;
  // Set on items from iBay mixed into a feed. These open the iBay item page.
  ibayItemId?: string;
  // Paid placement, always shown to buyers as "Featured".
  boosted?: boolean;
  // Answers to the category's questions (brand, year, bedrooms...).
  attributes?: ListingAttributes;
  // Item page only: the seller takes card payments (held by Alibe until delivery).
  acceptsCard?: boolean;
  // Feeds: the seller takes Alibe Pay (only once it's launched).
  alibePay?: boolean;
};
export type PaymentMethod = "CASH" | "BANK_TRANSFER";
export type User = {
  id: string;
  // Away mode: back on this date.
  awayUntil?: string | null;
  awayNote?: string | null;
  // Sign-in methods. An account always has at least one of them.
  phone: string | null;
  email?: string | null;
  name: string;
  createdAt?: string;
  username?: string | null;
  avatarColor?: string | null;
  avatarUrl?: string | null;
  // The island they said they live on (onboarding / profile).
  // Staff: portal roles (admins have isAdmin).
  staffRoles?: StaffRole[];
  sellerKind?: "INDIVIDUAL" | "STORE";
  islandId?: string | null;
  // Category slugs they follow; those rows come first on Home.
  interests?: string[];
  themeColor?: string | null;
  showPhone?: boolean;
  whatsappEnabled?: boolean;
  whatsappNumber?: string | null;
  viberEnabled?: boolean;
  viberNumber?: string | null;
  verificationStatus?: "NONE" | "VERIFIED";
  isAdmin?: boolean;
};
export type FullUser = Required<Omit<User, "createdAt">> & {
  createdAt: string;
  bio: string | null;
  islandId: string | null;
  island: (Island & { atoll: Atoll }) | null;
  paymentMethod: PaymentMethod | null;
  promoOptIn: boolean;
};
export type PublicUser = PublicSeller & { bio: string | null; createdAt: string; activeListingsCount: number; rating: SellerRating; deliveredCount: number; followers?: number };
export type Following = { sellers: Array<PublicSeller & { store: { name: string; slug: string; logoUrl: string | null } | null; followedAt: string }>; listings: Listing[] };
export type AdminSeller = {
  id: string;
  name: string;
  username: string | null;
  phone: string | null;
  email: string | null;
  avatarColor: string | null;
  avatarUrl: string | null;
  verified: boolean;
  isAdmin: boolean;
  createdAt: string;
  bannedAt: string | null;
  totalListings: number;
  activeListings: number;
  openReports: number;
  rating: SellerRating;
  premiumUntil: string | null;
  storeUntil: string | null;
  freePremium: boolean;
  freeStore: boolean;
  canPremium: boolean;
  canStore: boolean;
};
export type SellerSearchResult = PublicSeller & { createdAt: string; activeListingsCount: number; rating: SellerRating };
export type TrustLevel = "CAUTION" | "NEW" | "MEMBER" | "ESTABLISHED" | "TRUSTED";
export type TrustSummary = {
  level: TrustLevel;
  delivered: number;
  rating: { average: number; count: number };
  memberDays: number;
  replyMinutes: number | null;
  reporters: number;
  cancelledByThem: number;
};
export type MessageFlag = "PAY_FIRST" | "GIFT_CARD_CRYPTO" | "LINK" | "BANK_DETAILS" | "HANDOVER_CODE";
export type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  createdAt: string;
  clientId?: string | null;
  offerId?: string | null;
  mediaUrl?: string | null;
  mediaType?: "IMAGE" | "VIDEO" | null;
  flag?: MessageFlag | null;
};
export type OfferStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "COUNTERED" | "WITHDRAWN";
export type Offer = { id: string; conversationId: string; listingId: string; fromId: string; amount: number; status: OfferStatus; createdAt: string };
export type OrderStatus = "AWAITING_DISPATCH" | "DISPATCHED" | "DELIVERED" | "DISPUTED" | "CANCELLED";
export type PayWith = "ALIBE_PAY" | "BANK_TRANSFER" | "CASH";
// Ride Along (backend/src/routes/rideAlong.ts): what one side of an order sees.
export type RideAlong = {
  // A delivery still on its way (not pickup or ferry).
  eligible: boolean;
  // Seller only: whether their plan (Premium or Store) includes it.
  canShare?: boolean;
  active: boolean;
  startedAt: string | null;
  // Buyer only: the seller's latest position.
  position: { lat: number; lng: number; accuracy: number | null; heading: number | null; updatedAt: string; stale: boolean } | null;
  // Seller only: when their last position reached Alibe.
  lastSentAt: string | null;
  // Where to bring it (the buyer's optional pin).
  drop: { lat: number; lng: number; note: string } | null;
  distanceM: number | null;
  etaMinutes: number | null;
  sellerName: string;
};

export type Order = {
  // Ride Along: whether the seller is sharing, and whether the buyer added a drop pin.
  rideAlong?: { active: boolean; hasDrop: boolean };
  // Several items from one seller in one order (empty for a single item).
  items?: { listingId: string; title: string; image: string | null; price: number; quantity: number }[];
  // Buy now: the buyer ordered themselves, with pickup or delivery picked;
  // deliveryFee is part of amount.
  viaBuyNow?: boolean;
  requestedDelivery?: DeliveryOption | null;
  deliveryFee?: number;
  // How the buyer pays, and both sides' confirmation (bank transfer and cash).
  payWith?: PayWith | null;
  buyerPaidAt?: string | null;
  sellerReceivedAt?: string | null;
  // Bank transfer: the seller's account (only shown to the buyer).
  sellerBank?: { bankName: string; accountName: string; accountNumber: string } | null;
  // How many of the item (amount is the total).
  quantity?: number;
  id: string;
  listingId: string;
  conversationId: string;
  buyerId: string;
  sellerId: string;
  amount: number;
  status: OrderStatus;
  deliveryMethod: DeliveryOption | null;
  boatName: string | null;
  boatDeparture: string | null;
  cargoReference: string | null;
  courierName: string | null;
  pickupNote: string | null;
  // Only ever sent to the buyer.
  handoverCode: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  verifiedBy: "BUYER" | "HANDOVER_CODE" | null;
  codeAttempts: number;
  problem: string | null;
  createdAt: string;
  role: "BUYER" | "SELLER";
  listing: Listing;
  buyer: PublicSeller;
  seller: PublicSeller;
  paymentMethod: PaymentMethod | null;
  cargoReceiptUrl?: string | null;
  disputeOutcome?: "DELIVERED" | "CANCELLED" | null;
  disputeNote?: string | null;
  // Card payment (Premium sellers and stores; Alibe holds it until delivery).
  card?: OrderCard;
};
export type CardPaymentStatus = "PENDING" | "FAILED" | "HELD" | "PAYOUT_DUE" | "PAYOUT_SENDING" | "PAID_OUT" | "REFUND_DUE" | "REFUNDED";
export type OrderCard = {
  // The buyer can pay this order by card now.
  available: boolean;
  status: CardPaymentStatus | null;
  amount: number;
  test: boolean;
  paidAt: string | null;
  refundReason: string | null;
  // Seller only.
  fee?: number;
  payout?: number;
  payoutDueAt?: string | null;
  // Buyer: an extra (second) payment that's being refunded.
  extraRefund?: boolean;
  hasBankDetails?: boolean;
};
// A seller's card payment settings (Seller account).
export type SellerCardSettings = {
  // Alibe Pay is launched (before that, only staff see these settings).
  launched?: boolean;
  eligible: boolean;
  on: boolean;
  payoutReady: boolean;
  siteReady: boolean;
  accepts: boolean;
  mode: CardMode;
  feePercent: number;
  holdDays: number;
  feeTiers?: Array<{ upTo: number | null; percent: number }>;
  feeMinimum?: number;
  owed?: number;
  // The account number comes back masked (last 4 digits).
  account: { bankName: string; accountName: string; accountNumber: string; changedAt: string } | null;
  held: { count: number; payout: number };
  payoutDue: { count: number; payout: number };
  paidOut: { count: number; payout: number };
};
export type PayoutAccountInput = { bankName: string; accountName: string; accountNumber: string };
// Admin: a card sale to pay out or a payment to refund.
type Daily = Array<{ day: string; n: number }>;
export type AdminDashboard = {
  users: { total: number; today: number; week: number; month: number; prevMonth: number; verified: number; banned: number; active: { day: number; week: number; month: number } };
  sellers: { stores: number; premium: number; storePlans: number };
  listings: { active: number; pending: number; sold: number; reserved: number; rejected: number; week: number };
  orders: { open: number; disputed: number; delivered: number; cancelled: number; deliveredMonth: number; salesMonth: number; salesPrevMonth: number };
  money: { alibePayMonth: number; alibePayFeesMonth: number; alibePayCount: number; plansMonth: number; plansCount: number };
  searchesWeek: number;
  openReports: number;
  topSearches: Array<{ term: string; n: number }>;
  topCategories: Array<{ name: string; n: number }>;
  daily: { signups: Daily; listings: Daily; orders: Daily };
};
export type CardSale = {
  id: string;
  status: CardPaymentStatus;
  amount: number;
  fee: number;
  payout: number;
  reference: string;
  test: boolean;
  paidAt: string | null;
  payoutDueAt: string | null;
  refundReason: string | null;
  settledAt: string | null;
  settleNote: string | null;
  deducted?: number;
  payoutRef?: string | null;
  payoutError?: string | null;
  settledBy?: "auto" | "staff" | null;
  clawedBackAt?: string | null;
  // Why it isn't going automatically (null: it will, or it isn't due).
  autoBlock?: string | null;
  sellerOwes?: number;
  order: { id: string; status: OrderStatus; title: string };
  buyer: { id: string; name: string; phone: string | null; email: string | null } | null;
  seller: { id: string; name: string; phone: string | null; email: string | null } | null;
  payoutAccount: { bankName: string; accountName: string; accountNumber: string; changedAt: string; changedRecently: boolean } | null;
};
export type DispatchDetails = { method: DeliveryOption; boatName?: string; boatDeparture?: string; cargoReference?: string; courierName?: string; pickupNote?: string; cargoReceiptUrl?: string };
export type DisputeEvidence = { id: string; text: string; photoUrl: string | null; createdAt: string; by: { id: string; name: string }; role: "BUYER" | "SELLER" | "STAFF" };
export type DisputeInfo = { status: OrderStatus; problem: string | null; outcome: "DELIVERED" | "CANCELLED" | null; note: string | null; resolvedAt: string | null; evidence: DisputeEvidence[] };
export type StaffRole = "SELLER_APPROVER" | "POST_APPROVER" | "MODERATOR" | "SUPPORT";
export type StaffMember = { id: string; name: string; email: string | null; username: string | null; avatarColor: string | null; avatarUrl: string | null; isAdmin: boolean; staffRoles: StaffRole[]; hasLogin: boolean; locked: boolean; inviteExpiresAt: string | null };
// A one-time sign-in link's token (the link itself is built for the right site).
export type StaffInviteLink = { token: string; expiresAt: string; site: "admin" | "portal" };
// What the signed-in staff member can do, and what's waiting (null = not theirs).
export type StaffMe = {
  admin: boolean;
  roles: StaffRole[];
  counts: { applications: number | null; posts: number | null; reports: number | null; disputes: number | null };
  // What's running on the site, and notices from admins to staff.
  now?: Omit<Promotions, "season"> & { season: Promotions["season"] };
};
// Admin > Promotions (backend/src/promotions.ts). Dates are YYYY-MM-DD, inclusive.
export type PromoKind = "BOOST" | "AD" | "STORE_PLAN" | "PREMIUM_PLAN";
// Turned on by date (Hijri for the religious ones) unless an admin sets one.
export type SeasonTheme = "RAMADAN" | "EID" | "EID_ADHA" | "MAWLID" | "INDEPENDENCE" | "VICTORY" | "REPUBLIC" | "NEW_YEAR";
export type Banner = { id: string; startsOn: string; endsOn: string; message: string; tone: "INFO" | "SUCCESS" | "WARNING" | "CELEBRATE"; audience: "EVERYONE" | "SELLERS" | "BUYERS"; linkLabel?: string; link?: string };
export type SiteEvent = { id: string; startsOn: string; endsOn: string; title: string; subtitle?: string; image?: string; searchText?: string; categorySlug?: string };
export type Discount = { id: string; startsOn: string; endsOn: string; label: string; percent: number; appliesTo: PromoKind[] };
export type Season = { theme: SeasonTheme; greeting?: string; startsOn: string; endsOn: string; auto?: boolean };
export type StaffNotice = { id: string; startsOn: string; endsOn: string; message: string; tone: "INFO" | "WARNING" };
export type Promotions = { banners: Banner[]; events: SiteEvent[]; discounts: Discount[]; season: Season | null; autoSeason?: boolean; staffNotices: StaffNotice[] };
// The seasons coming up on their own dates (Admin > Promotions > Season).
export type SeasonDates = { theme: SeasonTheme; startsOn: string; endsOn: string };
// What the app shows right now.
export type SiteNow = {
  banners: Banner[];
  events: SiteEvent[];
  discounts: Array<Pick<Discount, "label" | "percent" | "appliesTo" | "endsOn">>;
  season: Season | null;
  // Alibe Pay: launched by admins; `promo` while the launch campaign runs.
  alibePay?: { launched: boolean; promo: boolean; verifiedSellers?: boolean; feeTiers?: Array<{ upTo: number | null; percent: number }>; feeMinimum?: number };
  // Admin feature switches (Admin > Features).
  features?: Features;
  // The order of Home's sections (Admin > Home layout).
  homeLayout?: Array<{ key: string; on: boolean }>;
};
export type AlibePaySettings = { launched: boolean; verifiedSellers: boolean; launchedAt: string | null };
export type SellerApplicationItem = {
  id: string;
  kind: "VERIFY" | "STORE";
  status: "PENDING" | "APPROVED" | "REJECTED";
  idNumberLast4: string | null;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  user: { id: string; name: string; email: string | null; phone: string | null; avatarColor: string | null; avatarUrl: string | null; createdAt: string; verificationStatus: "NONE" | "VERIFIED" };
  store: StoreRecord | null;
  photos: { idFront: string | null; idBack: string | null };
};
export type StoreProfile = { logoUrl: string | null; bannerUrl: string | null; about: string | null; address: string | null; phone: string | null; whatsapp: string | null; viber: string | null };
// Seven days from Sunday: "HH:MM-HH:MM", or null for closed.
export type StoreHours = Array<string | null>;
export type StorePin = { lat: number; lng: number };
export type StoreSocial = { instagram: string | null; tiktok: string | null; facebook: string | null; website: string | null };
export type StoreBank = { bankName: string; accountName: string; accountNumber: string };
export type StoreRecord = StoreProfile & {
  // The store's transfer account (number masked); null: the owner's own.
  bankName: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  hours: StoreHours | null;
  pinnedListingIds: string[];
  latitude: number | null;
  longitude: number | null;
} & StoreSocial & { id: string; name: string; slug: string; registrationNumber: string; status: "PENDING" | "APPROVED" | "REJECTED"; rejectReason: string | null; approvedAt: string | null };
export type PendingPost = Listing & { sellerPublishedCount: number; sellerEmail: string | null };
export type SellerBadge = "PREMIUM" | "STORE" | "VERIFIED" | null;
export type StoreSummary = { name: string; slug: string; logoUrl: string | null };
type ApplicationSummary = { id: string; kind: "VERIFY" | "STORE"; status: "PENDING" | "APPROVED" | "REJECTED"; note: string | null; createdAt: string; decidedAt: string | null } | null;
// Someone's own seller standing (Profile > Seller account, plans).
export type SellerMe = {
  kind: "INDIVIDUAL" | "STORE";
  verified: boolean;
  approved: boolean;
  store: StoreRecord | null;
  storeLive: boolean;
  storeEndsAt: string | null;
  premium: boolean;
  premiumEndsAt: string | null;
  // Past its end date but still working for a few days (renew before then).
  graceDays: number;
  storeGraceUntil: string | null;
  premiumGraceUntil: string | null;
  liveCount: number;
  // Posting rules: posts go live at once (a risk check may hold one for
  // review); 30 new posts a month without Premium / Store.
  postedThisMonth: number;
  monthlyLimit: number | null;
  canBoost: boolean;
  freeBoosts: { allowance: number; used: number; left: number };
  verifyApplication: ApplicationSummary;
  storeApplication: ApplicationSummary;
  prices: SellerPlanPrices;
  premiumFreeBoosts: number;
};
export type IdPhotos = { idNumber: string; idFront: string; idBack: string };
export type StorePage = { store: { name: string; slug: string; logoUrl: string | null; bannerUrl: string | null; about: string | null; address: string | null; since: string; contact: { phone: string | null; whatsapp: string | null; viber: string | null }; hours: StoreHours | null; location: StorePin | null; social: StoreSocial }; pinnedIds: string[]; owner: PublicSeller & { rating: SellerRating }; listingCount: number; listings: Listing[] };

export type AdminDispute = {
  id: string;
  amount: number;
  problem: string | null;
  updatedAt: string;
  deliveryMethod: DeliveryOption | null;
  cargoReceiptUrl: string | null;
  listing: { id: string; title: string; images: string[] };
  buyer: { id: string; name: string };
  seller: { id: string; name: string };
  evidenceCount: number;
};
export type VerificationProgress = { verificationStatus: "NONE" | "VERIFIED"; verifiedAt: string | null; delivered: number; required: number };
export type Thread = { messages: Message[]; offers: Offer[]; otherLastReadAt: string | null; blocked: boolean; order: { id: string; status: OrderStatus; amount: number } | null };
export type Review = {
  id: string;
  rating: number;
  text: string | null;
  createdAt: string;
  reviewer: PublicSeller;
  listing: { id: string; title: string };
};
export type ReportReason = "SCAM" | "PROHIBITED" | "WRONG_CATEGORY" | "OFFENSIVE" | "OTHER" | "BUSINESS_AS_INDIVIDUAL";
export type BlockedUser = { id: string; createdAt: string; user: PublicSeller };
export type ListingFilters = Partial<{
  q: string;
  categorySlug: string;
  atollId: string;
  condition: Listing["condition"];
  minPrice: string;
  maxPrice: string;
  delivery: DeliveryOption;
  islandId: string;
  attrs: AttrFilters;
}>;
export type SavedSearch = { id: string; label: string; params: ListingFilters; newCount: number; createdAt: string };
export type NotificationItem =
  | { type: "message"; id: string; messageId: string; conversationId: string; fromName: string; listingTitle: string; image: string | null; preview: string; count: number; createdAt: string }
  | { type: "offer"; id: string; offerId: string; conversationId: string; fromName: string; listingTitle: string; image: string | null; amount: number; createdAt: string }
  | { type: "order"; id: string; orderId: string; conversationId: string; role: "BUYER" | "SELLER"; status: OrderStatus; fromName: string; listingTitle: string; image: string | null; createdAt: string }
  | { type: "purchase"; id: string; purchaseId: string; label: string; amount: number; createdAt: string }
  | { type: "price_drop"; id: string; listingId: string; listingTitle: string; image: string | null; price: number; previousPrice: number; createdAt: string }
  | { type: "saved_search"; id: string; savedSearchId: string; label: string; params: ListingFilters; newCount: number; createdAt: string }
  | { type: "seller"; id: string; kind: "VERIFY" | "STORE"; approved: boolean; note: string | null; createdAt: string }
  | { type: "post_review"; id: string; listingId: string; listingTitle: string; image: string | null; approved: boolean; note: string | null; createdAt: string };
export type Notifications = { unreadChats: number; total: number; items: NotificationItem[] };
export type Conversation = {
  id: string;
  listingId: string;
  buyerId: string;
  sellerId: string;
  buyer: PublicSeller;
  seller: PublicSeller;
  listing: Listing;
  messages: Message[];
  updatedAt: string;
  unreadCount?: number;
};
export type ProfileUpdate = Partial<{
  awayUntil: string | null;
  awayNote: string | null;
  name: string;
  username: string | null;
  bio: string | null;
  avatarColor: string | null;
  avatarUrl: string | null;
  interests: string[];
  themeColor: string | null;
  islandId: string | null;
  paymentMethod: PaymentMethod | null;
  promoOptIn: boolean;
  showPhone: boolean;
  whatsappEnabled: boolean;
  whatsappNumber: string | null;
  viberEnabled: boolean;
  viberNumber: string | null;
}>;
export type PurchaseKind = "BOOST" | "AD" | "BUY_FOR_YOU" | "STORE_PLAN" | "PREMIUM_PLAN";
export type PurchaseStatus = "REQUESTED" | "AWAITING_PAYMENT" | "SUBMITTED" | "ACTIVE" | "COMPLETED" | "REJECTED" | "CANCELLED";
export type Purchase = {
  id: string;
  kind: PurchaseKind;
  status: PurchaseStatus;
  amount: number;
  reference: string;
  slipUrl: string | null;
  note: string | null;
  days: number | null;
  endsAt: string | null;
  listingId: string | null;
  adTitle: string | null;
  adImage: string | null;
  adUrl: string | null;
  impressions: number;
  clicks: number;
  itemTitle: string | null;
  itemUrl: string | null;
  // Staff screens only.
  itemPrice?: number | null;
  deliveryNote: string | null;
  contactPhone: string | null;
  createdAt: string;
  user?: { id: string; name: string; phone: string | null; email: string | null };
};
export type PlanPrices = { "3": number; "7": number; "30": number };
// Card payments: live (BML key), simulated (admin test mode) or off.
export type CardMode = "live" | "simulated" | "off";
export type CardStatus = { enabled: boolean; mode: CardMode; liveMode: "sandbox" | "production"; simulatedUntil: string | null; tested: boolean };
export type SellerPlanPrices = { storeMonthly: number; storeYearly: number; premiumMonthly: number; premiumYearly: number };
export type MoneySettings = { bankName: string; accountName: string; accountNumber: string; feePercent: number; feeMinimum: number; boostPrices: PlanPrices; adPrices: PlanPrices; sellerPlans: SellerPlanPrices; premiumFreeBoosts: number; cardFeePercent: number; cardHoldDays: number; cardFeeTiers: Array<{ upTo: number | null; percent: number }>; cardFeeMinimum: number; autoPayouts: boolean; autoPayoutMax: number; autoPayoutDailyCap: number };
export type MoneyConfig = Pick<MoneySettings, "boostPrices" | "adPrices" | "sellerPlans" | "premiumFreeBoosts"> & { ready: boolean };
export type BankDetails = Pick<MoneySettings, "bankName" | "accountName" | "accountNumber">;
export type RunningAd = { id: string; adTitle: string; adImage: string; adUrl: string | null; listingId: string | null };
export type NewPurchase =
  | { kind: "BOOST"; listingId: string; days: number; useFree?: boolean }
  | { kind: "STORE_PLAN" | "PREMIUM_PLAN"; period: "MONTHLY" | "YEARLY" }
  | { kind: "AD"; days: number; adTitle: string; adImage: string; listingId?: string; adUrl?: string }
  | { kind: "BUY_FOR_YOU"; ibayItemId: string; deliveryNote: string; contactPhone: string };
export type ReportAction = "DISMISS" | "REMOVE_LISTING" | "BAN";
export type ReportGroup = {
  key: string;
  listing: { id: string; title: string; images: string[]; price: number; hiddenAt: string | null } | null;
  user: { id: string; name: string; createdAt: string } | null;
  reports: { id: string; reason: ReportReason; details: string | null; createdAt: string }[];
};
export type IbayFilters = { q?: string; categorySlug?: string; condition?: Listing["condition"]; minPrice?: string; maxPrice?: string };
export type IbayItemSummary = { id: string; categorySlug: string | null; title: string; imageUrl: string | null; price: number | null; currency: string | null; condition: string | null; category: string };
export type IbayItemDetail = IbayItemSummary & {
  url: string;
  description: string | null;
  images: string[];
  lastUpdated: string | null;
  contact: { phone: string | null; whatsapp: string | null; viber: string | null };
  isMine: boolean;
  myPhoneMissing: boolean;
};
export type IbayItem = { id: string; title: string; url: string; imageUrl: string | null; price: number | null; currency: string | null; condition: string | null; category: string; firstSeenAt: string; hiddenAt: string | null };
// `devCode` only comes back in development, where nothing is really sent.
export type CodeRequest = { sent: boolean; retryIn: number; devCode?: string };
export type SignedIn = { token: string; user: User; needsName: boolean; linked?: "phone" | "email" };
// Verifying a code for a phone/email Alibe doesn't know yet returns a link
// token instead of an account: the person says if they're new or not.
export type NewContact = { newContact: true; linkToken: string };
export type VerifyResult = SignedIn | NewContact;
export type ListingSort = "newest" | "price_asc" | "price_desc";
export type ListingInput = {
  title: string;
  description: string;
  price: number;
  quantity?: number;
  acceptsOffers?: boolean;
  deliveryFee?: number | null;
  condition: Listing["condition"];
  categoryId: string;
  islandId: string;
  images: string[];
  deliveryOptions: DeliveryOption[];
  deliveryNote: string | null;
  attributes?: ListingAttributes;
  // Store owners: under the store (true) or as themselves (false).
  asStore?: boolean;
};

export const api = {
  health: () => request<{ ok: boolean }>("/health"),
  categories: () => request<Category[]>("/categories"),
  suggestCategory: (title: string, description = "") =>
    request<{ suggestions: CategorySuggestion[]; source: "ai" | "keywords" | "none" }>("/categories/suggest", { method: "POST", body: JSON.stringify({ title, description }) }),
  popularSearches: () => request<{ terms: string[]; source: "searches" | "listings" }>("/search/popular"),
  // Counts a search towards "Popular right now" (only searches that found something).
  logSearch: (q: string) => request<void>("/search/log", { method: "POST", body: JSON.stringify({ q }) }),
  understandSearch: (q: string) => request<SearchUnderstanding>(`/categories/understand?${query({ q })}`),
  adminCategories: () => request<AdminCategory[]>("/admin/categories"),
  addCategory: (name: string, parentId: string | null) => request<AdminCategory>("/admin/categories", { method: "POST", body: JSON.stringify({ name, parentId }) }),
  updateCategory: (id: string, data: Partial<{ name: string; keywords: string[]; hidden: boolean; parentId: string | null }>) =>
    request<AdminCategory>(`/admin/categories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  moveCategory: (id: string, direction: "up" | "down") => request<void>(`/admin/categories/${id}/move`, { method: "POST", body: JSON.stringify({ direction }) }),
  deleteCategory: (id: string) => request<{ ok: boolean; movedTo: string | null }>(`/admin/categories/${id}`, { method: "DELETE" }),
  atolls: () => request<Atoll[]>("/atolls"),
  // One page of listings (40 by default). `page` counts from 0.
  listingsPage: (params: Record<string, string | undefined> = {}, page = 0, limit?: number) =>
    requestPage<Listing>(`/listings?${query({ ...params, page, limit })}`),
  // How many listings match (e.g. everything for sale in one atoll).
  countListings: async (params: Record<string, string | undefined>) => {
    const res = await send(`/listings?${query({ ...params, limit: 1, count: "1" })}`);
    return Number(res.headers.get("X-Total") ?? 0);
  },
  listingsByIds: (ids: string[]) => (ids.length ? request<Listing[]>(`/listings?${query({ ids: ids.join(",") })}`) : Promise.resolve([])),
  // Home's newest items and one row per category, built by the server.
  home: () => request<HomeFeed>("/listings/home"),
  // Opening an item: the card starts fetching it the moment a finger lands
  // on it (or the pointer hovers), so by the time the screen opens the item
  // is usually already here. A fetch is reused for 30 seconds.
  listing: (id: string) => {
    const hit = listingFetches.get(id);
    if (hit && Date.now() - hit.at < 30_000) return hit.p;
    const p = request<Listing>(`/listings/${id}`);
    listingFetches.set(id, { at: Date.now(), p });
    p.catch(() => listingFetches.delete(id));
    return p;
  },
  /** Start loading an item before it's opened. */
  prefetchListing: (id: string) => void api.listing(id).catch(() => {}),
  myListings: (sellerId: string, status?: Listing["status"]) =>
    request<Listing[]>(`/listings/mine/${sellerId}${status ? `?status=${status}` : ""}`),
  createListing: (data: ListingInput & { sellerId: string; clientRequestId: string }) =>
    request<Listing>("/listings", { method: "POST", body: JSON.stringify(data) }),
  // Premium: back to the top of "newest", once a day per item.
  bumpListing: (id: string) => request<{ bumpedAt: string }>(`/listings/${id}/bump`, { method: "POST" }),
  updateListing: (id: string, sellerId: string, data: Partial<ListingInput>) => {
    listingFetches.delete(id);
    return request<Listing>(`/listings/${id}`, { method: "PATCH", body: JSON.stringify({ ...data, sellerId }) });
  },
  updateListingStatus: (id: string, sellerId: string, status: Listing["status"]) => {
    listingFetches.delete(id);
    return request<Listing>(`/listings/${id}`, { method: "PATCH", body: JSON.stringify({ status, sellerId }) });
  },
  deleteListing: (id: string, sellerId: string) => request<void>(`/listings/${id}?sellerId=${encodeURIComponent(sellerId)}`, { method: "DELETE" }),
  requestOtp: (phone: string) => request<CodeRequest>("/auth/otp/request", { method: "POST", body: JSON.stringify({ phone }) }),
  verifyOtp: (phone: string, code: string, themeColor?: string, linkToken?: string) =>
    request<VerifyResult>("/auth/otp/verify", {
      method: "POST",
      body: JSON.stringify({ phone, code, themeColor, linkToken }),
    }),
  // Admin / portal sites: the username + password an admin gave them.
  staffSignIn: (username: string, password: string) => request<SignedIn>("/auth/staff", { method: "POST", body: JSON.stringify({ username, password }) }),
  staffInviteInfo: (token: string) => request<{ name: string; username: string | null; site: "admin" | "portal"; expiresAt: string }>(`/auth/staff/invite/${encodeURIComponent(token)}`),
  acceptStaffInvite: (token: string, password: string) => request<SignedIn>("/auth/staff/invite", { method: "POST", body: JSON.stringify({ token, password }) }),
  changeStaffPassword: (current: string, next: string) => request<void>("/auth/staff/password", { method: "POST", body: JSON.stringify({ current, next }) }),
  requestEmailCode: (email: string) => request<CodeRequest>("/auth/email/request", { method: "POST", body: JSON.stringify({ email }) }),
  verifyEmailCode: (email: string, code: string, themeColor?: string, linkToken?: string) =>
    request<VerifyResult>("/auth/email/verify", {
      method: "POST",
      body: JSON.stringify({ email, code, themeColor, linkToken }),
    }),
  // Which sign-in methods can deliver a code right now (no SMS gateway yet = email only).
  authMethods: () => request<{ email: boolean; phone: boolean; googleClientId: string | null }>("/auth/methods"),
  // "Sign in with Google": Google's ID token from the button.
  googleSignIn: (credential: string, themeColor?: string) =>
    request<SignedIn & { isNew: boolean }>("/auth/google", { method: "POST", body: JSON.stringify({ credential, themeColor }) }),
  createAccount: (linkToken: string, themeColor?: string) => request<SignedIn>("/auth/create", { method: "POST", body: JSON.stringify({ linkToken, themeColor }) }),

  user: (id: string) => request<PublicUser>(`/users/${id}`),
  searchSellers: (q: string) => request<SellerSearchResult[]>(`/users?q=${encodeURIComponent(q)}`),
  // Someone else's items for sale (seller profile). Active only.
  sellerListings: (sellerId: string, page = 0) => requestPage<Listing>(`/listings?${query({ seller: sellerId, page, limit: 40 })}`),
  trust: (id: string) => request<TrustSummary>(`/users/${id}/trust`),
  myProfile: (id: string) => request<FullUser>(`/users/${id}/me`),
  updateProfile: (id: string, data: ProfileUpdate) =>
    request<FullUser>(`/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  requestPhoneChange: (id: string, phone: string) =>
    request<CodeRequest>(`/users/${id}/phone/request`, { method: "POST", body: JSON.stringify({ phone }) }),
  verifyPhoneChange: (id: string, phone: string, code: string) =>
    request<FullUser>(`/users/${id}/phone/verify`, { method: "POST", body: JSON.stringify({ phone, code }) }),
  requestEmailChange: (id: string, email: string) =>
    request<CodeRequest>(`/users/${id}/email/request`, { method: "POST", body: JSON.stringify({ email }) }),
  verifyEmailChange: (id: string, email: string, code: string) =>
    request<FullUser>(`/users/${id}/email/verify`, { method: "POST", body: JSON.stringify({ email, code }) }),
  moneyConfig: () => request<MoneyConfig>("/purchases/config"),
  myPurchases: () => request<{ purchases: Purchase[]; bank: BankDetails; cardPayments?: boolean; cardMode?: CardMode }>("/purchases/mine"),
  // The test checkout that stands in for BML's page in test mode.
  testCheckout: (tx: string) => request<{ id: string; amount: number; currency: string; reference: string; state: string; what: string; payee?: string; returnTo: string }>(`/purchases/test-checkout/${encodeURIComponent(tx)}`),
  finishTestCheckout: (tx: string, approve: boolean) => request<{ state: string; returnTo: string }>(`/purchases/test-checkout/${encodeURIComponent(tx)}`, { method: "POST", body: JSON.stringify({ approve }) }),
  setCardTestMode: (on: boolean) => request<CardStatus>("/admin/card-test-mode", { method: "POST", body: JSON.stringify({ on }) }),
  // Card payments (BML Connect): only when the server has it switched on.
  payByCard: (id: string) => request<{ url: string }>(`/purchases/${id}/pay-card`, { method: "POST" }),
  checkCardPayment: (id: string) => request<{ status: PurchaseStatus | null }>(`/purchases/${id}/check-card`, { method: "POST" }),
  createPurchase: (data: NewPurchase, clientRequestId: string) => request<Purchase>("/purchases", { method: "POST", body: JSON.stringify({ ...data, clientRequestId }) }),
  submitSlip: (id: string, slipUrl: string) => request<void>(`/purchases/${id}/slip`, { method: "POST", body: JSON.stringify({ slipUrl }) }),
  cancelPurchase: (id: string) => request<void>(`/purchases/${id}/cancel`, { method: "POST", body: "{}" }),
  ads: () => request<RunningAd[]>("/ads"),
  adClicked: (id: string) => request<void>(`/ads/${id}/click`, { method: "POST", body: "{}" }),
  adminMoney: () => request<{ settings: MoneySettings; purchases: Purchase[]; cardPayments?: CardStatus; cardSalesWaiting?: number }>("/admin/money"),
  saveMoneySettings: (settings: MoneySettings) => request<MoneySettings>("/admin/money/settings", { method: "PUT", body: JSON.stringify(settings) }),
  purchaseAction: (id: string, body: { action: "QUOTE"; amount: number } | { action: "APPROVE" } | { action: "COMPLETE" } | { action: "REJECT"; note: string }) =>
    request<void>(`/admin/purchases/${id}`, { method: "POST", body: JSON.stringify(body) }),
  adminReports: () => request<ReportGroup[]>("/admin/reports"),
  resolveReports: (target: { listingId: string } | { reportedUserId: string }, action: ReportAction) =>
    request<void>("/admin/reports/resolve", { method: "POST", body: JSON.stringify({ ...target, action }) }),
  // Free Premium or Store from an admin (days 0 = no end date).
  giveFreePlan: (userId: string, plan: "PREMIUM" | "STORE", days: 30 | 90 | 365 | 0) =>
    request<{ ok: true }>(`/admin/users/${userId}/free-plan`, { method: "POST", body: JSON.stringify({ plan, days }) }),
  endFreePlan: (userId: string, plan: "PREMIUM" | "STORE") => request<{ ended: number }>(`/admin/users/${userId}/free-plan?plan=${plan}`, { method: "DELETE" }),
  adminSellers: (q: string, page: number, bannedOnly: boolean) =>
    request<{ sellers: AdminSeller[]; total: number; hasMore: boolean }>(`/admin/sellers?q=${encodeURIComponent(q)}&page=${page}${bannedOnly ? "&banned=1" : ""}`),
  banUser: (id: string) => request<void>(`/admin/users/${id}/ban`, { method: "POST" }),
  unbanUser: (id: string) => request<void>(`/admin/users/${id}/unban`, { method: "POST" }),
  adminIbay: (q: string, page: number) =>
    request<{ items: IbayItem[]; total: number; hasMore: boolean; showcaseOn: boolean }>(`/admin/ibay?q=${encodeURIComponent(q)}&page=${page}`),
  adminFeatures: () => request<Features>("/admin/features"),
  adminMonitoring: () => request<MonitoringReport>("/admin/monitoring"),
  adminTestOnPhone: () => request<{ ready: false } | { ready: true; link: string; qrSvg: string; version: string | null }>("/admin/test-on-phone"),
  saveAdminFeatures: (f: Features) => request<Features>("/admin/features", { method: "PUT", body: JSON.stringify(f) }),
  adminHomeLayout: () => request<{ layout: Array<{ key: string; on: boolean }>; recommended: Array<{ key: string; on: boolean }> }>("/admin/home-layout"),
  saveAdminHomeLayout: (layout: Array<{ key: string; on: boolean }>) =>
    request<{ layout: Array<{ key: string; on: boolean }>; recommended: Array<{ key: string; on: boolean }> }>("/admin/home-layout", { method: "PUT", body: JSON.stringify({ layout }) }),
  setIbayShowcase: (on: boolean) => request<{ showcaseOn: boolean }>("/admin/ibay/showcase", { method: "POST", body: JSON.stringify({ on }) }),
  hideIbayItem: (id: string, hidden: boolean) => request<void>(`/admin/ibay/${id}/hide`, { method: "POST", body: JSON.stringify({ hidden }) }),
  ibayItems: (filters: IbayFilters, page: number, limit?: number) => {
    const qs = new URLSearchParams(Object.entries({ ...filters, page: String(page), limit: limit ? String(limit) : undefined }).filter(([, v]) => !!v) as [string, string][]).toString();
    return request<{ items: IbayItemSummary[]; hasMore: boolean }>(`/ibay/items?${qs}`);
  },
  ibayItem: (id: string) => request<IbayItemDetail>(`/ibay/items/${id}`),
  claimIbayItem: (id: string) => request<Listing>(`/ibay/items/${id}/claim`, { method: "POST", body: "{}" }),
  removeIbayItem: (id: string) => request<void>(`/ibay/items/${id}/remove`, { method: "POST", body: "{}" }),
  reportIbayItem: (id: string) => request<void>(`/ibay/items/${id}/report`, { method: "POST", body: "{}" }),
  markPriceDropSeen: (userId: string, listingId: string) => request<void>(`/notifications/${userId}/price-drops/${listingId}/seen`, { method: "POST", body: "{}" }),
  deleteAccount: (id: string) => request<void>(`/users/${id}`, { method: "DELETE" }),
  verification: (id: string) => request<VerificationProgress>(`/users/${id}/verification`),

  orders: (userId: string, role?: "BUYING" | "SELLING") => request<Order[]>(`/orders/mine/${userId}${role ? `?role=${role}` : ""}`),
  order: (id: string, userId: string) => request<Order>(`/orders/${id}?userId=${userId}`),
  rideAlong: (orderId: string) => request<RideAlong>(`/orders/${orderId}/ride-along`),
  rideAlongSetDrop: (orderId: string, pin: { lat: number; lng: number; note?: string }) =>
    request<RideAlong>(`/orders/${orderId}/ride-along/drop`, { method: "PUT", body: JSON.stringify(pin) }),
  rideAlongClearDrop: (orderId: string) => request<RideAlong>(`/orders/${orderId}/ride-along/drop`, { method: "DELETE" }),
  rideAlongStart: (orderId: string) => request<RideAlong>(`/orders/${orderId}/ride-along/start`, { method: "POST" }),
  rideAlongStop: (orderId: string) => request<RideAlong>(`/orders/${orderId}/ride-along/stop`, { method: "POST" }),
  rideAlongPosition: (orderId: string, p: { lat: number; lng: number; accuracy?: number | null; heading?: number | null }) =>
    request<{ ok?: boolean }>(`/orders/${orderId}/ride-along/position`, { method: "POST", body: JSON.stringify(p) }),
  salesSummary: (userId: string) => request<{ month: { sold: number; orders: number; amount: number }; lastMonthAmount: number; toSend: number }>(`/orders/mine/${userId}/summary`),
  // Buy now: the buyer orders at the listed price (opens the chat too).
  buyNow: (listingId: string, buyerId: string, quantity?: number, delivery?: DeliveryOption) =>
    request<Order>(`/orders/buy-now`, { method: "POST", body: JSON.stringify({ listingId, buyerId, quantity, delivery }) }),
  // Several items from one seller as one order (one delivery fee, one payment).
  buyBundle: (buyerId: string, items: { listingId: string; quantity?: number }[], delivery?: DeliveryOption) =>
    request<Order>(`/orders/bundle`, { method: "POST", body: JSON.stringify({ buyerId, items, delivery }) }),
  sellToBuyer: (conversationId: string, sellerId: string, amount?: number, quantity?: number) =>
    request<Order>(`/orders`, { method: "POST", body: JSON.stringify({ conversationId, sellerId, amount, quantity }) }),
  orderDispute: (id: string) => request<DisputeInfo>(`/orders/${id}/dispute`),
  addDisputeEvidence: (id: string, userId: string, text: string, photoUrl?: string) =>
    request<{ ok: true }>(`/orders/${id}/evidence`, { method: "POST", body: JSON.stringify({ userId, text, photoUrl }) }),
  resolveDispute: (id: string, outcome: "DELIVERED" | "CANCELLED", note: string) => request<void>(`/orders/${id}/resolve`, { method: "POST", body: JSON.stringify({ outcome, note }) }),
  adminStaff: () => request<{ staff: StaffMember[] }>("/admin/staff"),
  addStaff: (body: { name: string; username: string; admin: boolean; roles: StaffRole[] }) =>
    request<{ member: StaffMember; invite: StaffInviteLink }>("/admin/staff", { method: "POST", body: JSON.stringify(body) }),
  newStaffInvite: (id: string, username?: string) => request<StaffInviteLink & { username: string }>(`/admin/staff/${id}/invite`, { method: "POST", body: JSON.stringify({ username }) }),
  updateStaff: (id: string, admin: boolean, roles: StaffRole[]) => request<StaffMember>(`/admin/staff/${id}`, { method: "PATCH", body: JSON.stringify({ admin, roles }) }),
  // ---- portal ----
  staffMe: () => request<StaffMe>("/staff/me"),
  siteNow: () => request<SiteNow>("/site/now"),
  adminAlibePay: () => request<AlibePaySettings>("/admin/alibe-pay"),
  saveAdminAlibePay: (body: { launched: boolean; verifiedSellers: boolean }) => request<AlibePaySettings>("/admin/alibe-pay", { method: "PUT", body: JSON.stringify(body) }),
  adminPromotions: () => request<{ promotions: Promotions; today: string; seasonCalendar?: SeasonDates[] }>("/admin/promotions"),
  saveAdminPromotions: (p: Promotions) => request<{ promotions: Promotions }>("/admin/promotions", { method: "PUT", body: JSON.stringify(p) }),
  staffApplications: (status: "PENDING" | "APPROVED" | "REJECTED" = "PENDING") => request<SellerApplicationItem[]>(`/staff/applications?status=${status}`),
  decideApplication: (id: string, approve: boolean, reason?: string) => request<void>(`/staff/applications/${id}/decide`, { method: "POST", body: JSON.stringify({ approve, reason }) }),
  staffPosts: () => request<PendingPost[]>("/staff/posts"),
  decidePost: (id: string, approve: boolean, reason?: string) => request<void>(`/staff/posts/${id}/decide`, { method: "POST", body: JSON.stringify({ approve, reason }) }),
  // ---- seller account ----
  sellerMe: () => request<SellerMe>("/sellers/me"),
  // Card payments for item sales (Premium sellers and stores).
  sellerCardPayments: () => request<SellerCardSettings>("/sellers/card-payments"),
  saveSellerCardPayments: (on: boolean, account?: PayoutAccountInput) => request<{ ok: true }>("/sellers/card-payments", { method: "PUT", body: JSON.stringify({ on, account }) }),
  orderPayWith: (orderId: string, method: PayWith) => request<Order>(`/orders/${orderId}/pay-with`, { method: "POST", body: JSON.stringify({ method }) }),
  orderPaid: (orderId: string) => request<Order>(`/orders/${orderId}/paid`, { method: "POST" }),
  orderReceived: (orderId: string) => request<Order>(`/orders/${orderId}/received`, { method: "POST" }),
  payOrderByCard: (orderId: string) => request<{ url: string }>(`/orders/${orderId}/pay-card`, { method: "POST" }),
  checkOrderCard: (orderId: string) => request<Order>(`/orders/${orderId}/check-card`, { method: "POST" }),
  cardSales: () => request<CardSale[]>("/admin/card-sales"),
  adminDashboard: () => request<AdminDashboard>("/admin/dashboard"),
  settleCardSale: (id: string, action: "paid-out" | "refunded", note: string) => request<void>(`/admin/card-sales/${id}/${action}`, { method: "POST", body: JSON.stringify({ note }) }),
  sendCardSale: (id: string) => request<void>(`/admin/card-sales/${id}/send`, { method: "POST" }),
  takeBackCardSale: (id: string, reason: string, refundBuyer: boolean) => request<void>(`/admin/card-sales/${id}/take-back`, { method: "POST", body: JSON.stringify({ reason, refundBuyer }) }),
  setSellerKind: (kind: "INDIVIDUAL" | "STORE") => request<{ kind: string }>("/sellers/kind", { method: "POST", body: JSON.stringify({ kind }) }),
  applyVerify: (body: IdPhotos) => request<{ id: string }>("/sellers/apply/verify", { method: "POST", body: JSON.stringify(body) }),
  storeMapPin: (link: string) => request<StorePin>(`/sellers/store/map-pin?link=${encodeURIComponent(link)}`),
  updateStore: (body: StoreProfile & Partial<StoreSocial> & { bank?: StoreBank | null; hours?: StoreHours | null; pinnedListingIds?: string[]; location?: StorePin | null }) => request<StoreRecord>(`/sellers/store`, { method: "PUT", body: JSON.stringify(body) }),
  applyStore: (body: { name: string; logoUrl?: string; registrationNumber?: string } & Partial<IdPhotos>) =>
    request<{ ok: true; slug: string }>("/sellers/apply/store", { method: "POST", body: JSON.stringify(body) }),
  storePage: (slug: string) => request<StorePage>(`/stores/${encodeURIComponent(slug)}`),
  removeStaff: (id: string) => request<void>(`/admin/staff/${id}`, { method: "DELETE" }),
  adminDisputes: () => request<AdminDispute[]>("/admin/disputes"),
  dispatchOrder: (id: string, userId: string, details: DispatchDetails) =>
    request<Order>(`/orders/${id}/dispatch`, { method: "POST", body: JSON.stringify({ userId, ...details }) }),
  // Only the seller confirms, and only with the buyer's handover code.
  confirmDelivery: (id: string, sellerId: string, code: string) =>
    request<{ order: Order; becameVerified: boolean; delivered?: number }>(`/orders/${id}/confirm`, { method: "POST", body: JSON.stringify({ userId: sellerId, code }) }),
  newHandoverCode: (id: string, buyerId: string) => request<Order>(`/orders/${id}/new-code`, { method: "POST", body: JSON.stringify({ userId: buyerId }) }),
  shareHandoverCode: (id: string, buyerId: string) => request<void>(`/orders/${id}/share-code`, { method: "POST", body: JSON.stringify({ userId: buyerId }) }),
  reportOrderProblem: (id: string, userId: string, details: string) =>
    request<Order>(`/orders/${id}/problem`, { method: "POST", body: JSON.stringify({ userId, details }) }),
  cancelOrder: (id: string, userId: string) => request<Order>(`/orders/${id}/cancel`, { method: "POST", body: JSON.stringify({ userId }) }),

  thread: (conversationId: string, userId: string) => request<Thread>(`/conversations/${conversationId}/thread?userId=${userId}`),
  makeOffer: (conversationId: string, fromId: string, amount: number, clientId: string) =>
    request<Offer>(`/conversations/${conversationId}/offers`, { method: "POST", body: JSON.stringify({ fromId, amount, clientId }) }),
  respondToOffer: (offerId: string, userId: string, action: "ACCEPT" | "DECLINE" | "WITHDRAW") =>
    request<Offer & { orderId?: string | null }>(`/conversations/offers/${offerId}/respond`, { method: "POST", body: JSON.stringify({ userId, action }) }),

  sellerReviews: (sellerId: string) => request<Review[]>(`/reviews/seller/${sellerId}`),
  reviewEligibility: (reviewerId: string, listingId: string) =>
    request<{ eligible: boolean; existing: { rating: number; text: string | null } | null }>(`/reviews/eligibility?reviewerId=${reviewerId}&listingId=${listingId}`),
  submitReview: (data: { reviewerId: string; listingId: string; rating: number; text: string | null }) =>
    request(`/reviews`, { method: "POST", body: JSON.stringify(data) }),

  report: (data: { reporterId: string; listingId?: string; reportedUserId?: string; reason: ReportReason; details?: string }) =>
    request(`/reports`, { method: "POST", body: JSON.stringify(data) }),
  blockedUsers: (userId: string) => request<BlockedUser[]>(`/blocks/${userId}`),
  block: (blockerId: string, blockedId: string) => request(`/blocks`, { method: "POST", body: JSON.stringify({ blockerId, blockedId }) }),
  unblock: (blockerId: string, blockedId: string) => request<void>(`/blocks/${blockerId}/${blockedId}`, { method: "DELETE" }),

  savedSearches: (userId: string) => request<SavedSearch[]>(`/saved-searches/${userId}`),
  saveSearch: (userId: string, label: string, params: ListingFilters) =>
    request<SavedSearch>(`/saved-searches`, { method: "POST", body: JSON.stringify({ userId, label, params }) }),
  markSearchSeen: (id: string) => request<void>(`/saved-searches/${id}/seen`, { method: "POST" }),
  deleteSavedSearch: (id: string) => request<void>(`/saved-searches/${id}`, { method: "DELETE" }),

  notifications: (userId: string) => request<Notifications>(`/notifications/${userId}`),

  favorites: (userId: string) => request<Listing[]>(`/favorites/${userId}`),
  following: (userId: string) => request<Following>(`/follows/${userId}`),
  follow: (userId: string, sellerId: string) => request<{ following: boolean; followers: number }>(`/follows`, { method: "POST", body: JSON.stringify({ userId, followeeId: sellerId }) }),
  unfollow: (userId: string, sellerId: string) => request<{ following: boolean; followers: number }>(`/follows/${userId}/${sellerId}`, { method: "DELETE" }),
  addFavorite: (userId: string, listingId: string) =>
    request(`/favorites`, { method: "POST", body: JSON.stringify({ userId, listingId }) }),
  removeFavorite: (userId: string, listingId: string) =>
    request(`/favorites/${userId}/${listingId}`, { method: "DELETE" }),

  myConversations: (userId: string) => request<Conversation[]>(`/conversations/mine/${userId}`),
  conversation: (id: string) => request<Conversation>(`/conversations/${id}`),
  startConversation: (listingId: string, buyerId: string) =>
    request<Conversation>(`/conversations`, { method: "POST", body: JSON.stringify({ listingId, buyerId }) }),
  messages: (conversationId: string) => request<Message[]>(`/conversations/${conversationId}/messages`),
  sendMessage: (conversationId: string, senderId: string, text: string, clientId: string, media?: { url: string; type: "IMAGE" | "VIDEO" }) =>
    request<Message>(`/conversations/${conversationId}/messages`, {
      method: "POST",
      body: JSON.stringify({ senderId, text, clientId, mediaUrl: media?.url, mediaType: media?.type }),
    }),
  // The server's web push key (null when web push is off).
  webPushKey: () => request<{ key: string | null }>("/push/web-key"),
  registerPushToken: (userId: string, token: string) => {
    devicePushToken = token;
    return request<void>(`/users/${userId}/push-tokens`, { method: "POST", body: JSON.stringify({ token }) });
  },
  logout: () => request<void>("/auth/logout", { method: "POST", body: JSON.stringify({ pushToken: devicePushToken ?? undefined }) }),
};
