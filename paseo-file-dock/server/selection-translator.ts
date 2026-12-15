const HIRAGANA_KATAKANA_RE = /[\u3040-\u309f\u30a0-\u30ff\uff66-\uff9f]/g;
const HANGUL_RE = /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/g;
const CJK_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/g;
const LATIN_CHAR_RE = /[A-Za-z]/g;
const MYMEMORY_QUOTA_BANNER_RE = /^MYMEMORY WARNING\s*:/i;
const MYMEMORY_ERROR_BANNER_RE =
  /^(?:PLEASE SELECT TWO DISTINCT LANGUAGES|QUERY LENGTH LIMIT EXCEEDED|INVALID LANGUAGE PAIR|NO QUERY SPECIFIED|.+ IS AN INVALID (?:SOURCE|TARGET) LANGUAGE)/i;

const MAX_CACHE_ENTRIES = 300;
const FETCH_TIMEOUT_MS = 6000;
const PROVIDER_COOLDOWN_MS = 60_000;
const MYMEMORY_MAX_UTF8_BYTES = 450;
const MYMEMORY_MAX_CHUNKS = 16;
const MYMEMORY_CONCURRENCY = 3;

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
): Promise<{ ok: true; text: string; truncated: boolean } | { ok: false; error?: string }> {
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
  await Promise.all(workers);

  if (failed) return { ok: false, ...(failureError ? { error: failureError } : {}) };
  const joined = out.join("\n").trim();
  return joined ? { ok: true, text: joined, truncated } : { ok: false };
}

export async function translateSelectionText(input: {
  text: string;
  targetLang?: "auto" | "zh-CN" | "en";
}): Promise<TranslationResult> {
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

  const { sourceLang, targetLang } = detectTargetLang(cleaned, input.targetLang ?? "auto");
  const cacheKey = `${sourceLang}:${targetLang}::${cleaned}`;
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
    const myMem = await translateViaMyMemory(cleaned, sourceLang, targetLang);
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
