import { getByokConfig, type ByokEnvConfig } from "./config";
import {
  buildSystemPrompt,
  buildUserPrompt,
  parseAndValidateDraft,
} from "./schemas";
import {
  assertSafeExternalUrl,
  type DnsLookupFn,
  type SsrfGuardDeps,
} from "./ssrf";
import {
  ProviderError,
  type ByokOverrideConfig,
  type CreativeProvider,
  type GenerateInput,
  type GenerateResult,
} from "./types";

export interface ByokProviderDeps {
  getConfig?: (override?: ByokOverrideConfig) => ByokEnvConfig;
  fetchFn?: typeof fetch;
  lookup?: DnsLookupFn;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 512 * 1024;

export function resolveByokTargetUrl(endpoint: string): string {
  const parsed = new URL(endpoint.trim());
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  if (cleanPath === "" || cleanPath === "/v1") {
    parsed.pathname = `${cleanPath}/chat/completions`;
  }
  return parsed.toString();
}

/**
 * Validates the BYOK endpoint URL against SSRF rules once (single DNS lookup)
 * and resolves the OpenAI-compatible completions pathname on the validated origin.
 */
export async function validateAndResolveByokTargetUrl(
  endpoint: string,
  deps?: SsrfGuardDeps,
): Promise<URL> {
  const safeBase = await assertSafeExternalUrl(endpoint, deps);
  const target = new URL(safeBase.toString());
  const cleanPath = target.pathname.replace(/\/+$/, "");
  if (cleanPath === "" || cleanPath === "/v1") {
    target.pathname = `${cleanPath}/chat/completions`;
  }
  return target;
}

async function readBoundedResponseText(
  res: Response,
  maxBytes: number,
): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new ProviderError(
        "BYOK provider response exceeded the 512 KB safety limit.",
        "PROVIDER_INVALID_OUTPUT",
        502,
        "byok",
      );
    }
    return text;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new ProviderError(
            "BYOK provider response exceeded the 512 KB safety limit.",
            "PROVIDER_INVALID_OUTPUT",
            502,
            "byok",
          );
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

function extractCompletionContent(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  const obj = payload as Record<string, unknown>;

  if (Array.isArray(obj.choices) && obj.choices.length > 0) {
    const first = obj.choices[0] as Record<string, unknown> | undefined;
    const message = first?.message as Record<string, unknown> | undefined;
    if (typeof message?.content === "string" && message.content.trim()) {
      return message.content;
    }
    if (Array.isArray(message?.content)) {
      const joined = message.content
        .map((part) => {
          if (typeof part === "string") return part;
          if (part && typeof part === "object" && "text" in part) {
            const txt = (part as { text?: unknown }).text;
            return typeof txt === "string" ? txt : "";
          }
          return "";
        })
        .join("\n")
        .trim();
      if (joined) return joined;
    }
    if (typeof first?.text === "string" && first.text.trim()) {
      return first.text;
    }
  }

  if (typeof obj.output_text === "string" && obj.output_text.trim()) {
    return obj.output_text;
  }
  if (typeof obj.text === "string" && obj.text.trim()) {
    return obj.text;
  }
  return null;
}

export class ByokProvider implements CreativeProvider {
  readonly id = "byok" as const;
  readonly name = "BYOK OpenAI-Compatible";

  private readonly getConfigFn: (override?: ByokOverrideConfig) => ByokEnvConfig;
  private readonly fetchFn: typeof fetch;
  private readonly lookup?: DnsLookupFn;
  private readonly timeoutMs: number;

  constructor(deps?: ByokProviderDeps) {
    this.getConfigFn = deps?.getConfig ?? getByokConfig;
    this.fetchFn = deps?.fetchFn ?? fetch;
    this.lookup = deps?.lookup;
    this.timeoutMs = deps?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  isConfigured(override?: ByokOverrideConfig): boolean {
    const cfg = this.getConfigFn(override);
    return Boolean(cfg.endpoint && cfg.apiKey);
  }

  getConfiguredModel(override?: ByokOverrideConfig): string | null {
    const cfg = this.getConfigFn(override);
    return cfg.endpoint && cfg.apiKey ? cfg.model : null;
  }

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const cfg = this.getConfigFn(input.byok);
    if (!cfg.endpoint || !cfg.apiKey) {
      throw new ProviderError(
        "BYOK provider is not configured. Provide a BYOK endpoint URL and API key.",
        "PROVIDER_NOT_CONFIGURED",
        400,
        this.id,
      );
    }

    // Validate SSRF once on the endpoint origin before resolving completions pathname
    const safeUrl = await validateAndResolveByokTargetUrl(cfg.endpoint, {
      lookup: this.lookup,
    });

    let res: Response;
    try {
      res = await this.fetchFn(safeUrl.toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.7,
          max_tokens: 1024,
          messages: [
            { role: "system", content: buildSystemPrompt(input.mode) },
            { role: "user", content: buildUserPrompt(input) },
          ],
        }),
        redirect: "manual",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      if (err instanceof ProviderError) {
        throw err;
      }
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      throw new ProviderError(
        isTimeout
          ? "BYOK endpoint request timed out."
          : "Unable to reach BYOK endpoint.",
        isTimeout ? "PROVIDER_TIMEOUT" : "PROVIDER_UPSTREAM_ERROR",
        isTimeout ? 504 : 502,
        this.id,
      );
    }

    if (res.status >= 300 && res.status < 400) {
      throw new ProviderError(
        "BYOK endpoint redirects are blocked for security.",
        "SSRF_BLOCKED",
        400,
        this.id,
      );
    }

    if (!res.ok) {
      throw new ProviderError(
        `BYOK endpoint responded with HTTP ${res.status}.`,
        "PROVIDER_UPSTREAM_ERROR",
        502,
        this.id,
      );
    }

    const rawBody = await readBoundedResponseText(res, MAX_RESPONSE_BYTES);
    let parsedEnvelope: unknown;
    try {
      parsedEnvelope = JSON.parse(rawBody);
    } catch {
      throw new ProviderError(
        "BYOK endpoint returned invalid JSON.",
        "PROVIDER_INVALID_OUTPUT",
        502,
        this.id,
      );
    }

    const content = extractCompletionContent(parsedEnvelope);
    if (!content) {
      throw new ProviderError(
        "BYOK endpoint response did not include completion text.",
        "PROVIDER_INVALID_OUTPUT",
        502,
        this.id,
      );
    }

    const draft = parseAndValidateDraft(
      input.mode,
      content,
      this.id,
      input.context,
    );

    return {
      providerUsed: this.id,
      providerLabel: this.name,
      model: cfg.model,
      fallbackUsed: false,
      draft,
    };
  }
}
