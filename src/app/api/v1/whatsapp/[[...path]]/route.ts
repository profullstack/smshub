import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { resolveUser } from "@/lib/request-user";
import { VaultLockedError } from "@/lib/vault/provider-credentials";
import { checkWhatsApp, connectWhatsApp, disconnectWhatsApp, listTemplates, listWhatsApp, WhatsAppError } from "@/lib/whatsapp/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * WhatsApp on the caller's numbers (API key or browser session). :id is a
 * number id or the E.164 number.
 *
 *   GET    /                 every number and its WhatsApp state
 *   POST   /:id/connect      where to sign in to Meta, and the steps
 *   POST   /:id/check        is it live yet; routes incoming messages here
 *   GET    /:id/templates    approved templates
 *   DELETE /:id              take it off WhatsApp
 */
async function handle(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const who = await resolveUser(request);
  if ("error" in who) return NextResponse.json({ error: who.error }, { status: who.status });
  const [rawId, action, extra] = (await params).path ?? [];
  const user = who.user.userId;
  const db = createServiceClient();
  try {
    // A percent-encoded + arrives undecoded in route params.
    const id = rawId ? decodeURIComponent(rawId) : "";
    const route = `${request.method} ${id ? "/:id" : "/"}${action ? `/${action}` : ""}${extra ? "/?" : ""}`;
    switch (route) {
      case "GET /":
        return NextResponse.json({ lines: await listWhatsApp(db, user) });
      case "POST /:id/connect":
        return NextResponse.json(await connectWhatsApp(db, user, id));
      case "POST /:id/check":
        return NextResponse.json({ line: await checkWhatsApp(db, user, id) });
      case "GET /:id/templates":
        return NextResponse.json({ templates: await listTemplates(db, user, id) });
      case "DELETE /:id":
        return NextResponse.json({ line: await disconnectWhatsApp(db, user, id) });
      default:
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
  } catch (error) {
    if (error instanceof WhatsAppError || error instanceof VaultLockedError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof URIError) return NextResponse.json({ error: "Bad number" }, { status: 400 });
    console.error("[whatsapp api]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
