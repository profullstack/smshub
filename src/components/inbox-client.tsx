"use client";

import { useState, useEffect, useRef } from "react";
import { failureReason } from "@/lib/message-status";
import { useInbox, type Conversation } from "@/hooks/use-inbox";
import { NewMessageModal } from "./new-message-modal";
import { ContactNameEditor } from "./contact-name-editor";
import { MessageMedia } from "./message-media";
import { WhatsAppBadge, windowIsOpen, WindowClosed } from "./whatsapp";
import { Logo } from "./logo";
import type { LineNumber } from "@/lib/inbox-lines";
import { safePayUrl } from "@/lib/managed-numbers/recovery";

interface UnfinishedOrder {
  id: string;
  amountUsd: number;
  months: number;
  chain: string;
}

/** One click back into an expired, unpaid number order. */
function FinishOrderBanner({ order, paypal }: { order: UnfinishedOrder; paypal: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async (chain?: string) => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/numbers/orders/${order.id}/reopen`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(chain ? { chain } : {}),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Could not reopen the checkout");
      const pay = safePayUrl(j.order?.pay_url);
      window.location.href = pay || "/numbers";
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not reopen the checkout");
      setBusy(false);
    }
  };
  return (
    <div className="border-b border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-sm text-yellow-100 flex flex-wrap items-center gap-2">
      <span>
        Your ${order.amountUsd.toFixed(2)} number order ({order.months} mo) was not paid before the checkout closed.
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => go()}
        className="rounded bg-green-600 px-3 py-1 font-semibold text-white hover:bg-green-700 disabled:opacity-50"
      >
        {busy ? "Opening..." : "Finish your order"}
      </button>
      {paypal && order.chain !== "PAYPAL" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => go("PAYPAL")}
          className="rounded bg-[#ffc439] px-3 py-1 font-semibold text-gray-900 hover:bg-[#f2b92f] disabled:opacity-50"
        >
          Pay with PayPal
        </button>
      )}
      {err && <span className="text-red-300">{err}</span>}
    </div>
  );
}

function MessageStatusIcon({ status, retryCount }: { status: string; retryCount?: number }) {
  if (status === "failed" && retryCount && retryCount > 0) {
    return <span className="text-orange-400 ml-1" title={`Retried ${retryCount}x`}>⟳ Failed</span>;
  }
  switch (status) {
    case "delivered":
      return <span className="text-green-400 ml-1" title="Delivered">✓✓</span>;
    case "sent":
      return <span className="text-blue-300 ml-1" title="Sent">✓</span>;
    case "queued":
      return <span className="text-gray-400 ml-1" title="Queued">◷</span>;
    case "failed":
      return <span className="text-red-300 ml-1" title="Failed">✗ Failed</span>;
    default:
      return null;
  }
}

export function InboxClient({
  conversations: initialConversations,
  numbers = [],
  userId: _userId,
  rentPriceUsd = 5,
  unfinishedOrder = null,
  paypalEnabled = false,
  compose = null,
}: {
  conversations: Conversation[];
  numbers?: LineNumber[];
  userId: string;
  /** Monthly price of a rented number, shown to accounts with no number yet. */
  rentPriceUsd?: number;
  /** An order that expired unpaid, offered back in one click. */
  unfinishedOrder?: UnfinishedOrder | null;
  /** Open New Message to this number with this text (from a tel:/sms: link). */
  compose?: { to: string; body: string } | null;
  /** PayPal checkout is offered (SMSHUB_PAYPAL_ENABLED, issue #146). */
  paypalEnabled?: boolean;
}) {
  const {
    filteredConversations,
    selectedConvo,
    setSelectedConvo,
    messages,
    newMessage,
    setNewMessage,
    sending,
    searchQuery,
    setSearchQuery,
    showArchived,
    setShowArchived,
    suggestingReply,
    lines,
    totalUnread,
    activeLine,
    chooseLine,
    getUnreadCount,
    handleSend,
    handleSuggestReply,
    handleArchive,
    handleBlock,
    handleDelete,
    handleLogout,
    reloadConversations,
    reloadMessages,
    handleContactUpdated,
  } = useInbox(initialConversations, numbers);
  const [showNewMessage, setShowNewMessage] = useState(!!compose);
  const [, setSelectedIndex] = useState(-1);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+N: New message
      if ((e.ctrlKey || e.metaKey) && e.key === "n") {
        e.preventDefault();
        setShowNewMessage(true);
        return;
      }

      // Ctrl+K: Focus search
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }

      // Escape: Close modals / clear search
      if (e.key === "Escape") {
        if (showNewMessage) {
          setShowNewMessage(false);
        } else if (searchQuery) {
          setSearchQuery("");
        }
        return;
      }

      // Arrow keys for conversation navigation (only when not typing)
      const active = document.activeElement;
      const isInput = active?.tagName === "INPUT" || active?.tagName === "TEXTAREA";
      if (!isInput) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setSelectedIndex((prev) => {
            const next = Math.min(prev + 1, filteredConversations.length - 1);
            if (filteredConversations[next]) {
              setSelectedConvo(filteredConversations[next]);
            }
            return next;
          });
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setSelectedIndex((prev) => {
            const next = Math.max(prev - 1, 0);
            if (filteredConversations[next]) {
              setSelectedConvo(filteredConversations[next]);
            }
            return next;
          });
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showNewMessage, searchQuery, filteredConversations]);

  return (
    <div className="h-screen flex flex-col">
      {unfinishedOrder && <FinishOrderBanner order={unfinishedOrder} paypal={paypalEnabled} />}
      <div className="flex flex-1 min-h-0">
      {/* New Message Modal */}
      <NewMessageModal
        isOpen={showNewMessage}
        onClose={() => setShowNewMessage(false)}
        onSent={reloadConversations}
        defaultNumberId={activeLine?.id}
        initialRecipient={compose?.to}
        initialBody={compose?.body}
      />

      {/* Sidebar */}
      <div className="w-80 bg-gray-900 border-r border-gray-800 flex flex-col">
        <div className="p-4 border-b border-gray-800">
          <div className="flex items-center justify-between mb-3">
            <Logo
              imageClassName="h-16 w-auto"
              className="flex items-center gap-3"
            />
            <div className="flex items-center gap-2">
              <a
                href="/numbers"
                className="text-xs text-blue-400 hover:text-blue-300 font-medium"
                title="Rent a number for SMS and verification codes"
              >
                📱 Numbers
              </a>
              <a
                href="/settings"
                className="text-sm text-gray-400 hover:text-gray-200"
                title="Settings"
              >
                ⚙️
              </a>
              <button
                onClick={handleLogout}
                className="text-sm text-gray-400 hover:text-gray-200"
              >
                Logout
              </button>
            </div>
          </div>

          {/* New Message Button */}
          <button
            onClick={() => setShowNewMessage(true)}
            className="w-full mb-3 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg font-medium text-sm transition-colors"
          >
            + New Message
          </button>

          {/* Search */}
          <input
            ref={searchRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations... (Ctrl+K)"
            className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          {/* Show Archived Toggle */}
          <button
            onClick={() => setShowArchived(!showArchived)}
            className={`w-full mt-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              showArchived
                ? "bg-yellow-600/20 text-yellow-400 hover:bg-yellow-600/30"
                : "bg-gray-800 text-gray-400 hover:bg-gray-700"
            }`}
          >
            {showArchived ? "📦 Showing Archived" : "📦 Show Archived"}
          </button>

          {/* Line filter: one chip per number, e.g. one per family member */}
          {lines.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Filter by line">
              {[{ id: null, label: "All lines", number: "", unread: totalUnread }, ...lines].map((line) => {
                const active = (activeLine?.id ?? null) === line.id;
                return (
                  <button
                    key={line.id ?? "all"}
                    onClick={() => chooseLine(line.id)}
                    aria-pressed={active}
                    title={line.number || "Every number"}
                    className={`max-w-full flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                      active
                        ? "bg-blue-600 text-white"
                        : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                    }`}
                  >
                    <span className="truncate">{line.label}</span>
                    {line.unread > 0 && (
                      <span
                        className={`rounded-full px-1.5 text-[10px] leading-4 ${
                          active ? "bg-white text-blue-700" : "bg-blue-600 text-white"
                        }`}
                      >
                        {line.unread}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {filteredConversations.length === 0 ? (
            <div className="p-4 text-gray-500 text-center text-sm">
              {searchQuery
                ? "No matches"
                : showArchived
                  ? "No archived conversations"
                  : activeLine
                    ? `No conversations on ${activeLine.label} yet`
                    : "No conversations yet"}
            </div>
          ) : (
            filteredConversations.map((convo, index) => {
              const unread = getUnreadCount(convo);
              return (
                <button
                  key={convo.id}
                  onClick={() => {
                    setSelectedConvo(convo);
                    setSelectedIndex(index);
                  }}
                  className={`w-full p-4 text-left border-b border-gray-800 hover:bg-gray-800/50 transition-colors flex items-center gap-3 ${
                    selectedConvo?.id === convo.id ? "bg-gray-800" : ""
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className={`font-medium truncate ${unread > 0 ? "text-white" : ""}`}>
                      {convo.contacts?.name || convo.contacts?.phone || "Unknown"}
                      {convo.archived && <span className="text-xs text-yellow-500 ml-1">📦</span>}
                      {convo.contacts?.blocked_at && <span className="text-xs text-orange-400 ml-1" title={`Blocked: ${convo.contacts.block_reason ?? "spam"}`}>🚫</span>}
                    </div>
                    <div className="flex items-center gap-1.5 text-sm text-gray-400">
                      {convo.channel === "whatsapp" && <WhatsAppBadge />}
                      <span className="truncate">{convo.phone_numbers?.friendly_name || convo.phone_numbers?.number}</span>
                    </div>
                  </div>
                  {unread > 0 && (
                    <span className="bg-blue-600 text-white text-xs font-bold rounded-full min-w-[20px] h-5 flex items-center justify-center px-1.5">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col">
        {selectedConvo ? (
          <>
            {/* Chat Header */}
            <div className="p-4 border-b border-gray-800 bg-gray-900">
              <div className="flex items-center justify-between">
                <div>
                  <ContactNameEditor
                    contactId={selectedConvo.contacts?.id || ""}
                    currentName={selectedConvo.contacts?.name || null}
                    phone={selectedConvo.contacts?.phone || "Unknown"}
                    onUpdated={handleContactUpdated}
                  />
                  <div className="text-sm text-gray-400">
                    via{" "}
                    {selectedConvo.phone_numbers?.friendly_name ||
                      selectedConvo.phone_numbers?.number}{" "}
                    {selectedConvo.channel === "whatsapp" && <WhatsAppBadge />}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleArchive}
                    className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 rounded-lg text-xs font-medium text-gray-300 transition-colors"
                    title={selectedConvo.archived ? "Unarchive" : "Archive"}
                  >
                    {selectedConvo.archived ? "📤 Unarchive" : "📦 Archive"}
                  </button>
                  {selectedConvo.contacts?.blocked_at ? (
                    <button
                      onClick={() => handleBlock(null)}
                      className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 rounded-lg text-xs font-medium text-orange-300 transition-colors"
                      title={`Blocked as ${selectedConvo.contacts.block_reason ?? "spam"}; click to unblock`}
                    >
                      🚫 Blocked ({selectedConvo.contacts.block_reason ?? "spam"}) · Unblock
                    </button>
                  ) : (
                    <select
                      value=""
                      onChange={(e) => handleBlock(e.target.value as "spam" | "scam" | "other")}
                      className="px-2 py-1.5 bg-orange-900/40 hover:bg-orange-800/50 rounded-lg text-xs font-medium text-orange-300 transition-colors"
                      title="Flag this number and drop its texts and calls on every line"
                      aria-label="Block this number"
                    >
                      <option value="" disabled>
                        🚫 Block…
                      </option>
                      <option value="spam">Spam</option>
                      <option value="scam">Scam</option>
                      <option value="other">Other</option>
                    </select>
                  )}
                  <button
                    onClick={handleDelete}
                    className="px-3 py-1.5 bg-red-900/50 hover:bg-red-800/50 rounded-lg text-xs font-medium text-red-400 transition-colors"
                    title="Delete conversation"
                  >
                    🗑 Delete
                  </button>
                </div>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.direction === "outbound" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-xs lg:max-w-md px-4 py-2 rounded-2xl ${
                      msg.direction === "outbound"
                        ? "bg-blue-600 text-white"
                        : "bg-gray-800 text-gray-100"
                    }`}
                  >
                    {/* MMS image */}
                    {msg.media_url && <MessageMedia url={msg.media_url} type={msg.media_type} className="mb-2" />}
                    {msg.routed_from && (
                      <p className="text-xs text-gray-400 mb-1">From {msg.routed_from}</p>
                    )}
                    <p className="text-sm">
                      {msg.kind === "call" && <span aria-label="Call">📞 </span>}
                      {msg.body}
                    </p>
                    {msg.kind === "call" && msg.recording_seconds != null && (
                      <div className="mt-2">
                        <audio controls preload="none" src={`/api/messages/${msg.id}/recording`} className="w-64 max-w-full" />
                        <a href={`/api/messages/${msg.id}/recording?download=1`} className="text-xs text-blue-300 hover:text-blue-200">
                          Download mp3
                        </a>
                      </div>
                    )}
                    <p
                      className={`text-xs mt-1 flex items-center ${
                        msg.direction === "outbound"
                          ? "text-blue-200"
                          : "text-gray-500"
                      }`}
                    >
                      {new Date(msg.created_at).toLocaleTimeString()}
                      {msg.direction === "outbound" && (
                        <MessageStatusIcon status={msg.status} retryCount={msg.retry_count} />
                      )}
                    </p>
                    {msg.direction === "outbound" && msg.status === "failed" && (
                      <p className="text-xs mt-1 text-red-200" role="status">
                        Not delivered{failureReason(msg) ? `: ${failureReason(msg)}` : ""}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            {selectedConvo.channel === "whatsapp" && messages.some((m) => m.conversation_id === selectedConvo.id) && !windowIsOpen(messages) ? (
              <WindowClosed
                rented={Boolean(selectedConvo.phone_numbers?.managed)}
                numberId={selectedConvo.phone_number_id}
                to={selectedConvo.contacts?.phone ?? ""}
                onSent={reloadMessages}
              />
            ) : (
            <form
              onSubmit={handleSend}
              className="p-4 border-t border-gray-800 bg-gray-900"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Type a message..."
                  className="flex-1 px-4 py-2 bg-gray-800 border border-gray-700 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={handleSuggestReply}
                  disabled={suggestingReply || messages.length === 0}
                  className="px-3 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 rounded-full text-sm font-medium transition-colors"
                  title="AI Suggest Reply"
                >
                  {suggestingReply ? "..." : "✨ AI"}
                </button>
                <button
                  type="submit"
                  disabled={sending || !newMessage.trim()}
                  className="px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-full font-medium transition-colors"
                >
                  {sending ? "Sending..." : "Send"}
                </button>
              </div>
            </form>
            )}
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-gray-500">
            {numbers.length === 0 ? (
              <div className="max-w-md mx-4 rounded-xl border border-green-600/30 bg-green-600/10 p-6 text-center space-y-4">
                <div className="text-4xl">📱</div>
                <h2 className="text-xl font-semibold text-white">Get a number for your verification codes</h2>
                <p className="text-sm text-gray-300">
                  Rent your own US number for ${rentPriceUsd}/month, paid with {paypalEnabled ? "PayPal or " : ""}crypto through CoinPay. It is ready once
                  the payment confirms, and every text and code lands right here.
                </p>
                <a
                  href="/numbers"
                  className="inline-block rounded-lg bg-green-600 px-6 py-3 font-semibold text-white transition-colors hover:bg-green-700"
                >
                  Rent a number · ${rentPriceUsd}/mo
                </a>
                <p className="text-xs text-gray-500">
                  Receive only; some services refuse virtual numbers. Have Twilio or Telnyx?{" "}
                  <a href="/settings" className="underline hover:text-gray-300">Bring your own number</a> for free.
                </p>
              </div>
            ) : (
            <div className="text-center">
              <p>Select a conversation to start messaging</p>
              <p className="text-sm mt-2 text-gray-600">
                or press <kbd className="bg-gray-800 px-1.5 py-0.5 rounded text-xs">Ctrl+N</kbd> for new message
              </p>
            </div>
            )}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
