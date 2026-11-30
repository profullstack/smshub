import { describe, expect, it } from "vitest";
import { composeHref, formatPhone, parsePhoneUri, toE164 } from "../phone-uri";

describe("parsePhoneUri", () => {
  it("reads tel: with punctuation", () => {
    expect(parsePhoneUri("tel:+1-800-555-1212")).toEqual({ kind: "tel", e164: "+18005551212", raw: "+1-800-555-1212", body: "" });
  });

  it("reads a percent-encoded uri the browser substituted for %s", () => {
    expect(parsePhoneUri(encodeURIComponent("sms:+19166599471?body=hi there"))?.body).toBe("hi there");
  });

  it("takes sms body and the first of several recipients", () => {
    const p = parsePhoneUri("sms:+15551230001,+15551230002?body=Hello%20you");
    expect(p).toMatchObject({ kind: "sms", e164: "+15551230001", body: "Hello you" });
  });

  it("accepts sms://, smsto: and callto: forms", () => {
    expect(parsePhoneUri("sms://8005551212")?.e164).toBe("+18005551212");
    expect(parsePhoneUri("smsto:8005551212")?.kind).toBe("sms");
    expect(parsePhoneUri("callto:+442071234567")).toMatchObject({ kind: "tel", e164: "+442071234567" });
  });

  it("drops RFC 3966 parameters", () => {
    expect(parsePhoneUri("tel:+18005551212;ext=42")?.e164).toBe("+18005551212");
  });

  it("refuses other schemes and empties", () => {
    expect(parsePhoneUri("javascript:alert(1)")).toBeNull();
    expect(parsePhoneUri("https://evil.test")).toBeNull();
    expect(parsePhoneUri("tel:")).toBeNull();
    expect(parsePhoneUri(null)).toBeNull();
  });

  it("keeps a short code or vanity number as raw with no e164", () => {
    expect(parsePhoneUri("sms:56789")).toMatchObject({ e164: null, raw: "56789" });
  });
});

describe("toE164 / formatPhone / composeHref", () => {
  it("normalizes US numbers", () => {
    expect(toE164("(800) 555-1212")).toBe("+18005551212");
    expect(toE164("1 800 555 1212")).toBe("+18005551212");
    expect(toE164("555-1212")).toBeNull();
  });

  it("formats NANP and leaves others", () => {
    expect(formatPhone("+18005551212")).toBe("+1 (800) 555-1212");
    expect(formatPhone("+442071234567")).toBe("+442071234567");
  });

  it("builds the inbox compose link", () => {
    expect(composeHref({ e164: "+18005551212", body: "hi & bye" })).toBe("/inbox?compose=%2B18005551212&body=hi+%26+bye");
  });
});
