"use client";

import { LogOut, Plus, RotateCcw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/app-provider";
import { Button, Card, Field, Input, KindIcon, PageHeader, SectionTitle, Segmented, Sheet, cn } from "@/components/ui";
import {
  ACTIVITY_KINDS,
  ACTIVITY_LABELS,
  DEFAULT_TEMPLATE,
  WEEKDAY_LONG,
  type ActivityKind,
  type Preferences,
  type WeeklyTemplate,
} from "@/lib/types";

export default function ProfilePage() {
  const app = useApp();
  const router = useRouter();
  const [prefs, setPrefs] = useState<Preferences>(app.prefs);
  const [rest, setRest] = useState(String(app.prefs.defaultRestSeconds));
  const [restError, setRestError] = useState<string | null>(null);
  const [editingDay, setEditingDay] = useState<number | null>(null);
  const dirty = JSON.stringify(prefs) !== JSON.stringify(app.prefs) || rest !== String(app.prefs.defaultRestSeconds);
  const [saving, setSaving] = useState(false);

  const setTemplate = (t: WeeklyTemplate) => setPrefs((p) => ({ ...p, weeklyTemplate: t }));

  async function save() {
    const n = Number(rest);
    if (!Number.isInteger(n) || n < 0 || n > 3600) {
      setRestError("Enter a whole number of seconds between 0 and 3600");
      return;
    }
    setRestError(null);
    setSaving(true);
    const ok = await app.run(async () => {
      await app.savePreferences({ ...prefs, defaultRestSeconds: n });
      return true;
    }, "Couldn't save settings");
    setSaving(false);
    if (ok) app.notify("Settings saved");
  }

  return (
    <>
      <PageHeader title="Profile" subtitle={app.user.email ?? "Demo mode"} />

      <SectionTitle>Units & display</SectionTitle>
      <Card className="space-y-4">
        <Field label="Weight">
          {() => (
            <Segmented label="Weight unit" value={prefs.weightUnit} onChange={(weightUnit) => setPrefs((p) => ({ ...p, weightUnit }))} options={[{ value: "kg", label: "Kilograms" }, { value: "lb", label: "Pounds" }]} />
          )}
        </Field>
        <Field label="Distance">
          {() => (
            <Segmented label="Distance unit" value={prefs.distanceUnit} onChange={(distanceUnit) => setPrefs((p) => ({ ...p, distanceUnit }))} options={[{ value: "km", label: "Kilometres" }, { value: "mi", label: "Miles" }]} />
          )}
        </Field>
        <Field label="Theme">
          {() => (
            <Segmented
              label="Theme"
              value={prefs.theme}
              onChange={(theme) => setPrefs((p) => ({ ...p, theme }))}
              options={[{ value: "system", label: "Auto" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]}
            />
          )}
        </Field>
        <Field label="Default rest timer (seconds)" hint="Used when the program doesn't give a rest time." error={restError}>
          {(id) => <Input id={id} inputMode="numeric" value={rest} onChange={(e) => setRest(e.target.value)} />}
        </Field>
      </Card>

      <SectionTitle
        action={
          <button className="flex items-center gap-1 text-xs font-semibold text-muted" onClick={() => setTemplate(DEFAULT_TEMPLATE)}>
            <RotateCcw className="size-3.5" /> Reset
          </button>
        }
      >
        Weekly schedule
      </SectionTitle>
      <p className="-mt-1 mb-2 text-sm text-muted">Strength days become your default gym days. Runs, Pilates, mobility and rest days are added to new calendars.</p>
      <Card className="divide-y divide-border py-1">
        {WEEKDAY_LONG.map((day, i) => (
          <button key={day} className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setEditingDay(i)}>
            <span className="w-24 shrink-0 font-semibold">{day}</span>
            <span className="flex flex-1 flex-wrap gap-1.5">
              {prefs.weeklyTemplate[i].length === 0 && <span className="text-sm text-muted">Nothing</span>}
              {prefs.weeklyTemplate[i].map((a, j) => (
                <span key={j} className={cn("flex items-center gap-1.5 rounded-full bg-surface-2 py-1 pl-1 pr-2.5 text-xs font-semibold", a.optional && "opacity-70")}>
                  <KindIcon kind={a.kind} size="sm" />
                  {ACTIVITY_LABELS[a.kind]}
                  {a.optional && " (optional)"}
                </span>
              ))}
            </span>
          </button>
        ))}
      </Card>

      <div className="sticky bottom-20 z-30 mt-4">
        {dirty && (
          <Button block size="lg" loading={saving} onClick={save} className="shadow-lg">
            Save settings
          </Button>
        )}
      </div>

      <SectionTitle>Account</SectionTitle>
      <Card className="space-y-3">
        {app.repo.mode === "local" ? (
          <p className="text-sm text-muted">
            You&apos;re in demo mode. Data is stored in this browser only. Connect Supabase (see README) to get accounts, private PDF storage and sync across devices.
          </p>
        ) : (
          <Button
            variant="secondary"
            block
            icon={LogOut}
            onClick={async () => {
              await app.repo.signOut();
              router.replace("/login");
              router.refresh();
            }}
          >
            Sign out
          </Button>
        )}
      </Card>

      <Sheet open={editingDay !== null} onClose={() => setEditingDay(null)} title={editingDay !== null ? WEEKDAY_LONG[editingDay] : ""}>
        {editingDay !== null && (
          <DayEditor
            activities={prefs.weeklyTemplate[editingDay]}
            onChange={(acts) => setTemplate(prefs.weeklyTemplate.map((d, i) => (i === editingDay ? acts : d)))}
          />
        )}
      </Sheet>
    </>
  );
}

function DayEditor({ activities, onChange }: { activities: WeeklyTemplate[number]; onChange: (a: WeeklyTemplate[number]) => void }) {
  const available = ACTIVITY_KINDS.filter((k) => !activities.some((a) => a.kind === k));
  const add = (kind: ActivityKind) =>
    onChange(kind === "rest" ? [{ kind, optional: false }] : [...activities.filter((a) => a.kind !== "rest"), { kind, optional: false }]);
  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {activities.map((a, i) => (
          <li key={a.kind} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-2 pr-1">
            <KindIcon kind={a.kind} size="sm" />
            <span className="flex-1 font-semibold">{ACTIVITY_LABELS[a.kind]}</span>
            {a.kind !== "rest" && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--accent)]"
                  checked={a.optional}
                  onChange={(e) => onChange(activities.map((x, j) => (j === i ? { ...x, optional: e.target.checked } : x)))}
                />
                Optional
              </label>
            )}
            <button aria-label={`Remove ${ACTIVITY_LABELS[a.kind]}`} className="flex size-10 items-center justify-center rounded-full text-muted" onClick={() => onChange(activities.filter((_, j) => j !== i))}>
              <X className="size-4" />
            </button>
          </li>
        ))}
        {activities.length === 0 && <li className="text-sm text-muted">Nothing planned.</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        {available.map((k) => (
          <Button key={k} size="sm" variant="secondary" icon={Plus} onClick={() => add(k)}>
            {ACTIVITY_LABELS[k]}
          </Button>
        ))}
      </div>
    </div>
  );
}
