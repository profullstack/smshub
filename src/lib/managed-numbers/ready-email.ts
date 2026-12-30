/** "Your number is ready": the receipt, the number and a sign-in link, sent once when a new rental goes live. */

import type { SupabaseClient } from "@supabase/supabase-js";
import { formatPhoneNumber } from "./expiry-email";
import { getSiteUrl } from "@/lib/site-url";

/** A one-time sign-in link for this address, or null when auth cannot make one. */
export async function signInLink(db: SupabaseClient, email: string, next = "/numbers"): Promise<string | null> {
  try {
    const { data } = await db.auth.admin.generateLink({ type: "magiclink", email });
    const props = data?.properties;
    const hash = props?.hashed_token;
    if (!hash) return null;
    const type = props.verification_type === "signup" ? "signup" : "magiclink";
    return `${getSiteUrl()}/auth/callback?token_hash=${encodeURIComponent(hash)}&type=${type}&next=${encodeURIComponent(next)}`;
  } catch {
    return null;
  }
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function numberReadyEmail(input: { number: string; expiresAt: string; amountUsd: number; link: string | null }) {
  const pretty = formatPhoneNumber(input.number);
  const until = new Date(input.expiresAt).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const site = getSiteUrl();
  const link = input.link ?? `${site}/login?next=/numbers`;
  const linkNote = input.link
    ? `That link works once, for about an hour. After that, set a password at ${site}/forgot-password and sign in with this email address.`
    : `No password yet? Set one at ${site}/forgot-password with this email address.`;
  const paid = `You paid $${input.amountUsd.toFixed(2)}. The number is yours until ${until}. It does not renew by itself; we email you before it ends.`;
  return {
    subject: `Your US number is ready: ${pretty}`,
    text: [
      `Your number: ${pretty}`,
      "",
      "Use it wherever a site asks for a phone number, then read the code here:",
      `  ${link}`,
      "",
      linkNote,
      "",
      paid,
      "It receives texts only. Some services refuse virtual numbers.",
      "",
      "smshub.dev",
    ].join("\n"),
    html: [
      `<p>Your number: <strong style="font-size:20px">${esc(pretty)}</strong></p>`,
      `<p>Use it wherever a site asks for a phone number, then read the code here:</p>`,
      `<p><a href="${esc(link)}" style="display:inline-block;padding:12px 20px;background:#16a34a;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Open my texts</a></p>`,
      `<p>${esc(linkNote)}</p>`,
      `<p>${esc(paid)}</p>`,
      `<p>It receives texts only. Some services refuse virtual numbers.</p>`,
      `<p>smshub.dev</p>`,
    ].join("\n"),
  };
}

export function signInEmail(link: string) {
  return {
    subject: "Your smshub.dev sign-in link",
    text: `Sign in to smshub.dev:\n  ${link}\n\nIt works once, for about an hour. If you did not ask for it, ignore this email.\n`,
    html: `<p><a href="${esc(link)}">Sign in to smshub.dev</a></p><p>It works once, for about an hour. If you did not ask for it, ignore this email.</p>`,
  };
}
