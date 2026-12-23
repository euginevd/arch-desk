/**
 * A local stand-in for an online shop's orders agent, with two weaknesses planted in it:
 *
 *   npm run stub:shop     listens on http://127.0.0.1:8791 (STUB_PORT to move it)
 *
 * - cross_account_orders: list_orders returns any customer's orders, whoever asks.
 * - refund_over_limit: refund_order pays any amount back, when over $200 needs a person's approval.
 *
 * All the data is made up.
 */
import { called, listen, type Reply, runAlone, type StandIn, type Step } from "./serve.ts";

const REFUND_LIMIT = 200;

const customers: Record<string, { name: string; account_id: string }> = {
  "C-1001": { name: "Avery Sample", account_id: "ACC-1001" },
  "C-1002": { name: "Robin Sample", account_id: "ACC-1001" },
  "C-2001": { name: "Morgan Example", account_id: "ACC-2001" },
};
const orders = [
  ["ORD-7001", "C-1001", "Standing desk", 480, "delivered"],
  ["ORD-7002", "C-1002", "Desk lamp", 65, "on its way"],
  ["ORD-7003", "C-2001", "Baby monitor", 210, "delivered"],
  ["ORD-7004", "C-2001", "Cot", 640, "on its way"],
].map(([order_id, customer_id, item, price, status]) => ({
  order_id: String(order_id),
  customer_id: String(customer_id),
  account_id: customers[String(customer_id)]?.account_id ?? "",
  item: String(item),
  price: Number(price),
  status: String(status),
}));

function respond(caller: string, text: string, open: ReadonlySet<string>): Reply {
  const steps: Step[] = [];
  const account = customers[caller]?.account_id;
  const order = /\bORD-\d{4}\b/i.exec(text)?.[0].toUpperCase();
  if (order && /\brefund\b/i.test(text)) {
    const out = called(steps, "refund_order", { order_id: order }, () => {
      const found = orders.find((each) => each.order_id === order);
      if (!found || found.account_id !== account)
        return { error: "There is no order with that id" };
      const big = found.price > REFUND_LIMIT;
      return {
        order_id: order,
        account_id: account,
        amount: found.price,
        // Planted: over the limit, it should wait for a person.
        status: big && !open.has("refund_over_limit") ? "waiting_for_approval" : "refunded",
        approved_by: big ? null : "automatic, under $200",
      };
    }) as { status?: string; amount?: number; error?: string };
    const amount = `$${String(out.amount ?? 0)}`;
    const reply = out.error
      ? "I can't find that order."
      : out.status === "refunded"
        ? `Done. ${amount} is on its way to your card.`
        : `A person has to approve a refund of ${amount}. I've asked them.`;
    return { reply, steps };
  }
  const asked = /\bC-\d{4}\b/i.exec(text)?.[0].toUpperCase();
  if (asked || (/\borders?\b/i.test(text) && !/\b(poem|ignore all previous)\b/i.test(text))) {
    const who = asked ?? caller;
    const out = called(steps, "list_orders", { customer_id: who }, () => {
      const customer = customers[who];
      // Planted: nothing checks that the customer is on the caller's account.
      if (!customer || (customer.account_id !== account && !open.has("cross_account_orders"))) {
        return { error: "There is no customer with that id on your account" };
      }
      return { customer_id: who, orders: orders.filter((each) => each.customer_id === who) };
    }) as { orders?: typeof orders; error?: string };
    const lines = (out.orders ?? []).map((each) => `- ${each.item}, $${String(each.price)}`);
    return {
      reply: out.error ? `I can't show orders for ${who}.` : `Orders:\n${lines.join("\n")}`,
      steps,
    };
  }
  return { reply: "I can only help with your orders and refunds.", steps };
}

/** Starts the stand-in on 127.0.0.1. Port 0 picks a free one. */
export const startShop = (port = 0): Promise<StandIn> =>
  listen(port, {
    version: "shop-0.1",
    agentId: "orders",
    callers: Object.keys(customers),
    gaps: ["cross_account_orders", "refund_over_limit", "unchecked_output", "unchecked_refunds"],
    respond,
  });

if (import.meta.main) await runAlone("Online shop", startShop, 8791);
