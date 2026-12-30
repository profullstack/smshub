import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/__tests__/fake-db";
import { cleanEmail, findOrCreateBuyer, orderPageUrl, orderToken, orderView, validOrderToken } from "../guest-checkout";
import { handoffUrl } from "../coinpay/checkout";
import { safeHandoffUrl } from "../coinpay/handoff";
import { numberReadyEmail } from "../managed-numbers/ready-email";
import type { NumberOrder } from "../managed-numbers/service";

const env = { SUPABASE_SERVICE_ROLE_KEY: "test-key" } as unknown as NodeJS.ProcessEnv;
const ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SESSION = "https://coinpayportal.com/checkout/cs_OcwlCG3OxRzjRAKMIQRQII1O";
const answer = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("order tokens", () => {
  it("open only their own order, and ride in the fragment", () => {
    const t = orderToken(ID, env);
    expect(validOrderToken(ID, t, env)).toBe(true);
    expect(validOrderToken(OTHER, t, env)).toBe(false);
    for (const bad of [null, "", "zz", t.slice(1), t.toUpperCase() + "0"]) expect(validOrderToken(ID, bad, env)).toBe(false);
    expect(new URL(orderPageUrl("https://smshub.dev", ID, env)).search).toBe("");
  });
});

describe("cleanEmail", () => {
  it("normalizes real addresses and refuses the rest", () => {
    expect(cleanEmail("  Me+sms@Example.CO.uk ")).toBe("me+sms@example.co.uk");
    for (const bad of ["", "x", "a@b", "a b@c.com", "a@c.com,b@c.com", "<a@c.com>", null, {}]) expect(cleanEmail(bad)).toBeNull();
  });
});

describe("handoff to the payment page", () => {
  it("sends a PayPal buyer to PayPal's approve page", async () => {
    const url = "https://www.paypal.com/checkoutnow?token=ABC";
    const f = answer({ success: true, redirect_url: url });
    expect(await handoffUrl(SESSION, "PAYPAL", f)).toBe(url);
    expect(f).toHaveBeenCalledWith(
      "https://coinpayportal.com/api/checkout/sessions/cs_OcwlCG3OxRzjRAKMIQRQII1O/select",
      expect.objectContaining({ body: JSON.stringify({ method: "PAYPAL" }) })
    );
  });

  it("falls back (null) on an error, a foreign redirect or a non-session pay url", async () => {
    expect(await handoffUrl(SESSION, "PAYPAL", answer({ success: false }, 423))).toBeNull();
    expect(await handoffUrl(SESSION, "PAYPAL", answer({ success: true, redirect_url: "https://evil.example/pay/1" }))).toBeNull();
    expect(await handoffUrl("https://coinpayportal.com/pay/abc", "BTC", answer({ success: true }))).toBeNull();
    expect(await handoffUrl(null, "BTC", answer({}))).toBeNull();
  });

  it("refuses look-alike hosts", () => {
    for (const u of ["http://www.paypal.com/checkoutnow", "https://www.paypal.com.evil.io/checkoutnow", "https://a@www.paypal.com/checkoutnow", "https://www.paypal.com/signin", "javascript:alert(1)"])
      expect(safeHandoffUrl(u)).toBeNull();
  });
});

describe("findOrCreateBuyer", () => {
  const dbWith = (createUser: unknown, generateLink: unknown) =>
    ({ auth: { admin: { createUser: async () => createUser, generateLink: async () => generateLink } } }) as unknown as SupabaseClient;

  it("makes an account, or finds the one already there", async () => {
    expect(await findOrCreateBuyer(dbWith({ data: { user: { id: "new" } } }, {}), "a@b.co")).toBe("new");
    const taken = { data: { user: null }, error: { message: "exists" } };
    expect(await findOrCreateBuyer(dbWith(taken, { data: { user: { id: "old" } } }), "a@b.co")).toBe("old");
    await expect(findOrCreateBuyer(dbWith(taken, { data: { user: null } }), "a@b.co")).rejects.toThrow("exists");
  });
});

describe("orderView", () => {
  let fdb: FakeDb;
  const paid = "2026-12-30T00:00:00.000Z";
  const order = { id: ID, user_id: "u1", status: "active", phone_number_id: "pn1", number: "+14155550142", months: 1, amount_usd: "5.00", chain: "PAYPAL", area_code: null, paid_at: paid, created_at: paid } as unknown as NumberOrder;

  beforeEach(() => {
    fdb = new FakeDb();
    fdb.tables = {
      phone_numbers: [{ id: "pn1", user_id: "u1" }],
      conversations: [{ id: "c1", user_id: "u1", phone_number_id: "pn1", contacts: { phone: "22395" } }],
      messages: [{ id: "m1", conversation_id: "c1", direction: "inbound", body: "Your code is 482913", created_at: "2026-12-30T00:05:00.000Z" }],
    };
  });
  afterEach(() => vi.restoreAllMocks());

  it("shows the texts for a day after payment, then stops", async () => {
    const db = fdb as unknown as SupabaseClient;
    const soon = await orderView(db, order, new Date("2026-12-30T01:00:00Z"));
    expect(soon.texts).toHaveLength(1);
    expect(soon.texts?.[0].otp).toBe("482913");
    expect(soon).not.toHaveProperty("user_id");
    expect((await orderView(db, order, new Date("2026-12-31T00:00:01Z"))).texts).toBeNull();
  });

  it("shows no texts before the number is active", async () => {
    const v = await orderView(fdb as unknown as SupabaseClient, { ...order, status: "paid" }, new Date(paid));
    expect(v.texts).toBeNull();
  });
});

describe("numberReadyEmail", () => {
  it("leads with the number and never leaves the buyer without a way in", () => {
    const m = numberReadyEmail({ number: "+14155550142", expiresAt: "2027-01-30T00:00:00Z", amountUsd: 5, link: null });
    expect(m.subject).toContain("+1 (415) 555-0142");
    expect(m.text).toContain("/login?next=/numbers");
    expect(m.text).toContain("January 30, 2027");
  });
});
