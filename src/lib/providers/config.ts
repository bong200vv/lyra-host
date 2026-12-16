import {
  getBedrockConfig,
  isBedrockConfigured,
  type BedrockEnvConfig,
} from "@/lib/env";
import type { ByokOverrideConfig } from "./types";

export { getBedrockConfig, isBedrockConfigured };
export type { BedrockEnvConfig };

export interface ByokEnvConfig {
  endpoint: string | undefined;
  apiKey: string | undefined;
  model: string;
}

/**
 * Reads BYOK configuration dynamically from an explicit per-request override
 * or runtime environment variables (supporting both BYOK_API_URL and BYOK_ENDPOINT).
 */
export function getByokConfig(override?: ByokOverrideConfig): ByokEnvConfig {
  const endpoint =
    override?.endpoint?.trim() ||
    process.env.BYOK_API_URL?.trim() ||
    process.env.BYOK_ENDPOINT?.trim() ||
    undefined;

  const apiKey =
    override?.apiKey?.trim() || process.env.BYOK_API_KEY?.trim() || undefined;

  const model =
    override?.model?.trim() || process.env.BYOK_MODEL?.trim() || "gpt-4o-mini";

  return { endpoint, apiKey, model };
}

export function isByokConfigured(override?: ByokOverrideConfig): boolean {
  const cfg = getByokConfig(override);
  return Boolean(cfg.endpoint && cfg.apiKey);
}
