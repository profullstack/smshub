import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import PricingPage, { generateMetadata } from "../page";

const ENV_KEYS = ["MANAGED_NUMBER_PRICE_USD", "SMSHUB_PAYPAL_ENABLED"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  cleanup();
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("/pricing", () => {
  it("shows the monthly price and a buy link above everything else", () => {
    delete process.env.MANAGED_NUMBER_PRICE_USD;
    render(<PricingPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Pricing" })).toBeTruthy();
    expect(screen.getByText("$5 a month")).toBeTruthy();

    const buy = screen.getAllByRole("link", { name: /Rent a number · \$5\/mo/ });
    expect(buy.length).toBeGreaterThanOrEqual(2);
    for (const a of buy) expect(a.getAttribute("href")).toBe("/numbers");
  });

  it("lists what each term costs, from the same price the checkout charges", () => {
    process.env.MANAGED_NUMBER_PRICE_USD = "7";
    render(<PricingPage />);

    const cells = screen.getAllByRole("cell").map((c) => c.textContent);
    expect(cells).toEqual(["1 month", "$7", "3 months", "$21", "6 months", "$42", "12 months", "$84"]);
    expect(generateMetadata().description).toContain("$7 a month");
  });

  it("mentions PayPal only while the PayPal rail is switched on", () => {
    delete process.env.SMSHUB_PAYPAL_ENABLED;
    const off = render(<PricingPage />);
    expect(off.container.textContent).not.toMatch(/PayPal/);
    cleanup();

    process.env.SMSHUB_PAYPAL_ENABLED = "1";
    const on = render(<PricingPage />);
    expect(on.container.textContent).toMatch(/or with PayPal/);
  });
});
