import type { Metadata } from "next";
import { OrderClient } from "./order-client";
import { paypalEnabled } from "@/lib/coinpay/checkout";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your number | SMSHub",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  return <OrderClient id={(await params).id} paypal={paypalEnabled()} />;
}
