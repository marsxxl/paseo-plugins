import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TranslationMode } from "../shared/contracts";

const HIRAGANA_KATAKANA_RE = /[\u3040-\u309f\u30a0-\u30ff\uff66-\uff9f]/g;
const HANGUL_RE = /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/g;
const CJK_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/g;
const LATIN_CHAR_RE = /[A-Za-z]/g;
const MYMEMORY_QUOTA_BANNER_RE = /^MYMEMORY WARNING\s*:/i;
const MYMEMORY_ERROR_BANNER_RE =
  /^(?:PLEASE SELECT TWO DISTINCT LANGUAGES|QUERY LENGTH LIMIT EXCEEDED|INVALID LANGUAGE PAIR|NO QUERY SPECIFIED|.+ IS AN INVALID (?:SOURCE|TARGET) LANGUAGE)/i;

const MAX_CACHE_ENTRIES = 300;
const FETCH_TIMEOUT_MS = 6000;
const OPENAI_STREAM_TIMEOUT_MS = 25_000;
const PROVIDER_COOLDOWN_MS = 60_000;
const MYMEMORY_MAX_UTF8_BYTES = 450;
const MYMEMORY_MAX_CHUNKS = 16;
const MYMEMORY_CONCURRENCY = 3;

// Hard safety block: never allow translation endpoint to target Google/Antigravity hosts.
const BLOCKED_TRANSLATION_HOST_RE =
  /(?:^|\.)(?:googleapis\.com|google\.com|google|gstatic\.com|googleusercontent\.com)$/i;
const BLOCKED_ANTIGRAVITY_HOST_RE = /antigravity/i;

export interface TranslationProviderConfig {
  readonly mode: TranslationMode;
  readonly endpoint?: string;
  readonly model?: string;
}

export interface TranslationStreamEvent {
  readonly kind: "delta" | "done";
  readonly ok?: boolean;
  readonly translated: string;
  readonly sourceLang: string;
  readonly targetLang: string;
  readonly provider?: string;
  readonly truncated?: boolean;
  readonly error?: string;
}

function getSecretFilePath(): string {
  const paseoHome = process.env.PASEO_HOME?.trim() || path.join(os.homedir(), ".paseo");
  return path.join(paseoHome, "plugin-data", "paseo-file-dock", "translator-secret.json");
}

let cachedSecretKey: string | null | undefined;

export async function readTranslationApiKey(): Promise<string> {
  if (cachedSecretKey !== undefined) return cachedSecretKey ?? "";
  try {
    const raw = await fs.readFile(getSecretFilePath(), "utf8");
    const parsed = JSON.parse(raw) as { apiKey?: unknown };
    const key = typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "";
    cachedSecretKey = key || null;
    return key;
  } catch {
    cachedSecretKey = null;
    return "";
  }
}

export async function hasTranslationApiKey(): Promise<boolean> {
  return (await readTranslationApiKey()).length > 0;
}

export async function saveTranslationApiKey(apiKey: string): Promise<boolean> {
  const cleaned = apiKey.trim();
  const filePath = getSecretFilePath();
  if (!cleaned) {
    return clearTranslationApiKey();
  }
  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify({ apiKey: cleaned }), { mode: 0o600, encoding: "utf8" });
  await fs.rename(tmpPath, filePath);
  cachedSecretKey = cleaned;
  return true;
}

export async function clearTranslationApiKey(): Promise<boolean> {
  cachedSecretKey = null;
  try {
    await fs.unlink(getSecretFilePath());
  } catch {
    // Ignore missing file.
  }
  return false;
}

function normalizeOpenAiEndpoint(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const normalizedHost = parsed.hostname.replace(/\.+$/, "");
  if (
    !normalizedHost ||
    BLOCKED_TRANSLATION_HOST_RE.test(normalizedHost) ||
    BLOCKED_ANTIGRAVITY_HOST_RE.test(normalizedHost)
  ) {
    return null;
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  if (cleanPath.endsWith("/chat/completions")) {
    return `${parsed.origin}${cleanPath}`;
  }
  if (cleanPath.endsWith("/v1")) {
    return `${parsed.origin}${cleanPath}/chat/completions`;
  }
  return `${parsed.origin}${cleanPath || ""}/v1/chat/completions`;
}

interface TranslationResult {
  readonly ok: boolean;
  readonly translated: string;
  readonly sourceLang: string;
  readonly targetLang: string;
  readonly provider?: string;
  readonly truncated?: boolean;
  readonly error?: string;
}

const cache = new Map<string, TranslationResult>();
const inFlight = new Map<string, Promise<TranslationResult>>();
const activeControllers = new Set<AbortController>();
let stateGeneration = 0;
let myMemoryCooldownUntil = 0;

export function resetTranslatorState(): void {
  stateGeneration += 1;
  cache.clear();
  inFlight.clear();
  cachedSecretKey = undefined;
  myMemoryCooldownUntil = 0;
  for (const controller of activeControllers) {
    try {
      controller.abort();
    } catch {
      // Ignore abort errors on cleanup.
    }
  }
  activeControllers.clear();
}

function detectSourceLang(text: string): "ja" | "ko" | "zh-CN" | "en" {
  const kanaCount = (text.match(HIRAGANA_KATAKANA_RE) ?? []).length;
  const hangulCount = (text.match(HANGUL_RE) ?? []).length;
  const cjkCount = (text.match(CJK_CHAR_RE) ?? []).length;
  const latinCount = (text.match(LATIN_CHAR_RE) ?? []).length;

  const totalScript = kanaCount + hangulCount + cjkCount + latinCount;
  if (kanaCount > 0 && (kanaCount >= 2 || (totalScript > 0 && kanaCount / totalScript >= 0.05))) {
    return "ja";
  }
  if (
    hangulCount > 0 &&
    (hangulCount >= 2 || (totalScript > 0 && hangulCount / totalScript >= 0.15))
  ) {
    return "ko";
  }
  const totalCjkLatin = cjkCount + latinCount;
  if (totalCjkLatin > 0 && cjkCount / totalCjkLatin >= 0.25) {
    return "zh-CN";
  }
  return "en";
}

function detectTargetLang(text: string, requested: "auto" | "zh-CN" | "en"): {
  sourceLang: string;
  targetLang: "zh-CN" | "en";
} {
  const detected = detectSourceLang(text);
  if (requested === "zh-CN") {
    return { sourceLang: detected === "zh-CN" ? "en" : detected, targetLang: "zh-CN" };
  }
  if (requested === "en") {
    return { sourceLang: detected === "en" ? "zh-CN" : detected, targetLang: "en" };
  }
  if (detected === "zh-CN") {
    return { sourceLang: "zh-CN", targetLang: "en" };
  }
  return { sourceLang: detected, targetLang: "zh-CN" };
}

function classifyMyMemoryBanner(
  rawText: string,
  quotaFinished?: boolean,
): { isError: true; isQuota: boolean; message: string } | { isError: false } {
  const trimmed = rawText.replace(/\s+/g, " ").trim();
  if (quotaFinished === true || MYMEMORY_QUOTA_BANNER_RE.test(trimmed)) {
    return {
      isError: true,
      isQuota: true,
      message: "Translation quota limit reached. Please try again later.",
    };
  }
  if (MYMEMORY_ERROR_BANNER_RE.test(trimmed)) {
    return {
      isError: true,
      isQuota: false,
      message: trimmed.slice(0, 160),
    };
  }
  return { isError: false };
}

function setCached(key: string, value: TranslationResult): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

async function fetchJsonWithTimeout(
  url: string,
  init?: RequestInit,
  batchSignal?: AbortSignal,
): Promise<{ ok: true; data: unknown } | { ok: false; transient: boolean }> {
  if (batchSignal?.aborted) {
    return { ok: false, transient: false };
  }
  const startGen = stateGeneration;
  const controller = new AbortController();
  activeControllers.add(controller);
  let timedOut = false;
  const onBatchAbort = () => controller.abort();
  batchSignal?.addEventListener("abort", onBatchAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      return { ok: false, transient: res.status === 429 || res.status >= 500 };
    }
    return { ok: true, data: (await res.json()) as unknown };
  } catch {
    if (stateGeneration !== startGen || batchSignal?.aborted) {
      return { ok: false, transient: false };
    }
    return { ok: false, transient: timedOut || !controller.signal.aborted };
  } finally {
    clearTimeout(timer);
    batchSignal?.removeEventListener("abort", onBatchAbort);
    activeControllers.delete(controller);
  }
}

const HTML_ENTITY_MAP: Record<string, string> = {
  "&#39;": "'",
  "&#x27;": "'",
  "&apos;": "'",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&",
};

function decodeCommonHtmlEntities(text: string): string {
  return text.replace(
    /&(?:#39|#x27|apos|quot|lt|gt|amp);/gi,
    (entity) => HTML_ENTITY_MAP[entity.toLowerCase()] ?? entity,
  );
}

function normalizeTranslation(raw: string, targetLang: string): string {
  const decoded = decodeCommonHtmlEntities(raw);
  const lines = decoded.replace(/\r\n/g, "\n").split("\n");
  const cleaned = lines.map((line) => {
    if (targetLang === "zh-CN") {
      return line
        .replace(/[ \t]+/g, " ")
        .replace(/ ([，。、：；！？）])/g, "$1")
        .replace(/([（]) /g, "$1")
        .trimEnd();
    }
    return line.replace(/[ \t]+/g, " ").trimEnd();
  });
  return cleaned.join("\n").trim();
}

function splitTextByUtf8Bytes(text: string, maxBytes: number): string[] {
  const chunks: string[] = [];
  let buf = "";
  let bufBytes = 0;

  const pushPart = (part: string) => {
    const partBytes = Buffer.byteLength(part, "utf8");
    if (buf && bufBytes + 1 + partBytes > maxBytes) {
      chunks.push(buf);
      buf = part;
      bufBytes = partBytes;
    } else if (buf) {
      buf = `${buf}\n${part}`;
      bufBytes += 1 + partBytes;
    } else {
      buf = part;
      bufBytes = partBytes;
    }
  };

  for (const rawLine of text.split("\n")) {
    if (Buffer.byteLength(rawLine, "utf8") <= maxBytes) {
      pushPart(rawLine);
      continue;
    }
    // Split long line safely by Unicode code points without exceeding maxBytes
    let piece = "";
    let pieceBytes = 0;
    for (const ch of rawLine) {
      const chBytes = Buffer.byteLength(ch, "utf8");
      if (piece && pieceBytes + chBytes > maxBytes) {
        pushPart(piece);
        piece = ch;
        pieceBytes = chBytes;
      } else {
        piece += ch;
        pieceBytes += chBytes;
      }
    }
    if (piece) {
      pushPart(piece);
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

/**
 * Translates via the public MyMemory API (strictly avoiding unofficial Google internal endpoints
 * to comply with Antigravity account safety rules).
 */
async function translateViaMyMemory(
  text: string,
  sourceLang: string,
  targetLang: "zh-CN" | "en",
  externalSignal?: AbortSignal,
): Promise<{ ok: true; text: string; truncated: boolean } | { ok: false; error?: string }> {
  if (externalSignal?.aborted) {
    return { ok: false, error: "Translation cancelled." };
  }
  if (Date.now() < myMemoryCooldownUntil) {
    return { ok: false, error: "Translation service is temporarily rate-limited. Please retry shortly." };
  }
  // MyMemory expects concrete source language (not "auto")
  const sl = sourceLang === "auto" ? (targetLang === "zh-CN" ? "en" : "zh-CN") : sourceLang;
  if (sl.toLowerCase() === targetLang.toLowerCase()) {
    return { ok: false, error: "Source and target languages are identical." };
  }
  // MyMemory enforces a ~500 UTF-8 byte query limit per request.
  const allChunks = splitTextByUtf8Bytes(text, MYMEMORY_MAX_UTF8_BYTES);
  const truncated = allChunks.length > MYMEMORY_MAX_CHUNKS;
  const chunks = truncated ? allChunks.slice(0, MYMEMORY_MAX_CHUNKS) : allChunks;
  if (chunks.length === 0) return { ok: false };

  const out: string[] = new Array(chunks.length);
  const batchController = new AbortController();
  let nextIdx = 0;
  let failed = false;
  let failureError: string | undefined;

  const abortBatch = (reason?: string) => {
    failed = true;
    if (reason && !failureError) {
      failureError = reason;
    }
    if (!batchController.signal.aborted) {
      batchController.abort();
    }
  };
  const onExternalAbort = () => abortBatch("Translation cancelled.");
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const worker = async () => {
    while (!failed) {
      const idx = nextIdx;
      if (idx >= chunks.length) break;
      nextIdx += 1;

      const chunk = chunks[idx];
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${encodeURIComponent(`${sl}|${targetLang}`)}`;
      const fetched = await fetchJsonWithTimeout(url, undefined, batchController.signal);
      if (failed) return;
      if (!fetched.ok) {
        if (fetched.transient) myMemoryCooldownUntil = Date.now() + PROVIDER_COOLDOWN_MS;
        abortBatch();
        return;
      }
      const data = fetched.data as {
        responseStatus?: number | string;
        quotaFinished?: boolean;
        responseDetails?: string;
        responseData?: { translatedText?: string };
      } | null;
      const statusNum = Number(data?.responseStatus);
      const rawTranslated = data?.responseData?.translatedText;
      if (!data || statusNum !== 200 || typeof rawTranslated !== "string") {
        // Only trip global cooldown on rate-limit / server errors, not bad-input rejections.
        if (statusNum === 429 || statusNum >= 500 || data?.quotaFinished === true) {
          myMemoryCooldownUntil = Date.now() + PROVIDER_COOLDOWN_MS;
        }
        abortBatch(
          typeof data?.responseDetails === "string" && data.responseDetails.trim()
            ? data.responseDetails.trim().slice(0, 160)
            : undefined,
        );
        return;
      }
      // Guard against MyMemory HTTP 200 quota/warning text banners (never cache them!).
      const banner = classifyMyMemoryBanner(rawTranslated, data.quotaFinished);
      if (banner.isError) {
        if (banner.isQuota) {
          myMemoryCooldownUntil = Date.now() + PROVIDER_COOLDOWN_MS;
        }
        abortBatch(banner.message);
        return;
      }
      out[idx] = normalizeTranslation(rawTranslated, targetLang);
    }
  };

  const workers = Array.from(
    { length: Math.min(MYMEMORY_CONCURRENCY, chunks.length) },
    () => worker(),
  );
  try {
    await Promise.all(workers);
  } finally {
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }

  if (failed) return { ok: false, ...(failureError ? { error: failureError } : {}) };
  const joined = out.join("\n").trim();
  return joined ? { ok: true, text: joined, truncated } : { ok: false };
}

async function translateViaOpenAiCompatible(
  text: string,
  sourceLang: string,
  targetLang: "zh-CN" | "en",
  config: TranslationProviderConfig,
  options?: {
    readonly signal?: AbortSignal;
    readonly onDelta?: (partial: string) => void;
  },
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const endpointUrl = normalizeOpenAiEndpoint(config.endpoint ?? "");
  if (!endpointUrl) {
    return {
      ok: false,
      error: "Invalid or blocked OpenAI-compatible translation endpoint.",
    };
  }
  const model = (config.model ?? "").trim();
  if (!model) {
    return { ok: false, error: "Translation model name is required." };
  }
  const apiKey = await readTranslationApiKey();
  const controller = new AbortController();
  activeControllers.add(controller);
  const onExternalAbort = () => controller.abort();
  options?.signal?.addEventListener("abort", onExternalAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), OPENAI_STREAM_TIMEOUT_MS);

  const targetName = targetLang === "zh-CN" ? "Simplified Chinese" : "English";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const streamRequested = Boolean(options?.onDelta);
  try {
    const res = await fetch(endpointUrl, {
      method: "POST",
      headers,
      redirect: "error",
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: streamRequested,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: `You are a concise technical translator. Translate the user's text faithfully into ${targetName}. Keep code identifiers, file paths, and inline code intact. Output only the translated text with no extra commentary.`,
          },
          { role: "user", content: text },
        ],
      }),
    });

    if (!res.ok) {
      return { ok: false, error: `Translation endpoint returned HTTP ${res.status}.` };
    }

    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!streamRequested || !contentType.includes("text/event-stream") || !res.body) {
      const json = (await res.json()) as {
        choices?: Array<{
          message?: { content?: string; tool_calls?: unknown[] };
        }>;
      };
      const first = json?.choices?.[0]?.message;
      if (Array.isArray(first?.tool_calls) && first.tool_calls.length > 0) {
        return { ok: false, error: "Rejected unexpected tool call from translation endpoint." };
      }
      const content = typeof first?.content === "string" ? first.content.trim() : "";
      if (!content) return { ok: false, error: "Translation endpoint returned empty text." };
      return { ok: true, text: normalizeTranslation(content, targetLang) };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let accumulated = "";

    const processLine = (line: string): { rejected?: string; done?: boolean } => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return {};
      const payload = trimmed.slice(5).trim();
      if (!payload) return {};
      if (payload === "[DONE]") return { done: true };
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{
            delta?: { content?: string; tool_calls?: unknown[] };
          }>;
        };
        const delta = parsed.choices?.[0]?.delta;
        if (Array.isArray(delta?.tool_calls) && delta.tool_calls.length > 0) {
          return { rejected: "Rejected unexpected tool call from translation endpoint." };
        }
        if (typeof delta?.content === "string" && delta.content.length > 0) {
          accumulated += delta.content;
          options?.onDelta?.(accumulated);
        }
      } catch {
        // Ignore partial or non-JSON SSE heartbeats.
      }
      return {};
    };

    let streamDone = false;
    while (!streamDone) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIdx = buffer.indexOf("\n");
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        const check = processLine(line);
        if (check.rejected) {
          controller.abort();
          return { ok: false, error: check.rejected };
        }
        if (check.done) {
          streamDone = true;
          await reader.cancel().catch(() => undefined);
          break;
        }
        newlineIdx = buffer.indexOf("\n");
      }
    }
    if (!streamDone && buffer.trim()) {
      const check = processLine(buffer);
      if (check.rejected) return { ok: false, error: check.rejected };
    }

    const finalText = normalizeTranslation(accumulated, targetLang);
    return finalText
      ? { ok: true, text: finalText }
      : { ok: false, error: "Translation stream ended without text." };
  } catch (err) {
    if (options?.signal?.aborted) {
      return { ok: false, error: "Translation cancelled." };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "OpenAI-compatible translation request failed.",
    };
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener("abort", onExternalAbort);
    activeControllers.delete(controller);
  }
}

export async function translateSelectionText(
  input: {
    text: string;
    targetLang?: "auto" | "zh-CN" | "en";
  },
  config?: TranslationProviderConfig,
  options?: { readonly signal?: AbortSignal },
): Promise<TranslationResult> {
  const cleaned = input.text.replace(/\r\n/g, "\n").trim().slice(0, 2000);
  if (!cleaned) {
    return {
      ok: false,
      translated: "",
      sourceLang: "auto",
      targetLang: "zh-CN",
      error: "Empty text",
    };
  }

  const mode: TranslationMode = config?.mode ?? "mymemory";
  const { sourceLang, targetLang } = detectTargetLang(cleaned, input.targetLang ?? "auto");
  const providerSig =
    mode === "openai_compatible"
      ? `openai:${(config?.endpoint ?? "").trim()}:${(config?.model ?? "").trim()}`
      : "mymemory";
  const cacheKey = `${providerSig}|${sourceLang}:${targetLang}::${cleaned}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    cache.delete(cacheKey);
    cache.set(cacheKey, cached);
    return cached;
  }

  const existingFlight = inFlight.get(cacheKey);
  if (existingFlight) return await existingFlight;

  const gen = stateGeneration;
  const task = (async (): Promise<TranslationResult> => {
    if (mode === "openai_compatible") {
      const openAi = await translateViaOpenAiCompatible(cleaned, sourceLang, targetLang, config!);
      if (openAi.ok) {
        const res: TranslationResult = {
          ok: true,
          translated: openAi.text,
          sourceLang:
            sourceLang === "auto" ? (targetLang === "zh-CN" ? "en" : "zh-CN") : sourceLang,
          targetLang,
          provider: "openai-compatible",
        };
        if (gen === stateGeneration) setCached(cacheKey, res);
        return res;
      }
      return {
        ok: false,
        translated: "",
        sourceLang,
        targetLang,
        error: openAi.error,
      };
    }

    const myMem = await translateViaMyMemory(cleaned, sourceLang, targetLang, options?.signal);
    if (myMem.ok) {
      const res: TranslationResult = {
        ok: true,
        translated: myMem.text,
        sourceLang: sourceLang === "auto" ? (targetLang === "zh-CN" ? "en" : "zh-CN") : sourceLang,
        targetLang,
        provider: "mymemory",
        ...(myMem.truncated ? { truncated: true } : {}),
      };
      // Never cache truncated partial translations as complete results.
      if (gen === stateGeneration && !myMem.truncated) {
        setCached(cacheKey, res);
      }
      return res;
    }

    return {
      ok: false,
      translated: "",
      sourceLang,
      targetLang,
      error:
        myMem.error || "Translation service unavailable. Please check network and try again.",
    };
  })();

  inFlight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    if (inFlight.get(cacheKey) === task) {
      inFlight.delete(cacheKey);
    }
  }
}

export async function translateSelectionStream(
  input: {
    text: string;
    targetLang?: "auto" | "zh-CN" | "en";
  },
  config: TranslationProviderConfig,
  emit: (event: TranslationStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const cleaned = input.text.replace(/\r\n/g, "\n").trim().slice(0, 2000);
  if (!cleaned) {
    emit({
      kind: "done",
      ok: false,
      translated: "",
      sourceLang: "auto",
      targetLang: "zh-CN",
      error: "Empty text",
    });
    return;
  }

  const mode = config.mode;
  const { sourceLang, targetLang } = detectTargetLang(cleaned, input.targetLang ?? "auto");
  const normalizedSource =
    sourceLang === "auto" ? (targetLang === "zh-CN" ? "en" : "zh-CN") : sourceLang;
  const providerSig =
    mode === "openai_compatible"
      ? `openai:${(config.endpoint ?? "").trim()}:${(config.model ?? "").trim()}`
      : "mymemory";
  const cacheKey = `${providerSig}|${sourceLang}:${targetLang}::${cleaned}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    cache.delete(cacheKey);
    cache.set(cacheKey, cached);
    emit({ kind: "done", ...cached });
    return;
  }

  if (mode === "openai_compatible") {
    const gen = stateGeneration;
    let lastEmitAt = 0;
    const res = await translateViaOpenAiCompatible(cleaned, sourceLang, targetLang, config, {
      signal,
      onDelta(partial) {
        if (signal.aborted) return;
        const now = Date.now();
        // Throttle rapid token deltas lightly so UI updates smoothly without flooding IPC.
        if (lastEmitAt === 0 || now - lastEmitAt >= 48) {
          lastEmitAt = now;
          emit({
            kind: "delta",
            translated: partial,
            sourceLang: normalizedSource,
            targetLang,
            provider: "openai-compatible",
          });
        }
      },
    });
    if (signal.aborted) return;
    if (res.ok) {
      const doneRes: TranslationResult = {
        ok: true,
        translated: res.text,
        sourceLang: normalizedSource,
        targetLang,
        provider: "openai-compatible",
      };
      if (gen === stateGeneration) setCached(cacheKey, doneRes);
      emit({ kind: "done", ...doneRes });
    } else {
      emit({
        kind: "done",
        ok: false,
        translated: "",
        sourceLang: normalizedSource,
        targetLang,
        error: res.error,
      });
    }
    return;
  }

  const fallbackRes = await translateSelectionText(input, config, { signal });
  if (!signal.aborted) {
    emit({ kind: "done", ...fallbackRes });
  }
}
