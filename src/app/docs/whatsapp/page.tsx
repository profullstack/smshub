import type { Metadata } from "next";
import Link from "next/link";
import { getBrand } from "@/lib/brand-server";
import { Note, Step, Steps } from "../steps";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getBrand();
  return {
    title: `WhatsApp without the app — ${name}`,
    alternates: { canonical: "/docs/whatsapp" },
    description: `Read and answer WhatsApp messages from your ${name} inbox, API, CLI or AI agent. No WhatsApp app on any phone.`,
  };
}

export default async function WhatsAppDocsPage() {
  const { name } = await getBrand();
  const link = "text-blue-400 hover:text-blue-300";
  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 py-16">
      <div className="space-y-3">
        <Link href="/docs" className={`text-sm ${link}`}>
          ← Setup guides
        </Link>
        <h1 className="text-4xl font-bold">WhatsApp without the app</h1>
        <p className="text-gray-400">
          Put your Telnyx number on WhatsApp and use it from {name}. It runs on Meta&apos;s official Business API, so nothing is installed on
          your phone. Texts and calls on the number keep working.
        </p>
      </div>

      <Steps>
        <Step n={1} title="Add your Telnyx number">
          <p>
            Follow the <Link href="/docs/telnyx" className={link}>Telnyx guide</Link> if you have not yet. The number must not already be in
            use in a WhatsApp app.
          </p>
        </Step>
        <Step n={2} title="Sign in to Meta, once">
          <p>
            In the <a href="https://portal.telnyx.com" target="_blank" rel="noreferrer" className={link}>Telnyx portal</a> open{" "}
            <strong>Messaging Suite → WhatsApp Messaging → Connect WhatsApp Business</strong>. Sign in with a Facebook account, make or pick a
            business, and enter your number.
          </p>
          <p>Meta sends a code to the number; it shows up in your {name} inbox. If no text arrives, ask for a voice call.</p>
        </Step>
        <Step n={3} title="Check the connection">
          <p>
            In <Link href="/settings/whatsapp" className={link}>Settings → WhatsApp</Link> click <strong>Check connection</strong>. {name} then
            sends incoming WhatsApp messages to your inbox, marked WhatsApp.
          </p>
        </Step>
      </Steps>

      <Note title="Rules Meta sets">
        <ul className="list-disc space-y-1 pl-5">
          <li>You can write freely for 24 hours after someone&apos;s last message.</li>
          <li>To write first, or later than that, send a template Meta has approved.</li>
          <li>People see a business profile, not a personal one. Ordinary group chats are not supported.</li>
          <li>Telnyx bills WhatsApp to your Telnyx account. Templates cost money; see Telnyx for current prices.</li>
          <li>Messages about crypto are not sent.</li>
        </ul>
      </Note>

      <div className="space-y-3">
        <h2 className="text-2xl font-semibold">From the terminal, code or an agent</h2>
        <pre className="overflow-x-auto rounded-lg bg-gray-900 p-4 text-sm text-gray-200">{`smshub-cli whatsapp
smshub-cli whatsapp check +14155550100
smshub-cli send +14155550123 "On my way" --whatsapp
smshub-cli send +14155550123 --template order_ready --param Kim`}</pre>
        <p className="text-gray-400">
          Over HTTP, pass <code>channel: &quot;whatsapp&quot;</code> to <code>/api/v1/messages/send</code>. The{" "}
          <Link href="/docs/api" className={link}>API reference</Link> has the rest, including the MCP tools. Webhook events carry a{" "}
          <code>channel</code> field.
        </p>
      </div>
    </div>
  );
}
