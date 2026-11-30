"use client";

import { useEffect, useState } from "react";

/**
 * Makes smshub.dev the browser's handler for tel: and sms: links, so a click on
 * one anywhere opens /handle here instead of an OS dialer that may not exist.
 * Chrome, Edge and Firefox allow both schemes (they are on the HTML safelist);
 * TronBrowser routes them here already and hides this button.
 */
export function PhoneLinkHandlerButton() {
  const [state, setState] = useState<"idle" | "asked" | "unsupported" | "tron">("idle");

  useEffect(() => {
    if (document.documentElement.dataset.tronPhoneLinks === "smshub") setState("tron");
    else if (typeof navigator.registerProtocolHandler !== "function") setState("unsupported");
  }, []);

  if (state === "tron") return null;
  if (state === "unsupported") {
    return <p className="text-sm text-gray-500">This browser cannot hand phone links to a website.</p>;
  }

  const register = () => {
    const url = `${window.location.origin}/handle?uri=%s`;
    try {
      navigator.registerProtocolHandler("tel", url);
      navigator.registerProtocolHandler("sms", url);
      setState("asked");
    } catch {
      setState("unsupported");
    }
  };

  return state === "asked" ? (
    <p className="text-sm text-gray-400">
      Your browser asked whether smshub.dev may open phone links. If you allowed it, tel: and sms: links now open here.
    </p>
  ) : (
    <button
      type="button"
      onClick={register}
      className="text-sm px-3 py-1.5 rounded-lg border border-gray-700 text-gray-300 hover:text-white hover:border-gray-500"
    >
      Open phone links with smshub.dev
    </button>
  );
}
