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
import type { ChromeRenderer, RenderHtmlResult } from "./server/chrome-renderer";

type CardTemplateModule = typeof import("./server/card-template");
type ChromeRendererModule = typeof import("./server/chrome-renderer");
type LocalExportModule = typeof import("./server/local-export");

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

  let cardTemplatePromise: Promise<CardTemplateModule> | null = null;
  let chromeRendererModPromise: Promise<ChromeRendererModule> | null = null;
  let localExportPromise: Promise<LocalExportModule> | null = null;
  let renderer: ChromeRenderer | null = null;
  let disposingRenderer: ChromeRenderer | null = null;
  let signalHandlersAttached = false;
  let exitHandlerAttached = false;
  let disposed = false;

  const pngCache = new PngLruCache();
  const inFlightRenders = new Map<string, Promise<RenderHtmlResult>>();

  const loadCardTemplate = (): Promise<CardTemplateModule> => {
    if (!cardTemplatePromise) {
      cardTemplatePromise = import("./server/card-template").catch((err) => {
        cardTemplatePromise = null;
        throw err;
      });
    }
    return cardTemplatePromise;
  };

  const loadChromeRendererMod = (): Promise<ChromeRendererModule> => {
    if (!chromeRendererModPromise) {
      chromeRendererModPromise = import("./server/chrome-renderer").catch((err) => {
        chromeRendererModPromise = null;
        throw err;
      });
    }
    return chromeRendererModPromise;
  };

  const loadLocalExport = (): Promise<LocalExportModule> => {
    if (!localExportPromise) {
      localExportPromise = import("./server/local-export").catch((err) => {
        localExportPromise = null;
        throw err;
      });
    }
    return localExportPromise;
  };

  const onProcessExit = () => {
    exitHandlerAttached = false;
    renderer?.disposeSync();
    disposingRenderer?.disposeSync();
  };
  const detachExitHandler = () => {
    if (exitHandlerAttached) {
      exitHandlerAttached = false;
      process.off("exit", onProcessExit);
    }
  };
  const handleTerminationSignal = (signal: NodeJS.Signals) => {
    process.off("SIGTERM", onSigterm);
    process.off("SIGINT", onSigint);
    signalHandlersAttached = false;
    // Keep `onProcessExit` attached until `renderer.dispose()` actually settles so early
    // process termination still triggers synchronous Chromium cleanup.
    void (renderer ? renderer.dispose() : Promise.resolve())
      .catch(() => undefined)
      .finally(() => {
        detachExitHandler();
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

  const getRenderer = async (): Promise<ChromeRenderer> => {
    if (renderer) return renderer;
    const mod = await loadChromeRendererMod();
    if (disposed) {
      throw new Error("Plugin disposed");
    }
    if (!renderer) {
      const instance = new mod.ChromeRenderer();
      instance.setOnIdleShutdown(() => {
        pngCache.clear();
      });
      renderer = instance;
      if (!signalHandlersAttached) {
        signalHandlersAttached = true;
        process.once("SIGTERM", onSigterm);
        process.once("SIGINT", onSigint);
      }
      if (!exitHandlerAttached) {
        exitHandlerAttached = true;
        process.once("exit", onProcessExit);
      }
    }
    return renderer;
  };

  async function renderPng(input: RenderShareImageInput): Promise<RenderHtmlResult> {
    const [, cardTemplate, activeRenderer] = await Promise.all([
      settingsReady,
      loadCardTemplate(),
      getRenderer(),
    ]);
    const dateLabel = input.showMetaFooter ? cardTemplate.formatDateLabel() : "";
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
      const { html, viewportWidth } = cardTemplate.buildShareCardHtml(input, dateLabel);
      const rendered = await activeRenderer.renderHtmlToPngWithMeta({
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

      if (!disposed) {
        pngCache.set(cacheKey, rendered);
      }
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
    if (disposed) {
      return { browserAvailable: false, browserName: null };
    }
    const [, mod] = await Promise.all([settingsReady, loadChromeRendererMod()]);
    if (disposed) {
      return { browserAvailable: false, browserName: null };
    }
    const browser = await mod.detectLocalBrowser(currentSettings.customChromePath).catch(() => null);
    if (browser && !disposed) {
      try {
        const activeRenderer = await getRenderer();
        if (!disposed) {
          activeRenderer.warmup(currentSettings.customChromePath);
        }
      } catch (err) {
        if (disposed) {
          return { browserAvailable: false, browserName: null };
        }
        throw err;
      }
    }
    if (disposed) {
      return { browserAvailable: false, browserName: null };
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
    const [rendered, localExport] = await Promise.all([renderPng(input), loadLocalExport()]);
    const clip = await localExport.copyPngToHostClipboard(rendered.bytes);
    return {
      ...clip,
      truncated: rendered.truncated,
      measuredHeight: rendered.measuredHeight,
      maxHeight: rendered.maxHeight,
    };
  });

  server.handle(saveImageLocalRpc, async (input) => {
    const { filename, ...renderInput } = input;
    const [rendered, localExport] = await Promise.all([renderPng(renderInput), loadLocalExport()]);
    const saved = await localExport.savePngToDownloads(rendered.bytes, filename ?? renderInput.title);
    return {
      ...saved,
      truncated: rendered.truncated,
      measuredHeight: rendered.measuredHeight,
      maxHeight: rendered.maxHeight,
    };
  });

  return async () => {
    disposed = true;
    if (signalHandlersAttached) {
      signalHandlersAttached = false;
      process.off("SIGTERM", onSigterm);
      process.off("SIGINT", onSigint);
    }
    unsubSettings();
    inFlightRenders.clear();
    pngCache.clear();
    try {
      if (renderer) {
        const activeRenderer = renderer;
        renderer = null;
        disposingRenderer = activeRenderer;
        activeRenderer.setOnIdleShutdown(undefined);
        await activeRenderer.dispose();
      }
    } finally {
      disposingRenderer = null;
      detachExitHandler();
    }
  };
}
