"use client";

import { useState, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { WhatsAppTemplateForm } from "./whatsapp";
import type { WhatsAppLine } from "@/lib/whatsapp/service";
import { useToast } from "@/contexts/toast-context";

interface PhoneNumber {
  id: string;
  number: string;
  friendly_name: string | null;
}

interface NamedContact {
  id: string;
  phone: string;
  name: string | null;
}

interface NewMessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSent: () => void;
  /** Preselects this number as "From", e.g. the line the inbox is filtered to. */
  defaultNumberId?: string;
  /** Prefills "To" (e.g. from a tel:/sms: link via /handle). */
  initialRecipient?: string;
  /** Prefills the message (an sms: link's body=). */
  initialBody?: string;
}

export function NewMessageModal({ isOpen, onClose, onSent, defaultNumberId, initialRecipient, initialBody }: NewMessageModalProps) {
  const [phoneNumbers, setPhoneNumbers] = useState<PhoneNumber[]>([]);
  const [selectedNumberId, setSelectedNumberId] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [messageBody, setMessageBody] = useState("");
  const [contacts, setContacts] = useState<NamedContact[]>([]);
  const [sending, setSending] = useState(false);
  // Your own numbers that are on WhatsApp: a new chat there starts with a template.
  const [waIds, setWaIds] = useState<string[]>([]);
  const [channel, setChannel] = useState<"sms" | "whatsapp">("sms");
  const onWhatsApp = channel === "whatsapp" && waIds.includes(selectedNumberId);
  const recipientRef = useRef<HTMLInputElement>(null);
  const supabase = createClient();
  const { addToast } = useToast();

  useEffect(() => {
    if (isOpen && defaultNumberId) setSelectedNumberId(defaultNumberId);
  }, [isOpen, defaultNumberId]);

  // Fill once per prefill value, so typing over it is never reset.
  const prefilled = useRef("");
  useEffect(() => {
    const key = `${initialRecipient ?? ""}\n${initialBody ?? ""}`;
    if (!isOpen || !initialRecipient || prefilled.current === key) return;
    prefilled.current = key;
    setRecipientPhone(initialRecipient);
    if (initialBody) setMessageBody(initialBody);
  }, [isOpen, initialRecipient, initialBody]);

  useEffect(() => {
    if (!isOpen) return;

    const loadNumbers = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("phone_numbers")
        .select("id, number, friendly_name")
        .eq("user_id", user.id);
      if (data) {
        setPhoneNumbers(data);
        if (data.length > 0 && !data.some((n) => n.id === selectedNumberId)) {
          setSelectedNumberId(data[0].id);
        }
      }
    };

    loadNumbers();
    fetch("/api/v1/whatsapp")
      .then((r) => (r.ok ? r.json() : { lines: [] }))
      .then((d: { lines?: WhatsAppLine[] }) => setWaIds((d.lines ?? []).filter((l) => l.status === "connected" && !l.rented).map((l) => l.phone_number_id)))
      .catch(() => setWaIds([]));
    fetch("/api/contacts")
      .then((r) => (r.ok ? r.json() : { contacts: [] }))
      .then((d: { contacts?: NamedContact[] }) => setContacts((d.contacts ?? []).filter((c) => c.name)))
      .catch(() => setContacts([]));
    setTimeout(() => recipientRef.current?.focus(), 100);
  }, [isOpen, supabase, selectedNumberId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    // Enter in "To" must not send a text while composing for WhatsApp.
    if (onWhatsApp) return;
    if (!recipientPhone.trim() || !messageBody.trim() || !selectedNumberId) return;

    setSending(true);
    try {
      const res = await fetch("/api/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: recipientPhone.trim(),
          phoneNumberId: selectedNumberId,
          message: messageBody.trim(),
        }),
      });

      if (res.ok) {
        addToast("Message sent!", "success");
        setRecipientPhone("");
        setMessageBody("");
        onSent();
        onClose();
      } else {
        const data = await res.json();
        addToast(data.error || "Failed to send message", "error");
      }
    } catch {
      addToast("Failed to send message", "error");
    } finally {
      setSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-md shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">New Message</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-200 text-xl leading-none">
            ×
          </button>
        </div>

        <form onSubmit={handleSend} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">From</label>
            <select
              value={selectedNumberId}
              onChange={(e) => setSelectedNumberId(e.target.value)}
              required
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg"
            >
              {phoneNumbers.length === 0 && <option value="">No numbers configured</option>}
              {phoneNumbers.map((pn) => (
                <option key={pn.id} value={pn.id}>
                  {pn.friendly_name || pn.number}
                </option>
              ))}
            </select>
          </div>

          {waIds.includes(selectedNumberId) && (
            <div className="flex gap-2" role="group" aria-label="Send as">
              {(["sms", "whatsapp"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={channel === c}
                  onClick={() => setChannel(c)}
                  className={`rounded-full px-3 py-1 text-sm font-medium ${channel === c ? "bg-blue-600 text-white" : "bg-gray-800 text-gray-400 hover:text-gray-200"}`}
                >
                  {c === "sms" ? "Text" : "WhatsApp"}
                </button>
              ))}
            </div>
          )}

          {contacts.length > 0 && (
            <div>
              <label htmlFor="compose-contact" className="block text-sm font-medium text-gray-300 mb-1">Contact</label>
              <select
                id="compose-contact"
                value={contacts.find((c) => c.phone === recipientPhone.trim())?.id ?? ""}
                onChange={(e) => {
                  const c = contacts.find((x) => x.id === e.target.value);
                  if (c) setRecipientPhone(c.phone);
                }}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg"
              >
                <option value="">Pick by name, or type a number below</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">To</label>
            <input
              ref={recipientRef}
              type="tel"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              placeholder="+1234567890"
              required
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {onWhatsApp ? (
            <WhatsAppTemplateForm
              numberId={selectedNumberId}
              to={recipientPhone}
              onSent={() => {
                addToast("WhatsApp message sent!", "success");
                setRecipientPhone("");
                onSent();
                onClose();
              }}
            />
          ) : (
          <>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Message</label>
            <textarea
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              placeholder="Type your message..."
              rows={3}
              required
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>

          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-300 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || !recipientPhone.trim() || !messageBody.trim() || !selectedNumberId}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg font-medium transition-colors"
            >
              {sending ? "Sending..." : "Send"}
            </button>
          </div>
          </>
          )}
        </form>
      </div>
    </div>
  );
}
