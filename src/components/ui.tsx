"use client";

import {
  Activity,
  BedDouble,
  Dumbbell,
  Flower2,
  Footprints,
  Loader2,
  StretchHorizontal,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";
import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react";
import type { ActivityKind, EntryDisplayStatus } from "@/lib/types";

/** Joins class names; later Tailwind classes override conflicting earlier ones (e.g. w-32 beats w-full). */
export function cn(...parts: (string | false | null | undefined)[]): string {
  return twMerge(parts.filter(Boolean).join(" "));
}

/* Buttons ---------------------------------------------------------------- */

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-accent-ink hover:brightness-95 active:brightness-90",
  secondary: "bg-surface-2 text-text hover:brightness-95 active:brightness-90",
  ghost: "bg-transparent text-text hover:bg-surface-2",
  danger: "bg-transparent text-danger hover:bg-surface-2",
};
const SIZES = { sm: "h-9 px-3 text-sm rounded-xl", md: "h-12 px-5 text-[15px] rounded-2xl", lg: "h-14 px-6 text-base rounded-2xl" };

interface ButtonProps extends ComponentProps<"button"> {
  variant?: Variant;
  size?: keyof typeof SIZES;
  loading?: boolean;
  icon?: LucideIcon;
  block?: boolean;
}

export function Button({ variant = "primary", size = "md", loading, icon: Icon, block, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 font-semibold transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
        VARIANTS[variant],
        SIZES[size],
        block && "w-full",
        className,
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon ? <Icon className="size-[18px]" strokeWidth={2.2} /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  icon: Icon,
  block,
  className,
  children,
}: { href: string; variant?: Variant; size?: keyof typeof SIZES; icon?: LucideIcon; block?: boolean; className?: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 font-semibold transition active:scale-[0.98]",
        VARIANTS[variant],
        SIZES[size],
        block && "w-full",
        className,
      )}
    >
      {Icon && <Icon className="size-[18px]" strokeWidth={2.2} />}
      {children}
    </Link>
  );
}

export function IconButton({ icon: Icon, label, className, ...rest }: ComponentProps<"button"> & { icon: LucideIcon; label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-11 items-center justify-center rounded-full text-text transition hover:bg-surface-2 active:scale-95 disabled:opacity-40",
        className,
      )}
    >
      <Icon className="size-5" strokeWidth={2} />
    </button>
  );
}

/* Layout ------------------------------------------------------------------ */

export function Card({ className, children, ...rest }: ComponentProps<"div">) {
  return (
    <div {...rest} className={cn("rounded-3xl border border-border bg-surface p-4", className)}>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3 pt-2">
      <div className="min-w-0">
        {subtitle && <p className="text-sm font-medium text-muted">{subtitle}</p>}
        <h1 className="truncate text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
      </div>
      {action}
    </header>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between">
      <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">{children}</h2>
      {action}
    </div>
  );
}

export function ProgressBar({ value, className, tone = "accent", label }: { value: number; className?: string; tone?: "accent" | "run"; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
      aria-label={label}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-2", className)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-500 ease-out", tone === "accent" ? "bg-accent" : "bg-run")}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-10 text-muted">
      <Loader2 className="size-5 animate-spin" />
      <span className="text-sm">{label}…</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-3xl bg-surface-2", className)} />;
}

export function EmptyState({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-border px-6 py-10 text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-surface-2">
        <Icon className="size-6 text-muted" />
      </div>
      <p className="font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-xs text-sm text-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Alert({ children, tone = "warn", className }: { children: ReactNode; tone?: "warn" | "danger"; className?: string }) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex gap-2.5 rounded-2xl px-3.5 py-3 text-sm",
        tone === "warn" ? "bg-warn-bg text-warn" : "bg-danger/10 text-danger",
        className,
      )}
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/* Activity kinds ---------------------------------------------------------- */

export const KIND_ICON: Record<ActivityKind, LucideIcon> = {
  strength: Dumbbell,
  run: Footprints,
  pilates: Flower2,
  mobility: StretchHorizontal,
  rest: BedDouble,
};

export const KIND_BG: Record<ActivityKind, string> = {
  strength: "bg-accent text-accent-ink",
  run: "bg-run text-white",
  pilates: "bg-pilates text-white",
  mobility: "bg-mobility text-accent-ink",
  rest: "bg-surface-2 text-muted",
};

export const KIND_DOT: Record<ActivityKind, string> = {
  strength: "bg-accent",
  run: "bg-run",
  pilates: "bg-pilates",
  mobility: "bg-mobility",
  rest: "bg-rest",
};

export function KindIcon({ kind, size = "md" }: { kind: ActivityKind; size?: "sm" | "md" | "lg" }) {
  const Icon = KIND_ICON[kind] ?? Activity;
  const box = { sm: "size-8 rounded-xl", md: "size-10 rounded-2xl", lg: "size-12 rounded-2xl" }[size];
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center", box, KIND_BG[kind])}>
      <Icon className={size === "sm" ? "size-4" : "size-5"} strokeWidth={2.2} />
    </span>
  );
}

const STATUS_STYLE: Record<EntryDisplayStatus, string> = {
  scheduled: "bg-surface-2 text-muted",
  today: "bg-accent text-accent-ink",
  completed: "bg-success/15 text-success",
  skipped: "bg-surface-2 text-muted line-through",
  missed: "bg-danger/12 text-danger",
};
const STATUS_LABEL: Record<EntryDisplayStatus, string> = {
  scheduled: "Upcoming",
  today: "Today",
  completed: "Done",
  skipped: "Skipped",
  missed: "Missed",
};

export function StatusBadge({ status }: { status: EntryDisplayStatus }) {
  return (
    <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide", STATUS_STYLE[status])}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "warn" | "accent"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
        tone === "neutral" && "bg-surface-2 text-muted",
        tone === "warn" && "bg-warn-bg text-warn",
        tone === "accent" && "bg-accent text-accent-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}

/* Forms ------------------------------------------------------------------- */

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13px] font-semibold text-muted">
        {label}
      </label>
      {children(id)}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && <p className="text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}

export const inputClass =
  "h-12 w-full rounded-2xl border border-border bg-surface-2 px-4 text-text outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/30";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={cn(inputClass, props.className)} />;
}

export function Textarea(props: ComponentProps<"textarea">) {
  return <textarea {...props} className={cn(inputClass, "h-auto min-h-20 py-3", props.className)} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={cn(inputClass, "appearance-none", props.className)} />;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-2xl bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-10 flex-1 rounded-xl text-sm font-semibold transition",
            value === o.value ? "bg-segment text-text shadow-sm" : "text-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* Bottom sheet ------------------------------------------------------------ */

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  // Keep the latest onClose without re-running the effect: re-running it toggles
  // body overflow, which changes the page width and re-triggers resize observers.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  // Portal to <body> so no transformed ancestor can turn "fixed" into "relative to the page".
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" className="absolute inset-0 animate-fade bg-black/50" onClick={onClose} />
      <div className="safe-bottom relative max-h-[88dvh] w-full max-w-lg animate-sheet overflow-y-auto rounded-t-[28px] bg-surface">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-surface px-5 pb-2 pt-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <IconButton icon={X} label="Close" onClick={onClose} className="-mr-2" />
        </div>
        <div className="px-5 pb-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
