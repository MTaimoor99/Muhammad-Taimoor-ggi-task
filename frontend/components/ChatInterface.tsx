"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import {
  ApiError,
  askQuestion,
  BundleTier,
  ChatMessage,
  getChatHistory,
  SubscriptionBundle,
} from "@/lib/api";

export function ChatInterface() {
  const { token, user } = useAuth();
  const router = useRouter();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [remainingFreeMessages, setRemainingFreeMessages] = useState<
    number | null
  >(null);
  const [activeBundles, setActiveBundles] = useState<SubscriptionBundle[]>([]);
  const [bundleTierById, setBundleTierById] = useState<
    Record<string, BundleTier>
  >({});
  const [question, setQuestion] = useState("");
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quotaExceeded =
    activeBundles.length > 0
      ? activeBundles.every((bundle) => bundle.remainingMessages === 0)
      : remainingFreeMessages !== null && remainingFreeMessages <= 0;

  useEffect(() => {
    if (!token) {
      router.replace("/");
      return;
    }
    getChatHistory(token)
      .then((data) => {
        setMessages(data.messages);
        setRemainingFreeMessages(data.remainingFreeMessages);
        setActiveBundles(data.activeBundles);
        setBundleTierById((prev) => ({
          ...prev,
          ...Object.fromEntries(
            data.activeBundles.map((bundle) => [bundle.id, bundle.tier]),
          ),
        }));
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load chat");
      })
      .finally(() => setIsLoadingHistory(false));
  }, [token, router]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || !question.trim()) return;

    setError(null);
    setIsSending(true);
    try {
      const result = await askQuestion(token, question.trim());
      setMessages((prev) => [...prev, result]);
      setRemainingFreeMessages(result.remainingFreeMessages);
      setQuestion("");

      if (result.bundleUsed) {
        const { id, tier, remainingMessages } = result.bundleUsed;
        setBundleTierById((prev) => ({ ...prev, [id]: tier }));
        setActiveBundles((prev) =>
          prev.map((bundle) =>
            bundle.id === id ? { ...bundle, remainingMessages } : bundle,
          ),
        );
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "QUOTA_EXCEEDED") {
        // Resync from the server rather than guessing local state — a
        // bundle can be exhausted without the whole list going empty.
        try {
          const data = await getChatHistory(token);
          setRemainingFreeMessages(data.remainingFreeMessages);
          setActiveBundles(data.activeBundles);
        } catch {
          // best effort; keep whatever state we already had
        }
      } else {
        setError(err instanceof Error ? err.message : "Something went wrong");
      }
    } finally {
      setIsSending(false);
    }
  }

  if (!token || !user) {
    return null;
  }

  const statusParts: string[] = [];
  if (remainingFreeMessages !== null) {
    statusParts.push(
      `${remainingFreeMessages} free message${remainingFreeMessages === 1 ? "" : "s"} left this month`,
    );
  }
  for (const bundle of activeBundles) {
    statusParts.push(
      `${bundle.tier}: ${bundle.remainingMessages === null ? "unlimited" : bundle.remainingMessages} left`,
    );
  }
  const statusText = statusParts.join(" · ");

  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <p className="border-b border-black/[.08] px-6 py-2 text-xs text-zinc-600 dark:border-white/[.145] dark:text-zinc-400">
        {statusText}
      </p>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        {isLoadingHistory ? (
          <p className="text-sm text-zinc-500">Loading...</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-zinc-500">Ask your first question below.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((m) => (
              <div key={m.id} className="flex flex-col gap-2">
                <div className="max-w-lg self-end rounded-2xl bg-foreground px-4 py-2 text-sm text-background">
                  {m.question}
                </div>
                <div className="max-w-lg self-start rounded-2xl border border-black/[.08] bg-white px-4 py-2 text-sm text-black dark:border-white/[.145] dark:bg-zinc-950 dark:text-zinc-50">
                  {m.answer}
                  <div className="mt-1 text-xs text-zinc-500">
                    {m.tokens} tokens
                    {m.bundleId &&
                      bundleTierById[m.bundleId] &&
                      ` · via ${bundleTierById[m.bundleId]} plan`}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {quotaExceeded && (
          <div className="mt-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
            You&apos;ve used all your free messages for this month.{" "}
            <Link href="/subscriptions" className="font-medium underline">
              Subscribe to a paid plan
            </Link>{" "}
            or wait for the limit to reset.
          </div>
        )}

        {error && (
          <p className="mt-4 text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex gap-2 border-t border-black/[.08] px-6 py-4 dark:border-white/[.145]"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={isSending || quotaExceeded}
          placeholder={
            quotaExceeded ? "No free messages remaining" : "Ask something..."
          }
          className="flex-1 rounded-md border border-black/[.08] bg-white px-3 py-2 text-sm text-black outline-none focus:border-zinc-400 disabled:opacity-60 dark:border-white/[.145] dark:bg-black dark:text-zinc-50"
        />
        <button
          type="submit"
          disabled={isSending || quotaExceeded || !question.trim()}
          className="flex h-10 items-center justify-center rounded-full bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-[#383838] disabled:opacity-60 dark:hover:bg-[#ccc]"
        >
          {isSending ? "Sending..." : "Send"}
        </button>
      </form>
    </div>
  );
}
