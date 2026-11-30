/**
 * tel: and sms: links, as a browser hands them to smshub.dev/handle?uri=%s
 * (navigator.registerProtocolHandler) or TronBrowser forwards a click.
 *
 * RFC 3966 (tel) and RFC 5724 (sms): `tel:+1-800-555-1212`, `sms:+18005551212?body=hi`,
 * `sms:+1555...,+1555...` (several recipients; the first is used), plus the
 * non-standard `sms://` and `smsto:` forms some pages still write.
 */
export type PhoneUri = {
  kind: "tel" | "sms";
  /** E.164 (`+18005551212`) when the number is dialable, else null. */
  e164: string | null;
  /** The number as written, for display when it is not E.164-shaped. */
  raw: string;
  /** Prefilled text (sms `body=`), trimmed to 1600 characters. */
  body: string;
};

const SCHEME = /^\s*(tel|sms|smsto|callto):(?:\/\/)?/i;

/** Digits with an optional leading +; a bare 10-digit number is taken as US/Canada. */
export function toE164(input: string): string | null {
  const s = String(input ?? "").trim();
  const plus = s.startsWith("+");
  const digits = s.replace(/[^\d]/g, "");
  if (!digits) return null;
  if (plus) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export function parsePhoneUri(uri: string | null | undefined): PhoneUri | null {
  if (!uri) return null;
  let s = String(uri);
  try {
    // The browser substitutes %s percent-encoded; a hand-typed link may not be.
    if (/%[0-9a-f]{2}/i.test(s) && !SCHEME.test(s)) s = decodeURIComponent(s);
  } catch {
    return null;
  }
  const m = SCHEME.exec(s);
  if (!m) return null;
  const kind = /^tel|callto$/i.test(m[1]) ? "tel" : "sms";
  const rest = s.slice(m[0].length);
  const [target, query = ""] = rest.split("?", 2);
  // RFC 3966 parameters (;ext=, ;phone-context=) follow the number.
  let raw = target.split(";")[0];
  try {
    raw = decodeURIComponent(raw);
  } catch {
    /* keep as written */
  }
  raw = raw.split(",")[0].trim().slice(0, 40);
  let body = "";
  if (kind === "sms" && query) {
    try {
      body = new URLSearchParams(query).get("body") ?? "";
    } catch {
      body = "";
    }
  }
  if (!raw) return null;
  return { kind, e164: toE164(raw), raw, body: body.slice(0, 1600) };
}

/** `+18005551212` as `+1 (800) 555-1212`; other countries stay E.164. */
export function formatPhone(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : e164;
}

/** The inbox URL that opens New Message prefilled. */
export function composeHref(p: Pick<PhoneUri, "e164" | "body">): string {
  const q = new URLSearchParams();
  if (p.e164) q.set("compose", p.e164);
  if (p.body) q.set("body", p.body);
  return `/inbox?${q.toString()}`;
}
