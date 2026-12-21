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

function stripModelNamespace(modelId: string | null): string {
  const trimmed = (modelId ?? "").trim();
  const slashIdx = trimmed.lastIndexOf("/");
  return slashIdx >= 0 ? trimmed.slice(slashIdx + 1) : trimmed;
}

export function resolveModelSpec(provider: string, modelId: string | null): ModelSpec {
  const id = stripModelNamespace(modelId).toLowerCase();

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
  if (id.includes("gemini-4-hydrogen") || id.includes("hydrogen")) {
    return {
      contextWindow: 1_048_576,
      inputPerMillion: 0.3,
      cacheReadPerMillion: 0.03,
      cacheWritePerMillion: 0.3,
      outputPerMillion: 2.5,
    };
  }
  if (/gemini[-_.]3(?:[-_.](?:0|1))?[-_.]pro/.test(id)) {
    return {
      contextWindow: 1_048_576,
      inputPerMillion: 2.0,
      cacheReadPerMillion: 0.2,
      cacheWritePerMillion: 2.0,
      outputPerMillion: 12.0,
    };
  }
  if (/gemini[-_.]3(?:[-_.](?:0|1))?[-_.]flash/.test(id)) {
    return {
      contextWindow: 1_048_576,
      inputPerMillion: 0.5,
      cacheReadPerMillion: 0.05,
      cacheWritePerMillion: 0.5,
      outputPerMillion: 3.0,
    };
  }
  if (/gemini[-_.]2[-_.]5[-_.]pro/.test(id)) {
    return {
      contextWindow: 1_048_576,
      inputPerMillion: 1.25,
      cacheReadPerMillion: 0.125,
      cacheWritePerMillion: 1.25,
      outputPerMillion: 10.0,
    };
  }
  if (/gemini[-_.]2[-_.]5[-_.]flash/.test(id) || id.includes("flash")) {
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
    const isLegacyOpus4 =
      id.includes("3-opus") ||
      id.includes("3.0-opus") ||
      (/(?:opus|claude)[-_.]4(?:[-_.](?:0|1)(?:$|[^0-9])|[-_.]2025\d{4}|$)/.test(id) &&
        !/(?:4[-_.][5-9]|5[-_.])/.test(id));
    const is1m =
      id.includes("5-5") ||
      id.includes("5.5") ||
      id.includes("4-6") ||
      id.includes("4.6") ||
      id.includes("4-7") ||
      id.includes("4.7") ||
      id.includes("1m");
    if (isLegacyOpus4) {
      return {
        contextWindow: is1m ? 1_000_000 : 200_000,
        inputPerMillion: 15.0,
        cacheReadPerMillion: 1.5,
        cacheWritePerMillion: 18.75,
        outputPerMillion: 75.0,
      };
    }
    return {
      contextWindow: is1m ? 1_000_000 : 200_000,
      inputPerMillion: 5.0,
      cacheReadPerMillion: 0.5,
      cacheWritePerMillion: 6.25,
      outputPerMillion: 25.0,
    };
  }
  if (id.includes("sonnet")) {
    const is1m =
      id.includes("5-5") ||
      id.includes("5.5") ||
      id.includes("4-6") ||
      id.includes("4.6") ||
      id.includes("4-7") ||
      id.includes("4.7") ||
      id.includes("1m");
    return {
      contextWindow: is1m ? 1_000_000 : 200_000,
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

  // Codex / OpenAI GPT & o-series family
  if (id.includes("gpt-6")) {
    return {
      contextWindow: 475_000,
      inputPerMillion: 2.5,
      cacheReadPerMillion: 0.25,
      cacheWritePerMillion: 2.5,
      outputPerMillion: 15.0,
    };
  }
  if (/gpt[-_.]5[-_.]4[-_.]mini/.test(id)) {
    return {
      contextWindow: 400_000,
      inputPerMillion: 0.75,
      cacheReadPerMillion: 0.075,
      cacheWritePerMillion: 0.75,
      outputPerMillion: 4.5,
    };
  }
  if (/gpt[-_.]5[-_.]4[-_.]nano/.test(id)) {
    return {
      contextWindow: 400_000,
      inputPerMillion: 0.2,
      cacheReadPerMillion: 0.02,
      cacheWritePerMillion: 0.2,
      outputPerMillion: 1.25,
    };
  }
  if (/gpt[-_.]5[-_.]4(?:$|[^0-9])/.test(id)) {
    return {
      contextWindow: 1_050_000,
      inputPerMillion: 2.5,
      cacheReadPerMillion: 0.25,
      cacheWritePerMillion: 2.5,
      outputPerMillion: 15.0,
    };
  }
  if (/gpt[-_.]5[-_.][23][-_.]codex/.test(id)) {
    return {
      contextWindow: 400_000,
      inputPerMillion: 1.75,
      cacheReadPerMillion: 0.175,
      cacheWritePerMillion: 1.75,
      outputPerMillion: 14.0,
    };
  }
  if (/gpt[-_.]5(?:[-_.][0-9])?[-_.]nano/.test(id)) {
    return {
      contextWindow: 400_000,
      inputPerMillion: 0.05,
      cacheReadPerMillion: 0.005,
      cacheWritePerMillion: 0.05,
      outputPerMillion: 0.4,
    };
  }
  if (/(?:^|[/:_-])o4[-_.]mini(?:$|[-_.])/.test(id)) {
    return {
      contextWindow: 200_000,
      inputPerMillion: 1.1,
      cacheReadPerMillion: 0.275,
      cacheWritePerMillion: 1.1,
      outputPerMillion: 4.4,
    };
  }
  if (/(?:^|[/:_-])o3(?:$|[-_.])/.test(id)) {
    return {
      contextWindow: 200_000,
      inputPerMillion: 2.0,
      cacheReadPerMillion: 0.5,
      cacheWritePerMillion: 2.0,
      outputPerMillion: 8.0,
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

  // DeepSeek / Qwen / GLM / Kimi / MiniMax / Grok / Llama
  if (id.includes("deepseek")) {
    const isR1 = id.includes("r1") || id.includes("reasoner");
    return {
      contextWindow: 128_000,
      inputPerMillion: isR1 ? 0.55 : 0.28,
      cacheReadPerMillion: isR1 ? 0.14 : 0.028,
      cacheWritePerMillion: isR1 ? 0.55 : 0.28,
      outputPerMillion: isR1 ? 2.19 : 0.42,
    };
  }
  if (id.includes("qwen")) {
    const isQwen3 = /qwen[-_.]?3/.test(id);
    return {
      contextWindow: isQwen3 ? 262_144 : 131_072,
      inputPerMillion: 0.4,
      cacheReadPerMillion: 0.08,
      cacheWritePerMillion: 0.4,
      outputPerMillion: 1.6,
    };
  }
  if (id.includes("glm")) {
    const isNewGlm = /glm[-_.]?(?:4[-_.][6789]|5)/.test(id);
    return {
      contextWindow: isNewGlm ? 200_000 : 128_000,
      inputPerMillion: 0.6,
      cacheReadPerMillion: 0.11,
      cacheWritePerMillion: 0.6,
      outputPerMillion: 2.2,
    };
  }
  if (id.includes("kimi") || id.includes("moonshot")) {
    return {
      contextWindow: 256_000,
      inputPerMillion: 0.6,
      cacheReadPerMillion: 0.15,
      cacheWritePerMillion: 0.6,
      outputPerMillion: 2.5,
    };
  }
  if (id.includes("minimax")) {
    return {
      contextWindow: 204_800,
      inputPerMillion: 0.3,
      cacheReadPerMillion: 0.03,
      cacheWritePerMillion: 0.3,
      outputPerMillion: 1.2,
    };
  }
  if (id.includes("grok")) {
    const isFast = id.includes("fast") || id.includes("mini");
    return {
      contextWindow: 256_000,
      inputPerMillion: isFast ? 0.2 : 3.0,
      cacheReadPerMillion: isFast ? 0.05 : 0.75,
      cacheWritePerMillion: isFast ? 0.2 : 3.0,
      outputPerMillion: isFast ? 1.5 : 15.0,
    };
  }
  if (id.includes("llama")) {
    const isLlama4 = /llama[-_.]?4/.test(id);
    return {
      contextWindow: isLlama4 ? 1_000_000 : 128_000,
      inputPerMillion: 0.2,
      cacheReadPerMillion: 0.05,
      cacheWritePerMillion: 0.2,
      outputPerMillion: 0.6,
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
  const raw = stripModelNamespace(modelId);
  if (!raw) {
    if (isAntigravityProvider(provider)) return "Antigravity";
    const p = provider.toLowerCase();
    if (p === "claude") return "Claude";
    if (p === "codex") return "Codex";
    if (p === "muse") return "Muse";
    if (p === "hoplite") return "Hoplite";
    if (p === "hermes") return "Hermes";
    if (p === "fx") return "FX";
    if (p === "goose") return "Goose";
    if (p === "opencode") return "OpenCode";
    if (p === "cursor") return "Cursor";
    if (p === "copilot") return "Copilot";
    return provider;
  }

  let base = raw;
  let embeddedEffort: string | null = null;
  const effortSuffix = /^(.*)-(xhigh|high|medium|low|minimal|max)$/i.exec(base);
  if (effortSuffix) {
    base = effortSuffix[1] ?? base;
    embeddedEffort = EFFORT_LABELS[(effortSuffix[2] ?? "").toLowerCase()] ?? effortSuffix[2] ?? null;
  }

  // Pretty-print common IDs (normalize dashed major-minor versions before splitting hyphens)
  const pretty = base
    .replace(/-(\d{1,2})-(\d{1,2})(?=-|$)/, "-$1.$2")
    .replace(/^claude-/, "Claude ")
    .replace(/^gemini-/, "Gemini ")
    .replace(/^gpt-/, "GPT-")
    .replace(/-/g, " ")
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\bGpt\b/g, "GPT")
    .replace(/\bGlm\b/g, "GLM")
    .replace(/\b(\d+)m\b/gi, "$1M")
    .replace(/\s+/g, " ")
    .trim();

  const effort =
    (thinkingOptionId ? EFFORT_LABELS[thinkingOptionId.toLowerCase()] ?? thinkingOptionId : null) ??
    embeddedEffort;

  return effort ? `${pretty} (${effort})` : pretty;
}
