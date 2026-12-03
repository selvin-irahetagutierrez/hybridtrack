"use client";

import { WEEKDAY_SHORT } from "@/lib/types";
import { cn } from "./ui";

export function GymDayPicker({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
  return (
    <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Gym days">
      {WEEKDAY_SHORT.map((d, i) => {
        const on = value.includes(i);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== i) : [...value, i].sort())}
            className={cn(
              "h-12 rounded-2xl text-sm font-semibold transition active:scale-95",
              on ? "bg-accent text-accent-ink" : "bg-surface-2 text-muted",
            )}
          >
            {d}
          </button>
        );
      })}
    </div>
  );
}
