// Stock check (run inside the backend container: npx tsx scripts/stock.check.ts).
// Makes throwaway users and a listing, exercises createOrder / restock /
// afterDelivery, then deletes everything it made.
import { prisma } from "../src/db.js";
import { createOrder, restock, afterDelivery, StockError } from "../src/routes/orders.js";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"} ${name}`); };

const tag = `stock${Date.now()}`;
const cat = await prisma.category.findFirstOrThrow();
const island = await prisma.island.findFirstOrThrow();
const mk = (n: string) => prisma.user.create({ data: { name: `${tag} ${n}`, email: `${tag}-${n}@example.test` } });
const [seller, b1, b2, b3] = await Promise.all([mk("s"), mk("b1"), mk("b2"), mk("b3")]);
const listing = await prisma.listing.create({ data: { title: "Stock test", description: "x", price: 100, quantity: 2, categoryId: cat.id, islandId: island.id, sellerId: seller.id } });
const convo = (b: { id: string }) => prisma.conversation.create({ data: { listingId: listing.id, buyerId: b.id, sellerId: seller.id } });
const [c1, c2, c3] = await Promise.all([convo(b1), convo(b2), convo(b3)]);
const order = (c: { id: string; buyerId: string }) => prisma.$transaction((tx) => createOrder(tx, { listingId: listing.id, conversationId: c.id, buyerId: c.buyerId, sellerId: seller.id, amount: 100 }));
const get = () => prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });

try {
  const o1 = await order(c1);
  ok("first order leaves 1, still on sale", (await get()).quantity === 1 && (await get()).status === "ACTIVE");
  const again = await order(c1);
  ok("same chat twice returns the same order", !again.created && again.order.id === o1.order.id && (await get()).quantity === 1);
  const o2 = await order(c2);
  ok("second order sells out: 0 left, reserved", (await get()).quantity === 0 && (await get()).status === "RESERVED" && o2.left === 0);
  let refused = false;
  try { await order(c3); } catch (e) { refused = e instanceof StockError; }
  ok("third buyer is refused", refused);
  await prisma.order.update({ where: { id: o2.order.id }, data: { status: "CANCELLED" } });
  await prisma.$transaction((tx) => restock(tx, o2.order));
  ok("cancel puts one back on sale", (await get()).quantity === 1 && (await get()).status === "ACTIVE");
  // Two buyers racing for the last one.
  const race = await Promise.allSettled([order(c2), order(c3)]);
  ok("race for the last one: exactly one wins", race.filter((r) => r.status === "fulfilled").length === 1 && (await get()).quantity === 0);
  // Deliver o1 while the race winner is still live: not sold out yet.
  await prisma.order.update({ where: { id: o1.order.id }, data: { status: "DELIVERED" } });
  await prisma.$transaction((tx) => afterDelivery(tx, o1.order));
  ok("delivery counts a sale; stays reserved while another order is live", (await get()).soldCount === 1 && (await get()).status === "RESERVED");
  const winner = await prisma.order.findFirstOrThrow({ where: { listingId: listing.id, status: "AWAITING_DISPATCH" } });
  await prisma.order.update({ where: { id: winner.id }, data: { status: "DELIVERED" } });
  await prisma.$transaction((tx) => afterDelivery(tx, winner));
  ok("last delivery marks it sold", (await get()).soldCount === 2 && (await get()).status === "SOLD");
} finally {
  await prisma.order.deleteMany({ where: { listingId: listing.id } });
  await prisma.conversation.deleteMany({ where: { listingId: listing.id } });
  await prisma.listing.delete({ where: { id: listing.id } });
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.$disconnect();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
