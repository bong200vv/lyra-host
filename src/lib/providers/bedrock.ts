import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ConverseCommandInput,
  type ConverseCommandOutput,
} from "@aws-sdk/client-bedrock-runtime";
import {
  getBedrockConfig,
  type BedrockEnvConfig,
} from "./config";
import {
  buildSystemPrompt,
  buildUserPrompt,
  parseAndValidateDraft,
} from "./schemas";
import {
  ProviderError,
  type CreativeProvider,
  type GenerateInput,
  type GenerateResult,
} from "./types";

export interface ResolvedBedrockConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  modelId: string;
}

export interface BedrockProviderDeps {
  getConfig?: () => BedrockEnvConfig;
  sendCommand?: (
    input: ConverseCommandInput,
    config: ResolvedBedrockConfig,
    timeoutMs: number,
  ) => Promise<ConverseCommandOutput>;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 15_000;

async function defaultSendCommand(
  input: ConverseCommandInput,
  config: ResolvedBedrockConfig,
  timeoutMs: number,
): Promise<ConverseCommandOutput> {
  const client = new BedrockRuntimeClient({
    region: config.region,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  const command = new ConverseCommand(input);
  return client.send(command, {
    abortSignal: AbortSignal.timeout(timeoutMs),
  });
}

function resolveRequiredBedrockConfig(
  cfg: BedrockEnvConfig,
): ResolvedBedrockConfig | null {
  if (!cfg.region || !cfg.accessKeyId || !cfg.secretAccessKey || !cfg.modelId) {
    return null;
  }
  return {
    region: cfg.region,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    modelId: cfg.modelId,
  };
}

export class BedrockProvider implements CreativeProvider {
  readonly id = "bedrock" as const;
  readonly name = "Amazon Bedrock";

  private readonly getConfigFn: () => BedrockEnvConfig;
  private readonly sendCommandFn: NonNullable<BedrockProviderDeps["sendCommand"]>;
  private readonly timeoutMs: number;

  constructor(deps?: BedrockProviderDeps) {
    this.getConfigFn = deps?.getConfig ?? getBedrockConfig;
    this.sendCommandFn = deps?.sendCommand ?? defaultSendCommand;
    this.timeoutMs = deps?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  isConfigured(): boolean {
    return resolveRequiredBedrockConfig(this.getConfigFn()) !== null;
  }

  getConfiguredModel(): string | null {
    const resolved = resolveRequiredBedrockConfig(this.getConfigFn());
    return resolved?.modelId ?? null;
  }

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const resolved = resolveRequiredBedrockConfig(this.getConfigFn());
    if (!resolved) {
      throw new ProviderError(
        "Amazon Bedrock is not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and BEDROCK_MODEL_ID.",
        "PROVIDER_NOT_CONFIGURED",
        400,
        this.id,
      );
    }

    const commandInput: ConverseCommandInput = {
      modelId: resolved.modelId,
      system: [{ text: buildSystemPrompt(input.mode) }],
      messages: [
        {
          role: "user",
          content: [{ text: buildUserPrompt(input) }],
        },
      ],
      inferenceConfig: {
        maxTokens: 1024,
        temperature: 0.7,
      },
    };

    let response: ConverseCommandOutput;
    try {
      response = await this.sendCommandFn(commandInput, resolved, this.timeoutMs);
    } catch (err) {
      if (err instanceof ProviderError) {
        throw err;
      }
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      throw new ProviderError(
        isTimeout
          ? "Amazon Bedrock request timed out."
          : "Amazon Bedrock request failed.",
        isTimeout ? "PROVIDER_TIMEOUT" : "PROVIDER_UPSTREAM_ERROR",
        isTimeout ? 504 : 502,
        this.id,
      );
    }

    const contentBlocks = response.output?.message?.content ?? [];
    const textParts: string[] = [];
    for (const block of contentBlocks) {
      if (block && "text" in block && typeof block.text === "string") {
        textParts.push(block.text);
      }
    }

    const combinedText = textParts.join("\n").trim();
    if (!combinedText) {
      throw new ProviderError(
        "Amazon Bedrock returned an empty text response.",
        "PROVIDER_INVALID_OUTPUT",
        502,
        this.id,
      );
    }

    const draft = parseAndValidateDraft(
      input.mode,
      combinedText,
      this.id,
      input.context,
    );

    return {
      providerUsed: this.id,
      providerLabel: this.name,
      model: resolved.modelId,
      fallbackUsed: false,
      draft,
    };
  }
}
