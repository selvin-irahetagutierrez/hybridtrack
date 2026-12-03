"use client";

import { Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Alert, Button, Field, Input, Segmented } from "@/components/ui";
import { Logo } from "@/components/logo";
import { isSupabaseConfigured } from "@/lib/env";
import { getBrowserSupabase } from "@/lib/supabase/client";

const credentials = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters"),
});

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup" | "magic">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isSupabaseConfigured) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6">
        <Logo />
        <p className="text-muted">
          Accounts aren&apos;t set up yet. Add your Supabase keys to <code>.env.local</code> (see the README). Until then,
          HybridTrack runs in demo mode and stores data on this device.
        </p>
        <Link href="/" className="font-semibold text-accent-text underline">
          Continue in demo mode
        </Link>
      </div>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const parsed = (mode === "magic" ? credentials.pick({ email: true }) : credentials).safeParse({ email, password });
    if (!parsed.success) {
      const fe = z.flattenError(parsed.error).fieldErrors as Record<string, string[] | undefined>;
      setErrors({ email: fe.email?.[0], password: fe.password?.[0] });
      return;
    }
    setErrors({});
    setBusy(true);
    const sb = getBrowserSupabase();
    const redirect = `${window.location.origin}/auth/callback`;
    try {
      if (mode === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace("/");
        router.refresh();
      } else if (mode === "signup") {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        if (data.session) {
          router.replace("/");
          router.refresh();
        } else setMessage({ tone: "ok", text: "Check your email to confirm your account, then sign in." });
      } else {
        const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        setMessage({ tone: "ok", text: "We sent you a sign-in link. Open it on this device." });
      }
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Sign-in failed" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="safe-top mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <Logo />
      <h1 className="mt-8 text-3xl font-bold tracking-tight">Train from your own program.</h1>
      <p className="mt-2 text-muted">Upload a PDF, review it, and follow it day by day.</p>

      <div className="mt-8">
        <Segmented
          label="Sign-in method"
          value={mode}
          onChange={(m) => {
            setMode(m);
            setMessage(null);
          }}
          options={[
            { value: "signin", label: "Sign in" },
            { value: "signup", label: "Create account" },
            { value: "magic", label: "Email link" },
          ]}
        />
      </div>

      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <Field label="Email" error={errors.email}>
          {(id) => (
            <Input id={id} type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
        </Field>
        {mode !== "magic" && (
          <Field label="Password" error={errors.password}>
            {(id) => (
              <Input
                id={id}
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </Field>
        )}
        {message &&
          (message.tone === "error" ? (
            <Alert tone="danger">{message.text}</Alert>
          ) : (
            <p role="status" className="rounded-2xl bg-success/15 px-4 py-3 text-sm text-success">
              {message.text}
            </p>
          ))}
        <Button type="submit" block size="lg" loading={busy} icon={mode === "magic" ? Mail : undefined}>
          {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send link"}
        </Button>
      </form>
    </div>
  );
}
