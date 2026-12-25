/**
 * WhatsApp messages as Telnyx carries them: reading an inbound webhook and
 * building an outbound one. No database or network here.
 */

import type { InboundMessage } from "@/lib/providers/types";

/** A person who hides their number is known by a business-scoped id, e.g. US.13491208655302741918. */
const BSUID = /^[A-Z]{2}\.(ENT\.)?[A-Za-z0-9]{1,128}$/;
export const isBsuid = (v: string) => BSUID.test(v);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");

export const isWhatsAppPayload = (payload: Obj | undefined) => payload?.type === "WHATSAPP";

/** Our number on an inbound event: WhatsApp sends one string where SMS sends a list. */
export function inboundTo(payload: Obj): string {
  if (typeof payload.to === "string") return payload.to;
  return str(obj((payload.to as unknown[] | undefined)?.[0]).phone_number);
}

const MEDIA = ["image", "video", "audio", "document", "sticker"] as const;
type MediaType = (typeof MEDIA)[number];

/** Null for events that are not a new message (a deleted one, or one with no sender). */
export function parseWhatsAppInbound(event: Obj): InboundMessage | null {
  const payload = obj(obj(event.data).payload);
  const body = obj(payload.body);
  const from = str(body.from) || str(obj(payload.from).phone_number) || str(body.from_user_id);
  if (!from) return null;
  const read = readBody(body);
  if (!read) return null;
  return {
    from,
    to: inboundTo(payload),
    body: read.text,
    providerMessageId: str(payload.id) || str(body.id) || str(obj(event.data).id),
    provider: "telnyx",
    channel: "whatsapp",
    mediaUrl: read.mediaUrl,
    mediaType: read.mediaType,
  };
}

function readBody(body: Obj): { text: string; mediaUrl?: string; mediaType?: string } | null {
  const type = str(body.type);
  if (type === "text") return { text: str(obj(body.text).body) };
  if ((MEDIA as readonly string[]).includes(type)) {
    const m = obj(body[type]);
    const url = str(m.url);
    const label = str(m.caption) || str(m.filename);
    // Without a url Telnyx could not store the file; say so instead of showing an empty bubble.
    if (!/^https:\/\//i.test(url)) return { text: label ? `[${type}: not available] ${label}` : `[${type}: not available]` };
    return { text: label || `[${type}]`, mediaUrl: url, mediaType: type };
  }
  if (type === "location") {
    const l = obj(body.location);
    const place = [str(l.name), str(l.address)].filter(Boolean).join(", ");
    return { text: `📍 ${place ? `${place} ` : ""}(${l.latitude ?? "?"}, ${l.longitude ?? "?"})` };
  }
  if (type === "contacts") {
    const names = (Array.isArray(body.contacts) ? body.contacts : []).map((c) => {
      const phones = (obj(c).phones as unknown[] | undefined) ?? [];
      return [str(obj(obj(c).name).formatted_name), str(obj(phones[0]).phone)].filter(Boolean).join(" ");
    });
    return { text: `👤 ${names.filter(Boolean).join(", ") || "Contact"}` };
  }
  if (type === "reaction") {
    const emoji = str(obj(body.reaction).emoji);
    return emoji ? { text: `Reacted ${emoji}` } : null;
  }
  if (type === "button") return { text: str(obj(body.button).text) };
  if (type === "interactive") {
    const i = obj(body.interactive);
    const reply = obj(i.button_reply ?? i.list_reply ?? i.nfm_reply);
    return { text: str(reply.title) || str(reply.body) || "[interactive reply]" };
  }
  if (type === "edit") {
    const edited = readBody(obj(obj(body.edit).message));
    return edited ? { ...edited, text: `Edited: ${edited.text}` } : null;
  }
  if (type === "revoke") return null;
  return { text: `[${type || "unknown"} message, not supported yet]` };
}

export interface TemplateInput {
  name: string;
  language: string;
  /** Values for {{1}}, {{2}}… in the template body, in order. */
  params: string[];
}

/** A template from API, MCP or browser input; null when it is not one. */
export function cleanTemplate(v: unknown): TemplateInput | null {
  const t = obj(v);
  const name = str(t.name).trim();
  const language = str(t.language).trim() || "en_US";
  const params = t.params === undefined ? [] : t.params;
  if (!/^[a-z0-9_]{1,512}$/.test(name) || !/^[A-Za-z]{2,3}(_[A-Za-z]{2,4})?$/.test(language)) return null;
  if (!Array.isArray(params) || params.length > 50 || !params.every((p) => typeof p === "string" && p.length > 0 && p.length <= 1024)) return null;
  return { name, language, params };
}

export function mediaTypeOf(url: string): MediaType {
  let path = url;
  try {
    path = new URL(url).pathname;
  } catch {
    // Not a URL: Telnyx will say so.
  }
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? "";
  if (["mp4", "3gp"].includes(ext)) return "video";
  if (["aac", "amr", "mp3", "m4a", "ogg", "opus"].includes(ext)) return "audio";
  if (["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "zip"].includes(ext)) return "document";
  return "image";
}

/** The whatsapp_message object for POST /v2/messages/whatsapp. */
export function buildWhatsAppMessage(input: { text: string; mediaUrl?: string; template?: TemplateInput | null }): Obj {
  if (input.template) {
    const { name, language, params } = input.template;
    return {
      type: "template",
      template: {
        name,
        language: { policy: "deterministic", code: language },
        ...(params.length ? { components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] } : {}),
      },
    };
  }
  if (input.mediaUrl) {
    const type = mediaTypeOf(input.mediaUrl);
    // Audio carries no caption on WhatsApp.
    return { type, [type]: { link: input.mediaUrl, ...(input.text && type !== "audio" ? { caption: input.text } : {}) } };
  }
  return { type: "text", text: { body: input.text, preview_url: true } };
}

/** The template body with its {{n}} filled in, for the thread. */
export function renderTemplate(body: string, params: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (m, n) => params[Number(n) - 1] ?? m);
}
