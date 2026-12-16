import { BedrockProvider, type BedrockProviderDeps } from "./bedrock";
import { ByokProvider, type ByokProviderDeps } from "./byok";
import { LyraCelEngineProvider } from "./lyra-cel";
import {
  ProviderError,
  type GenerateInput,
  type GenerateResult,
  type ProviderId,
  type ProviderStatus,
} from "./types";

export * from "./types";
export * from "./config";
export * from "./ssrf";
export * from "./schemas";
export { BedrockProvider, type BedrockProviderDeps } from "./bedrock";
export {
  ByokProvider,
  type ByokProviderDeps,
  resolveByokTargetUrl,
  validateAndResolveByokTargetUrl,
} from "./byok";
export { LyraCelEngineProvider } from "./lyra-cel";

export interface ProviderRegistryDeps {
  bedrock?: BedrockProvider;
  byok?: ByokProvider;
  lyraCel?: LyraCelEngineProvider;
  bedrockDeps?: BedrockProviderDeps;
  byokDeps?: ByokProviderDeps;
}

function buildProviders(deps?: ProviderRegistryDeps) {
  const bedrock = deps?.bedrock ?? new BedrockProvider(deps?.bedrockDeps);
  const byok = deps?.byok ?? new ByokProvider(deps?.byokDeps);
  const lyraCel = deps?.lyraCel ?? new LyraCelEngineProvider();
  return { bedrock, byok, lyraCel };
}

export function resolveDefaultProviderId(deps?: ProviderRegistryDeps): ProviderId {
  const { bedrock, byok } = buildProviders(deps);
  if (bedrock.isConfigured()) {
    return "bedrock";
  }
  if (byok.isConfigured()) {
    return "byok";
  }
  return "lyra_cel";
}

/**
 * Returns non-secret provider readiness statuses for Studio UI and API inspection.
 */
export function getProviderStatuses(
  deps?: ProviderRegistryDeps,
): { providers: ProviderStatus[]; defaultProvider: ProviderId } {
  const { bedrock, byok, lyraCel } = buildProviders(deps);
  const bedrockReady = bedrock.isConfigured();
  const byokReady = byok.isConfigured();
  const defaultProvider: ProviderId = bedrockReady
    ? "bedrock"
    : byokReady
      ? "byok"
      : "lyra_cel";

  const providers: ProviderStatus[] = [
    {
      id: "bedrock",
      name: bedrock.name,
      description:
        "AWS Bedrock Converse API adapter for scene drafting, character design, and art direction.",
      configured: bedrockReady,
      requiresKey: true,
      model: bedrockReady ? bedrock.getConfiguredModel() : null,
      activeByDefault: defaultProvider === "bedrock",
    },
    {
      id: "byok",
      name: byok.name,
      description:
        "Bring-Your-Own OpenAI-compatible HTTPS endpoint guarded against private-network SSRF.",
      configured: byokReady,
      requiresKey: true,
      model: byokReady ? byok.getConfiguredModel() : null,
      activeByDefault: defaultProvider === "byok",
    },
    {
      id: "lyra_cel",
      name: lyraCel.name,
      description:
        "Built-in deterministic anime studio assistant working out-of-the-box with zero external keys.",
      configured: true,
      requiresKey: false,
      model: lyraCel.model,
      activeByDefault: defaultProvider === "lyra_cel",
    },
  ];

  return { providers, defaultProvider };
}

/**
 * Routes generation requests to AWS Bedrock, BYOK, or built-in Lyra Cel Engine.
 * In "auto" mode, transient external failures fall back transparently to Lyra Cel Engine,
 * while SSRF_BLOCKED security errors always fail closed.
 */
export async function generateCreativeAssist(
  input: GenerateInput,
  deps?: ProviderRegistryDeps,
): Promise<GenerateResult> {
  const { bedrock, byok, lyraCel } = buildProviders(deps);
  const preference = input.provider ?? "auto";

  if (preference === "lyra_cel") {
    return lyraCel.generate(input);
  }

  if (preference === "bedrock") {
    if (!bedrock.isConfigured()) {
      throw new ProviderError(
        "Amazon Bedrock is not configured for this environment.",
        "PROVIDER_NOT_CONFIGURED",
        400,
        "bedrock",
      );
    }
    return bedrock.generate(input);
  }

  if (preference === "byok") {
    if (!byok.isConfigured(input.byok)) {
      throw new ProviderError(
        "BYOK provider requires both an endpoint URL and API key.",
        "PROVIDER_NOT_CONFIGURED",
        400,
        "byok",
      );
    }
    return byok.generate(input);
  }

  // "auto" routing priority: Bedrock -> BYOK -> Lyra Cel Engine
  if (bedrock.isConfigured()) {
    try {
      return await bedrock.generate(input);
    } catch (err) {
      if (err instanceof ProviderError && err.code === "SSRF_BLOCKED") {
        throw err;
      }
      const fallback = await lyraCel.generate(input);
      return {
        ...fallback,
        fallbackUsed: true,
        fallbackReason:
          err instanceof ProviderError
            ? `Amazon Bedrock unavailable (${err.code}); served by Lyra Cel Engine.`
            : "Amazon Bedrock unavailable; served by Lyra Cel Engine.",
      };
    }
  }

  if (byok.isConfigured(input.byok)) {
    try {
      return await byok.generate(input);
    } catch (err) {
      if (err instanceof ProviderError && err.code === "SSRF_BLOCKED") {
        throw err;
      }
      const fallback = await lyraCel.generate(input);
      return {
        ...fallback,
        fallbackUsed: true,
        fallbackReason:
          err instanceof ProviderError
            ? `BYOK endpoint unavailable (${err.code}); served by Lyra Cel Engine.`
            : "BYOK endpoint unavailable; served by Lyra Cel Engine.",
      };
    }
  }

  return lyraCel.generate(input);
}
