import type { Metadata } from "next";
import { getBrand } from "@/lib/brand-server";
import Link from "next/link";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getBrand();
  return {
    title: `Setup guides — ${name}`,
    alternates: { canonical: "/docs" },
    description: `Connect Telnyx or Twilio to ${name}.`,
  };
}

const GUIDES = [
  { href: "/docs/telnyx", name: "Telnyx", desc: "API key only. We set up the webhook for you." },
  { href: "/docs/twilio", name: "Twilio", desc: "Account SID, Auth Token and one webhook URL." },
  { href: "/docs/whatsapp", name: "WhatsApp", desc: "Use WhatsApp from your inbox, with no app on your phone." },
  { href: "/phonenumbers", name: "Rented numbers", desc: "Managed numbers, nothing to set up." },
  { href: "/docs/api", name: "API, CLI and MCP", desc: "Send and read texts from code, the terminal or an AI agent." },
];

export default function DocsPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-8">
      <h1 className="text-4xl font-bold">Setup guides</h1>
      <p className="text-gray-400">Pick the SMS provider you use.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {GUIDES.map((g) => (
          <Link key={g.href} href={g.href} className="rounded-lg border border-gray-800 bg-gray-900 p-4 hover:border-blue-600">
            <div className="font-medium">{g.name}</div>
            <div className="mt-1 text-sm text-gray-400">{g.desc}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
