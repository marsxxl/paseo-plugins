const CJK_CHAR_RE = /[\u4e00-\u9fff]/g;
const LATIN_CHAR_RE = /[A-Za-z]/g;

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

function detectTargetLang(text: string, requested: "auto" | "zh-CN" | "en"): {
  sourceLang: string;
  targetLang: "zh-CN" | "en";
} {
  if (requested === "zh-CN") return { sourceLang: "auto", targetLang: "zh-CN" };
  if (requested === "en") return { sourceLang: "auto", targetLang: "en" };

  const cjkCount = (text.match(CJK_CHAR_RE) ?? []).length;
  const latinCount = (text.match(LATIN_CHAR_RE) ?? []).length;
  const totalLetters = cjkCount + latinCount;
  if (totalLetters > 0 && cjkCount / totalLetters >= 0.25) {
    return { sourceLang: "zh-CN", targetLang: "en" };
  }
  return { sourceLang: "auto", targetLang: "zh-CN" };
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

function normalizeTranslation(raw: string, targetLang: string): string {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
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
): Promise<{ ok: true; text: string } | { ok: false }> {
  if (Date.now() < myMemoryCooldownUntil) return { ok: false };
  // MyMemory expects concrete source language (not "auto")
  const sl = sourceLang === "auto" ? (targetLang === "zh-CN" ? "en" : "zh-CN") : sourceLang;
  // MyMemory enforces a ~500 UTF-8 byte query limit per request.
  const chunks = splitTextByUtf8Bytes(text, MYMEMORY_MAX_UTF8_BYTES).slice(0, MYMEMORY_MAX_CHUNKS);
  if (chunks.length === 0) return { ok: false };

  const out: string[] = new Array(chunks.length);
  const batchController = new AbortController();
  let nextIdx = 0;
  let failed = false;

  const abortBatch = () => {
    failed = true;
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
        responseData?: { translatedText?: string };
      } | null;
      const statusNum = Number(data?.responseStatus);
      if (!data || statusNum !== 200 || typeof data.responseData?.translatedText !== "string") {
        // Only trip global cooldown on rate-limit / server errors, not bad-input rejections.
        if (statusNum === 429 || statusNum >= 500) {
          myMemoryCooldownUntil = Date.now() + PROVIDER_COOLDOWN_MS;
        }
        abortBatch();
        return;
      }
      out[idx] = normalizeTranslation(data.responseData.translatedText, targetLang);
    }
  };

  const workers = Array.from(
    { length: Math.min(MYMEMORY_CONCURRENCY, chunks.length) },
    () => worker(),
  );
  await Promise.all(workers);

  if (failed) return { ok: false };
  const joined = out.join("\n").trim();
  return joined ? { ok: true, text: joined } : { ok: false };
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
  const cacheKey = `${targetLang}::${cleaned}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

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
      };
      if (gen === stateGeneration) {
        setCached(cacheKey, res);
      }
      return res;
    }

    return {
      ok: false,
      translated: "",
      sourceLang,
      targetLang,
      error: "Translation service unavailable. Please check network and try again.",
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
