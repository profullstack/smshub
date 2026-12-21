import { describe, it, expect, vi, afterEach } from "vitest";
import { cryptoMention } from "../crypto-content";
import { sendSMS } from "../index";

describe("cryptoMention", () => {
  it.each([
    "CoinPay vault is LOCKED (expired): payments are not forwarding",
    "CoinPay gas relayer is EMPTY on a chain: payments cannot settle",
    "Send 0.1 BTC to claim",
    "your Bitcoin is ready",
    "USDC payout sent",
    "new stablecoin listing",
    "Your wallet was funded",
    "ETH gas is high",
    "crypto alert",
    "Cryptocurrency news",
    "x402 gateway down",
    "b1dz fill: bought 3",
    "on-chain settlement failed",
    "coin\u200bpay webhooks are down",
  ])("flags %j", (text) => {
    expect(cryptoMention(text)).not.toBeNull();
  });

  it.each([
    "backup failed on dev2",
    "disk 91%",
    "Your verification code is 482913",
    "ThreatCrush CRITICAL on dev2: ssh login from 203.0.113.9",
    "cryptographic key rotated",
    "API token expires tomorrow",
    "methodology review at 3",
    "smshub key vault is locked",
    "",
  ])("leaves %j alone", (text) => {
    expect(cryptoMention(text)).toBeNull();
  });

  it("handles a missing body", () => {
    expect(cryptoMention(null)).toBeNull();
    expect(cryptoMention(undefined)).toBeNull();
  });
});

describe("sendSMS crypto guard", () => {
  afterEach(() => vi.restoreAllMocks());

  it("never hands Telnyx a text that mentions crypto", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const res = await sendSMS({
      to: "+14155550123",
      from: "+18885550100",
      body: "SMSHub alert: CoinPay vault is LOCKED Reply STOP to opt out.",
      provider: "telnyx",
      credentials: { apiKey: "KEY" },
    });
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/crypto/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("still sends ordinary texts over Telnyx", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValue({ ok: true, json: async () => ({ data: { id: "m1" } }) } as Response);
    const res = await sendSMS({
      to: "+14155550123",
      from: "+18885550100",
      body: "disk 91%",
      provider: "telnyx",
      credentials: { apiKey: "KEY" },
    });
    expect(res).toMatchObject({ success: true, messageId: "m1" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
