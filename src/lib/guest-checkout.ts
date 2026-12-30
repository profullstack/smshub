/**
 * Buying a number with nothing but an email address.
 *
 * The account is made (or found) from the email, the order is opened on it, and
 * the buyer goes straight to pay. They are NOT signed in: knowing an address does
 * not prove it is yours. What they get is an order token, which opens
 * that one order (and, for a day, the texts on the number it bought). Signing in
 * takes the link we email to the address.
 */

import { createHmac, timingSafeEqual } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { numberMessages, type InboundText } from "@/lib/managed-numbers/api";
import type { NumberOrder } from "@/lib/managed-numbers/service";

/** How long an order token also shows the number's texts. After that, sign in. */
export const TEXTS_WINDOW_HOURS = 24;

function secret(env: NodeJS.ProcessEnv): string {
  const s = env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!s) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return s;
}

export function orderToken(orderId: string, env: NodeJS.ProcessEnv = process.env): string {
  return createHmac("sha256", secret(env)).update(`smshub:order-view:v1:${orderId}`).digest("hex");
}

export function validOrderToken(orderId: string, token: unknown, env: NodeJS.ProcessEnv = process.env): boolean {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return false;
  return timingSafeEqual(Buffer.from(token, "hex"), Buffer.from(orderToken(orderId, env), "hex"));
}

/** The token rides in the fragment, so it is never sent to a server or logged by one. */
export function orderPageUrl(site: string, orderId: string, env: NodeJS.ProcessEnv = process.env): string {
  return `${site}/order/${orderId}#t=${orderToken(orderId, env)}`;
}

export function cleanEmail(raw: unknown): string | null {
  const e = String(raw ?? "").trim().toLowerCase();
  return e.length <= 254 && /^[^\s@<>"',;:()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e) ? e : null;
}

/** The account for this address, made unconfirmed and without a password when there is none. */
export async function findOrCreateBuyer(db: SupabaseClient, email: string): Promise<string> {
  const made = await db.auth.admin.createUser({ email, email_confirm: false, user_metadata: { signup: "checkout" } });
  if (made.data?.user) return made.data.user.id;
  // Already registered. generateLink is the one admin call that looks a user up by email; the link is discarded.
  const found = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (found.data?.user) return found.data.user.id;
  throw new Error(`could not make an account: ${made.error?.message ?? found.error?.message ?? "unknown"}`);
}

export interface OrderView {
  id: string;
  status: NumberOrder["status"];
  number: string | null;
  area_code: string | null;
  months: number;
  amount_usd: number;
  chain: string;
  created_at: string;
  /** Null when texts are not shown here (not active yet, or the window is over). */
  texts: InboundText[] | null;
}

export async function loadOrder(db: SupabaseClient, id: string): Promise<NumberOrder | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await db.from("number_orders").select("*").eq("id", id).maybeSingle();
  return (data as NumberOrder | null) ?? null;
}

export async function orderView(db: SupabaseClient, o: NumberOrder, now: Date = new Date()): Promise<OrderView> {
  const fresh = now.getTime() - new Date(o.paid_at ?? o.created_at).getTime() < TEXTS_WINDOW_HOURS * 3600_000;
  const texts =
    o.status === "active" && o.phone_number_id && fresh
      ? await numberMessages(db, o.user_id, o.phone_number_id, { since: o.paid_at, limit: 10 })
      : null;
  return {
    id: o.id,
    status: o.status,
    number: o.number,
    area_code: o.area_code,
    months: o.months,
    amount_usd: Number(o.amount_usd),
    chain: o.chain,
    created_at: o.created_at,
    texts,
  };
}
