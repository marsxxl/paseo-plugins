import type { PluginSvgIcon } from "@getpaseo/plugin/client";

const MAX_RING_CACHE_ENTRIES = 128;
const ringCache = new Map<string, PluginSvgIcon>();

function getCachedRing(key: string): PluginSvgIcon | undefined {
  const cached = ringCache.get(key);
  if (cached) {
    // Refresh recency for bounded LRU eviction.
    ringCache.delete(key);
    ringCache.set(key, cached);
  }
  return cached;
}

function setCachedRing(key: string, icon: PluginSvgIcon): PluginSvgIcon {
  if (ringCache.has(key)) {
    ringCache.delete(key);
  } else if (ringCache.size >= MAX_RING_CACHE_ENTRIES) {
    const oldest = ringCache.keys().next().value;
    if (oldest !== undefined) {
      ringCache.delete(oldest);
    }
  }
  ringCache.set(key, icon);
  return icon;
}

export function clearIconCache(): void {
  ringCache.clear();
}

/**
 * Crisp vector circular progress ring calibrated to match Paseo's native composer pills.
 */
export function makeProgressRingSvg(
  pct: number,
  strokeHex: string,
  trackOpacity = 0.22,
): PluginSvgIcon {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const key = `ring:${clamped}:${strokeHex}:${trackOpacity}`;
  const cached = getCachedRing(key);
  if (cached) return cached;

  const r = 8.5;
  const c = 2 * Math.PI * r;
  const dash = ((clamped / 100) * c).toFixed(2);
  const gap = c.toFixed(2);

  const icon: PluginSvgIcon = {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="${r}" stroke="currentColor" stroke-opacity="${trackOpacity}" stroke-width="2.5"/><circle cx="12" cy="12" r="${r}" stroke="${strokeHex}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${dash} ${gap}" transform="rotate(-90 12 12)"/></svg>`,
  };
  return setCachedRing(key, icon);
}

/**
 * Completed circular badge with centered crisp checkmark.
 */
export function makeCompletedRingSvg(strokeHex: string): PluginSvgIcon {
  const key = `done:${strokeHex}`;
  const cached = getCachedRing(key);
  if (cached) return cached;

  const icon: PluginSvgIcon = {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9.2" fill="${strokeHex}" fill-opacity="0.14" stroke="${strokeHex}" stroke-width="2"/><path d="M8.2 12.3l2.5 2.5 5.1-5.4" stroke="${strokeHex}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };
  return setCachedRing(key, icon);
}

/**
 * Failed circular badge with crisp exclamation mark.
 */
export function makeFailedRingSvg(strokeHex: string): PluginSvgIcon {
  const key = `fail:${strokeHex}`;
  const cached = getCachedRing(key);
  if (cached) return cached;

  const icon: PluginSvgIcon = {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9.2" fill="${strokeHex}" fill-opacity="0.14" stroke="${strokeHex}" stroke-width="2"/><path d="M12 7.8v5" stroke="${strokeHex}" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="16.2" r="1.2" fill="${strokeHex}"/></svg>`,
  };
  return setCachedRing(key, icon);
}

/**
 * Calm static circular clock badge for background-work waiting state (zero GPU animation).
 */
export function makeWaitingRingSvg(strokeHex: string): PluginSvgIcon {
  const key = `wait:${strokeHex}`;
  const cached = getCachedRing(key);
  if (cached) return cached;

  const icon: PluginSvgIcon = {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9.2" fill="${strokeHex}" fill-opacity="0.14" stroke="${strokeHex}" stroke-width="2"/><path d="M12 7.6v4.6l3.1 1.9" stroke="${strokeHex}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };
  return setCachedRing(key, icon);
}
