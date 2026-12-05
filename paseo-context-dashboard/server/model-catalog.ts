import { isAntigravityProvider } from "../shared/contracts.js";

export interface ModelSpec {
  contextWindow: number;
  inputPerMillion: number;
  cacheReadPerMillion: number;
  cacheWritePerMillion: number;
  outputPerMillion: number;
}

const DEFAULT_SPEC: ModelSpec = {
  contextWindow: 200_000,
  inputPerMillion: 3.0,
  cacheReadPerMillion: 0.3,
  cacheWritePerMillion: 3.75,
  outputPerMillion: 15.0,
};

export function resolveModelSpec(provider: string, modelId: string | null): ModelSpec {
  const id = (modelId ?? "").toLowerCase();

  // Antigravity / Gemini family (live Paseo Antigravity reports 1,048,576 = 1M context window)
  if (id.includes("gemini-4-carbon") || id.includes("carbon")) {
    return {
      contextWindow: 1_048_576,
      inputPerMillion: 2.5,
      cacheReadPerMillion: 0.25,
      cacheWritePerMillion: 2.5,
      outputPerMillion: 15.0,
    };
  }
  if (id.includes("gemini-4-neon") || id.includes("neon")) {
    return {
      contextWindow: 1_048_576,
      inputPerMillion: 1.5,
      cacheReadPerMillion: 0.15,
      cacheWritePerMillion: 1.5,
      outputPerMillion: 10.0,
    };
  }
  if (id.includes("gemini-4-argon") || id.includes("argon")) {
    return {
      contextWindow: 1_048_576,
      inputPerMillion: 1.25,
      cacheReadPerMillion: 0.125,
      cacheWritePerMillion: 1.25,
      outputPerMillion: 8.0,
    };
  }
  if (id.includes("gemini-4-hydrogen") || id.includes("hydrogen") || id.includes("flash")) {
    return {
      contextWindow: 1_048_576,
      inputPerMillion: 0.3,
      cacheReadPerMillion: 0.03,
      cacheWritePerMillion: 0.3,
      outputPerMillion: 2.5,
    };
  }
  if (id.includes("gemini")) {
    return {
      contextWindow: 1_048_576,
      inputPerMillion: 1.25,
      cacheReadPerMillion: 0.125,
      cacheWritePerMillion: 1.25,
      outputPerMillion: 10.0,
    };
  }

  // Claude family
  if (id.includes("opus")) {
    return {
      contextWindow: id.includes("5-5") || id.includes("4-6") || id.includes("4.6") ? 1_000_000 : 200_000,
      inputPerMillion: 5.0,
      cacheReadPerMillion: 0.5,
      cacheWritePerMillion: 6.25,
      outputPerMillion: 25.0,
    };
  }
  if (id.includes("sonnet")) {
    return {
      contextWindow: id.includes("5-5") || id.includes("4-6") || id.includes("1m") ? 1_000_000 : 200_000,
      inputPerMillion: 3.0,
      cacheReadPerMillion: 0.3,
      cacheWritePerMillion: 3.75,
      outputPerMillion: 15.0,
    };
  }
  if (id.includes("haiku")) {
    return {
      contextWindow: 200_000,
      inputPerMillion: 1.0,
      cacheReadPerMillion: 0.1,
      cacheWritePerMillion: 1.25,
      outputPerMillion: 5.0,
    };
  }

  // Codex / OpenAI GPT family
  if (id.includes("gpt-6")) {
    return {
      contextWindow: 475_000,
      inputPerMillion: 2.5,
      cacheReadPerMillion: 0.25,
      cacheWritePerMillion: 2.5,
      outputPerMillion: 15.0,
    };
  }
  if (id.includes("gpt-5") || id.includes("codex") || provider === "codex") {
    return {
      contextWindow: id.includes("mini") ? 400_000 : 272_000,
      inputPerMillion: id.includes("mini") ? 0.5 : 2.0,
      cacheReadPerMillion: id.includes("mini") ? 0.05 : 0.2,
      cacheWritePerMillion: id.includes("mini") ? 0.5 : 2.0,
      outputPerMillion: id.includes("mini") ? 4.0 : 12.0,
    };
  }

  if (isAntigravityProvider(provider)) {
    return { ...DEFAULT_SPEC, contextWindow: 1_048_576 };
  }
  return DEFAULT_SPEC;
}

export function estimateCostUsd(
  provider: string,
  modelId: string | null,
  usage: {
    uncachedInputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    outputTokens: number;
  },
): number {
  const spec = resolveModelSpec(provider, modelId);
  const cost =
    (usage.uncachedInputTokens * spec.inputPerMillion +
      usage.cacheReadTokens * spec.cacheReadPerMillion +
      usage.cacheWriteTokens * spec.cacheWritePerMillion +
      usage.outputTokens * spec.outputPerMillion) /
    1_000_000;
  return Math.round(cost * 10_000) / 10_000;
}

export function estimateCacheSavingsUsd(
  provider: string,
  modelId: string | null,
  cacheReadTokens: number,
): number {
  if (cacheReadTokens <= 0) return 0;
  const spec = resolveModelSpec(provider, modelId);
  const savedPerMillion = Math.max(0, spec.inputPerMillion - spec.cacheReadPerMillion);
  const saved = (cacheReadTokens * savedPerMillion) / 1_000_000;
  return Math.round(saved * 10_000) / 10_000;
}

const EFFORT_LABELS: Record<string, string> = {
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  extra: "XHigh",
  max: "Max",
};

export function formatModelLabel(
  provider: string,
  modelId: string | null,
  thinkingOptionId: string | null,
): string {
  const raw = (modelId ?? "").trim();
  if (!raw) {
    if (isAntigravityProvider(provider)) return "Antigravity";
    if (provider === "claude") return "Claude";
    if (provider === "codex") return "Codex";
    return provider;
  }

  let base = raw;
  let embeddedEffort: string | null = null;
  const effortSuffix = /^(.*)-(xhigh|high|medium|low|minimal|max)$/i.exec(base);
  if (effortSuffix) {
    base = effortSuffix[1] ?? base;
    embeddedEffort = EFFORT_LABELS[(effortSuffix[2] ?? "").toLowerCase()] ?? effortSuffix[2] ?? null;
  }

  // Pretty-print common IDs
  const pretty = base
    .replace(/^claude-/, "Claude ")
    .replace(/^gemini-/, "Gemini ")
    .replace(/^gpt-/, "GPT-")
    .replace(/-(\d+)-(\d+)$/, " $1.$2")
    .replace(/-/g, " ")
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\bGpt\b/g, "GPT")
    .replace(/\s+/g, " ")
    .trim();

  const effort =
    (thinkingOptionId ? EFFORT_LABELS[thinkingOptionId.toLowerCase()] ?? thinkingOptionId : null) ??
    embeddedEffort;

  return effort ? `${pretty} (${effort})` : pretty;
}
