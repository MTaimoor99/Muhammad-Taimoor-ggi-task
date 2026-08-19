"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  BillingCycle,
  BundleTier,
  cancelSubscription,
  createSubscription,
  getSubscriptionCatalog,
  getSubscriptions,
  setAutoRenew,
  SubscriptionBundle,
  SubscriptionCatalog,
} from "@/lib/api";

const TIERS: BundleTier[] = ["Basic", "Pro", "Enterprise"];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
        checked ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-600"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

export function SubscriptionsInterface() {
  const { token, user } = useAuth();
  const router = useRouter();

  const [catalog, setCatalog] = useState<SubscriptionCatalog | null>(null);
  const [bundles, setBundles] = useState<SubscriptionBundle[]>([]);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("Monthly");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subscribingTier, setSubscribingTier] = useState<BundleTier | null>(
    null,
  );
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [pendingCancel, setPendingCancel] = useState<SubscriptionBundle | null>(
    null,
  );

  useEffect(() => {
    if (!token) {
      router.replace("/");
      return;
    }
    Promise.all([getSubscriptionCatalog(token), getSubscriptions(token)])
      .then(([catalogData, bundlesData]) => {
        setCatalog(catalogData);
        setBundles(bundlesData);
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : "Failed to load subscriptions",
        );
      })
      .finally(() => setIsLoading(false));
  }, [token, router]);

  async function handleSubscribe(tier: BundleTier) {
    if (!token) return;
    setError(null);
    setSubscribingTier(tier);
    try {
      const bundle = await createSubscription(token, tier, billingCycle, true);
      setBundles((prev) => [bundle, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to subscribe");
    } finally {
      setSubscribingTier(null);
    }
  }

  async function handleToggleAutoRenew(bundle: SubscriptionBundle) {
    if (!token) return;
    setError(null);
    setTogglingId(bundle.id);
    try {
      const updated = await setAutoRenew(token, bundle.id, !bundle.autoRenew);
      setBundles((prev) =>
        prev.map((b) => (b.id === updated.id ? updated : b)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update");
    } finally {
      setTogglingId(null);
    }
  }

  async function confirmCancel() {
    const bundle = pendingCancel;
    if (!token || !bundle) return;
    setPendingCancel(null);

    setError(null);
    setCancellingId(bundle.id);
    try {
      const updated = await cancelSubscription(token, bundle.id);
      setBundles((prev) =>
        prev.map((b) => (b.id === updated.id ? updated : b)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel");
    } finally {
      setCancellingId(null);
    }
  }

  if (!token || !user) {
    return null;
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-zinc-50 px-6 py-6 dark:bg-black">
      {isLoading ? (
        <p className="text-sm text-zinc-500">Loading...</p>
      ) : (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-10">
          <section>
            <h2 className="text-lg font-semibold text-black dark:text-zinc-50">
              Your subscriptions
            </h2>
            {bundles.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">
                You don&apos;t have any active subscriptions yet.
              </p>
            ) : (
              <div className="mt-4 flex flex-col gap-3">
                {bundles.map((bundle) => (
                  <div
                    key={bundle.id}
                    className="flex items-center justify-between rounded-lg border border-black/[.08] bg-white px-4 py-3 dark:border-white/[.145] dark:bg-zinc-950"
                  >
                    <div>
                      <p className="text-sm font-medium text-black dark:text-zinc-50">
                        {bundle.tier} · {bundle.billingCycle}
                        {!bundle.isActive && (
                          <span className="ml-2 text-xs font-normal text-red-600 dark:text-red-400">
                            inactive
                          </span>
                        )}
                        {bundle.isActive && bundle.cancelledAt && (
                          <span className="ml-2 text-xs font-normal text-amber-600 dark:text-amber-400">
                            cancelled
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                        {bundle.remainingMessages === null
                          ? "Unlimited messages"
                          : `${bundle.remainingMessages} / ${bundle.maxMessages} messages remaining`}
                        {" · "}
                        {bundle.isActive && bundle.cancelledAt
                          ? `active until ${formatDate(bundle.renewalDate)}`
                          : `renews ${formatDate(bundle.renewalDate)}`}
                      </p>
                    </div>
                    {bundle.isActive && (
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-zinc-600 dark:text-zinc-400">
                            Auto-renew
                          </span>
                          <Toggle
                            checked={bundle.autoRenew}
                            disabled={togglingId === bundle.id}
                            onChange={() => handleToggleAutoRenew(bundle)}
                          />
                        </div>
                        {!bundle.cancelledAt && (
                          <button
                            onClick={() => setPendingCancel(bundle)}
                            disabled={cancellingId === bundle.id}
                            className="text-xs text-zinc-500 underline transition-colors hover:text-red-600 disabled:opacity-60 dark:hover:text-red-400"
                          >
                            {cancellingId === bundle.id
                              ? "Cancelling..."
                              : "Cancel"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-black dark:text-zinc-50">
                Available plans
              </h2>
              <div className="flex items-center gap-2 rounded-full border border-black/[.08] p-1 text-xs dark:border-white/[.145]">
                {(["Monthly", "Yearly"] as const).map((cycle) => (
                  <button
                    key={cycle}
                    onClick={() => setBillingCycle(cycle)}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      billingCycle === cycle
                        ? "bg-foreground text-background"
                        : "text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    {cycle}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {TIERS.map((tier) => {
                const entry = catalog?.[tier];
                const price =
                  billingCycle === "Monthly"
                    ? entry?.monthlyPrice
                    : entry?.yearlyPrice;
                return (
                  <div
                    key={tier}
                    className="flex flex-col rounded-xl border border-black/[.08] bg-white p-5 dark:border-white/[.145] dark:bg-zinc-950"
                  >
                    <p className="text-base font-semibold text-black dark:text-zinc-50">
                      {tier}
                    </p>
                    <p className="mt-1 text-2xl font-semibold text-black dark:text-zinc-50">
                      ${price ?? "—"}
                      <span className="text-sm font-normal text-zinc-500">
                        /{billingCycle === "Monthly" ? "mo" : "yr"}
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                      {entry && entry.maxMessages < 0
                        ? "Unlimited messages"
                        : `${entry?.maxMessages ?? "—"} messages`}
                    </p>
                    <button
                      onClick={() => handleSubscribe(tier)}
                      disabled={subscribingTier === tier}
                      className="mt-4 flex h-9 items-center justify-center rounded-full bg-foreground text-sm font-medium text-background transition-colors hover:bg-[#383838] disabled:opacity-60 dark:hover:bg-[#ccc]"
                    >
                      {subscribingTier === tier ? "Subscribing..." : "Subscribe"}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={pendingCancel !== null}
        title={`Cancel your ${pendingCancel?.tier} plan?`}
        description={
          pendingCancel
            ? `It'll keep working until it renews on ${formatDate(pendingCancel.renewalDate)}, then it won't renew.`
            : undefined
        }
        confirmLabel="Cancel plan"
        cancelLabel="Keep plan"
        onConfirm={confirmCancel}
        onCancel={() => setPendingCancel(null)}
      />
    </div>
  );
}
