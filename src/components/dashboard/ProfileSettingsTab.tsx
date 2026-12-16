"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { changePasswordAction } from "@/app/settings/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  AVATAR_PALETTES,
  type AvatarPalette,
  type PublicUser,
} from "@/lib/types";
import {
  AVATAR_PALETTE_STYLE,
  DASHBOARD_CONTROL_CLASSES,
  readApiError,
} from "./types";

export interface ProfileSettingsTabProps {
  user: PublicUser;
  switchingWorkspace?: boolean;
  onUserUpdated: (nextUser: PublicUser) => void;
  onPasswordActionStateChange?: (busy: boolean) => void;
}

function getUserInitials(displayName: string, handle: string): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${Array.from(words[0] ?? "")[0] ?? ""}${Array.from(words[1] ?? "")[0] ?? ""}`.toUpperCase();
  }
  const source = words[0] || handle || "L";
  return Array.from(source).slice(0, 2).join("").toUpperCase();
}

export function ProfileSettingsTab({
  user,
  switchingWorkspace = false,
  onUserUpdated,
  onPasswordActionStateChange,
}: ProfileSettingsTabProps) {
  const router = useRouter();
  const unmountedRef = useRef(false);
  const switchingWorkspaceRef = useRef(switchingWorkspace);
  switchingWorkspaceRef.current = switchingWorkspace;
  const onPasswordActionStateChangeRef = useRef(onPasswordActionStateChange);
  onPasswordActionStateChangeRef.current = onPasswordActionStateChange;

  const [displayName, setDisplayName] = useState(user.displayName);
  const [handle, setHandle] = useState(user.handle);
  const [bio, setBio] = useState(user.bio);
  const [avatarPalette, setAvatarPalette] = useState<AvatarPalette>(
    (AVATAR_PALETTES as readonly string[]).includes(user.avatarPalette)
      ? (user.avatarPalette as AvatarPalette)
      : "vermilion",
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const paletteMeta =
    AVATAR_PALETTE_STYLE[avatarPalette] ?? AVATAR_PALETTE_STYLE.vermilion;
  const initials = getUserInitials(displayName, handle);

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingProfile) {
      return;
    }

    const previousHandle = user.handle;
    setSavingProfile(true);
    setProfileStatus(null);
    setProfileError(null);

    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          handle: handle.trim().replace(/^@+/, "").toLowerCase(),
          bio: bio.trim(),
          avatarPalette,
        }),
      });
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to save profile changes right now.",
        );
        if (!unmountedRef.current) {
          setProfileError(err.message);
        }
        return;
      }

      const data = (await res.json()) as { user: PublicUser };
      if (unmountedRef.current) {
        return;
      }
      const handleChanged = data.user.handle !== previousHandle;
      setDisplayName(data.user.displayName);
      setHandle(data.user.handle);
      setBio(data.user.bio);
      if (
        (AVATAR_PALETTES as readonly string[]).includes(data.user.avatarPalette)
      ) {
        setAvatarPalette(data.user.avatarPalette as AvatarPalette);
      }
      onUserUpdated(data.user);
      setProfileStatus("Profile updated.");
      if (handleChanged && !switchingWorkspaceRef.current) {
        router.refresh();
      }
    } catch {
      if (!unmountedRef.current) {
        setProfileError("Network error while saving profile. Please retry.");
      }
    } finally {
      if (!unmountedRef.current) {
        setSavingProfile(false);
      }
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingPassword) {
      return;
    }

    setPasswordStatus(null);
    setPasswordError(null);

    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }

    if (newPassword.trim().length === 0) {
      setPasswordError("New password cannot be whitespace only.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    setSavingPassword(true);
    onPasswordActionStateChangeRef.current?.(true);
    try {
      const result = await changePasswordAction({
        currentPassword,
        newPassword,
      });
      if (unmountedRef.current) {
        return;
      }

      if (!result.ok) {
        setPasswordError(result.error);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStatus(
        "Password updated. All other active sessions for this account were signed out.",
      );
    } catch {
      if (!unmountedRef.current) {
        setPasswordError("Unable to update password right now. Please retry.");
      }
    } finally {
      if (!unmountedRef.current) {
        setSavingPassword(false);
      }
      // Yield one macrotask so Next.js 15 clears ACTION_SERVER_ACTION before
      // SettingsClient flushes any deferred tab replaceState.
      setTimeout(() => {
        onPasswordActionStateChangeRef.current?.(false);
      }, 0);
    }
  }

  return (
    <div className="space-y-8">
      {/* Creator Profile Sheet */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Creator profile
          </h2>
          <Link
            href={`/@${encodeURIComponent(user.handle)}`}
            className="text-sm font-medium text-aizome underline-offset-4 hover:text-aizome-hover hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
          >
            View public profile (@{user.handle})
          </Link>
        </div>

        <p className="mt-2 max-w-[65ch] text-sm text-ink-secondary">
          Your display name, handle, bio, and avatar palette appear on public
          showcases and your creator profile page. Your email address stays
          private.
        </p>

        {profileStatus ? (
          <div
            role="status"
            className="mt-4 rounded-md border border-status-success bg-status-success-soft px-4 py-3 text-sm font-medium text-status-success"
          >
            {profileStatus}
          </div>
        ) : null}

        {profileError ? (
          <div
            role="alert"
            className="mt-4 rounded-md border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
          >
            {profileError}
          </div>
        ) : null}

        <form onSubmit={handleProfileSubmit} className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center gap-4">
            <div
              aria-hidden="true"
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-lg font-display text-xl font-bold ${paletteMeta.swatchClass}`}
            >
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink-secondary">
                Account email (private)
              </p>
              <p className="mt-0.5 break-all font-mono text-sm font-medium text-ink-primary">
                {user.email}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Display name"
              name="displayName"
              required
              minLength={2}
              maxLength={60}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />

            <Input
              label="Creator handle"
              name="handle"
              prefix="@"
              required
              maxLength={32}
              value={handle}
              onChange={(event) => setHandle(event.target.value)}
              helperText={`Public profile URL: /@${handle.trim().replace(/^@+/, "").toLowerCase() || "your-handle"}`}
            />
          </div>

          <div className="min-w-0">
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <label
                htmlFor="settings-profile-bio"
                className="block text-sm font-semibold text-ink-primary"
              >
                Bio
              </label>
              <span className="text-xs tabular-nums text-ink-secondary">
                {bio.length} / 280
              </span>
            </div>
            <textarea
              id="settings-profile-bio"
              name="bio"
              rows={3}
              maxLength={280}
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              placeholder="Tell visitors about the worlds, characters, or visual novels you direct..."
              className={DASHBOARD_CONTROL_CLASSES}
            />
          </div>

          <fieldset className="min-w-0">
            <legend className="mb-2 block text-sm font-semibold text-ink-primary">
              Avatar palette
            </legend>
            <div className="flex flex-wrap gap-2.5">
              {AVATAR_PALETTES.map((palette) => {
                const meta = AVATAR_PALETTE_STYLE[palette];
                const selected = avatarPalette === palette;
                return (
                  <label
                    key={palette}
                    className={[
                      "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors duration-150 ease-editorial focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-aizome",
                      selected
                        ? "border-aizome bg-aizome-soft text-aizome"
                        : "border-line-hairline bg-paper-elevated text-ink-primary hover:bg-paper-subtle",
                    ].join(" ")}
                  >
                    <input
                      type="radio"
                      name="avatarPalette"
                      value={palette}
                      checked={selected}
                      onChange={() => setAvatarPalette(palette)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 rounded-full ${meta.swatchClass}`}
                    />
                    <span>{meta.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex justify-end border-t border-line-hairline pt-4">
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={savingProfile}
            >
              Save profile
            </Button>
          </div>
        </form>
      </section>

      {/* Password & Security Sheet */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-ink-primary">
          Password and security
        </h2>
        <p className="mt-2 max-w-[65ch] text-sm text-ink-secondary">
          Updating your password re-hashes credentials with scrypt and signs out
          all other active sessions on other browsers or devices.
        </p>

        {passwordStatus ? (
          <div
            role="status"
            className="mt-4 rounded-md border border-status-success bg-status-success-soft px-4 py-3 text-sm font-medium text-status-success"
          >
            {passwordStatus}
          </div>
        ) : null}

        {passwordError ? (
          <div
            role="alert"
            className="mt-4 rounded-md border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
          >
            {passwordError}
          </div>
        ) : null}

        <form onSubmit={handlePasswordSubmit} className="mt-6 space-y-4">
          <Input
            label="Current password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="New password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              helperText="Minimum 8 characters."
            />

            <Input
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </div>

          <div className="flex justify-end border-t border-line-hairline pt-4">
            <Button
              type="submit"
              variant="secondary"
              size="md"
              loading={savingPassword}
            >
              Update password
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
