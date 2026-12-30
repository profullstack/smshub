import Link from "next/link";
import { WaitlistForm } from "@/components/waitlist-form";
import { priceUsdPerMonth } from "@/lib/plans";
import { managedMode } from "@/lib/telnyx/numbers";
import { paypalEnabled } from "@/lib/coinpay/checkout";
import { CHECKOUT_WINDOW_MINUTES } from "@/lib/coinpay/window";
import { SisterSimLink } from "@/components/sister-sim-link";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Rent a phone number for SMS and verification codes | SMSHub",
  alternates: { canonical: "/phonenumbers" },
  description:
    "Rent a US phone number, receive SMS and one-time codes in your inbox, by API, CLI or MCP. No signup form.",
};

export default function PhoneNumbersPage() {
  const price = priceUsdPerMonth();
  const open = managedMode() === "live";
  const payWith = paypalEnabled() ? "PayPal or crypto" : "crypto";

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-16">
      <div className="max-w-lg w-full text-center space-y-8">
        <div className="space-y-4">
          <div className="text-6xl">📱</div>
          <h1 className="text-4xl font-bold text-white">Rent a number</h1>
          <p className="text-xl text-gray-400">
            A US number that receives texts and verification codes, ${price}/month.
          </p>
          {open && (
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Link
                href="/#buy"
                className="inline-flex items-center justify-center rounded-xl bg-green-600 px-6 py-3 font-semibold text-white transition-colors hover:bg-green-700"
              >
                Get a number, ${price}
              </Link>
              <Link
                href="/verification-numbers"
                className="inline-flex items-center justify-center rounded-xl border border-gray-700 bg-gray-800 px-6 py-3 font-semibold text-white transition-colors hover:bg-gray-700"
              >
                How it works
              </Link>
            </div>
          )}
          {open && (
            <p className="text-sm text-gray-500">
              Type your email, pick 1 to 12 months and pay with {payWith}. The number is set up as soon as the payment
              confirms.
            </p>
          )}
        </div>

        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-8 space-y-4 text-left">
          <Feature emoji="📥" title="Codes land in your inbox" desc="Texts appear the moment they arrive, with the one-time code pulled out." />
          <Feature emoji="🪙" title={`Pay with ${payWith}`} desc="One payment for the months you pick. It never renews by itself." />
          <Feature emoji="⚡" title="Ready on payment" desc="The number is set up as soon as the payment confirms. Renew any time before it expires." />
          <Feature emoji="🤖" title="API, CLI and MCP" desc="Wait for a code from a script, a terminal or an AI agent with one call." />
          <Feature
            emoji="⏱️"
            title="Paying with crypto?"
            desc={`CoinPay shows an exact amount and address, and the payment page stays open for ${CHECKOUT_WINDOW_MINUTES} minutes. USDC on Polygon is the cheapest to send.`}
          />
          <Feature emoji="ℹ️" title="Receive only" desc="Rented numbers receive texts. Some services refuse virtual numbers for sign-up codes." />
        </div>

        <div className="space-y-4">
          <Link
            href={open ? "/#buy" : "/pricing"}
            className="inline-flex items-center justify-center rounded-xl bg-green-600 px-6 py-3 font-semibold text-white transition-colors hover:bg-green-700"
          >
            {open ? "Get a number" : "See plans"}
          </Link>
          {!open && (
            <>
              <p className="text-sm text-gray-500">Opening soon. Get an email when it does:</p>
              <WaitlistForm product="managed-numbers" />
            </>
          )}
          <p className="text-sm text-gray-500">
            Already have Twilio or Telnyx? <Link href="/settings" className="underline">Bring your own number</Link>.
          </p>
          <p className="text-xs text-gray-600">
            <SisterSimLink />
          </p>
        </div>

        <div className="pt-4 border-t border-gray-800">
          <Link href="/" className="text-sm text-gray-500 hover:text-gray-300 transition-colors">
            ← Back to SMSHub
          </Link>
        </div>
      </div>
    </div>
  );
}

function Feature({ emoji, title, desc }: { emoji: string; title: string; desc: string }) {
  return (
    <div className="flex gap-3 items-start">
      <span className="text-xl mt-0.5">{emoji}</span>
      <div>
        <div className="font-medium text-white">{title}</div>
        <div className="text-sm text-gray-400">{desc}</div>
      </div>
    </div>
  );
}
