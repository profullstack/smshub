/**
 * The public API in one place: /docs/api, /llms.txt and /openapi.json are all
 * generated from this list, so they cannot drift apart.
 */

import { WEBHOOK_EVENT_DOCS, WEBHOOK_EVENT_TYPES } from "@/lib/webhooks/catalog";

export interface Param {
  name: string;
  in: "path" | "query" | "body";
  type: "string" | "integer" | "boolean";
  required?: boolean;
  description: string;
}

export interface Endpoint {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  summary: string;
  params?: Param[];
  cli?: string;
  mcp?: string;
}

const id = (description: string): Param => ({ name: "id", in: "path", type: "string", required: true, description });
const WID: Param = { name: "id", in: "path", type: "string", required: true, description: "Number id or E.164 number." };

export const ENDPOINTS: Endpoint[] = [
  { method: "GET", path: "/api/v1/numbers", summary: "Your numbers (rented and your own), plan and rental price.", cli: "numbers", mcp: "list_numbers" },
  {
    method: "POST",
    path: "/api/v1/numbers/orders",
    summary: "Rent a US number that receives SMS. Returns an order with a CoinPay pay_url.",
    params: [
      { name: "area_code", in: "body", type: "string", description: "Preferred 3-digit area code." },
      { name: "months", in: "body", type: "integer", description: "1 to 12, default 1." },
      { name: "chain", in: "body", type: "string", description: "How to pay: CREDIT (store credit, no pay_url) or a coin: USDC_POL (default), USDC_SOL, BTC, ETH... PAYPAL works only when GET /api/v1/numbers lists it in pricing.chains." },
    ],
    cli: "rent",
    mcp: "rent_number",
  },
  { method: "GET", path: "/api/v1/numbers/orders", summary: "Recent rent and renew orders.", mcp: "list_orders" },
  {
    method: "GET",
    path: "/api/v1/numbers/orders/{id}",
    summary: "One order: pending, paid, active, failed or expired.",
    params: [id("Order id.")],
    cli: "order",
    mcp: "order_status",
  },
  {
    method: "POST",
    path: "/api/v1/numbers/{id}/renew",
    summary: "Extend a rented number. Returns an order with a pay_url.",
    params: [
      id("Number id."),
      { name: "months", in: "body", type: "integer", description: "1 to 12, default 1." },
      { name: "chain", in: "body", type: "string", description: "CREDIT or a coin (PAYPAL only when pricing.chains lists it)." },
    ],
    cli: "renew",
    mcp: "renew_number",
  },
  {
    method: "POST",
    path: "/api/v1/redeem",
    summary: "Redeem a credit code for store credit (USD). Store credit pays for rentals with chain CREDIT.",
    params: [{ name: "code", in: "body", type: "string", required: true, description: "The code, e.g. CR-XXXX-XXXX-XXXX-XXXX." }],
    cli: "redeem",
    mcp: "redeem_code",
  },
  { method: "GET", path: "/api/v1/credits", summary: "Store credit balance and recent grants and spends.", cli: "credits", mcp: "credit_balance" },
  { method: "GET", path: "/api/v1/invites", summary: "Invite quota (3), your invites and your ?ref= referral link.", cli: "invites", mcp: "list_invites" },
  {
    method: "POST",
    path: "/api/v1/invites",
    summary: "Create a single-use invite link. An accepted invite gives both people $2.50 of store credit.",
    params: [{ name: "note", in: "body", type: "string", description: "Who it is for; only you see it." }],
    cli: "invites new",
    mcp: "create_invite",
  },
  {
    method: "GET",
    path: "/api/v1/numbers/{id}/messages",
    summary: "Texts received on a number, newest first, with any one-time code as otp.",
    params: [
      id("Number id."),
      { name: "since", in: "query", type: "string", description: "ISO timestamp; only newer texts." },
      { name: "limit", in: "query", type: "integer", description: "Default 20, at most 100." },
      { name: "wait", in: "query", type: "integer", description: "Hold the request up to 55 s until a text arrives." },
    ],
    cli: "messages / otp",
    mcp: "get_messages / wait_for_code",
  },
  {
    method: "POST",
    path: "/api/v1/messages/send",
    summary: "Send one SMS from your own Twilio or Telnyx number, or a WhatsApp message with channel whatsapp. Rented numbers cannot send SMS and only reply on WhatsApp. 10 per minute.",
    params: [
      { name: "to", in: "body", type: "string", required: true, description: "Recipient, E.164 (+14155551234)." },
      { name: "message", in: "body", type: "string", description: "Up to 1600 characters (WhatsApp: 4096 bytes). Required unless template is given." },
      { name: "from", in: "body", type: "string", description: "Your number (E.164) or its id; optional when only one of your numbers can send." },
      { name: "media_url", in: "body", type: "string", description: "Public image URL to send as MMS. WhatsApp also takes video, audio and documents." },
      { name: "channel", in: "body", type: "string", description: "sms (default) or whatsapp." },
      { name: "template", in: "body", type: "string", description: "WhatsApp only: JSON { name, language, params }, an approved template. Needed outside the 24 hours after their last message." },
    ],
    cli: "send",
    mcp: "send_message",
  },
  { method: "GET", path: "/api/v1/whatsapp", summary: "Your numbers and whether each is on WhatsApp.", cli: "whatsapp", mcp: "list_whatsapp" },
  {
    method: "POST",
    path: "/api/v1/whatsapp/{id}/connect",
    summary: "Start connecting a number to WhatsApp. Returns the url where its owner signs in to Meta once, and the steps.",
    params: [WID],
    cli: "whatsapp connect",
    mcp: "connect_whatsapp",
  },
  {
    method: "POST",
    path: "/api/v1/whatsapp/{id}/check",
    summary: "Check whether the number is live, and route its incoming WhatsApp messages to the inbox.",
    params: [WID],
    cli: "whatsapp check",
    mcp: "check_whatsapp",
  },
  { method: "GET", path: "/api/v1/whatsapp/{id}/templates", summary: "Approved WhatsApp templates.", params: [WID], cli: "whatsapp templates", mcp: "whatsapp_templates" },
  { method: "DELETE", path: "/api/v1/whatsapp/{id}", summary: "Take the number off WhatsApp. SMS keeps working.", params: [WID], cli: "whatsapp off", mcp: "disconnect_whatsapp" },
  { method: "GET", path: "/api/v1/groups", summary: "Your contact groups: named lists of people you text together.", cli: "groups", mcp: "list_groups" },
  {
    method: "POST",
    path: "/api/v1/groups",
    summary: "Make a group. With external_ref already on one of your groups, that group is updated and its members replaced (how another app keeps a group in step).",
    params: [
      { name: "name", in: "body", type: "string", required: true, description: "What to call it." },
      { name: "members", in: "body", type: "string", description: "JSON list of { phone, name? }, up to 200." },
      { name: "from", in: "body", type: "string", description: "Your own number (E.164 or id) the group texts from." },
      { name: "relay", in: "body", type: "boolean", description: "Members' texts to that number go to the whole group (group chat over SMS)." },
      { name: "external_ref", in: "body", type: "string", description: "Your own key for the group, e.g. groupcall:4821." },
    ],
    cli: "group create",
    mcp: "save_group",
  },
  { method: "GET", path: "/api/v1/groups/{id}", summary: "One group with its members.", params: [id("Group id or external_ref.")], cli: "group <id>", mcp: "get_group" },
  {
    method: "PATCH",
    path: "/api/v1/groups/{id}",
    summary: "Change name, description, from or relay; members (when given) replaces the list.",
    params: [id("Group id or external_ref."), { name: "members", in: "body", type: "string", description: "JSON list of { phone, name? }." }],
  },
  { method: "DELETE", path: "/api/v1/groups/{id}", summary: "Delete a group (its contacts stay).", params: [id("Group id or external_ref.")], cli: "group rm" },
  {
    method: "POST",
    path: "/api/v1/groups/{id}/members",
    summary: "Add members.",
    params: [id("Group id or external_ref."), { name: "members", in: "body", type: "string", required: true, description: "JSON list of { phone, name? }." }],
    cli: "group add",
    mcp: "add_group_members",
  },
  { method: "DELETE", path: "/api/v1/groups/{id}/members/{member}", summary: "Remove a member, by phone or contact id.", params: [id("Group id or external_ref."), { name: "member", in: "path", type: "string", required: true, description: "Phone (E.164) or contact id." }], cli: "group remove" },
  {
    method: "POST",
    path: "/api/v1/groups/{id}/send",
    summary: "Text every member from your own number; members who said STOP are skipped. One group send counts once against 10/min.",
    params: [
      id("Group id or external_ref."),
      { name: "message", in: "body", type: "string", required: true, description: "Up to 1600 characters." },
      { name: "from", in: "body", type: "string", description: "Overrides the group's number." },
      { name: "except", in: "body", type: "string", description: "JSON list of phones to leave out this time." },
    ],
    cli: "group send",
    mcp: "send_to_group",
  },
  {
    method: "GET",
    path: "/api/v1/conversations",
    summary: "The inbox, newest first, with contact, line and unread count.",
    params: [{ name: "phone_number_id", in: "query", type: "string", description: "Only conversations on this line." }],
    cli: "conversations",
    mcp: "list_conversations",
  },
  {
    method: "GET",
    path: "/api/v1/messages",
    summary: "Every message in one conversation, oldest first.",
    params: [{ name: "conversation_id", in: "query", type: "string", required: true, description: "From /api/v1/conversations." }],
    cli: "thread",
    mcp: "get_conversation",
  },
  {
    method: "GET",
    path: "/api/v1/blocked",
    summary: "Numbers you blocked as spam, scam or other, with how many texts and calls were dropped since.",
    params: [],
    cli: "blocked",
    mcp: "list_blocked",
  },
  {
    method: "POST",
    path: "/api/v1/blocked",
    summary: "Block a sender on every line: its texts are dropped unstored, its calls hung up, its threads archived.",
    params: [
      { name: "phone", in: "body", type: "string", required: true, description: "E.164, e.g. +14155551234." },
      { name: "reason", in: "body", type: "string", description: "spam (default), scam or other." },
    ],
    cli: "block",
    mcp: "block_number",
  },
  {
    method: "DELETE",
    path: "/api/v1/blocked",
    summary: "Unblock a number.",
    params: [{ name: "phone", in: "query", type: "string", required: true, description: "E.164." }],
    cli: "unblock",
    mcp: "unblock_number",
  },
  {
    method: "POST",
    path: "/api/v1/alerts",
    summary: "Text or call your alert phone (Settings > Alerts). Same message within 10 minutes is sent once.",
    params: [
      { name: "message", in: "body", type: "string", required: true, description: "Up to 600 characters; it may be read aloud." },
      { name: "severity", in: "body", type: "string", description: "info, warning (default) or critical (always calls)." },
      { name: "to", in: "body", type: "string", description: "Your alert phone or someone in a line contacts book." },
    ],
    cli: "alert",
    mcp: "send_alert",
  },
  {
    method: "GET",
    path: "/api/v1/alerts",
    summary: "Recent alerts and how each went out.",
    params: [{ name: "limit", in: "query", type: "integer", description: "Default 20." }],
    cli: "alerts",
    mcp: "list_alerts",
  },
  { method: "GET", path: "/api/v1/webhooks", summary: "Your webhook endpoints and the event types smshub sends.", cli: "webhooks", mcp: "list_webhooks" },
  {
    method: "POST",
    path: "/api/v1/webhooks",
    summary: "Add a webhook endpoint. Returns { endpoint, secret }; the whsec_ secret signs every delivery (Standard Webhooks). Free plan 1 endpoint, Pro 10.",
    params: [
      { name: "url", in: "body", type: "string", required: true, description: "Public https:// URL that receives the POSTs." },
      { name: "events", in: "body", type: "string", description: 'JSON list of patterns, e.g. ["message.received"] or ["message.*"]. All events when omitted.' },
      { name: "description", in: "body", type: "string", description: "A note for yourself." },
    ],
    cli: "webhook add",
    mcp: "create_webhook",
  },
  { method: "GET", path: "/api/v1/webhooks/{id}", summary: "One webhook endpoint.", params: [id("Endpoint id (wh_...).")], cli: "webhook <id>" },
  {
    method: "PATCH",
    path: "/api/v1/webhooks/{id}",
    summary: "Change url, events, description or enabled. enabled: true turns an endpoint that was switched off after 20 failures back on.",
    params: [
      id("Endpoint id."),
      { name: "url", in: "body", type: "string", description: "New URL." },
      { name: "events", in: "body", type: "string", description: "JSON list of patterns." },
      { name: "enabled", in: "body", type: "boolean", description: "On or off." },
    ],
    cli: "webhook on|off|events",
    mcp: "update_webhook",
  },
  { method: "DELETE", path: "/api/v1/webhooks/{id}", summary: "Remove an endpoint and its delivery log.", params: [id("Endpoint id.")], cli: "webhook rm", mcp: "delete_webhook" },
  { method: "GET", path: "/api/v1/webhooks/{id}/secret", summary: "Show the endpoint's signing secret.", params: [id("Endpoint id.")], cli: "webhook secret" },
  { method: "POST", path: "/api/v1/webhooks/{id}/rotate", summary: "Replace the signing secret; the old one stops working at once.", params: [id("Endpoint id.")], cli: "webhook rotate", mcp: "rotate_webhook_secret" },
  { method: "POST", path: "/api/v1/webhooks/{id}/test", summary: "Send a webhook.test event now and report the status your server answered.", params: [id("Endpoint id.")], cli: "webhook test", mcp: "test_webhook" },
  { method: "GET", path: "/api/v1/webhooks/{id}/deliveries", summary: "Recent deliveries to one endpoint, with payloads.", params: [id("Endpoint id."), { name: "limit", in: "query", type: "integer", description: "Default 50." }], cli: "webhook log", mcp: "webhook_deliveries" },
  { method: "GET", path: "/api/v1/webhooks/deliveries", summary: "Recent deliveries across all your endpoints.", params: [{ name: "limit", in: "query", type: "integer", description: "Default 50." }], cli: "webhook log", mcp: "webhook_deliveries" },
  { method: "POST", path: "/api/v1/webhooks/deliveries/{id}/retry", summary: "Send one delivery again.", params: [id("Delivery id (dlv_...).")], cli: "webhook retry" },
  { method: "GET", path: "/api/lines", summary: "Your lines and who shares each one (contacts book).", cli: "lines", mcp: "list_lines" },
  {
    method: "POST",
    path: "/api/lines/{id}/contacts",
    summary: "Add someone to a line's contacts book.",
    params: [
      id("Number id."),
      { name: "name", in: "body", type: "string", required: true, description: "Who this is." },
      { name: "forward_to", in: "body", type: "string", required: true, description: "Their cell, E.164." },
      { name: "keypad_digit", in: "body", type: "integer", description: "Voice-menu digit 0-9." },
      { name: "sms_prefix", in: "body", type: "string", description: "Prefix that routes a text to them, e.g. K." },
      { name: "forward_sms", in: "body", type: "boolean", description: "Forward texts to their cell." },
    ],
    cli: "contacts <number> add",
    mcp: "add_line_contact",
  },
];

export const MCP_URL = "/api/mcp";

/** How a webhook delivery looks and how to check it, for the docs page and llms.txt. */
export const WEBHOOK_GUIDE = [
  "Each event is POSTed as CloudEvents 1.0 JSON: { specversion, id, type, source, subject, time, data }.",
  "Headers follow Standard Webhooks: webhook-id (same on every retry: dedupe on it), webhook-timestamp (unix seconds) and webhook-signature (v1,<base64 HMAC-SHA256 of `${webhook-id}.${webhook-timestamp}.${body}`, keyed with the base64 after whsec_).",
  "Verify with any Standard Webhooks library, or `verifyAndParse({ headers, body, secret })` from @profullstack/webhooks. Use the raw body.",
  "Answer 2xx within 10 seconds. Anything else is retried after 30s, 2m, 10m, 1h, 6h, 24h and 48h; 20 failures in a row switch the endpoint off.",
  "Redirects are not followed, and the URL must be public https.",
];
export const NPM_PACKAGE = "@profullstack/smshub";

/**
 * Optional X-Source header: where a rent or renew came from, stored on the
 * order (number_orders.source) like the utm cookie a browser carries.
 * Parsed by lib/attribution.
 */
export const SOURCE_HEADER_NAME = "X-Source";
export const SOURCE_HEADER_DOC =
  "Optional on rent and renew (REST and MCP): `X-Source: utm_source=devto&utm_medium=post&utm_campaign=launch` (or just `X-Source: devto`) records where the order came from. Keys: utm_source, utm_medium, utm_campaign, ref; letters, digits and . _ ~ + - only, 64 characters each. No personal data.";
const SOURCE_PATHS = new Set(["/api/v1/numbers/orders", "/api/v1/numbers/{id}/renew"]);

const schemaOf = (p: Param) => ({ type: p.type, description: p.description });

/** OpenAPI 3.1 for the endpoints above. */
export function openApi(siteUrl: string, name: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const e of ENDPOINTS) {
    const params = e.params ?? [];
    const body = params.filter((p) => p.in === "body");
    const op: Record<string, unknown> = {
      summary: e.summary,
      operationId: `${e.method.toLowerCase()}${e.path.replace(/\{(\w+)\}/g, "By_$1").replace(/[^a-zA-Z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : ""))}`,
      parameters: params
        .filter((p) => p.in !== "body")
        .map((p): Record<string, unknown> => ({ name: p.name, in: p.in, required: p.in === "path" || !!p.required, schema: schemaOf(p) }))
        .concat(
          e.method === "POST" && SOURCE_PATHS.has(e.path)
            ? [{ name: SOURCE_HEADER_NAME, in: "header", required: false, schema: { type: "string", description: SOURCE_HEADER_DOC } }]
            : []
        ),
      responses: { "200": { description: "OK" }, "401": { description: "Missing or invalid API key" }, "429": { description: "Rate limited" } },
    };
    if (body.length) {
      op.requestBody = {
        required: body.some((p) => p.required),
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: Object.fromEntries(body.map((p) => [p.name, schemaOf(p)])),
              required: body.filter((p) => p.required).map((p) => p.name),
            },
          },
        },
      };
    }
    (paths[e.path] ??= {})[e.method.toLowerCase()] = op;
  }
  return {
    openapi: "3.1.0",
    info: { title: `${name} API`, version: "1", description: `Rent numbers, receive and send SMS, and alert humans. Docs: ${siteUrl}/docs/api` },
    servers: [{ url: siteUrl }],
    security: [{ apiKey: [] }, { bearer: [] }],
    components: {
      securitySchemes: {
        apiKey: { type: "apiKey", in: "header", name: "X-API-Key" },
        bearer: { type: "http", scheme: "bearer", description: "Authorization: Bearer smshub_..." },
      },
    },
    paths,
  };
}

/** llms.txt: what an agent needs to start, in plain text. */
export function llmsTxt(siteUrl: string, name: string) {
  const lines = [
    `# ${name}`,
    "",
    `> Rent a US phone number that receives SMS and one-time codes, send texts from your own Twilio or Telnyx number, and have scripts and agents text or call a human. Everything works by REST API, CLI and MCP.`,
    "",
    "## Start",
    "",
    `- API key: create one at ${siteUrl}/settings/api-keys and send it as \`X-API-Key: smshub_...\` or \`Authorization: Bearer smshub_...\`.`,
    `- MCP (streamable HTTP): ${siteUrl}${MCP_URL} with the same header. Stdio: \`npx -y ${NPM_PACKAGE} mcp\` with SMSHUB_API_KEY set.`,
    `- CLI: \`npx ${NPM_PACKAGE} help\` (bin: smshub-cli).`,
    `- Attribution: ${SOURCE_HEADER_DOC}`,
    `- OpenAPI: ${siteUrl}/openapi.json`,
    `- Docs: ${siteUrl}/docs/api`,
    "",
    "## Endpoints",
    "",
    ...ENDPOINTS.map((e) => `- ${e.method} ${e.path}: ${e.summary}${e.mcp ? ` (MCP: ${e.mcp})` : ""}`),
    "",
    "## Webhooks",
    "",
    ...WEBHOOK_EVENT_TYPES.map((t) => `- ${t}: ${WEBHOOK_EVENT_DOCS[t]}`),
    "",
    ...WEBHOOK_GUIDE.map((g) => `- ${g}`),
    "",
  ];
  return lines.join("\n");
}
