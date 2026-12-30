import Link from "next/link";
import { BuyNumber } from "@/components/buy-number";
import { SisterSimLink } from "@/components/sister-sim-link";
import { StationHome } from "@/components/station/station-home";
import { getBrand } from "@/lib/brand-server";
import { availableChains, coinpayConfig, paypalEnabled } from "@/lib/coinpay/checkout";
import { priceUsdPerMonth } from "@/lib/plans";

export const dynamic = "force-dynamic";

export const metadata = { alternates: { canonical: "/" } };

export default async function LandingPage() {
  if ((await getBrand()).id === "numberstation") return <StationHome />;
  const price = priceUsdPerMonth();
  const paypal = paypalEnabled();
  const coins = await availableChains(coinpayConfig());
  const payWith = paypal ? "PayPal or crypto" : "crypto";

  return (
    <div>
      <section className="px-4 py-12 lg:py-20">
        <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-8 lg:grid-cols-[1.15fr_1fr]">
          <div className="space-y-6">
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
              Your own US phone number, for texts and codes
            </h1>
            <p className="text-lg text-gray-300 sm:text-xl">
              Give it to a site instead of your personal number. The text shows up on this website, with the code ready
              to copy. ${price} for a month.
            </p>
            <ul className="space-y-2 text-gray-200">
              {[
                "Private: nobody else uses your number while you have it",
                "Nothing to install: no SIM card, no app",
                `Pay once with ${payWith}, and it never renews by itself`,
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <span aria-hidden="true" className="text-green-400">✓</span>
                  {t}
                </li>
              ))}
            </ul>
          </div>
          {/* Second on a phone, so the pay button comes before the example. */}
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
            <BuyNumber price={price} coins={coins} paypal={paypal} />
          </div>
          <ExampleText />
        </div>
      </section>

      <section className="border-t border-gray-800 px-4 py-16">
        <div className="mx-auto max-w-5xl">
          <h2 className="text-3xl font-bold">How it works</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            <Step n={1} title={`Pay $${price}`}>
              Type your email and pay with {payWith}. There is no signup form.
            </Step>
            <Step n={2} title="Get your number">
              It appears on your screen once the payment confirms. We email it to you too.
            </Step>
            <Step n={3} title="Read your texts">
              Enter the number on any site that asks for one. The text and its code show up on your page.
            </Step>
          </ol>
        </div>
      </section>

      <section className="border-t border-gray-800 bg-gray-900/50 px-4 py-16">
        <div className="mx-auto grid max-w-5xl gap-10 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold">What you get</h2>
            <List
              mark="✓"
              tone="text-green-400"
              items={[
                "One real US phone number, in the area code you pick when it is available",
                "Every text it receives, kept in your inbox",
                "The code pulled out of each text, with one click to copy",
                "An email before your time runs out, so you can keep the number",
              ]}
            />
          </div>
          <div>
            <h2 className="text-2xl font-bold">What it does not do</h2>
            <List
              mark="✕"
              tone="text-gray-400"
              items={[
                "It does not send texts or take calls",
                "It is not a SIM number. Some sites refuse virtual numbers, and we cannot promise any one site will accept it",
                "It is US only for now",
              ]}
            />
            <p className="mt-4 text-sm text-gray-400">
              <SisterSimLink />
            </p>
          </div>
        </div>
      </section>

      <section className="border-t border-gray-800 px-4 py-16">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-3xl font-bold">Questions</h2>
          <div className="mt-6 divide-y divide-gray-800 border-y border-gray-800">
            <Faq q="How fast do I get the number?">
              It is set up as soon as your payment confirms.{" "}
              {paypal && "PayPal confirms when you finish paying. "}Crypto depends on the coin&apos;s network.
            </Faq>
            <Faq q="Will it work for the site I need?">
              Often, but not always. Some sites check for virtual numbers and refuse them, and their rules change. If one
              specific site is your only reason to buy, start with one month.
            </Faq>
            <Faq q="Can I keep the number?">
              Yes. Renew it for ${price} a month for as long as you like. If you stop, it is released after a 3-day grace
              period and may go to someone else, so move important accounts off it first.
            </Faq>
            <Faq q="What if I pay and get no number?">
              We fix it or refund you. Write to{" "}
              <a href="mailto:support@smshub.dev" className="underline">support@smshub.dev</a>.
            </Faq>
            <Faq q="Is there anything I can't use it for?">
              Use it for your own accounts. Fraud, creating accounts in bulk and getting around bans are against our{" "}
              <Link href="/terms" className="underline">terms</Link>.
            </Faq>
          </div>
          <a
            href="#buy"
            className="mt-10 inline-block rounded-lg bg-green-600 px-8 py-3 text-lg font-semibold transition-colors hover:bg-green-700"
          >
            Get a number, ${price}
          </a>
        </div>
      </section>

      <section id="api" className="border-t border-gray-800 px-4 py-12">
        <div className="mx-auto max-w-5xl text-gray-300">
          <h2 className="text-xl font-semibold text-white">Developers</h2>
          <p className="mt-2 max-w-2xl">
            Read codes from a script or an AI agent with the <Link href="/docs/api" className="underline">API</Link>,{" "}
            <Link href="/docs/cli" className="underline">CLI</Link> or <Link href="/agents" className="underline">MCP server</Link>.
            Already have a Twilio or Telnyx number? <Link href="/register" className="underline">Connect it for free</Link>.
          </p>
        </div>
      </section>
    </div>
  );
}

/** What the buyer will see, so "a number for texts" is not left to the imagination. */
function ExampleText() {
  return (
    <figure className="max-w-md rounded-2xl border border-gray-800 bg-gray-900 p-4">
      <figcaption className="text-sm text-gray-400">Example: a text arriving on your number</figcaption>
      <div className="mt-2 text-xl font-semibold">+1 (415) 555-0142</div>
      <div className="mt-3 flex items-center justify-between gap-4 rounded-xl bg-gray-800 p-3">
        <p className="text-sm text-gray-200">Your verification code is 482913</p>
        <span className="rounded bg-green-600/20 px-3 py-1 font-mono text-lg text-green-300">482913</span>
      </div>
    </figure>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li>
      <div className="text-lg font-semibold">
        {n}. {title}
      </div>
      <p className="mt-2 text-gray-300">{children}</p>
    </li>
  );
}

function List({ items, mark, tone }: { items: string[]; mark: string; tone: string }) {
  return (
    <ul className="mt-4 space-y-3 text-gray-200">
      {items.map((t) => (
        <li key={t} className="flex gap-3">
          <span aria-hidden="true" className={tone}>{mark}</span>
          {t}
        </li>
      ))}
    </ul>
  );
}

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className="group py-4">
      <summary className="cursor-pointer font-semibold">{q}</summary>
      <p className="mt-2 text-gray-300">{children}</p>
    </details>
  );
}
