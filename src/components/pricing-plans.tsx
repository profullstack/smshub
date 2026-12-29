import Link from "next/link";
import { PLANS } from "@/lib/plans";

/**
 * The two ways to use SMSHub, with the price on the card. Shared by the home
 * page and /pricing so the two can never quote different numbers.
 */
export function PricingPlans({ price }: { price: number }) {
  return (
    <div className="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
      <PricingCard
        name="Free"
        price="$0"
        period="/mo"
        features={[
          "Bring your own Twilio or Telnyx",
          `${PLANS.free.byoNumbers} phone numbers`,
          `${PLANS.free.apiKeys} API keys, ${PLANS.free.webhooks} webhook`,
          "Web, PWA, desktop, API, CLI, MCP",
        ]}
        cta="Get Started"
        href="/register"
      />
      <PricingCard
        name="Rented number"
        price={`$${price}`}
        period="/mo per number"
        features={[
          "A US number for SMS and verification codes",
          "Codes in your inbox, API, CLI and MCP",
          "Pay with crypto through CoinPay, 1 to 12 months",
          `Unlocks Pro: ${PLANS.pro.byoNumbers} numbers, ${PLANS.pro.apiKeys} API keys, AI replies`,
        ]}
        cta="Rent a number"
        href="/numbers"
        featured
      />
    </div>
  );
}

function PricingCard({
  name,
  price,
  period,
  features,
  cta,
  href,
  featured = false,
}: {
  name: string;
  price: string;
  period: string;
  features: string[];
  cta: string;
  href: string;
  featured?: boolean;
}) {
  return (
    <div
      className={`rounded-xl p-6 border ${
        featured
          ? "bg-blue-600/10 border-blue-600/30"
          : "bg-gray-900 border-gray-800"
      }`}
    >
      {featured && (
        <div className="text-xs font-semibold text-blue-400 uppercase tracking-wide mb-2">
          For verification codes
        </div>
      )}
      <h3 className="text-lg font-semibold">{name}</h3>
      <div className="mt-2 mb-4">
        <span className="text-4xl font-bold">{price}</span>
        <span className="text-gray-400">{period}</span>
      </div>
      <ul className="space-y-2 mb-6">
        {features.map((f) => (
          <li key={f} className="text-sm text-gray-300 flex items-center gap-2">
            <span className="text-green-400">✓</span> {f}
          </li>
        ))}
      </ul>
      <Link
        href={href}
        className={`block text-center py-2 rounded-lg font-medium transition-colors ${
          featured
            ? "bg-blue-600 hover:bg-blue-700"
            : "bg-gray-800 hover:bg-gray-700 border border-gray-700"
        }`}
      >
        {cta}
      </Link>
    </div>
  );
}
