import { getTurnstileSecretKey, isTurnstileEnabled } from "@/lib/env";

export type TurnstileVerifyResult =
  | { ok: true; bypassed: boolean }
  | { ok: false; error: string; errorCodes?: string[] };

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export { isTurnstileEnabled };

export function extractClientIp(req: Request): string | null {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstHop = forwarded.split(",")[0]?.trim();
    if (firstHop) {
      return firstHop;
    }
  }
  return null;
}

export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<TurnstileVerifyResult> {
  const secret = getTurnstileSecretKey();
  if (!secret) {
    return { ok: true, bypassed: true };
  }

  const trimmedToken = token?.trim();
  if (!trimmedToken) {
    return {
      ok: false,
      error: "Complete the verification challenge and try again.",
    };
  }

  const params = new URLSearchParams({
    secret,
    response: trimmedToken,
  });
  if (remoteIp) {
    params.set("remoteip", remoteIp);
  }

  try {
    const res = await fetchImpl(SITEVERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
      signal: AbortSignal.timeout(5_000),
    });

    if (!res.ok) {
      return {
        ok: false,
        error: "Verification failed. Reload the challenge and try again.",
      };
    }

    const payload = (await res.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };

    if (payload.success === true) {
      return { ok: true, bypassed: false };
    }

    return {
      ok: false,
      error: "Verification failed. Reload the challenge and try again.",
      errorCodes: Array.isArray(payload["error-codes"])
        ? payload["error-codes"]
        : undefined,
    };
  } catch {
    return {
      ok: false,
      error: "Verification service could not be reached. Please try again.",
    };
  }
}
