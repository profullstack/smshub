import { describe, expect, it } from "vitest";
import { buildWhatsAppMessage, cleanTemplate, inboundTo, isBsuid, mediaTypeOf, parseWhatsAppInbound, renderTemplate } from "../message";

const event = (body: Record<string, unknown>, payload: Record<string, unknown> = {}) => ({
  data: { id: "evt1", event_type: "message.received", payload: { id: "msg1", type: "WHATSAPP", from: { phone_number: "+18655550001" }, to: "+13125551234", body: { from: "+18655550001", ...body }, ...payload } },
});

describe("parseWhatsAppInbound", () => {
  it("reads a text; `to` is one string on WhatsApp", () => {
    expect(parseWhatsAppInbound(event({ type: "text", text: { body: "hi" } }))).toMatchObject({
      from: "+18655550001",
      to: "+13125551234",
      body: "hi",
      providerMessageId: "msg1",
      channel: "whatsapp",
    });
    expect(inboundTo({ to: [{ phone_number: "+1312" }] })).toBe("+1312");
  });

  it("reads media, and says so when the file was not stored", () => {
    expect(parseWhatsAppInbound(event({ type: "image", image: { url: "https://m.telnyx.com/a", caption: "look" } }))).toMatchObject({ body: "look", mediaUrl: "https://m.telnyx.com/a", mediaType: "image" });
    expect(parseWhatsAppInbound(event({ type: "audio", audio: { id: "123" } }))).toMatchObject({ body: "[audio: not available]", mediaUrl: undefined });
    expect(parseWhatsAppInbound(event({ type: "image", image: { url: "javascript:alert(1)" } }))?.mediaUrl).toBeUndefined();
  });

  it("identifies someone who hides their number by their scoped id", () => {
    const e = event({ type: "text", text: { body: "x" }, from: "", from_user_id: "US.13491208655302741918" }, { from: { phone_number: "" } });
    expect(parseWhatsAppInbound(e)?.from).toBe("US.13491208655302741918");
    expect(isBsuid("US.13491208655302741918")).toBe(true);
    expect(isBsuid("+14155551234")).toBe(false);
  });

  it("handles edits, replies, reactions and unknown types, and skips deletions", () => {
    expect(parseWhatsAppInbound(event({ type: "edit", edit: { message: { type: "text", text: { body: "new" } } } }))?.body).toBe("Edited: new");
    expect(parseWhatsAppInbound(event({ type: "interactive", interactive: { type: "button_reply", button_reply: { title: "Yes" } } }))?.body).toBe("Yes");
    expect(parseWhatsAppInbound(event({ type: "reaction", reaction: { emoji: "👍" } }))?.body).toBe("Reacted 👍");
    expect(parseWhatsAppInbound(event({ type: "order" }))?.body).toContain("order");
    expect(parseWhatsAppInbound(event({ type: "revoke", revoke: {} }))).toBeNull();
  });
});

describe("outbound", () => {
  it("builds text, media and template messages", () => {
    expect(buildWhatsAppMessage({ text: "hi" })).toEqual({ type: "text", text: { body: "hi", preview_url: true } });
    expect(buildWhatsAppMessage({ text: "cap", mediaUrl: "https://x.co/a.pdf?s=1" })).toEqual({ type: "document", document: { link: "https://x.co/a.pdf?s=1", caption: "cap" } });
    expect(buildWhatsAppMessage({ text: "cap", mediaUrl: "https://x.co/a.mp3" })).toEqual({ type: "audio", audio: { link: "https://x.co/a.mp3" } });
    expect(buildWhatsAppMessage({ text: "", template: { name: "t", language: "en_US", params: ["Kim"] } })).toMatchObject({
      type: "template",
      template: { name: "t", components: [{ type: "body", parameters: [{ type: "text", text: "Kim" }] }] },
    });
    expect(mediaTypeOf("https://x.co/pic")).toBe("image");
    expect(renderTemplate("Hi {{1}}, {{2}}", ["Kim"])).toBe("Hi Kim, {{2}}");
  });

  it("accepts only well-formed templates", () => {
    expect(cleanTemplate({ name: "order_ready" })).toEqual({ name: "order_ready", language: "en_US", params: [] });
    expect(cleanTemplate({ name: "Bad Name" })).toBeNull();
    expect(cleanTemplate({ name: "a", params: [1] })).toBeNull();
    expect(cleanTemplate("a")).toBeNull();
  });
});
