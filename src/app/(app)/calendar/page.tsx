"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "@/components/app-provider";
import { MissedBanner } from "@/components/missed-banner";
import { AddActivitySheet, EntryRow, EntrySheet } from "@/components/entry-cards";
import { Button, IconButton, KIND_DOT, PageHeader, Segmented, cn } from "@/components/ui";
import { addDays, formatDate, monthGrid, parseISO, startOfWeek, todayISO, weekDates } from "@/lib/dates";
import { displayStatus } from "@/lib/schedule";
import { WEEKDAY_SHORT, type ScheduleEntry } from "@/lib/types";

export default function CalendarPage() {
  const app = useApp();
  const today = todayISO();
  const [view, setView] = useState<"week" | "month">("week");
  const [weekStart, setWeekStart] = useState(startOfWeek(today));
  const [month, setMonth] = useState(() => ({ y: parseISO(today).getUTCFullYear(), m: parseISO(today).getUTCMonth() }));
  const [selected, setSelected] = useState(today);
  const [open, setOpen] = useState<ScheduleEntry | null>(null);
  const [adding, setAdding] = useState(false);

  const byDate = useMemo(() => {
    const m = new Map<string, ScheduleEntry[]>();
    for (const e of app.visibleSchedule) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [app.visibleSchedule]);

  // Keep the sheet in sync with live data after actions.
  const openEntry = open ? (app.schedule.find((e) => e.id === open.id) ?? null) : null;

  return (
    <>
      <PageHeader
        title="Calendar"
        action={<Button size="sm" icon={Plus} onClick={() => setAdding(true)}>Add</Button>}
      />
      <MissedBanner />
      <Segmented
        label="Calendar view"
        value={view}
        onChange={setView}
        options={[
          { value: "week", label: "Week" },
          { value: "month", label: "Month" },
        ]}
      />

      {view === "week" ? (
        <>
          <div className="mb-2 mt-4 flex items-center justify-between">
            <IconButton icon={ChevronLeft} label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))} />
            <button className="text-sm font-semibold" onClick={() => setWeekStart(startOfWeek(today))}>
              {formatDate(weekStart, { month: "short", day: "numeric" })} – {formatDate(addDays(weekStart, 6), { month: "short", day: "numeric" })}
            </button>
            <IconButton icon={ChevronRight} label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))} />
          </div>
          <div className="space-y-3">
            {weekDates(weekStart).map((d) => {
              const entries = byDate.get(d) ?? [];
              const isToday = d === today;
              return (
                <section key={d} aria-label={formatDate(d, { weekday: "long", month: "long", day: "numeric" })}>
                  <h3 className={cn("mb-1.5 flex items-baseline gap-2 px-1 text-sm font-semibold", isToday ? "text-accent-text" : "text-muted")}>
                    {formatDate(d, { weekday: "long" })}
                    <span className="font-normal">{formatDate(d, { month: "short", day: "numeric" })}</span>
                    {isToday && <span className="rounded-full bg-accent px-2 text-[11px] text-accent-ink">Today</span>}
                  </h3>
                  {entries.length ? (
                    <div className="space-y-1.5">
                      {entries.map((e) => (
                        <EntryRow key={e.id} entry={e} onOpen={setOpen} />
                      ))}
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setSelected(d);
                        setAdding(true);
                      }}
                      className="w-full rounded-2xl border border-dashed border-border px-3 py-3 text-left text-sm text-muted"
                    >
                      Nothing planned
                    </button>
                  )}
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="mb-2 mt-4 flex items-center justify-between">
            <IconButton icon={ChevronLeft} label="Previous month" onClick={() => setMonth(({ y, m }) => (m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }))} />
            <p className="text-sm font-semibold">
              {new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(month.y, month.m, 1)))}
            </p>
            <IconButton icon={ChevronRight} label="Next month" onClick={() => setMonth(({ y, m }) => (m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }))} />
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-muted">
            {WEEKDAY_SHORT.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1" role="grid">
            {monthGrid(month.y, month.m).map((d) => {
              const inMonth = parseISO(d).getUTCMonth() === month.m;
              const entries = (byDate.get(d) ?? []).filter((e) => e.kind !== "rest");
              const missed = entries.some((e) => displayStatus(e, today) === "missed");
              return (
                <button
                  key={d}
                  role="gridcell"
                  aria-selected={selected === d}
                  aria-label={`${formatDate(d, { month: "long", day: "numeric" })}, ${entries.length} activities`}
                  onClick={() => setSelected(d)}
                  className={cn(
                    "flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl text-sm transition",
                    !inMonth && "opacity-35",
                    selected === d ? "bg-text text-bg" : d === today ? "bg-accent/25 font-bold" : "bg-surface",
                  )}
                >
                  <span className="tabular">{parseISO(d).getUTCDate()}</span>
                  <span className="flex h-1.5 gap-0.5">
                    {entries.slice(0, 3).map((e) => (
                      <span
                        key={e.id}
                        className={cn("size-1.5 rounded-full", e.status === "completed" ? KIND_DOT[e.kind] : missed ? "bg-danger" : `${KIND_DOT[e.kind]} opacity-50`)}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
          <h3 className="mb-2 mt-5 px-1 text-sm font-semibold text-muted">{formatDate(selected, { weekday: "long", month: "long", day: "numeric" })}</h3>
          <div className="space-y-1.5">
            {(byDate.get(selected) ?? []).map((e) => (
              <EntryRow key={e.id} entry={e} onOpen={setOpen} />
            ))}
            {!(byDate.get(selected) ?? []).length && <p className="px-1 text-sm text-muted">Nothing planned.</p>}
          </div>
        </>
      )}

      <EntrySheet entry={openEntry} onClose={() => setOpen(null)} />
      <AddActivitySheet open={adding} onClose={() => setAdding(false)} defaultDate={view === "week" && selected < weekStart ? weekStart : selected} />
    </>
  );
}
