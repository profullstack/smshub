"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { goPay } from "@/components/buy-number";
import { CHAIN_LABELS } from "@/lib/coinpay/labels";
import { formatPhoneNumber } from "@/lib/managed-numbers/expiry-email";
import type { OrderView } from "@/lib/guest-checkout";

const POLL_MS = 4000;

/** Where a buyer lands after paying: the number as soon as it exists, then its texts and codes, live. */
export function OrderClient({ id, paypal }: { id: string; paypal: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [order, setOrder] = useState<OrderView | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  // The token arrives in the fragment. Keep it for this tab and take it out of the address bar.
  useEffect(() => {
    const key = `smshub_order_${id}`;
    const fromHash = new URLSearchParams(window.location.hash.slice(1)).get("t");
    try {
      if (fromHash) sessionStorage.setItem(key, fromHash);
      const t = fromHash ?? sessionStorage.getItem(key);
      if (t) setToken(t);
      else setMissing(true);
    } catch {
      if (fromHash) setToken(fromHash);
      else setMissing(true);
    }
    if (fromHash) window.history.replaceState(null, "", window.location.pathname);
  }, [id]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/api/checkout/${id}`, { headers: { "X-Order-Token": token }, cache: "no-store" });
      if (res.status === 404) return setMissing(true);
      if (res.ok) setOrder((await res.json()).order);
    } catch {
      // Offline for a moment: the next poll tries again.
    }
  }, [id, token]);

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/checkout/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Order-Token": token ?? "" },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "That did not work. Please try again.");
      if (body.action === "signin") setNote("Sent. Check your email for the sign-in link.");
      else if (!goPay(j.url)) throw new Error("Could not open the payment page. Please try again.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That did not work. Please try again.");
    }
    setBusy(false);
  };

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => setCopied(text), () => {});
  };

  if (missing) {
    return (
      <Shell title="We can't show this order here">
        <p className="text-gray-300">
          Open it in the browser you paid in, or sign in with the email you used. We also emailed you the number.
        </p>
        <Link href="/login?next=/numbers" className="inline-block rounded-lg bg-green-600 px-5 py-3 font-semibold hover:bg-green-700">
          Sign in
        </Link>
      </Shell>
    );
  }
  if (!order) return <Shell title="Loading your order..." />;

  if (order.status === "active" && order.number) {
    const pretty = formatPhoneNumber(order.number);
    return (
      <Shell title="Your number is ready">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-green-500/40 bg-green-500/10 p-5">
          <span className="text-2xl sm:text-3xl font-bold">{pretty}</span>
          <button onClick={() => copy(order.number!)} className="rounded-lg bg-green-600 px-4 py-2 font-semibold hover:bg-green-700">
            {copied === order.number ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="text-gray-300">Use it wherever a site asks for a phone number. The text shows up right here.</p>
        {order.texts && (
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 space-y-3" aria-live="polite">
            {order.texts.length === 0 && <p className="text-gray-400">Waiting for your first text. Keep this page open.</p>}
            {order.texts.map((t) => (
              <div key={t.id} className="flex items-start justify-between gap-3">
                <p className="min-w-0 break-words">
                  <span className="text-gray-400">{t.from}</span> {t.body}
                </p>
                {t.otp && (
                  <button onClick={() => copy(t.otp!)} title="Copy code" className="shrink-0 rounded bg-green-600/20 px-3 py-1 font-mono text-lg text-green-300">
                    {copied === t.otp ? "Copied" : t.otp}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="rounded-xl border border-gray-800 p-4 space-y-3 text-sm text-gray-300">
          <p>
            Later, read your texts by signing in with your email. We sent you a link along with your number.
          </p>
          <button disabled={busy} onClick={() => post({ action: "signin" })} className="rounded-lg border border-gray-600 bg-gray-800 px-4 py-2 font-semibold hover:bg-gray-700 disabled:opacity-60">
            Email me a new sign-in link
          </button>
          {note && <p role="status">{note}</p>}
        </div>
      </Shell>
    );
  }

  if (order.status === "paid") {
    return (
      <Shell title="Payment received. Setting up your number...">
        <p className="text-gray-300">This page updates by itself. We also email you the number.</p>
      </Shell>
    );
  }

  if (order.status === "failed") {
    return (
      <Shell title="Something went wrong with this order">
        <p className="text-gray-300">
          If you paid, we will fix it or refund you. Write to{" "}
          <a className="underline" href={`mailto:support@smshub.dev?subject=Order%20${order.id}`}>support@smshub.dev</a>.
        </p>
      </Shell>
    );
  }

  const crypto = order.chain !== "PAYPAL";
  return (
    <Shell title={order.status === "expired" ? "This checkout closed before we saw a payment" : "Waiting for your payment"}>
      <p className="text-gray-300">
        {order.area_code ? `A ${order.area_code} number` : "A US number"}, {order.months} month{order.months > 1 ? "s" : ""}, $
        {order.amount_usd.toFixed(2)}. Already paid? Leave this page open: it changes as soon as the payment confirms, so
        do not pay twice.
      </p>
      <div className="flex flex-wrap gap-3">
        {paypal && (
          <button disabled={busy} onClick={() => post({ action: "pay", chain: "PAYPAL" })} className="rounded-lg bg-[#ffc439] px-5 py-3 font-bold text-gray-900 hover:bg-[#f2b92f] disabled:opacity-60">
            Pay with PayPal
          </button>
        )}
        {(crypto || !paypal) && (
          <button disabled={busy} onClick={() => post({ action: "pay", chain: crypto ? order.chain : "USDC_POL" })} className="rounded-lg border border-gray-600 bg-gray-800 px-5 py-3 font-semibold hover:bg-gray-700 disabled:opacity-60">
            Pay with {CHAIN_LABELS[crypto ? order.chain : "USDC_POL"] ?? order.chain}
          </button>
        )}
      </div>
      {note && <p role="status" className="text-sm text-yellow-200">{note}</p>}
      <Link href="/#buy" className="text-sm text-gray-400 underline">Start over with another coin or term</Link>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 space-y-6">
      <h1 className="text-3xl font-bold">{title}</h1>
      {children}
    </div>
  );
}
