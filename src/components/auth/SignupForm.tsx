"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { TurnstileField } from "@/components/ui/TurnstileField";

export interface SignupFormProps {
  nextPath?: string;
}

function suggestHandle(name: string): string {
  return name
    .replace(/[đĐ]/g, "d")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/g, "");
}

function resolveSafeRedirect(nextPath?: string): string {
  if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
    return nextPath;
  }
  return "/";
}

export function SignupForm({ nextPath }: SignupFormProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [handleEdited, setHandleEdited] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    displayName?: string;
    handle?: string;
    email?: string;
    password?: string;
  }>({});

  function handleNameChange(nextName: string) {
    setDisplayName(nextName);
    if (!handleEdited) {
      setHandle(suggestHandle(nextName));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const nextFieldErrors: typeof fieldErrors = {};
    if (displayName.trim().length < 2) {
      nextFieldErrors.displayName = "Display name must be at least 2 characters.";
    }
    if (!email.trim() || !email.includes("@")) {
      nextFieldErrors.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      nextFieldErrors.password = "Password must be at least 8 characters.";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          ...(handle.trim() ? { handle: handle.trim() } : {}),
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        const message =
          data.error ?? "Unable to create account. Review your details and try again.";

        if (data.code === "EMAIL_TAKEN") {
          setFieldErrors({ email: message });
        } else if (
          data.code === "HANDLE_TAKEN" ||
          data.code === "INVALID_HANDLE" ||
          data.code === "RESERVED_HANDLE"
        ) {
          setFieldErrors({ handle: message });
        } else {
          setFormError(message);
        }
        setResetSignal((n) => n + 1);
        return;
      }

      router.push(resolveSafeRedirect(nextPath));
      router.refresh();
    } catch {
      setFormError("Network error while creating your account. Please try again.");
      setResetSignal((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full">
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-6 sm:p-8">
        <h1 className="font-display text-3xl font-bold tracking-[-0.025em] text-ink-primary">
          Create your lyra.host studio
        </h1>
        <p className="mt-2 text-base text-ink-secondary">
          Claim your creator handle and start a free personal workspace.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          {formError ? (
            <div
              role="alert"
              className="rounded-md bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
            >
              {formError}
            </div>
          ) : null}

          <Input
            label="Display name"
            name="displayName"
            type="text"
            autoComplete="name"
            required
            placeholder="Kenji Mori"
            value={displayName}
            error={fieldErrors.displayName}
            onChange={(e) => handleNameChange(e.target.value)}
          />

          <Input
            label="Creator handle"
            name="handle"
            type="text"
            prefix="lyra.host/@"
            placeholder="kenji-mori"
            value={handle}
            error={fieldErrors.handle}
            helperText="3 to 32 lowercase letters, numbers, or single hyphens."
            onChange={(e) => {
              setHandleEdited(true);
              setHandle(e.target.value.toLowerCase());
            }}
          />

          <Input
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="kenji@studio.example"
            value={email}
            error={fieldErrors.email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <Input
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            placeholder="At least 8 characters"
            value={password}
            error={fieldErrors.password}
            helperText="Use at least 8 characters."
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
              Create studio account
            </Button>
          </div>
        </form>
      </section>

      <p className="mt-6 text-center text-sm text-ink-secondary">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-semibold text-aizome underline hover:text-aizome-hover"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
