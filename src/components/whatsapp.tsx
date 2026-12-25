"use client";

import { useEffect, useMemo, useState } from "react";
import type { Message } from "@/hooks/use-inbox";
import type { WhatsAppTemplate } from "@/lib/whatsapp/service";

export function WhatsAppBadge() {
  return (
    <span className="shrink-0 rounded bg-green-600/20 px-1.5 py-0.5 text-[10px] font-semibold text-green-300" title="WhatsApp conversation">
      WhatsApp
    </span>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Meta lets a business write freely only for 24 hours after the person's last message. */
export function windowIsOpen(messages: Pick<Message, "direction" | "created_at">[], now = Date.now()): boolean {
  return messages.some((m) => m.direction === "inbound" && now - new Date(m.created_at).getTime() < DAY_MS);
}

/** Pick an approved template, fill in its values and send it. */
export function WhatsAppTemplateForm({ numberId, to, onSent }: { numberId: string; to: string; onSent: () => void }) {
  const [templates, setTemplates] = useState<WhatsAppTemplate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState("");
  const [params, setParams] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    setTemplates(null);
    setError(null);
    setPicked("");
    fetch(`/api/v1/whatsapp/${numberId}/templates`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Could not load templates");
        if (live) setTemplates((d.templates as WhatsAppTemplate[]).filter((t) => t.sendable));
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [numberId]);

  const key = (t: WhatsAppTemplate) => `${t.name}|${t.language}`;
  const template = useMemo(() => templates?.find((t) => key(t) === picked) ?? null, [templates, picked]);
  const ready = Boolean(template && to.trim() && params.length === template.params && params.every((p) => p.trim()));

  const send = async () => {
    if (!template) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: "whatsapp",
          to: to.trim(),
          phoneNumberId: numberId,
          template: { name: template.name, language: template.language, params: params.map((p) => p.trim()) },
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Failed to send");
      setPicked("");
      setParams([]);
      onSent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 text-sm">
      {templates && templates.length === 0 && (
        <p className="text-gray-400">
          You have no approved templates. Make one in Telnyx under Messaging Suite, WhatsApp Messaging; Meta usually reviews it within two days.
        </p>
      )}
      {!templates && !error && <p className="text-gray-500">Loading templates...</p>}
      {templates && templates.length > 0 && (
        <select
          aria-label="Template"
          value={picked}
          onChange={(e) => {
            setPicked(e.target.value);
            const t = templates.find((x) => key(x) === e.target.value);
            setParams(Array(t?.params ?? 0).fill(""));
          }}
          className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2"
        >
          <option value="">Pick a template</option>
          {templates.map((t) => (
            <option key={key(t)} value={key(t)}>
              {t.name} ({t.language}, {t.category.toLowerCase()})
            </option>
          ))}
        </select>
      )}
      {template && (
        <>
          <p className="whitespace-pre-wrap rounded-lg bg-gray-800/60 p-3 text-gray-300">{template.body}</p>
          {params.map((p, i) => (
            <input
              key={i}
              value={p}
              onChange={(e) => setParams((cur) => cur.map((x, j) => (j === i ? e.target.value : x)))}
              placeholder={`Value for {{${i + 1}}}`}
              aria-label={`Value ${i + 1}`}
              className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2"
            />
          ))}
          <button
            type="button"
            onClick={send}
            disabled={busy || !ready}
            className="rounded-lg bg-green-600 px-4 py-2 font-medium text-white hover:bg-green-700 disabled:opacity-50"
          >
            {busy ? "Sending..." : "Send template"}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

/** Shown in place of the message box once the 24-hour window has closed. */
export function WindowClosed({ rented, numberId, to, onSent }: { rented: boolean; numberId: string; to: string; onSent: () => void }) {
  return (
    <div className="space-y-3 border-t border-gray-800 bg-gray-900 p-4">
      <p className="text-sm text-yellow-200">
        {rented
          ? "WhatsApp allows replies for 24 hours after their last message, and that has passed. You can write again once they message you."
          : "WhatsApp allows free-form replies for 24 hours after their last message, and that has passed. An approved template still goes through."}
      </p>
      {!rented && <WhatsAppTemplateForm numberId={numberId} to={to} onSent={onSent} />}
    </div>
  );
}
