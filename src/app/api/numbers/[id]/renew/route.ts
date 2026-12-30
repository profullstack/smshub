import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { resolveUser } from "@/lib/request-user";
import { createOrder, OrderError } from "@/lib/managed-numbers/service";
import { getBrandSiteUrl } from "@/lib/brand-server";
import { handoffUrl } from "@/lib/coinpay/checkout";
import { sourceFromRequest } from "@/lib/attribution";

/** Extend a rented number: { months?, chain? } -> an order with a CoinPay pay_url. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await resolveUser(request);
  if ("error" in who) return NextResponse.json({ error: who.error }, { status: who.status });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const order = await createOrder(
      { db: createServiceClient() },
      {
        userId: who.user.userId,
        email: who.user.email,
        kind: "renew",
        phoneNumberId: id,
        months: body.months,
        chain: body.chain,
        siteUrl: await getBrandSiteUrl(request),
        source: sourceFromRequest(request),
      }
    );
    // Browsers skip CoinPay's method picker; the CLI, API and MCP keep pay_url.
    const go_url =
      who.user.via === "session" && order.status === "pending" ? await handoffUrl(order.pay_url, order.chain) : null;
    return NextResponse.json({ order, ...(go_url ? { go_url } : {}) }, { status: 201 });
  } catch (e) {
    if (e instanceof OrderError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("renew number error:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
