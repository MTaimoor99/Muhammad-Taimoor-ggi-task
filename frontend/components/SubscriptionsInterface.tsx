"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

export function SubscriptionsInterface() {
  const { token, user, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!token) {
      router.replace("/");
    }
  }, [token, router]);

  if (!token || !user) {
    return null;
  }

  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <header className="flex items-center justify-between border-b border-black/[.08] px-6 py-4 dark:border-white/[.145]">
        <div>
          <p className="text-sm font-medium text-black dark:text-zinc-50">
            {user.email}
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {user.subscriptionType} plan
          </p>
        </div>
        <button
          onClick={logout}
          className="text-sm text-zinc-600 transition-colors hover:text-black dark:text-zinc-400 dark:hover:text-zinc-50"
        >
          Sign out
        </button>
      </header>

      <div className="flex-1 px-6 py-4">
        <p className="text-sm text-zinc-500">
          Subscription bundle management is coming soon.
        </p>
      </div>
    </div>
  );
}
