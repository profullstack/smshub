import { beforeEach, describe, expect, it, vi } from "vitest";

const { createOrder, findOrCreateBuyer, handoffUrl } = vi.hoisted(() => ({
  createOrder: vi.fn(),
  findOrCreateBuyer: vi.fn(async () => "u1"),
  handoffUrl: vi.fn(async (): Promise<string | null> => "https://www.paypal.com/checkoutnow?token=T"),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/brand-server", () => ({ getBrandSiteUrl: async () => "https://smshub.dev" }));
vi.mock("@/lib/coinpay/checkout", async (orig) => ({ ...(await orig<object>()), handoffUrl }));
vi.mock("@/lib/managed-numbers/service", async (orig) => ({ ...(await orig<object>()), createOrder }));
vi.mock("@/lib/guest-checkout", async (orig) => ({ ...(await orig<object>()), findOrCreateBuyer }));

import { POST } from "../route";
import { OrderError } from "@/lib/managed-numbers/service";
import { resetRateLimitStore } from "@/lib/rate-limit";

const post = (body: unknown) =>
  POST(new Request("https://smshub.dev/api/checkout", { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
    createOrder.mockImplementation(async (_d, i) => ({ id: "o1", chain: i.chain ?? "USDC_POL", pay_url: "https://coinpayportal.com/checkout/cs_x" }));
  });

  it("needs only an email and answers with PayPal's page", async () => {
    const res = await post({ email: "Buyer@Example.com", chain: "PAYPAL", months: 3, area_code: "415" });
    expect(res.status).toBe(201);
    expect((await res.json()).url).toContain("paypal.com");
    const input = createOrder.mock.calls[0][1];
    expect(input).toMatchObject({ userId: "u1", email: "buyer@example.com", months: 3, areaCode: "415", chain: "PAYPAL" });
    expect(input.returnUrl("o1")).toMatch(/^https:\/\/smshub\.dev\/order\/o1#t=[0-9a-f]{64}$/);
  });

  it("falls back to CoinPay's own page when the handoff fails", async () => {
    handoffUrl.mockResolvedValueOnce(null);
    expect((await (await post({ email: "a@b.co" })).json()).url).toBe("https://coinpayportal.com/checkout/cs_x");
  });

  it("never spends the store credit of whoever owns the address", async () => {
    await post({ email: "a@b.co", chain: "credit" });
    expect(createOrder.mock.calls[0][1].chain).toBeUndefined();
  });

  it("refuses a bad email and a filled honeypot before touching any account", async () => {
    expect((await post({ email: "nope" })).status).toBe(400);
    expect((await post({ email: "a@b.co", website: "x" })).status).toBe(400);
    expect(findOrCreateBuyer).not.toHaveBeenCalled();
  });

  it("limits checkouts per address", async () => {
    const codes = [];
    for (let i = 0; i < 9; i++) codes.push((await post({ email: "a@b.co" })).status);
    expect(codes.slice(0, 8).every((c) => c === 201)).toBe(true);
    expect(codes[8]).toBe(429);
  });

  it("does not say how many numbers the address holds", async () => {
    createOrder.mockRejectedValueOnce(new OrderError("You can rent up to 5 numbers at once", 403));
    const res = await post({ email: "a@b.co" });
    expect(res.status).toBe(403);
    expect((await res.json()).error).not.toContain("5");
  });
});
