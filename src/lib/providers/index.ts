import { TwilioProvider } from "./twilio";
import { TelnyxProvider } from "./telnyx";
import { PhoneNumbersBotProvider } from "./phonenumbers-bot";
import { cryptoBlockedError, cryptoMention } from "./crypto-content";
import { toE164 } from "./phone";
import type {
  SendSMSParams,
  SendSMSResult,
  SMSProvider,
  InboundMessage,
  ProviderType,
} from "./types";

const providers: Record<string, SMSProvider> = {
  twilio: new TwilioProvider(),
  telnyx: new TelnyxProvider(),
  "phonenumbers-bot": new PhoneNumbersBotProvider(),
};

export function getProvider(name: string): SMSProvider {
  const provider = providers[name];
  if (!provider) {
    throw new Error(`Unknown SMS provider: ${name}`);
  }
  return provider;
}

/** Credentials on the per-user provider row that holds rented (managed) numbers. */
export const MANAGED_API_KEY = "__managed__";

export async function sendSMS(params: SendSMSParams): Promise<SendSMSResult> {
  // Rented numbers are receive-only: plain SMS from our unregistered (non-10DLC)
  // numbers is refused by US carriers anyway.
  // A sealed row that was never opened (see src/lib/vault): never send the placeholder.
  if (params.credentials.apiKey === "__sealed__") {
    return { success: false, error: "locked: your smshub key vault is locked. Unlock it to resume sending." };
  }
  if (params.credentials.apiKey === MANAGED_API_KEY) {
    return {
      success: false,
      error: "Rented numbers receive texts only. Sending needs your own Twilio or Telnyx number.",
    };
  }
  // Nothing that mentions crypto goes out over Telnyx: see ./crypto-content.
  if (params.provider === "telnyx") {
    const term = cryptoMention(params.body);
    if (term) return { success: false, error: cryptoBlockedError(term) };
  }
  const provider = getProvider(params.provider);
  const to = toE164(params.to);
  if (!to) {
    return {
      success: false,
      error: `Invalid recipient "${params.to}": use one phone number per message, e.g. +14155551234`,
    };
  }
  const from = toE164(params.from) ?? params.from;
  return provider.send({ ...params, to, from });
}

export function parseWebhook(
  providerName: string,
  body: Record<string, unknown>,
  headers: Headers
): InboundMessage {
  const provider = getProvider(providerName);
  return provider.parseWebhook(body, headers);
}

export function validateWebhook(
  providerName: string,
  rawBody: string,
  headers: Headers,
  url: string
): boolean {
  const provider = getProvider(providerName);
  return provider.validateWebhook(rawBody, headers, url);
}

export { toE164 } from "./phone";
export type { SendSMSParams, SendSMSResult, SMSProvider, InboundMessage, ProviderType };
