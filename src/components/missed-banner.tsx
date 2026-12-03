"use client";

import { CalendarSync } from "lucide-react";
import { useState } from "react";
import { missedProgramEntries } from "@/lib/schedule";
import { useApp } from "./app-provider";
import { Button } from "./ui";

/** Offers to move missed program workouts forward without changing their order. */
export function MissedBanner() {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const missed = missedProgramEntries(app.visibleSchedule);
  if (!missed.length) return null;
  return (
    <div className="mb-4 flex items-center gap-3 rounded-3xl bg-danger/10 p-4">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-danger">
          {missed.length} missed workout{missed.length === 1 ? "" : "s"}
        </p>
        <p className="text-sm text-muted">Catch up moves them and everything after to your next gym days, in order.</p>
      </div>
      <Button
        size="sm"
        icon={CalendarSync}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const moved = await app.run(() => app.catchUp(), "Couldn't reschedule");
          setBusy(false);
          if (moved !== undefined) app.notify(`${moved} workout(s) rescheduled`);
        }}
      >
        Catch up
      </Button>
    </div>
  );
}
