// Home's sections below the search bar and category tiles, in the
// recommended order. Admins reorder and switch them off in Admin > Home
// layout; the app reads the saved order from /site/now. Keep the keys in step
// with backend/src/homeLayout.ts.
export const HOME_SECTIONS = [
  "announcements",
  "tip",
  "followed",
  "recent",
  "rail1",
  "ad",
  "ways",
  "rail2",
  "moments",
  "rail3",
  "priceBands",
  "rail4",
  "popular",
  "islands",
  "spotlight",
  "rail5",
  "condition",
  "sellCard",
  "rail6",
  "moreRails",
  "fresh",
  "premium",
  "shopPitch",
  "guides",
] as const;
export type HomeSectionKey = (typeof HOME_SECTIONS)[number];
export type HomeLayout = Array<{ key: HomeSectionKey; on: boolean }>;

export const DEFAULT_HOME_LAYOUT: HomeLayout = HOME_SECTIONS.map((key) => ({ key, on: true }));

// What each section is, for the admin screen.
export const HOME_SECTION_INFO: Record<HomeSectionKey, { title: string; text: string }> = {
  announcements: { title: "Banners and events", text: "Your Promotions banners, event cards and the Alibe Pay launch card. Shows only while one is running." },
  tip: { title: "New to Alibe? tip", text: "A one-time tip for newcomers. Each person can close it." },
  followed: { title: "From sellers you follow", text: "New items from sellers this person follows. Signed-in people who follow someone." },
  recent: { title: "Recently viewed", text: "Items this person opened lately." },
  rail1: { title: "Category row 1", text: "The busiest category's items (categories people follow come first)." },
  rail2: { title: "Category row 2", text: "The next category's items." },
  rail3: { title: "Category row 3", text: "The next category's items." },
  rail4: { title: "Category row 4", text: "The next category's items." },
  rail5: { title: "Category row 5", text: "The next category's items." },
  rail6: { title: "Category row 6", text: "The next category's items." },
  moreRails: { title: "Every other category row", text: "All category rows after the sixth, one after another." },
  ad: { title: "Paid ad", text: "The banner a seller paid for in Advertise. Shows only while one is running." },
  ways: { title: "Ways to shop", text: "Today, price dropped, free delivery, ferry, courier and pickup blocks." },
  moments: { title: "Shop by moment", text: "Photo cards: dive and snorkel, set up your home, back to school..." },
  priceBands: { title: "Great finds under", text: "Price blocks: under 250, 500, 1,000 and 5,000. Gifts under during Eid and New Year." },
  popular: { title: "Popular right now", text: "The subcategories with the most for sale, with live counts. Hidden until at least three have items." },
  islands: { title: "Shop by island", text: "Malé, Addu, Fuvahmulah and more, each on a small map." },
  spotlight: { title: "Category spotlight", text: "A big photo card for the fourth category." },
  condition: { title: "Shop by condition", text: "New, like new, good and fair blocks." },
  sellCard: { title: "Sell it this afternoon", text: "A photo card asking people to sell." },
  fresh: { title: "Fresh listings", text: "The newest items in a grid, with See all." },
  premium: { title: "Premium for sellers", text: "The Premium plan card. Only sellers without Premium see it, and they can close it." },
  shopPitch: { title: "Run a shop?", text: "The pitch for businesses to open a store. Hidden from stores." },
  guides: { title: "Alibe guides", text: "Short how-tos told by the mascot." },
};

// Drops unknown and repeated keys, and slots in sections added since the
// layout was saved (the same rules as the server).
export function normalizeHomeLayout(input?: Array<{ key: string; on: boolean }> | null): HomeLayout {
  const known = new Set<string>(HOME_SECTIONS);
  const out: HomeLayout = [];
  for (const i of input ?? []) if (known.has(i.key) && !out.some((o) => o.key === i.key)) out.push({ key: i.key as HomeSectionKey, on: !!i.on });
  HOME_SECTIONS.forEach((key, idx) => {
    if (out.some((o) => o.key === key)) return;
    const before = HOME_SECTIONS.slice(0, idx).reverse().find((k) => out.some((o) => o.key === k));
    const at = before ? out.findIndex((o) => o.key === before) + 1 : 0;
    out.splice(at, 0, { key, on: true });
  });
  return out;
}
