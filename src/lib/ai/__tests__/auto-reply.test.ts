import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanReply, suggestReply } from "../auto-reply";

describe("suggestReply", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, C0MPUTE_API_KEY: "test-key", C0MPUTE_MODELS: "a,b" };
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it("throws when C0MPUTE_API_KEY is not set", async () => {
    delete process.env.C0MPUTE_API_KEY;

    await expect(
      suggestReply({
        messages: [{ direction: "inbound", body: "Hello", created_at: "2024-01-01T00:00:00Z" }],
      })
    ).rejects.toThrow("C0MPUTE_API_KEY is not configured");
  });

  it("returns a suggestion on successful API call", async () => {
    const mockResponse = {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "Thanks for reaching out!" } }],
      }),
    };

    vi.spyOn(global, "fetch").mockResolvedValue(mockResponse as Response);

    const result = await suggestReply({
      messages: [
        { direction: "inbound", body: "Hi there", created_at: "2024-01-01T00:00:00Z" },
        { direction: "outbound", body: "Hello!", created_at: "2024-01-01T00:01:00Z" },
        { direction: "inbound", body: "How are you?", created_at: "2024-01-01T00:02:00Z" },
      ],
      contactName: "John",
    });

    expect(result.suggestion).toBe("Thanks for reaching out!");
    expect(fetch).toHaveBeenCalledWith(
      "https://infernetprotocol.com/v1/chat/completions",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer test-key",
        }),
      })
    );
  });

  it("throws on API error", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => "Rate limited",
    } as Response);

    await expect(
      suggestReply({
        messages: [{ direction: "inbound", body: "Hello", created_at: "2024-01-01T00:00:00Z" }],
      })
    ).rejects.toThrow(/a: HTTP 429.*b: HTTP 429/);
  });

  it("throws when no suggestion generated", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [] }),
    } as Response);

    await expect(
      suggestReply({
        messages: [{ direction: "inbound", body: "Hello", created_at: "2024-01-01T00:00:00Z" }],
      })
    ).rejects.toThrow("No suggestion generated");
  });

  it("tries the next c0mpute model when the first fails", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({ ok: false, status: 503, text: async () => "no node" } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: 'You: "See you at 5"' } }] }),
      } as Response);

    const result = await suggestReply({
      messages: [{ direction: "inbound", body: "5 ok?", created_at: "2024-01-01T00:00:00Z" }],
    });
    expect(result.suggestion).toBe("See you at 5");
    expect(vi.mocked(fetch).mock.calls.map((c) => JSON.parse(String(c[1]?.body)).model)).toEqual(["a", "b"]);
  });

  it("refuses an essay", () => {
    expect(() => cleanReply("x".repeat(2000))).toThrow(/too long/);
  });
});
