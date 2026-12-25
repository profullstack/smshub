import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/__tests__/fake-db";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { recordInbound } from "@/lib/inbound";
import { sendMessage } from "@/lib/messages/send";
import { checkWhatsApp, clearWhatsAppBeforeRelease, connectWhatsApp, listWhatsApp } from "../service";

const OWN = "11111111-1111-4111-8111-111111111111";
const RENTED = "22222222-2222-4222-8222-222222222222";
const KIM = "+14155551234";

class Db extends FakeDb {
  taken = 0;
  async rpc(_fn: string, a: { p_cap: number }) {
    return { data: this.taken < a.p_cap ? Boolean(++this.taken) : false, error: null };
  }
}

const calls: { method: string; path: string; auth: string; body: Record<string, unknown> | null }[] = [];
let answer: (method: string, path: string) => { status?: number; body: unknown };

function setup(connected = [OWN, RENTED]) {
  const db = new Db();
  db.rows("phone_numbers").push(
    { id: OWN, user_id: "u1", number: "+14085550001", status: "active", managed: false, provider_id: "p1", providers: { type: "telnyx", api_key: "OWNKEY", api_secret: null } },
    { id: RENTED, user_id: "u1", number: "+14085550002", status: "active", managed: true, provider_id: "p2", providers: { type: "telnyx", api_key: "__managed__", api_secret: null } }
  );
  for (const id of connected) db.rows("whatsapp_lines").push({ phone_number_id: id, user_id: "u1", status: "connected", month_count: 0 });
  return { db, client: db as unknown as SupabaseClient };
}

const receive = (client: SupabaseClient, id: string, channel: "sms" | "whatsapp" = "whatsapp", from = KIM) =>
  recordInbound(client, { id, user_id: "u1", number: "+1", provider_id: "p1" }, { from, to: "+1", body: "hey", provider: "telnyx", providerMessageId: `${id}${channel}${from}`, channel });

describe("WhatsApp service", () => {
  beforeEach(() => {
    calls.length = 0;
    resetRateLimitStore();
    vi.stubEnv("TELNYX_API_KEY", "HOUSEKEY");
    vi.stubEnv("TELNYX_WHATSAPP_APP_ID", "");
    vi.stubEnv("WHATSAPP_RENTED_MONTHLY_CAP", "");
    answer = () => ({ body: { data: { id: "wa1" } } });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const path = url.replace("https://api.telnyx.com/v2", "");
      calls.push({ method: init.method!, path, auth: (init.headers as Record<string, string>).Authorization, body: init.body ? JSON.parse(String(init.body)) : null });
      const a = answer(init.method!, path);
      return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("replies inside the window with the owner's key, in a thread apart from SMS", async () => {
    const { db, client } = setup();
    await receive(client, OWN, "sms");
    await receive(client, OWN);
    expect(db.rows("conversations").map((c) => c.channel).sort()).toEqual(["sms", "whatsapp"]);
    await sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: OWN, message: "hello" });
    expect(calls).toMatchObject([{ method: "POST", path: "/messages/whatsapp", auth: "Bearer OWNKEY", body: { from: "+14085550001", to: KIM, whatsapp_message: { type: "text" } } }]);
    const wa = db.rows("conversations").find((c) => c.channel === "whatsapp")!;
    expect(db.rows("messages").find((m) => m.direction === "outbound")).toMatchObject({ conversation_id: wa.id, status: "sent", provider_message_id: "wa1" });
  });

  it("an SMS does not open the WhatsApp window, nor does an old message", async () => {
    const { db, client } = setup();
    const send = () => sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: OWN, message: "hello" });
    await receive(client, OWN, "sms");
    await expect(send()).rejects.toMatchObject({ status: 409 });
    await receive(client, OWN);
    for (const m of db.rows("messages")) m.created_at = new Date(Date.now() - 25 * 3600_000).toISOString();
    await expect(send()).rejects.toMatchObject({ status: 409 });
    expect(calls).toHaveLength(0);
  });

  it("sends an approved template outside the window, own numbers only", async () => {
    const { db, client } = setup();
    answer = (_m, path) =>
      path.startsWith("/whatsapp/message_templates")
        ? { body: { data: [{ name: "ready", language: "en_US", components: [{ type: "BODY", text: "Hi {{1}}" }] }] } }
        : { body: { data: { id: "wa2" } } };
    const template = { name: "ready", params: ["Kim"] };
    await sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: OWN, template });
    expect(db.rows("messages")[0]).toMatchObject({ body: "Hi Kim", status: "sent" });
    await expect(sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: OWN, template: { name: "ready" } })).rejects.toMatchObject({ status: 400 });
    await expect(sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: OWN, template: { name: "nope" } })).rejects.toMatchObject({ status: 400 });
    await expect(sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: RENTED, template })).rejects.toMatchObject({ status: 403 });
  });

  it("rented numbers reply on our key up to the monthly cap", async () => {
    vi.stubEnv("WHATSAPP_RENTED_MONTHLY_CAP", "1");
    const { client } = setup();
    await receive(client, RENTED);
    const send = () => sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: RENTED, message: "yo" });
    await send();
    expect(calls[0].auth).toBe("Bearer HOUSEKEY");
    await expect(send()).rejects.toMatchObject({ status: 429 });
    expect(calls).toHaveLength(1);
  });

  it("refuses crypto, other people's numbers, and numbers not on WhatsApp", async () => {
    const { client } = setup([OWN]);
    await receive(client, OWN);
    await receive(client, RENTED);
    await expect(sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: OWN, message: "buy bitcoin" })).rejects.toMatchObject({ status: 400 });
    await expect(sendMessage(client, "u2", { channel: "whatsapp", to: KIM, from: OWN, message: "x" })).rejects.toMatchObject({ status: 404 });
    await expect(sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: RENTED, message: "x" })).rejects.toMatchObject({ status: 409 });
    await expect(connectWhatsApp(client, "u2", OWN)).rejects.toMatchObject({ status: 404 });
    expect(calls).toHaveLength(0);
  });

  it("files a refused send as failed", async () => {
    const { db, client } = setup();
    await receive(client, OWN);
    answer = () => ({ status: 400, body: { errors: [{ code: "40008", title: "Undeliverable", detail: "no" }] } });
    await expect(sendMessage(client, "u1", { channel: "whatsapp", to: KIM, from: OWN, message: "x" })).rejects.toMatchObject({ status: 502 });
    expect(db.rows("messages").at(-1)).toMatchObject({ status: "failed", error_code: "40008" });
  });

  it("connects an own number through Telnyx and routes its messages here", async () => {
    const { client } = setup([]);
    expect((await connectWhatsApp(client, "u1", OWN)).line.status).toBe("pending");
    answer = () => ({ status: 404, body: {} });
    expect(await checkWhatsApp(client, "u1", OWN)).toMatchObject({ status: "pending", detail: "Not signed up for WhatsApp yet" });
    answer = (m, path) => {
      if (path.startsWith("/messaging_profiles")) return { body: { data: [{ id: "mp1", name: "x", webhook_url: null }] } };
      if (path.startsWith("/phone_numbers/messaging")) return { body: { data: [{ phone_number: "+14085550001", messaging_profile_id: "mp1" }] } };
      return { body: { data: { status: "CONNECTED" } } };
    };
    expect(await checkWhatsApp(client, "u1", "+14085550001")).toMatchObject({ status: "connected", detail: null });
    expect(calls.at(-1)).toMatchObject({ method: "PATCH", path: "/whatsapp/phone_numbers/%2B14085550001/profile", body: { profile_id: "mp1" } });
  });

  it("rented numbers connect only once our Meta app is set", async () => {
    const { client } = setup([]);
    await expect(connectWhatsApp(client, "u1", RENTED)).rejects.toMatchObject({ status: 503 });
    vi.stubEnv("TELNYX_WHATSAPP_APP_ID", "999");
    answer = () => ({ body: { data: { id: "hs1", url: "https://acct.fyi?token=t" } } });
    expect(await connectWhatsApp(client, "u1", RENTED)).toMatchObject({ url: "https://acct.fyi?token=t", line: { status: "pending" } });
    expect(calls[0]).toMatchObject({ path: "/whatsapp/hosted_signups", auth: "Bearer HOUSEKEY", body: { app_id: "999" } });
  });

  it("takes a rented number off WhatsApp before it is released, and retries if Telnyx refuses", async () => {
    const { db, client } = setup();
    answer = () => ({ status: 500, body: {} });
    await expect(clearWhatsAppBeforeRelease(client, RENTED, "+14085550002", "HOUSEKEY")).rejects.toThrow();
    answer = () => ({ status: 404, body: {} });
    await clearWhatsAppBeforeRelease(client, RENTED, "+14085550002", "HOUSEKEY");
    expect(db.rows("whatsapp_lines").map((r) => r.phone_number_id)).toEqual([OWN]);
    calls.length = 0;
    await clearWhatsAppBeforeRelease(client, RENTED, "+14085550002", "HOUSEKEY");
    expect(calls).toHaveLength(0);
  });

  it("lists every number with how it connects", async () => {
    const { client } = setup([OWN]);
    expect(await listWhatsApp(client, "u1")).toMatchObject([
      { status: "connected", connect: "telnyx_portal", replies_left: null },
      { status: "off", connect: "not_open_yet", replies_left: 1000 },
    ]);
  });
});
