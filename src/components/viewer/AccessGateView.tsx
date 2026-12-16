"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export interface AccessGateViewProps {
  mode: "password" | "email_gate";
  projectId: string;
  slug: string;
}

export function AccessGateView({ mode, projectId, slug }: AccessGateViewProps) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setError("");

    try {
      const body =
        mode === "password"
          ? { projectId, slug, password }
          : { projectId, slug, email, note };

      const res = await fetch("/api/publish/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const payload = (await res.json()) as { error?: string; unlocked?: boolean };

      if (!res.ok) {
        setError(
          payload.error ??
            (mode === "password"
              ? "Incorrect password. Try again."
              : "Enter a valid email address."),
        );
        return;
      }

      router.refresh();
    } catch {
      setError("Network error while unlocking this showcase. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-stage-ground px-4 py-12">
      <main id="main-content" className="w-full max-w-md">
        <section
          aria-labelledby="access-gate-heading"
          className="rounded-lg border border-line-hairline bg-paper-elevated p-6 text-ink-primary shadow-stage sm:p-8"
        >
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-aizome-soft text-aizome"
              aria-hidden="true"
            >
              {mode === "password" ? (
                <Lock className="h-5 w-5" />
              ) : (
                <Mail className="h-5 w-5" />
              )}
            </span>
            <h1
              id="access-gate-heading"
              className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary"
            >
              {mode === "password"
                ? "Password required"
                : "Enter your email to continue"}
            </h1>
          </div>

          <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-ink-secondary">
            {mode === "password"
              ? "This hosted showcase is protected by an access password. Enter the password shared by the creator to unlock it."
              : "The creator requests your email address before opening this interactive showcase."}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "password" ? (
              <Input
                type="password"
                name="password"
                label="Access password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                error={error || undefined}
              />
            ) : (
              <>
                <Input
                  type="email"
                  name="email"
                  label="Email address"
                  autoComplete="email"
                  placeholder="you@example.com"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  error={error || undefined}
                />
                <Input
                  type="text"
                  name="note"
                  label="Note for creator (optional)"
                  maxLength={240}
                  placeholder="Studio feedback or inquiry"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </>
            )}

            <Button
              type="submit"
              variant="primary"
              fullWidth
              loading={submitting}
            >
              {mode === "password"
                ? "Unlock showcase"
                : "Continue to showcase"}
            </Button>
          </form>

          <div className="mt-6 border-t border-line-hairline pt-4 text-center">
            <Link
              href="/"
              className="text-sm font-semibold text-aizome hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
            >
              Return to lyra.host
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
