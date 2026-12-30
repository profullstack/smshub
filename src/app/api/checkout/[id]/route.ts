import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { OrderError, reopenOrder } from "@/lib/managed-numbers/service";
import { signInEmail, signInLink } from "@/lib/managed-numbers/ready-email";
import { getBrandSiteUrl } from "@/lib/brand-server";
import { getMailer } from "@/lib/email/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import { handoffUrl } from "@/lib/coinpay/checkout";
import { loadOrder, orderPageUrl, orderToken, orderView, validOrderToken } from "@/lib/guest-checkout";

const HOUR = 60 * 60 * 1000;
type Ctx = { params: Promise<{ id: string }> };

/** The order for a valid X-Order-Token, else null. */
async function authorized(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!validOrderToken(id, request.headers.get("x-order-token"))) return null;
  const db = createServiceClient();
  const order = await loadOrder(db, id);
  return order ? { db, order } : null;
}

const notFound = () => NextResponse.json({ error: "Order not found" }, { status: 404 });

/** One order's status, its number, and for a day after payment the texts on it. */
export async function GET(request: Request, ctx: Ctx) {
  const a = await authorized(request, ctx);
  if (!a) return notFound();
  return NextResponse.json({ order: await orderView(a.db, a.order) }, { headers: { "Cache-Control": "no-store" } });
}

/** { action: "pay", chain? } opens a fresh payment; { action: "signin" } emails the buyer a sign-in link. */
export async function POST(request: Request, ctx: Ctx) {
  const a = await authorized(request, ctx);
  if (!a) return notFound();
  const { db, order } = a;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const { data } = await db.auth.admin.getUserById(order.user_id);
  const email = data?.user?.email;
  if (!email) return notFound();

  if (body.action === "signin") {
    if (!checkRateLimit(`order-signin:${order.user_id}`, { limit: 4, windowMs: HOUR }).allowed) {
      return NextResponse.json({ error: "We already sent a few. Check your inbox and spam folder." }, { status: 429 });
    }
    const link = await signInLink(db, email);
    const sent = link ? await getMailer()?.({ to: email, ...signInEmail(link) }) : null;
    return sent?.sent
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: "Could not send the email. Use Forgot password on the sign-in page." }, { status: 502 });
  }

  if (!checkRateLimit(`number-order:${order.user_id}`, { limit: 10, windowMs: HOUR }).allowed) {
    return NextResponse.json({ error: "Too many checkouts, try again in an hour." }, { status: 429 });
  }
  try {
    const site = await getBrandSiteUrl(request);
    const back = (id: string) => orderPageUrl(site, id);
    const chain = body.chain && String(body.chain).toUpperCase() !== "CREDIT" ? body.chain : order.chain;
    // Still payable: same order, new payment. Otherwise a fresh order for the same thing.
    const live =
      order.status === "pending" && order.pay_url ? await handoffUrl(order.pay_url, String(chain).toUpperCase()) : null;
    if (live) await db.from("number_orders").update({ chain: String(chain).toUpperCase() }).eq("id", order.id).eq("status", "pending");
    if (live) return NextResponse.json({ order_id: order.id, token: orderToken(order.id), url: live });
    const next = await reopenOrder(
      { db },
      { userId: order.user_id, email, orderId: order.id, chain, siteUrl: site, returnUrl: back, cancelUrl: back }
    );
    const url = (await handoffUrl(next.pay_url, String(chain).toUpperCase())) ?? next.pay_url;
    return NextResponse.json({ order_id: next.id, token: orderToken(next.id), url }, { status: 201 });
  } catch (e) {
    if (e instanceof OrderError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("guest order pay error:", e);
    return NextResponse.json({ error: "Could not open the checkout. Please try again." }, { status: 500 });
  }
}
