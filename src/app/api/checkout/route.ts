import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { createOrder, OrderError } from "@/lib/managed-numbers/service";
import { getBrandSiteUrl } from "@/lib/brand-server";
import { sourceFromRequest } from "@/lib/attribution";
import { checkRateLimit } from "@/lib/rate-limit";
import { handoffUrl } from "@/lib/coinpay/checkout";
import { cleanEmail, findOrCreateBuyer, orderPageUrl, orderToken } from "@/lib/guest-checkout";

const HOUR = 60 * 60 * 1000;

/**
 * Buy a number with only an email: { email, area_code?, months?, chain? } ->
 * { order_id, token, url }, where url is PayPal or CoinPay's pay page. Public.
 * The answer is the same whether or not the address already has an account.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  // Honeypot: a field people never see.
  if (body.website) return NextResponse.json({ error: "Checkout failed" }, { status: 400 });
  const email = cleanEmail(body.email);
  if (!email) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const allowed =
    checkRateLimit(`guest-checkout-ip:${ip}`, { limit: 15, windowMs: HOUR }).allowed &&
    checkRateLimit(`guest-checkout-email:${email}`, { limit: 8, windowMs: HOUR }).allowed;
  if (!allowed) return NextResponse.json({ error: "Too many checkouts, try again in an hour." }, { status: 429 });

  try {
    const db = createServiceClient();
    const site = await getBrandSiteUrl(request);
    const userId = await findOrCreateBuyer(db, email);
    const back = (id: string) => orderPageUrl(site, id);
    const order = await createOrder(
      { db },
      {
        userId,
        email,
        kind: "new",
        areaCode: body.area_code,
        months: body.months,
        // Store credit belongs to whoever can sign in, never to whoever types the address.
        chain: String(body.chain ?? "").trim().toUpperCase() === "CREDIT" ? undefined : body.chain,
        siteUrl: site,
        source: sourceFromRequest(request),
        returnUrl: back,
        cancelUrl: back,
      }
    );
    const url = (await handoffUrl(order.pay_url, order.chain)) ?? order.pay_url;
    return NextResponse.json({ order_id: order.id, token: orderToken(order.id), url }, { status: 201 });
  } catch (e) {
    if (e instanceof OrderError) {
      const error =
        e.status === 403 ? "You have too many checkouts or numbers open. Finish one, or try again in an hour." : e.message;
      return NextResponse.json({ error }, { status: e.status });
    }
    console.error("guest checkout error:", e);
    return NextResponse.json({ error: "Could not open the checkout. Please try again." }, { status: 500 });
  }
}
