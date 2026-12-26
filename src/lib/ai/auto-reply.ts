/**
 * AI reply suggestions, on the c0mpute network only. There is no paid provider
 * behind it: when no c0mpute model answers, the caller gets an error.
 */

const DEFAULT_MODELS = "eriktonon/qwen3.8-uncensored:9b,devstral:24b";
/** Two SMS segments' worth, with room: longer is a model that ignored the brief. */
const MAX_REPLY_CHARS = 480;

export interface Message {
  direction: "inbound" | "outbound";
  body: string;
  created_at: string;
}

export interface SuggestReplyOptions {
  messages: Message[];
  contactName?: string | null;
  contactPhone?: string;
}

export interface SuggestReplyResult {
  suggestion: string;
}

/**
 * Generate a reply suggestion, trying each c0mpute model in turn.
 */
export async function suggestReply(
  options: SuggestReplyOptions
): Promise<SuggestReplyResult> {
  const apiKey = process.env.C0MPUTE_API_KEY;
  if (!apiKey) {
    throw new Error("C0MPUTE_API_KEY is not configured");
  }

  const { messages, contactName, contactPhone } = options;

  const conversationContext = messages
    .slice(-20) // Last 20 messages for context
    .map(
      (m) =>
        `${m.direction === "inbound" ? (contactName || contactPhone || "Contact") : "You"}: ${m.body}`
    )
    .join("\n");

  const systemPrompt = `You are an SMS reply assistant. Generate a brief, natural reply suggestion for an SMS conversation. Keep it concise (1-2 sentences max) and appropriate for text messaging. Never make up facts, times, prices or links that are not in the conversation; ask or say you will check instead. Do not use emojis unless the conversation style uses them. Reply with ONLY the suggested message text, nothing else.`;

  const userPrompt = `Here is the recent SMS conversation with ${contactName || contactPhone || "a contact"}:\n\n${conversationContext}\n\nSuggest a reply:`;

  const base = (process.env.C0MPUTE_URL || "https://infernetprotocol.com").replace(/\/+$/, "");
  const models = (process.env.C0MPUTE_MODELS || DEFAULT_MODELS)
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const failures: string[] = [];

  for (const model of models) {
    try {
      const response = await fetch(`${base}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          max_tokens: 150,
          temperature: 0.7,
          p2p_only: true,
        }),
        // Someone is waiting on the button.
        signal: AbortSignal.timeout(45_000),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 150)}`);
      }
      const data = await response.json();
      return { suggestion: cleanReply(data.choices?.[0]?.message?.content ?? "") };
    } catch (error) {
      failures.push(`${model}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  throw new Error(`c0mpute could not suggest a reply. ${failures.join(" | ")}`);
}

/** Only the message itself: small models add a "You:" label, quotes or thinking. Throws when nothing usable is left. */
export function cleanReply(raw: string): string {
  const text = raw
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .trim()
    .replace(/^(you|me|reply|suggested reply|suggestion)\s*:\s*/i, "")
    .replace(/^(["\u201c])([\s\S]*)["\u201d]$/, "$2")
    .trim();
  if (!text) throw new Error("No suggestion generated");
  if (text.length > MAX_REPLY_CHARS) throw new Error("The suggestion was too long for a text message");
  return text;
}
