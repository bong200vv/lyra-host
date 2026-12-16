"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { TurnstileField } from "@/components/ui/TurnstileField";

export interface LoginFormProps {
  nextPath?: string;
}

const DEMO_ACCOUNTS = [
  {
    label: "Akira Takahashi (Studio plan)",
    email: "akira@lyra.host",
    password: "LyraStudio2026!",
  },
  {
    label: "Hana Sato (Free plan)",
    email: "hana@lyra.host",
    password: "LyraStudio2026!",
  },
] as const;

function resolveSafeRedirect(nextPath?: string): string {
  if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
    return nextPath;
  }
  return "/";
}

export function LoginForm({ nextPath }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!email.trim()) {
      setErrorMessage("Enter your email address to sign in.");
      return;
    }
    if (!password) {
      setErrorMessage("Enter your password to sign in.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setErrorMessage(
          data.error ?? "Unable to sign in. Check your credentials and try again.",
        );
        setResetSignal((n) => n + 1);
        return;
      }

      router.push(resolveSafeRedirect(nextPath));
      router.refresh();
    } catch {
      setErrorMessage("Network error while signing in. Please try again.");
      setResetSignal((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full">
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-6 sm:p-8">
        <h1 className="font-display text-3xl font-bold tracking-[-0.025em] text-ink-primary">
          Sign in to lyra.host
        </h1>
        <p className="mt-2 text-base text-ink-secondary">
          Return to your anime studio workspace and published showcases.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-md bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          <Input
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="akira@lyra.host"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <Input
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <TurnstileField
            onToken={setTurnstileToken}
            resetSignal={resetSignal}
          />

          <div className="pt-2">
            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              loading={submitting}
            >
              Sign in
            </Button>
          </div>
        </form>

        <div className="mt-8 border-t border-line-hairline pt-6">
          <h2 className="font-display text-xl font-semibold tracking-[-0.015em] text-ink-primary">
            Demo creator accounts
          </h2>
          <p className="mt-2 text-sm text-ink-secondary">
            Populate the form with seeded studio credentials to test right away.
          </p>
          <div className="mt-4 flex flex-col gap-2.5">
            {DEMO_ACCOUNTS.map((account) => (
              <Button
                key={account.email}
                type="button"
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => {
                  setEmail(account.email);
                  setPassword(account.password);
                  setErrorMessage(null);
                }}
              >
                Use {account.label} · {account.email}
              </Button>
            ))}
          </div>
        </div>
      </section>

      <p className="mt-6 text-center text-sm text-ink-secondary">
        New to lyra.host?{" "}
        <Link
          href="/signup"
          className="font-semibold text-aizome underline hover:text-aizome-hover"
        >
          Create a studio account
        </Link>
      </p>
    </div>
  );
}
