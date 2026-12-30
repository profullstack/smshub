/** Client-safe: the only places a buyer's browser may be sent to pay. */
export function safeHandoffUrl(raw: unknown): string | null {
  try {
    const u = new URL(String(raw));
    if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
    if (u.hostname === "www.paypal.com" && u.pathname === "/checkoutnow") return u.toString();
    if (u.hostname === "coinpayportal.com" && u.pathname.startsWith("/pay/")) return u.toString();
    return null;
  } catch {
    return null;
  }
}
