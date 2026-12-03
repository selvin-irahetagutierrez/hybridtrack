"use client";

import { Minus, Plus, TimerOff } from "lucide-react";
import { useEffect, useRef } from "react";
import type { RestTimerState } from "@/lib/active-session";
import { cn } from "./ui";

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
    setTimeout(() => void ctx.close(), 800);
  } catch {}
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Floating rest timer. Uses an absolute end time so it stays correct across refreshes and background tabs. */
export function RestTimer({
  timer,
  now,
  onChange,
}: {
  timer: RestTimerState;
  now: number;
  onChange: (t: RestTimerState | null) => void;
}) {
  const remaining = (timer.endsAt - now) / 1000;
  const done = remaining <= 0;
  const alerted = useRef<number | null>(null);

  useEffect(() => {
    if (done && alerted.current !== timer.endsAt) {
      alerted.current = timer.endsAt;
      beep();
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [done, timer.endsAt]);

  const pct = Math.max(0, Math.min(100, (remaining / timer.duration) * 100));
  const adjust = (delta: number) =>
    onChange({ ...timer, endsAt: Math.max(now, timer.endsAt) + delta * 1000, duration: Math.max(15, timer.duration + delta) });

  return (
    <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 animate-sheet" role="timer" aria-live="off">
      <div className="mx-auto max-w-lg px-3 pb-3">
        <div className={cn("overflow-hidden rounded-3xl shadow-2xl", done ? "bg-accent text-accent-ink" : "bg-text text-bg")}>
          <div className="h-1 bg-black/10">
            <div className="h-full bg-accent transition-[width] duration-300 ease-linear" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex items-center gap-2 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold opacity-70">{done ? "Rest done — next set" : `Rest · ${timer.label}`}</p>
              <p className="text-3xl font-bold tabular">{done ? "0:00" : formatClock(remaining)}</p>
            </div>
            <button aria-label="Subtract 15 seconds" onClick={() => adjust(-15)} className="flex size-12 items-center justify-center rounded-full bg-bg/15 active:scale-95">
              <Minus className="size-5" />
            </button>
            <button aria-label="Add 15 seconds" onClick={() => adjust(15)} className="flex size-12 items-center justify-center rounded-full bg-bg/15 active:scale-95">
              <Plus className="size-5" />
            </button>
            <button aria-label="Stop timer" onClick={() => onChange(null)} className="flex size-12 items-center justify-center rounded-full bg-bg/15 active:scale-95">
              <TimerOff className="size-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
