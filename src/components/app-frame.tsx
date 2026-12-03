"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useApp } from "./app-provider";
import { BottomNav } from "./bottom-nav";
import { cn } from "./ui";

/** Page chrome: content column, demo-mode notice and bottom navigation (hidden during a live workout). */
export function AppFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { repo } = useApp();
  const immersive = path.startsWith("/workout/") && !path.startsWith("/workout/summary");
  // Screens with their own sticky action bar hide the navigation.
  const hideNav = immersive || path === "/programs/import" || path.endsWith("/edit");
  return (
    <>
      <main className={immersive ? "mx-auto max-w-lg" : cn("safe-top mx-auto max-w-lg px-4", hideNav ? "pb-6" : "pb-28")}>
        {!immersive && repo.mode === "local" && (
          <p className="mt-3 rounded-2xl bg-surface-2 px-3 py-2 text-center text-xs text-muted">
            Demo mode — data is saved on this device only. Add Supabase keys to enable accounts and sync.
          </p>
        )}
        {immersive ? (
          children
        ) : (
          <div key={path} className="animate-rise">
            {children}
          </div>
        )}
      </main>
      {!hideNav && <BottomNav />}
    </>
  );
}
