/**
 * WhatsApp on a smshub number, so nobody needs the WhatsApp app.
 *
 * It runs on Meta's official Business API through Telnyx. A number is connected
 * once, in a browser, by its owner signing in to Meta; from then on WhatsApp
 * messages are threads in the same inbox, API, MCP and CLI as texts.
 *
 *  - Your own Telnyx number: signed up in your Telnyx portal, used with your key
 *    and billed to you. Templates allowed.
 *  - A rented number: signed up through a Telnyx-hosted link (needs our Meta
 *    Tech Provider app, TELNYX_WHATSAPP_APP_ID) and carried on our account, so
 *    it may only reply inside Meta's 24-hour window, up to a monthly cap.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { MANAGED_API_KEY } from "@/lib/providers";
import { cryptoBlockedError, cryptoMention } from "@/lib/providers/crypto-content";
import { configureTelnyxWebhooks, telnyxRequest } from "@/lib/providers/telnyx-api";
import { findOrCreateThread } from "@/lib/inbound";
import { getSiteUrl } from "@/lib/site-url";
import { telnyxConfig } from "@/lib/telnyx/numbers";
import { openProvider, PROVIDER_COLS, type ProviderRowLike } from "@/lib/vault/provider-credentials";
import { emitOutbound } from "@/lib/webhooks/events";
import { buildWhatsAppMessage, mediaTypeOf, renderTemplate, type TemplateInput } from "./message";

export class WhatsAppError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

export const WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAX_WHATSAPP_BYTES = 4096;
const MAX_CAPTION_BYTES = 1024;

export type WhatsAppStatus = "off" | "pending" | "connected" | "disconnected";

interface NumberRow {
  id: string;
  number: string;
  friendly_name?: string | null;
  managed: boolean | null;
  providers: (ProviderRowLike & { type: string }) | null;
}

interface LineRow {
  phone_number_id: string;
  status: Exclude<WhatsAppStatus, "off">;
  detail: string | null;
  signup_id: string | null;
  connected_at: string | null;
  month: string | null;
  month_count: number;
}

// Read by name at call time: Next.js would otherwise inline the build's value.
const envVar = (name: string) => (process.env as Record<string, string | undefined>)[name] ?? "";
const metaAppId = () => envVar("TELNYX_WHATSAPP_APP_ID");

/** Replies a rented number may send a month. Meta gives each number 1,000 free. */
export function monthlyCap(): number {
  const raw = envVar("WHATSAPP_RENTED_MONTHLY_CAP");
  const n = Number(raw);
  return raw !== "" && Number.isInteger(n) && n >= 0 ? n : 1000;
}

const path = (number: string) => `/whatsapp/phone_numbers/${encodeURIComponent(number)}`;

async function ownNumbers(db: SupabaseClient, userId: string): Promise<NumberRow[]> {
  const { data, error } = await db
    .from("phone_numbers")
    .select(`id, number, friendly_name, managed, providers(${PROVIDER_COLS})`)
    .eq("user_id", userId)
    .eq("status", "active");
  if (error) throw error;
  return (data ?? []) as unknown as NumberRow[];
}

async function ownNumber(db: SupabaseClient, userId: string, id: string): Promise<NumberRow> {
  const n = (await ownNumbers(db, userId)).find((x) => x.id === id || x.number === id);
  if (!n) throw new WhatsAppError("Phone number not found or not owned by you", 404);
  return n;
}

async function lineRow(db: SupabaseClient, numberId: string): Promise<LineRow | null> {
  const { data, error } = await db.from("whatsapp_lines").select("*").eq("phone_number_id", numberId).maybeSingle();
  if (error) throw error;
  return (data as LineRow | null) ?? null;
}

async function saveLine(db: SupabaseClient, userId: string, numberId: string, patch: Partial<LineRow>) {
  const row = { ...patch, updated_at: new Date().toISOString() };
  const { error } = (await lineRow(db, numberId))
    ? await db.from("whatsapp_lines").update(row).eq("phone_number_id", numberId)
    : await db.from("whatsapp_lines").insert({ phone_number_id: numberId, user_id: userId, ...row });
  if (error) throw error;
}

/** The Telnyx key that carries this number: ours for a rented one, the owner's for their own. */
function apiKeyFor(n: NumberRow): string {
  if (n.managed) {
    const key = telnyxConfig()?.apiKey;
    if (!key) throw new WhatsAppError("WhatsApp is not configured on this server", 503);
    return key;
  }
  if (n.providers?.type !== "telnyx") throw new WhatsAppError("WhatsApp needs a Telnyx number; this one is on another provider", 400);
  // Throws VaultLockedError while the owner's keys are sealed.
  const key = openProvider(n.providers).api_key;
  if (!key || key === MANAGED_API_KEY) throw new WhatsAppError("This number has no Telnyx key", 400);
  return key;
}

/** How this number gets connected: a link we make, the owner's Telnyx portal, or not at all. */
function howToConnect(n: NumberRow): "link" | "telnyx_portal" | "not_open_yet" | "unsupported" {
  if (n.managed) return metaAppId() ? "link" : "not_open_yet";
  return n.providers?.type === "telnyx" ? "telnyx_portal" : "unsupported";
}

function view(n: NumberRow, row: LineRow | null) {
  const month = new Date().toISOString().slice(0, 7);
  return {
    phone_number_id: n.id,
    number: n.number,
    name: n.friendly_name ?? null,
    rented: Boolean(n.managed),
    status: (row?.status ?? "off") as WhatsAppStatus,
    detail: row?.detail ?? null,
    connected_at: row?.connected_at ?? null,
    connect: howToConnect(n),
    templates: !n.managed,
    replies_left: n.managed ? Math.max(0, monthlyCap() - (row?.month === month ? row.month_count : 0)) : null,
  };
}
export type WhatsAppLine = ReturnType<typeof view>;

export async function listWhatsApp(db: SupabaseClient, userId: string): Promise<WhatsAppLine[]> {
  const numbers = await ownNumbers(db, userId);
  const { data, error } = await db.from("whatsapp_lines").select("*").eq("user_id", userId);
  if (error) throw error;
  const rows = new Map(((data ?? []) as LineRow[]).map((r) => [r.phone_number_id, r]));
  return numbers.map((n) => view(n, rows.get(n.id) ?? null));
}

const PORTAL_STEPS =
  "In portal.telnyx.com open Messaging Suite > WhatsApp Messaging > Connect WhatsApp Business, sign in to Meta and enter this number. " +
  "Ask for the code by voice call if the text does not arrive. Then check the connection here.";

/** Start connecting a number. Returns where its owner signs in to Meta. */
export async function connectWhatsApp(db: SupabaseClient, userId: string, id: string) {
  const n = await ownNumber(db, userId, id);
  const how = howToConnect(n);
  if (how === "unsupported") throw new WhatsAppError("WhatsApp needs a Telnyx number; this one is on another provider", 400);
  if (how === "not_open_yet") throw new WhatsAppError("WhatsApp on rented numbers is not open yet. It works today on your own Telnyx number.", 503);
  const row = await lineRow(db, n.id);
  if (row?.status === "connected") return { line: view(n, row), url: null, steps: "Already connected." };
  if (how === "telnyx_portal") {
    await saveLine(db, userId, n.id, { status: "pending", detail: null });
    return { line: view(n, await lineRow(db, n.id)), url: "https://portal.telnyx.com", steps: PORTAL_STEPS };
  }
  const res = await telnyxRequest<{ data?: { id?: string; url?: string } }>(apiKeyFor(n), "POST", "/whatsapp/hosted_signups", { app_id: metaAppId() });
  const url = res.ok ? res.data.data?.url : undefined;
  if (!res.ok || !url) throw new WhatsAppError(`Telnyx could not start the signup: ${res.ok ? "no link returned" : res.error.message}`, 502);
  await saveLine(db, userId, n.id, { status: "pending", detail: null, signup_id: res.data.data?.id ?? null });
  return {
    line: view(n, await lineRow(db, n.id)),
    url,
    steps: `Open the link, sign in to Meta and enter ${n.number}. Meta's code arrives in your smshub inbox. Then check the connection here.`,
  };
}

/** Ask Telnyx whether the number is live on WhatsApp, and route its messages here. */
export async function checkWhatsApp(db: SupabaseClient, userId: string, id: string): Promise<WhatsAppLine> {
  const n = await ownNumber(db, userId, id);
  const key = apiKeyFor(n);
  const before = await lineRow(db, n.id);
  const res = await telnyxRequest<{ data?: { status?: string } }>(key, "GET", path(n.number));
  if (!res.ok && res.error.status !== 404) throw new WhatsAppError(`Telnyx: ${res.error.message}`, 502);
  const state = res.ok ? String(res.data.data?.status ?? "").toUpperCase() : "";

  if (state !== "CONNECTED") {
    const wasOn = before?.status === "connected";
    const detail = state ? `Meta reports this number as ${state}` : ((await signupError(key, before?.signup_id)) ?? "Not signed up for WhatsApp yet");
    if (before || state) await saveLine(db, userId, n.id, { status: wasOn ? "disconnected" : (before?.status ?? "pending"), detail });
    return view(n, await lineRow(db, n.id));
  }

  // Inbound WhatsApp follows the number's messaging profile, whose webhook must be ours.
  let detail: string | null = null;
  const hook = await configureTelnyxWebhooks(key, `${getSiteUrl()}/api/webhooks/telnyx`, { onlyNumbers: [n.number] });
  const profile = hook.profiles[0];
  if (!profile) {
    detail = `Sending works, but nothing can be received: ${hook.error?.message ?? "give this number a messaging profile in Telnyx"}`;
  } else {
    const patched = await telnyxRequest(key, "PATCH", `${path(n.number)}/profile`, { profile_id: profile.profileId });
    if (!patched.ok) detail = `Could not route incoming messages here: ${patched.error.message}`;
    else if (!hook.ok) detail = "This number's messaging profile sends its webhooks to another app, so replies do not arrive here. Fix it in Settings.";
  }
  await saveLine(db, userId, n.id, { status: "connected", detail, connected_at: before?.connected_at ?? new Date().toISOString() });
  return view(n, await lineRow(db, n.id));
}

async function signupError(key: string, signupId: string | null | undefined): Promise<string | null> {
  if (!signupId) return null;
  const res = await telnyxRequest<{ data?: { status?: string; errors?: unknown[] }[] }>(
    key,
    "GET",
    `/whatsapp/signup?filter[hosted_signup_id]=${encodeURIComponent(signupId)}`
  );
  const last = res.ok ? res.data.data?.[0] : undefined;
  if (last?.status !== "FAILURE") return null;
  return `Signup failed: ${String(last.errors?.at(-1) ?? "no reason given").slice(0, 400)}`;
}

/** Deregister a number at Meta. Already gone counts as done. */
async function deregister(key: string, number: string) {
  const res = await telnyxRequest(key, "DELETE", path(number));
  if (!res.ok && res.error.status !== 404) throw new WhatsAppError(`Telnyx: ${res.error.message}`, 502);
}

export async function disconnectWhatsApp(db: SupabaseClient, userId: string, id: string): Promise<WhatsAppLine> {
  const n = await ownNumber(db, userId, id);
  await deregister(apiKeyFor(n), n.number);
  if (await lineRow(db, n.id)) await saveLine(db, userId, n.id, { status: "disconnected", detail: null, signup_id: null, connected_at: null });
  return view(n, await lineRow(db, n.id));
}

/**
 * Before a rented number goes back to Telnyx: whoever gets it next must not
 * find the last renter's WhatsApp on it. Throws when Telnyx refuses, so the
 * sweeper tries the release again.
 */
export async function clearWhatsAppBeforeRelease(db: SupabaseClient, numberId: string, number: string, apiKey: string) {
  const row = await lineRow(db, numberId);
  if (!row) return;
  await deregister(apiKey, number);
  await db.from("whatsapp_lines").delete().eq("phone_number_id", numberId);
}

export interface WhatsAppTemplate {
  name: string;
  language: string;
  category: string;
  body: string;
  /** How many {{n}} values the body takes. */
  params: number;
  /** False when it needs a header or button value, which smshub cannot fill in yet. */
  sendable: boolean;
}

interface TemplateRow {
  name?: string;
  language?: string;
  category?: string;
  status?: string;
  components?: { type?: string; format?: string; text?: string; buttons?: { url?: string }[] }[];
}

export async function listTemplates(db: SupabaseClient, userId: string, id: string): Promise<WhatsAppTemplate[]> {
  const n = await ownNumber(db, userId, id);
  if (n.managed) return [];
  return approvedTemplates(apiKeyFor(n));
}

async function approvedTemplates(key: string): Promise<WhatsAppTemplate[]> {
  const out: WhatsAppTemplate[] = [];
  for (let page = 1; page <= 5; page++) {
    const res = await telnyxRequest<{ data?: TemplateRow[]; meta?: { total_pages?: number } }>(
      key,
      "GET",
      `/whatsapp/message_templates?filter[status]=APPROVED&page[size]=100&page[number]=${page}`
    );
    if (!res.ok) throw new WhatsAppError(`Telnyx: ${res.error.message}`, 502);
    for (const t of res.data.data ?? []) {
      const parts = t.components ?? [];
      const of = (type: string) => parts.find((c) => String(c.type).toUpperCase() === type);
      const body = of("BODY")?.text ?? "";
      const header = of("HEADER");
      const extra =
        Boolean(header && (String(header.format ?? "TEXT").toUpperCase() !== "TEXT" || /\{\{/.test(header.text ?? ""))) ||
        (of("BUTTONS")?.buttons ?? []).some((b) => /\{\{/.test(b.url ?? ""));
      const slots = [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
      out.push({
        name: String(t.name ?? ""),
        language: String(t.language ?? "en_US"),
        category: String(t.category ?? ""),
        body,
        params: slots.length ? Math.max(...slots) : 0,
        sendable: !extra && !/\{\{\s*[a-z_]/i.test(body),
      });
    }
    if (page >= (res.data.meta?.total_pages ?? 1)) break;
  }
  return out;
}

/** The one connected number, when the caller did not say which. */
export async function pickWhatsAppNumber(db: SupabaseClient, userId: string): Promise<string> {
  const on = (await listWhatsApp(db, userId)).filter((l) => l.status === "connected");
  if (on.length === 1) return on[0].phone_number_id;
  throw new WhatsAppError(
    on.length ? "Several of your numbers are on WhatsApp: pass from (a number or its id)" : "None of your numbers is on WhatsApp yet. Connect one in Settings > WhatsApp.",
    400
  );
}

export interface WhatsAppSend {
  to: string;
  text: string;
  mediaUrl?: string;
  template?: TemplateInput | null;
}

/**
 * Send one WhatsApp message and file it in the thread, sent or failed. Outside
 * the 24 hours after the person's last message Meta takes only an approved
 * template, so a free-form one is refused here with the reason.
 */
export async function sendWhatsApp(db: SupabaseClient, userId: string, id: string, input: WhatsAppSend) {
  const n = await ownNumber(db, userId, id);
  const row = await lineRow(db, n.id);
  if (row?.status !== "connected") throw new WhatsAppError(`${n.number} is not on WhatsApp. Connect it in Settings > WhatsApp.`, 409);
  if (input.template && n.managed) throw new WhatsAppError("Templates need your own Telnyx number; a rented number can reply only.", 403);
  if (input.mediaUrl && !/^https:\/\//i.test(input.mediaUrl)) throw new WhatsAppError("media_url must be a public https URL", 400);
  if (!input.template) {
    const max = input.mediaUrl ? MAX_CAPTION_BYTES : MAX_WHATSAPP_BYTES;
    if (Buffer.byteLength(input.text) > max) throw new WhatsAppError(`message is longer than ${max} bytes`, 400);
  }
  const key = apiKeyFor(n);

  let text = input.text;
  if (input.template) {
    const t = input.template;
    const known = (await approvedTemplates(key)).find((x) => x.name === t.name && x.language === t.language);
    if (!known) throw new WhatsAppError(`No approved template "${t.name}" in ${t.language}`, 400);
    if (!known.sendable) throw new WhatsAppError(`Template "${t.name}" needs a header or button value, which smshub cannot fill in yet`, 400);
    if (known.params !== t.params.length) throw new WhatsAppError(`Template "${t.name}" takes ${known.params} value(s), got ${t.params.length}`, 400);
    text = renderTemplate(known.body, t.params);
  }
  // Meta restricts crypto too, and it is the same Telnyx account.
  const term = cryptoMention(text);
  if (term) throw new WhatsAppError(cryptoBlockedError(term), 400);

  const thread = await findOrCreateThread(db, userId, n.id, input.to, undefined, "whatsapp");
  if (!input.template) {
    if (!(await windowOpen(db, thread.id))) {
      throw new WhatsAppError(
        n.managed
          ? "WhatsApp allows a reply only within 24 hours of their last message. They have to message you first."
          : "WhatsApp allows a free-form message only within 24 hours of their last message. Send an approved template instead.",
        409
      );
    }
    if (n.managed) {
      const { data: ok, error } = await db.rpc("whatsapp_take", { p_number: n.id, p_cap: monthlyCap() });
      if (error) throw error;
      if (!ok) throw new WhatsAppError(`This number has used its ${monthlyCap()} WhatsApp replies for this month.`, 429);
    }
  }

  const res = await telnyxRequest<{ data?: { id?: string } }>(key, "POST", "/messages/whatsapp", {
    from: n.number,
    to: input.to,
    webhook_url: `${getSiteUrl()}/api/webhooks/telnyx`,
    whatsapp_message: buildWhatsAppMessage(input),
  });
  const now = new Date().toISOString();
  const { data: saved, error: saveError } = await db
    .from("messages")
    .insert({
      conversation_id: thread.id,
      direction: "outbound",
      body: text,
      status: res.ok ? "sent" : "failed",
      provider: "telnyx",
      provider_message_id: res.ok ? (res.data.data?.id ?? null) : null,
      media_url: input.mediaUrl ?? null,
      media_type: input.mediaUrl ? mediaTypeOf(input.mediaUrl) : null,
      error_code: res.ok ? null : res.error.code,
      error_detail: res.ok ? null : res.error.message,
    })
    .select("id, conversation_id, direction, body, status, media_url, media_type, provider_message_id, error_detail, created_at")
    .single();
  if (saveError) console.error("save WhatsApp message:", saveError);
  await emitOutbound(userId, saved, {
    number: n.number,
    phone_number_id: n.id,
    to: input.to,
    channel: "whatsapp",
    error: res.ok ? null : res.error.message,
  });
  if (!res.ok) throw new WhatsAppError(res.error.message, 502);
  await db.from("conversations").update({ last_message_at: now }).eq("id", thread.id);
  return { message: saved, from: n.number, to: input.to };
}

async function windowOpen(db: SupabaseClient, conversationId: string): Promise<boolean> {
  const { data, error } = await db
    .from("messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("direction", "inbound")
    .gt("created_at", new Date(Date.now() - WINDOW_MS).toISOString())
    .limit(1);
  if (error) throw error;
  return Boolean(data?.length);
}
