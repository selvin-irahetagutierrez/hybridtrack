"use client";

import { ChevronRight, FileUp, Layers } from "lucide-react";
import Link from "next/link";
import { useApp } from "@/components/app-provider";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, ProgressBar, SectionTitle } from "@/components/ui";
import { programProgress } from "@/lib/schedule";
import type { Program } from "@/lib/types";

const GROUPS: { title: string; statuses: Program["status"][] }[] = [
  { title: "Active", statuses: ["active"] },
  { title: "Ready to schedule", statuses: ["draft"] },
  { title: "Paused", statuses: ["paused"] },
  { title: "Finished & archived", statuses: ["completed", "archived"] },
];

export default function ProgramsPage() {
  const app = useApp();
  return (
    <>
      <PageHeader title="Programs" action={<ButtonLink href="/programs/import" size="sm" icon={FileUp}>Import PDF</ButtonLink>} />
      {app.programs.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No programs yet"
          body="Upload the PDF of a program you already follow. You'll review everything before it's added."
          action={<ButtonLink href="/programs/import" icon={FileUp}>Import your first program</ButtonLink>}
        />
      ) : (
        GROUPS.map((g) => {
          const list = app.programs.filter((p) => g.statuses.includes(p.status));
          if (!list.length) return null;
          return (
            <section key={g.title}>
              <SectionTitle>{g.title}</SectionTitle>
              <div className="space-y-3">
                {list.map((p) => {
                  const prog = programProgress(p, app.schedule);
                  const weeks = new Set(p.workouts.map((w) => w.weekNumber)).size;
                  const flagged = p.workouts.reduce((n, w) => n + w.exercises.filter((e) => e.flags.length).length, 0);
                  return (
                    <Link key={p.id} href={`/programs/${p.id}`} className="block transition active:scale-[0.99]">
                      <Card className="space-y-3">
                        <div className="flex items-center gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{p.name}</p>
                            <p className="text-sm text-muted">
                              <span className="capitalize">{p.kind}</span> · {weeks} week{weeks === 1 ? "" : "s"} · {p.workouts.length} workouts
                            </p>
                          </div>
                          {flagged > 0 && <Badge tone="warn">{flagged} flagged</Badge>}
                          <ChevronRight className="size-5 text-muted" />
                        </div>
                        {p.status !== "draft" && prog.total > 0 && (
                          <div className="space-y-1.5">
                            <ProgressBar value={prog.percent} label={`${p.name} completion`} />
                            <p className="text-xs text-muted tabular">
                              {prog.currentWeek && p.status === "active" ? `Week ${prog.currentWeek} · ` : ""}
                              {prog.completed}/{prog.total} done
                            </p>
                          </div>
                        )}
                      </Card>
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
    </>
  );
}
