"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from "@/contexts/toast-context";
import { ProfileCard } from "@/components/profile-card";
import { RedeemCard } from "@/components/redeem-card";
import { CoinpayCard } from "@/components/coinpay-card";
import { GroupCallIntegrationCard } from "@/components/groupcall-integration-card";
import { KeyVaultCard } from "@/components/key-vault-card";
import {
  ProviderTestPanel,
  SETUP_GUIDES,
  SetupGuideLink,
  WebhookSetupSummary,
  type WebhookSetupResult,
} from "@/components/provider-setup";

interface ProviderRow {
  id: string;
  type: string;
  api_key: string;
  api_secret: string | null;
  created_at: string;
  sealed?: boolean;
  needs_reentry?: boolean;
}

interface PhoneNumberRow {
  id: string;
  number: string;
  friendly_name: string | null;
  provider_id: string;
}


export default function SettingsPage() {
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [phoneNumbers, setPhoneNumbers] = useState<PhoneNumberRow[]>([]);
  const [contacts, setContacts] = useState<{ id: string; phone: string; name: string | null }[]>([]);
  const [editingContact, setEditingContact] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const loadContacts = async () => {
    try {
      const res = await fetch("/api/contacts");
      if (res.ok) {
        const data = await res.json();
        setContacts(data.contacts || []);
      }
    } catch {}
  };

  const [newProvider, setNewProvider] = useState({
    type: "twilio" as "twilio" | "telnyx" | "phonenumbers-bot",
    apiKey: "",
    apiSecret: "",
  });
  const [newNumber, setNewNumber] = useState({ number: "", providerId: "", friendlyName: "" });
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [setupResult, setSetupResult] = useState<{ title: string; result: WebhookSetupResult; note?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { addToast } = useToast();

  useEffect(() => {
    loadData();
    loadContacts();
  }, []);

  const loadData = async () => {
    try {
      const [provRes, numRes] = await Promise.all([
        fetch("/api/providers"),
        fetch("/api/phone-numbers"),
      ]);

      if (provRes.status === 401 || numRes.status === 401) {
        router.push("/login");
        return;
      }

      if (provRes.ok) {
        const provData = await provRes.json();
        setProviders(provData.providers || []);
      }
      if (numRes.ok) {
        const numData = await numRes.json();
        setPhoneNumbers(numData.phone_numbers || []);
      }
    } catch {
      addToast("Failed to load settings data", "error");
    }
  };

  const addProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: newProvider.type,
          api_key: newProvider.apiKey,
          api_secret: newProvider.apiSecret || null,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        addToast("Provider added!", "success");
        if (data.setup?.webhooks) {
          setSetupResult({
            title: "Telnyx connected",
            result: data.setup.webhooks,
            note:
              data.setup.publicKey === "missing"
                ? `Could not fetch your Telnyx public key (${data.setup.publicKeyError}). Paste it from Telnyx > Keys & Credentials > Public Key, or incoming texts will be rejected.`
                : undefined,
          });
        }
        setNewProvider({ type: "twilio", apiKey: "", apiSecret: "" });
        loadData();
      } else {
        const data = await res.json();
        addToast(data.error || "Failed to add provider", "error");
      }
    } catch {
      addToast("Failed to add provider", "error");
    }

    setLoading(false);
  };

  const deleteProvider = async (id: string) => {
    if (!confirm("Delete this provider? This will also remove associated phone numbers.")) return;

    try {
      const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
      if (res.ok) {
        addToast("Provider deleted", "success");
        loadData();
      } else {
        addToast("Failed to delete provider", "error");
      }
    } catch {
      addToast("Failed to delete provider", "error");
    }
  };

  const addPhoneNumber = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch("/api/phone-numbers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          number: newNumber.number,
          provider_id: newNumber.providerId,
          friendly_name: newNumber.friendlyName || null,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        addToast("Phone number added!", "success");
        if (data.webhook) setSetupResult({ title: `Webhook for ${data.phone_number?.number}`, result: data.webhook });
        setNewNumber({ number: "", providerId: "", friendlyName: "" });
        loadData();
      } else {
        const data = await res.json();
        addToast(data.error || "Failed to add phone number", "error");
      }
    } catch {
      addToast("Failed to add phone number", "error");
    }

    setLoading(false);
  };

  const deletePhoneNumber = async (id: string) => {
    if (!confirm("Delete this phone number?")) return;

    try {
      const res = await fetch(`/api/phone-numbers/${id}`, { method: "DELETE" });
      if (res.ok) {
        addToast("Phone number deleted", "success");
        loadData();
      } else {
        addToast("Failed to delete phone number", "error");
      }
    } catch {
      addToast("Failed to delete phone number", "error");
    }
  };

  const getProviderForNumber = (providerId: string): ProviderRow | undefined => {
    return providers.find((p) => p.id === providerId);
  };

  return (
    <div className="min-h-screen bg-gray-950 p-8">
      <div className="max-w-2xl mx-auto space-y-8">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Settings</h1>
          <Link href="/inbox" className="text-blue-400 hover:text-blue-300 text-sm">
            ← Back to Inbox
          </Link>
        </div>

        <ProfileCard />

        <CoinpayCard />
        <GroupCallIntegrationCard />

        <RedeemCard />

        {/* Rented numbers */}
        <section className="space-y-4">
          <div className="bg-gray-900 rounded-lg p-4 border border-gray-800 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Rented numbers</h2>
              <p className="text-sm text-gray-400">
                Rent a US number for SMS and verification codes, paid in crypto through CoinPay.
                No provider account needed.
              </p>
            </div>
            <Link
              href="/numbers"
              className="inline-flex items-center justify-center rounded-lg bg-green-600 px-4 py-2 text-sm font-medium hover:bg-green-700"
            >
              Rent a number
            </Link>
          </div>
        </section>

        <KeyVaultCard onChange={() => loadData()} />

        {/* Providers */}
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Bring Your Own Provider</h2>
            <p className="text-sm text-gray-400">
              Advanced setup for users who already have Twilio, Telnyx, or
              phonenumbers.bot credentials.
            </p>
          </div>

          {setupResult && (
            <div className="bg-gray-900 rounded-lg p-4 border border-blue-800 space-y-2">
              <div className="flex justify-between items-center">
                <h3 className="font-medium">{setupResult.title}</h3>
                <button onClick={() => setSetupResult(null)} className="text-gray-500 hover:text-gray-300 text-sm">
                  Dismiss
                </button>
              </div>
              <WebhookSetupSummary result={setupResult.result} />
              {setupResult.note && <p className="text-sm text-yellow-400">{setupResult.note}</p>}
              <p className="text-xs text-gray-500">Use the Test button on the provider to check everything end to end.</p>
            </div>
          )}

          {providers.map((p) => (
            <div key={p.id} className="bg-gray-900 rounded-lg p-4 border border-gray-800">
              <div className="flex justify-between items-center">
                <div>
                  <span className="font-medium capitalize">{p.type}</span>
                  <span className="text-xs text-gray-500 ml-2">{p.id.slice(0, 8)}...</span>
                </div>
                <div className="flex items-center gap-4">
                  <SetupGuideLink type={p.type} />
                  {(p.type === "telnyx" || p.type === "twilio") && (
                    <button
                      onClick={() => setTestingProvider(testingProvider === p.id ? null : p.id)}
                      className="text-blue-400 hover:text-blue-300 text-sm"
                    >
                      {testingProvider === p.id ? "Close test" : "Test"}
                    </button>
                  )}
                  <button
                    onClick={() => deleteProvider(p.id)}
                    className="text-red-400 hover:text-red-300 text-sm"
                  >
                    Delete
                  </button>
                </div>
              </div>
              <div className="text-sm text-gray-400 mt-1">
                API Key: {p.api_key.slice(0, 8)}... {p.sealed ? <span className="text-green-500">sealed</span> : <span className="text-yellow-500">not sealed yet</span>}
              </div>
              {p.needs_reentry && <ReenterKeys providerId={p.id} type={p.type} onDone={loadData} />}
              {testingProvider === p.id && <ProviderTestPanel providerId={p.id} type={p.type} />}
            </div>
          ))}

          <form onSubmit={addProvider} className="bg-gray-900 rounded-lg p-4 border border-gray-800 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-medium">Add Provider</h3>
              <SetupGuideLink type={newProvider.type} />
            </div>
            {newProvider.type !== "phonenumbers-bot" && (
              <p className="text-sm text-gray-400">
                New to {newProvider.type === "telnyx" ? "Telnyx" : "Twilio"}? Follow the{" "}
                <Link href={SETUP_GUIDES[newProvider.type] ?? "/docs"} target="_blank" className="text-blue-400 hover:text-blue-300">
                  step-by-step setup guide
                </Link>{" "}
                first: account, number, {newProvider.type === "telnyx" ? "messaging profile and API key" : "webhook, SID and token"}.
                {newProvider.type === "telnyx" && " Paste the API key and we configure the webhook for you."}
              </p>
            )}
            <select
              value={newProvider.type}
              onChange={(e) => setNewProvider({ ...newProvider, type: e.target.value as "twilio" | "telnyx" | "phonenumbers-bot" })}
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg"
            >
              <option value="twilio">Twilio</option>
              <option value="telnyx">Telnyx</option>
              <option value="phonenumbers-bot">phonenumbers.bot</option>
            </select>
            <input
              type="text"
              placeholder={newProvider.type === "twilio" ? "Account SID" : "API Key"}
              value={newProvider.apiKey}
              onChange={(e) => setNewProvider({ ...newProvider, apiKey: e.target.value })}
              required
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg"
            />
            <input
              type="password"
              placeholder={
                newProvider.type === "twilio"
                  ? "Auth Token"
                  : newProvider.type === "telnyx"
                    ? "Public key (optional, we fetch it with your API key)"
                    : "API Secret (optional)"
              }
              value={newProvider.apiSecret}
              onChange={(e) => setNewProvider({ ...newProvider, apiSecret: e.target.value })}
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg text-sm font-medium disabled:opacity-50"
            >
              Add Provider
            </button>
          </form>
        </section>

        {/* Phone Numbers */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">Phone Numbers</h2>
            <div className="flex flex-col items-end gap-1">
              <Link href="/settings/lines" className="text-sm text-blue-400 hover:text-blue-300">
                Who shares each number (names, voice menu, text prefixes) →
              </Link>
              <Link href="/settings/whatsapp" className="text-sm text-blue-400 hover:text-blue-300">
                WhatsApp (no app needed) →
              </Link>
              <Link href="/settings/alerts" className="text-sm text-blue-400 hover:text-blue-300">
                Alerts to your phone (text or call) →
              </Link>
              <Link href="/settings/webhooks" className="text-sm text-blue-400 hover:text-blue-300">
                Webhooks (texts and events to your server) →
              </Link>
            </div>
          </div>

          {phoneNumbers.map((pn) => {
            const provider = getProviderForNumber(pn.provider_id);
            return (
              <div key={pn.id} className="bg-gray-900 rounded-lg p-4 border border-gray-800">
                <div className="flex justify-between items-center">
                  <div>
                    <div className="font-medium">{pn.friendly_name || pn.number}</div>
                    <div className="text-sm text-gray-400">{pn.number}</div>
                    {provider && (
                      <div className="text-xs text-gray-500 mt-1">
                        Provider: <span className="capitalize">{provider.type}</span> ({provider.api_key.slice(0, 8)}...)
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => deletePhoneNumber(pn.id)}
                    className="text-red-400 hover:text-red-300 text-sm"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}

          {providers.length > 0 && (
            <form onSubmit={addPhoneNumber} className="bg-gray-900 rounded-lg p-4 border border-gray-800 space-y-3">
              <h3 className="font-medium">Add Phone Number</h3>
              <select
                value={newNumber.providerId}
                onChange={(e) => setNewNumber({ ...newNumber, providerId: e.target.value })}
                required
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg"
              >
                <option value="">Select provider</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.type} ({p.api_key.slice(0, 8)}...)
                  </option>
                ))}
              </select>
              <input
                type="tel"
                placeholder="+1234567890"
                value={newNumber.number}
                onChange={(e) => setNewNumber({ ...newNumber, number: e.target.value })}
                required
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg"
              />
              <input
                type="text"
                placeholder="Friendly name (optional)"
                value={newNumber.friendlyName}
                onChange={(e) => setNewNumber({ ...newNumber, friendlyName: e.target.value })}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg"
              />
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg text-sm font-medium disabled:opacity-50"
              >
                Add Number
              </button>
            </form>
          )}
        </section>
        {/* Contacts */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Contacts</h2>

          {/* Add Contact */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.target as HTMLFormElement;
              const phone = (form.elements.namedItem("phone") as HTMLInputElement).value.trim();
              const name = (form.elements.namedItem("contactName") as HTMLInputElement).value.trim();
              if (!phone) { addToast("Phone number is required", "error"); return; }

              try {
                const res = await fetch("/api/contacts", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ phone, name: name || null }),
                });
                if (res.ok) {
                  addToast(`Contact ${name || phone} added`, "success");
                  form.reset();
                  loadContacts();
                } else {
                  const data = await res.json();
                  addToast(data.error || "Failed to add contact", "error");
                }
              } catch {
                addToast("Failed to add contact", "error");
              }
            }}
            className="bg-gray-900 rounded-lg p-4 border border-gray-800 space-y-3"
          >
            <h3 className="font-medium">Add Contact</h3>
            <div className="flex gap-2">
              <input
                name="phone"
                type="tel"
                placeholder="+1234567890"
                required
                className="flex-1 px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm"
              />
              <input
                name="contactName"
                type="text"
                placeholder="Name (optional)"
                className="flex-1 px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg text-sm font-medium transition-colors whitespace-nowrap"
              >
                + Add
              </button>
            </div>
          </form>

          {/* Contact List */}
          {contacts.length > 0 && (
            <div className="space-y-2">
              {contacts.map((c) => (
                <div key={c.id} className="bg-gray-900 border border-gray-800 rounded-lg p-3 flex items-center justify-between">
                  {editingContact === c.id ? (
                    <div className="flex gap-2 flex-1">
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="flex-1 px-2 py-1 bg-gray-800 border border-gray-700 rounded text-sm"
                        placeholder="Name"
                        autoFocus
                      />
                      <button
                        onClick={async () => {
                          const res = await fetch(`/api/contacts/${c.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ name: editName || null }),
                          });
                          if (res.ok) {
                            addToast("Contact updated", "success");
                            setEditingContact(null);
                            loadContacts();
                          } else {
                            addToast("Failed to update", "error");
                          }
                        }}
                        className="px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded text-xs font-medium"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => setEditingContact(null)}
                        className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="font-medium text-sm">{c.name || c.phone}</div>
                        {c.name && <div className="text-xs text-gray-400">{c.phone}</div>}
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => { setEditingContact(c.id); setEditName(c.name || ""); }}
                          className="text-xs text-gray-400 hover:text-white"
                        >
                          Edit
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm(`Delete ${c.name || c.phone}?`)) return;
                            const res = await fetch(`/api/contacts/${c.id}`, { method: "DELETE" });
                            if (res.ok) {
                              addToast("Contact deleted", "success");
                              loadContacts();
                            } else {
                              addToast("Failed to delete", "error");
                            }
                          }}
                          className="text-xs text-red-400 hover:text-red-300"
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Import / Export */}
          <div className="bg-gray-900 rounded-lg p-4 border border-gray-800 space-y-3">
            <h3 className="font-medium">Import / Export</h3>
            <p className="text-sm text-gray-400">
              CSV format: phone,name
            </p>
            <div className="flex gap-3">
              <a
                href="/api/contacts/export"
                className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg text-sm font-medium transition-colors inline-block"
                download
              >
                ⬇ Export CSV
              </a>
              <label className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg text-sm font-medium transition-colors cursor-pointer">
                ⬆ Import CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const formData = new FormData();
                    formData.append("file", file);
                    try {
                      const res = await fetch("/api/contacts/import", {
                        method: "POST",
                        body: formData,
                      });
                      const data = await res.json();
                      if (res.ok) {
                        addToast(
                          `Imported ${data.imported} contacts (${data.skipped} skipped)`,
                          "success"
                        );
                      } else {
                        addToast(data.error || "Import failed", "error");
                      }
                    } catch {
                      addToast("Import failed", "error");
                    }
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/** Keys that can no longer be opened (vault reset, or the legacy cutoff): type them again, sealed under the vault. */
function ReenterKeys({ providerId, type, onDone }: { providerId: string; type: string; onDone: () => void }) {
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const r = await fetch(`/api/providers/${providerId}/credentials`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: apiKey, api_secret: apiSecret || null }),
    }).catch(() => null);
    if (r?.ok) {
      setApiKey("");
      setApiSecret("");
      onDone();
    } else {
      const j = await r?.json().catch(() => null);
      setError(j?.error || "Could not save");
    }
  };
  return (
    <form onSubmit={save} className="mt-2 space-y-2">
      <p className="text-sm text-yellow-400">These keys can no longer be opened. Re-enter them (unlock your vault first).</p>
      <input type="password" placeholder={type === "twilio" ? "Account SID" : "API key"} value={apiKey} onChange={(e) => setApiKey(e.target.value)} className="w-full bg-gray-800 rounded px-3 py-2 text-sm" />
      {type !== "telnyx" && (
        <input type="password" placeholder={type === "twilio" ? "Auth token" : "API secret"} value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} className="w-full bg-gray-800 rounded px-3 py-2 text-sm" />
      )}
      <button className="bg-blue-600 hover:bg-blue-500 rounded px-3 py-1 text-sm">Save sealed</button>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </form>
  );
}
