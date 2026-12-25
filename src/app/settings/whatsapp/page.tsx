"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { WhatsAppLine } from "@/lib/whatsapp/service";

const LABEL: Record<WhatsAppLine["status"], [string, string]> = {
  off: ["Off", "bg-gray-700/60 text-gray-300"],
  pending: ["Waiting for Meta sign-in", "bg-yellow-600/20 text-yellow-300"],
  connected: ["On WhatsApp", "bg-green-600/20 text-green-300"],
  disconnected: ["Disconnected", "bg-red-600/20 text-red-300"],
};

async function call<T>(path: string, method = "GET"): Promise<T> {
  const res = await fetch(`/api/v1/whatsapp${path}`, { method });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status });
  return data as T;
}

export default function WhatsAppSettingsPage() {
  const router = useRouter();
  const [lines, setLines] = useState<WhatsAppLine[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [next, setNext] = useState<Record<string, { steps: string; url: string | null }>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      setLines((await call<{ lines: WhatsAppLine[] }>("")).lines);
      setLoadError(null);
    } catch (e) {
      if ((e as { status?: number }).status === 401) router.push("/login?next=/settings/whatsapp");
      else setLoadError((e as Error).message);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (line: WhatsAppLine, what: "connect" | "check" | "off") => {
    const id = line.phone_number_id;
    if (what === "off" && !confirm(`Take ${line.number} off WhatsApp? Texts on it keep working.`)) return;
    setBusy(id);
    setErrors((e) => ({ ...e, [id]: "" }));
    try {
      const r = await call<{ line: WhatsAppLine; steps?: string; url?: string | null }>(
        `/${id}${what === "off" ? "" : `/${what}`}`,
        what === "off" ? "DELETE" : "POST"
      );
      setLines((cur) => cur?.map((l) => (l.phone_number_id === id ? r.line : l)) ?? null);
      setNext((n) => {
        const { [id]: _old, ...rest } = n;
        if (r.steps) return { ...rest, [id]: { steps: r.steps, url: r.url ?? null } };
        return r.line.status === "pending" && _old ? n : rest;
      });
    } catch (e) {
      setErrors((x) => ({ ...x, [id]: (e as Error).message }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-12">
      <div className="space-y-2">
        <Link href="/settings" className="text-sm text-blue-400 hover:text-blue-300">
          ← Settings
        </Link>
        <h1 className="text-3xl font-bold">WhatsApp</h1>
        <p className="text-gray-400">
          Use WhatsApp from your smshub inbox. There is no app to install, on your phone or anywhere else. You sign in to Meta once in a
          browser to connect a number. <Link href="/docs/whatsapp" className="text-blue-400 hover:text-blue-300">How it works</Link>
        </p>
      </div>

      {loadError && <p role="alert" className="text-red-300">{loadError}</p>}
      {!lines && !loadError && <p className="text-gray-500">Loading...</p>}
      {lines?.length === 0 && (
        <p className="text-gray-400">
          You have no numbers yet. <Link href="/settings" className="text-blue-400 hover:text-blue-300">Add your Telnyx number</Link> first.
        </p>
      )}

      <ul className="space-y-4">
        {lines?.map((line) => {
          const id = line.phone_number_id;
          const [label, tone] = LABEL[line.status];
          const canConnect = line.connect === "link" || line.connect === "telnyx_portal";
          const button = "rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50";
          return (
            <li key={id} className="space-y-3 rounded-xl border border-gray-800 bg-gray-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold">{line.name || line.number}</div>
                  <div className="text-sm text-gray-500">
                    {line.name ? `${line.number} · ` : ""}
                    {line.rented ? "rented" : "your own"}
                    {line.status === "connected" && line.replies_left != null ? ` · ${line.replies_left} replies left this month` : ""}
                  </div>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${tone}`}>{label}</span>
              </div>

              {line.detail && <p className="text-sm text-yellow-200">{line.detail}</p>}
              {line.connect === "not_open_yet" && line.status === "off" && (
                <p className="text-sm text-gray-400">WhatsApp on rented numbers is not open yet. It works today on your own Telnyx number.</p>
              )}
              {line.connect === "unsupported" && <p className="text-sm text-gray-400">WhatsApp needs a Telnyx number.</p>}

              {next[id] && line.status !== "connected" && (
                <div className="space-y-2 rounded-lg bg-gray-800/60 p-4 text-sm text-gray-300">
                  <p>{next[id].steps}</p>
                  {next[id].url && (
                    <a href={next[id].url} target="_blank" rel="noreferrer" className="inline-block font-medium text-blue-400 hover:text-blue-300">
                      {line.rented ? "Sign in to Meta" : "Open Telnyx"} →
                    </a>
                  )}
                </div>
              )}
              {errors[id] && <p role="alert" className="text-sm text-red-300">{errors[id]}</p>}

              {canConnect && (
                <div className="flex flex-wrap gap-2">
                  {line.status !== "connected" && (
                    <button type="button" disabled={busy === id} onClick={() => act(line, "connect")} className={`${button} bg-green-600 text-white hover:bg-green-700`}>
                      Connect WhatsApp
                    </button>
                  )}
                  <button type="button" disabled={busy === id} onClick={() => act(line, "check")} className={`${button} bg-gray-800 text-gray-200 hover:bg-gray-700`}>
                    {busy === id ? "Working..." : "Check connection"}
                  </button>
                  {line.status === "connected" && (
                    <button type="button" disabled={busy === id} onClick={() => act(line, "off")} className={`${button} text-red-300 hover:text-red-200`}>
                      Disconnect
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
