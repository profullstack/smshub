import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { composeHref, formatPhone, parsePhoneUri } from "@/lib/phone-uri";
import { PhoneLinkHandlerButton } from "@/components/phone-link-handler-button";

export const metadata: Metadata = {
  title: "Call or text — smshub",
  description: "Open a tel: or sms: link with smshub: text from your smshub number, or call and text from your phone.",
  robots: { index: false },
};

/**
 * The handler for tel: and sms: links: navigator.registerProtocolHandler sends
 * `/handle?uri=sms%3A%2B1...` here, and TronBrowser forwards clicks the same way.
 *
 * An sms: link from someone signed in with a line goes straight to New Message,
 * prefilled. Everything else gets this page: the number, "text it from smshub",
 * "use your phone" (the original link, which TronBrowser leaves alone here via
 * data-tron-native) and, with no line yet, how to get one.
 */
export default async function HandlePhoneLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ uri?: string | string[] }>;
}) {
  const { uri } = await searchParams;
  const link = parsePhoneUri(Array.isArray(uri) ? uri[0] : uri);

  if (!link) {
    return (
      <Shell>
        <h1 className="text-3xl font-bold">Phone links</h1>
        <p className="text-gray-400">
          smshub opens <code>tel:</code> and <code>sms:</code> links: texts go out from your smshub number, and calls hand
          over to your phone.
        </p>
        <PhoneLinkHandlerButton />
      </Shell>
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let hasLine = false;
  if (user) {
    const { count } = await supabase
      .from("phone_numbers")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("status", "active");
    hasLine = (count ?? 0) > 0;
  }

  const compose = link.e164 ? composeHref(link) : null;
  if (link.kind === "sms" && hasLine && compose) redirect(compose);

  const shown = link.e164 ? formatPhone(link.e164) : link.raw;
  const native = `${link.kind}:${link.e164 ?? link.raw}${link.body ? `?body=${encodeURIComponent(link.body)}` : ""}`;
  const textHere = compose ? (user ? compose : `/login?next=${encodeURIComponent(compose)}`) : null;

  return (
    <Shell>
      <p className="text-sm uppercase tracking-wide text-gray-500">{link.kind === "tel" ? "Call" : "Text"}</p>
      <h1 className="text-4xl font-bold tabular-nums">{shown}</h1>
      {link.body ? <p className="text-gray-300 whitespace-pre-wrap border-l-2 border-gray-700 pl-3">{link.body}</p> : null}

      <div className="flex flex-wrap gap-3">
        {textHere && (user ? hasLine : true) ? (
          <Link href={textHere} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium">
            Text from smshub
          </Link>
        ) : null}
        <a
          href={native}
          data-tron-native=""
          className="px-4 py-2 rounded-lg border border-gray-700 hover:border-gray-500 text-gray-200"
        >
          {link.kind === "tel" ? "Call from this device" : "Text from this device"}
        </a>
      </div>

      {link.kind === "tel" ? (
        <p className="text-sm text-gray-500">
          smshub does not place calls from the browser. Call from your phone, or send a text from your smshub number
          instead.
        </p>
      ) : null}

      {user && !hasLine ? (
        <div className="rounded-xl border border-gray-800 p-4 space-y-2">
          <p className="text-gray-300">You need an smshub number to text from.</p>
          <Link href="/inbox" className="text-blue-400 hover:text-blue-300">
            Rent a number or connect your own Twilio or Telnyx number
          </Link>
        </div>
      ) : null}

      <div className="pt-6 border-t border-gray-800 space-y-3">
        <PhoneLinkHandlerButton />
        <p className="text-sm text-gray-500">
          Numbers, compute, hosting, agents and people for hire are all on the{" "}
          <a href="https://c0mpute.com/market" className="text-blue-400 hover:text-blue-300">
            c0mpute.com market
          </a>
          .
        </p>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="max-w-xl mx-auto px-4 py-16 space-y-6">{children}</div>;
}
