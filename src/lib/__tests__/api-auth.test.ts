import { describe, it, expect, vi, beforeEach } from "vitest";

// One mutable answer for the api_keys lookup.
let lookup: { data: unknown; error: unknown } = { data: null, error: null };

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: vi.fn(() => {
    const b: Record<string, unknown> = {};
    b.select = () => b;
    b.eq = () => b;
    b.maybeSingle = async () => lookup;
    b.update = () => ({ eq: () => ({ then: () => undefined }) });
    return { from: () => b };
  }),
}));

const { checkApiKey, authenticateApiKey, ApiKeyLookupError } = await import("../api-auth");

const req = (key?: string) => new Request("https://smshub.dev/api/v1/alerts", { headers: key ? { "X-API-Key": key } : {} });
const KEY = "smshub_" + "a".repeat(64);

describe("api key check", () => {
  beforeEach(() => {
    lookup = { data: null, error: null };
  });

  it("accepts a known key", async () => {
    lookup = { data: { id: "k1", user_id: "u1" }, error: null };
    expect(await checkApiKey(req(KEY))).toEqual({ auth: { userId: "u1", keyId: "k1" } });
  });

  it("answers 401 for an unknown or missing key", async () => {
    expect(await checkApiKey(req(KEY))).toEqual({ error: "Invalid API key", status: 401 });
    expect(await checkApiKey(req())).toEqual({ error: "Invalid API key", status: 401 });
  });

  it("answers 503, not 401, when the key table cannot be read (database down)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    lookup = { data: null, error: { code: "PGRST002", message: "Could not query the database for the schema cache. Retrying." } };
    const r = await checkApiKey(req(KEY));
    expect(r).toMatchObject({ status: 503 });
    await expect(authenticateApiKey(req(KEY))).rejects.toBeInstanceOf(ApiKeyLookupError);
  });
});
