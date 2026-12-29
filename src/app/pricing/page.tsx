import type { Metadata } from "next";
import Link from "next/link";
import { orderAmountUsd, priceUsdPerMonth } from "@/lib/plans";
import { CHECKOUT_WINDOW_MINUTES } from "@/lib/coinpay/window";
import { paypalEnabled } from "@/lib/coinpay/checkout";
import { PricingPlans } from "@/components/pricing-plans";

export const dynamic = "force-dynamic";

/** The terms a number can be rented for, in months. The same choices the checkout offers. */
const TERMS = [1, 3, 6, 12] as const;

export function generateMetadata(): Metadata {
  const price = priceUsdPerMonth();
  return {
    title: "Pricing | SMSHub",
    description: `A US phone number for SMS verification codes is $${price} a month. Bring your own Twilio or Telnyx number for free.`,
    alternates: { canonical: "/pricing" },
  };
}

export default function PricingPage() {
  const price = priceUsdPerMonth();
  const paypal = paypalEnabled();

  return (
    <div className="max-w-4xl mx-auto px-4 py-16 space-y-12">
      <section className="text-center space-y-6">
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight">Pricing</h1>
        <p className="text-lg text-gray-400 max-w-2xl mx-auto">
          A US phone number is <strong className="text-white">${price} a month</strong>. Using your own Twilio or
          Telnyx number is free.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link
            href="/numbers"
            className="px-8 py-3 bg-green-600 hover:bg-green-700 rounded-lg font-semibold text-lg transition-colors"
          >
            Rent a number · ${price}/mo
          </Link>
          <Link
            href="/login?next=/numbers"
            className="px-8 py-3 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg font-semibold text-lg transition-colors"
          >
            I have an account
          </Link>
        </div>
      </section>

      <PricingPlans price={price} />

      <section className="space-y-3 text-gray-300 max-w-3xl mx-auto">
        <h2 className="text-2xl font-semibold text-white">What a rented number costs</h2>
        <p>You pay once for the term you pick. Nothing renews on its own and there is no card on file.</p>
        <table className="w-full text-left border border-gray-800 rounded-lg overflow-hidden">
          <thead className="bg-gray-900 text-gray-400 text-sm">
            <tr>
              <th className="px-4 py-2 font-medium">Term</th>
              <th className="px-4 py-2 font-medium">You pay</th>
            </tr>
          </thead>
          <tbody>
            {TERMS.map((months) => (
              <tr key={months} className="border-t border-gray-800">
                <td className="px-4 py-2">
                  {months} {months === 1 ? "month" : "months"}
                </td>
                <td className="px-4 py-2 font-semibold text-white">${orderAmountUsd(months)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="space-y-3 text-gray-300 max-w-3xl mx-auto">
        <h2 className="text-2xl font-semibold text-white">How paying works</h2>
        <ol className="list-decimal pl-6 space-y-2">
          <li>Create a free account with your email and confirm it.</li>
          <li>On the Numbers page pick an area code (or take any) and a term, then press Pay.</li>
          <li>
            Pay on CoinPay&apos;s checkout page with USDC, USDT, BTC, ETH, SOL or POL
            {paypal ? ", or with PayPal" : ""}. For crypto, send the exact amount shown, on the network you picked,
            within {CHECKOUT_WINDOW_MINUTES} minutes.
          </li>
          <li>Your number is set up as soon as the payment confirms, and its texts arrive in your inbox.</li>
        </ol>
        <p>
          If the checkout page closes first, start a new checkout from the Numbers page; coins you already sent are
          still credited.
        </p>
      </section>

      <section className="space-y-3 text-gray-300 max-w-3xl mx-auto">
        <h2 className="text-2xl font-semibold text-white">Before you pay</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>Rented numbers receive texts. They do not send texts or take calls.</li>
          <li>
            Some services refuse virtual (VoIP) numbers for sign-up codes. We cannot promise that any particular
            site will accept the number or send to it.
          </li>
          <li>Numbers are US only for now.</li>
          <li>
            More detail:{" "}
            <Link href="/verification-numbers" className="text-blue-400 hover:text-blue-300">
              a phone number for SMS verification codes
            </Link>{" "}
            and our{" "}
            <Link href="/terms" className="text-blue-400 hover:text-blue-300">
              terms
            </Link>
            .
          </li>
        </ul>
      </section>

      <div className="text-center">
        <Link
          href="/numbers"
          className="inline-block px-8 py-3 bg-green-600 hover:bg-green-700 rounded-lg font-semibold text-lg transition-colors"
        >
          Rent a number · ${price}/mo
        </Link>
      </div>
    </div>
  );
}
