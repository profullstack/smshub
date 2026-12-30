"use client";

import { useState } from "react";
import { CHAIN_LABELS } from "@/lib/coinpay/labels";
import { safeHandoffUrl } from "@/lib/coinpay/handoff";
import { safePayUrl } from "@/lib/managed-numbers/recovery";

const TERMS = [1, 3, 6, 12] as const;

/** Send the browser to pay; false when the address is not one we allow. */
export function goPay(url: unknown): boolean {
  const target = safeHandoffUrl(url) ?? safePayUrl(url);
  if (target) window.location.assign(target);
  return Boolean(target);
}

/** The whole purchase in one card: an email, then straight to PayPal or a crypto payment. No signup first. */
export function BuyNumber({ price, coins, paypal }: { price: number; coins: string[]; paypal: boolean }) {
  const [email, setEmail] = useState("");
  const [areaCode, setAreaCode] = useState("");
  const [months, setMonths] = useState(1);
  const [coin, setCoin] = useState(coins[0] ?? "USDC_POL");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const total = `$${(price * months).toFixed(2).replace(/\.00$/, "")}`;

  const pay = async (chain: string) => {
    setBusy(chain);
    setError(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, area_code: areaCode, months, chain, website }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Could not open the checkout. Please try again.");
      if (goPay(j.url)) return; // stay busy while the browser leaves
      throw new Error("Could not open the payment page. Please try again.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the checkout. Please try again.");
      setBusy(null);
    }
  };

  return (
    <form
      id="buy"
      onSubmit={(e) => {
        e.preventDefault();
        const by = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
        pay(by === "CRYPTO" || !paypal ? coin : "PAYPAL");
      }}
      className="scroll-mt-24 rounded-2xl border border-gray-700 bg-gray-900 p-6 text-left space-y-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-bold">Get your number</h2>
        <div>
          <span className="text-3xl font-bold">${price}</span>
          <span className="text-gray-400"> / month</span>
        </div>
      </div>

      <label className="block text-sm font-medium text-gray-300">
        Your email
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-3 text-base text-white"
        />
        <span className="mt-1 block text-xs font-normal text-gray-400">We send your number here. No password needed.</span>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-gray-300">
          How long
          <select
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2.5 text-white"
          >
            {TERMS.map((m) => (
              <option key={m} value={m}>
                {m} month{m > 1 ? "s" : ""}, ${price * m}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-300">
          Area code (optional)
          <input
            value={areaCode}
            onChange={(e) => setAreaCode(e.target.value.replace(/\D/g, "").slice(0, 3))}
            placeholder="Any"
            inputMode="numeric"
            className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2.5 text-white"
          />
        </label>
      </div>

      {/* Not for people: bots fill it in. */}
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {paypal && (
        <button
          type="submit"
          value="PAYPAL"
          disabled={busy !== null}
          className="w-full rounded-lg bg-[#ffc439] px-4 py-3 text-lg font-bold text-gray-900 hover:bg-[#f2b92f] disabled:opacity-60"
        >
          {busy === "PAYPAL" ? "Opening PayPal..." : `Pay ${total} with PayPal`}
        </button>
      )}

      <div className="flex gap-2">
        <select
          value={coin}
          onChange={(e) => setCoin(e.target.value)}
          aria-label="Coin"
          className="min-w-0 flex-1 rounded-lg border border-gray-700 bg-gray-950 px-3 py-2.5 text-sm text-white"
        >
          {coins.map((c) => (
            <option key={c} value={c}>
              {CHAIN_LABELS[c] || c}
            </option>
          ))}
        </select>
        <button
          type="submit"
          value="CRYPTO"
          disabled={busy !== null}
          className={`shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-60 ${
            paypal ? "border border-gray-600 bg-gray-800 hover:bg-gray-700" : "bg-green-600 hover:bg-green-700"
          }`}
        >
          {busy && busy !== "PAYPAL" ? "Opening..." : "Pay with crypto"}
        </button>
      </div>

      <p className="text-xs text-gray-400">
        One payment. It never renews by itself, so there is nothing to cancel.
      </p>
    </form>
  );
}
