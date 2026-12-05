import { createHash } from "node:crypto";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  copyImageLocalRpc,
  DEFAULT_SHARE_IMAGE_SETTINGS,
  renderShareImageRpc,
  saveImageLocalRpc,
  shareImageSettings,
  warmupBrowserRpc,
  type RenderShareImageInput,
  type ShareImageSettingsValues,
} from "./shared/contracts";
import { buildShareCardHtml, formatDateLabel } from "./server/card-template";
import {
  ChromeRenderer,
  detectLocalBrowser,
  type RenderHtmlResult,
} from "./server/chrome-renderer";
import { copyPngToHostClipboard, savePngToDownloads } from "./server/local-export";

const MAX_CACHE_ENTRIES = 24;
const MAX_CACHE_BYTES = 20 * 1024 * 1024;

class PngLruCache {
  private readonly map = new Map<string, RenderHtmlResult>();
  private totalBytes = 0;

  get(key: string): RenderHtmlResult | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    this.map.delete(key);
    this.map.set(key, hit);
    return hit;
  }

  set(key: string, entry: RenderHtmlResult): void {
    const existing = this.map.get(key);
    if (existing) {
      this.totalBytes -= existing.bytes.byteLength;
      this.map.delete(key);
    }
    if (entry.bytes.byteLength > MAX_CACHE_BYTES / 2) return;
    this.map.set(key, entry);
    this.totalBytes += entry.bytes.byteLength;

    while (this.map.size > MAX_CACHE_ENTRIES || this.totalBytes > MAX_CACHE_BYTES) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestVal = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldestVal) this.totalBytes -= oldestVal.bytes.byteLength;
    }
  }

  clear(): void {
    this.map.clear();
    this.totalBytes = 0;
  }
}

function makeRenderCacheKey(input: RenderShareImageInput, dateLabel: string): string {
  const hash = createHash("sha1");
  hash.update(
    JSON.stringify({
      title: input.title,
      provider: input.provider ?? "",
      model: input.model ?? "",
      messages: input.messages,
      mode: input.mode,
      theme: input.theme,
      background: input.background,
      padding: input.padding,
      width: input.width,
      scale: input.scale,
      maskPaths: input.maskPaths,
      showMetaFooter: input.showMetaFooter,
      dateLabel: input.showMetaFooter ? dateLabel : "",
    }),
  );
  return hash.digest("hex");
}

export default function contribute(server: PluginServerContext) {
  const settingsHandle = server.registerSettings(shareImageSettings);
  let currentSettings: ShareImageSettingsValues = DEFAULT_SHARE_IMAGE_SETTINGS;
  let hasSubscribedUpdate = false;

  const unsubSettings = settingsHandle.subscribe((state) => {
    if (state.status === "ready") {
      hasSubscribedUpdate = true;
      currentSettings = state.values;
    }
  });

  const settingsReady: Promise<void> = settingsHandle
    .read()
    .then((state) => {
      if (!hasSubscribedUpdate && state.status === "ready") {
        currentSettings = state.values;
      }
    })
    .catch(() => undefined);

  const renderer = new ChromeRenderer();
  const pngCache = new PngLruCache();
  const inFlightRenders = new Map<string, Promise<RenderHtmlResult>>();

  const onProcessExit = () => {
    renderer.disposeSync();
  };
  const handleTerminationSignal = (signal: NodeJS.Signals) => {
    process.off("SIGTERM", onSigterm);
    process.off("SIGINT", onSigint);
    void renderer
      .dispose()
      .catch(() => undefined)
      .finally(() => {
        if (process.listenerCount(signal) === 0) {
          try {
            process.kill(process.pid, signal);
          } catch {
            // ignore
          }
        }
      });
  };
  const onSigterm = () => handleTerminationSignal("SIGTERM");
  const onSigint = () => handleTerminationSignal("SIGINT");

  process.once("SIGTERM", onSigterm);
  process.once("SIGINT", onSigint);
  process.once("exit", onProcessExit);

  async function renderPng(input: RenderShareImageInput): Promise<RenderHtmlResult> {
    await settingsReady;
    const dateLabel = input.showMetaFooter ? formatDateLabel() : "";
    const cacheKey = makeRenderCacheKey(input, dateLabel);
    const cached = pngCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const inFlight = inFlightRenders.get(cacheKey);
    if (inFlight) {
      return await inFlight;
    }

    const renderPromise = (async () => {
      const t0 = Date.now();
      const { html, viewportWidth } = buildShareCardHtml(input, dateLabel);
      const rendered = await renderer.renderHtmlToPngWithMeta({
        html,
        viewportWidth,
        scale: input.scale,
        transparentBackground: input.background === "none",
        optimizeForSpeed: true,
        customChromePath: currentSettings.customChromePath,
      });
      console.log(
        `[share-image] export ${rendered.effectiveScale}x (${rendered.bytes.byteLength}B${rendered.truncated ? `, truncated ${rendered.measuredHeight}px>${rendered.maxHeight}px` : ""}) in ${Date.now() - t0}ms`,
      );

      pngCache.set(cacheKey, rendered);
      return rendered;
    })();

    inFlightRenders.set(cacheKey, renderPromise);
    try {
      return await renderPromise;
    } finally {
      if (inFlightRenders.get(cacheKey) === renderPromise) {
        inFlightRenders.delete(cacheKey);
      }
    }
  }

  // Available on demand; not invoked automatically on modal open to avoid spawning idle Chrome
  server.handle(warmupBrowserRpc, async () => {
    await settingsReady;
    const browser = await detectLocalBrowser(currentSettings.customChromePath).catch(() => null);
    if (browser) {
      renderer.warmup(currentSettings.customChromePath);
    }
    return {
      browserAvailable: browser !== null,
      browserName: browser?.name ?? null,
    };
  });

  server.handle(renderShareImageRpc, async (input) => {
    const rendered = await renderPng(input);
    return rendered.bytes;
  });

  server.handle(copyImageLocalRpc, async (input) => {
    const rendered = await renderPng(input);
    const clip = await copyPngToHostClipboard(rendered.bytes);
    return {
      ...clip,
      truncated: rendered.truncated,
      measuredHeight: rendered.measuredHeight,
      maxHeight: rendered.maxHeight,
    };
  });

  server.handle(saveImageLocalRpc, async (input) => {
    const { filename, ...renderInput } = input;
    const rendered = await renderPng(renderInput);
    const saved = await savePngToDownloads(rendered.bytes, filename ?? renderInput.title);
    return {
      ...saved,
      truncated: rendered.truncated,
      measuredHeight: rendered.measuredHeight,
      maxHeight: rendered.maxHeight,
    };
  });

  renderer.setOnIdleShutdown(() => {
    pngCache.clear();
  });

  return async () => {
    renderer.setOnIdleShutdown(undefined);
    process.off("SIGTERM", onSigterm);
    process.off("SIGINT", onSigint);
    process.off("exit", onProcessExit);
    unsubSettings();
    inFlightRenders.clear();
    pngCache.clear();
    await renderer.dispose();
  };
}
