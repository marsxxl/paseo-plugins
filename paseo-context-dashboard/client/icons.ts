import type { PluginSvgIcon } from "@getpaseo/plugin/client";
import type { VialTone } from "./design.js";

/**
 * V3 Unified 1.7px Precision Instrument Icon Set (balanced 24x24 optical grid across all 4 composer pills).
 */
export const SPEED_ICON: PluginSvgIcon = {
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12h4l2.8-6.8 4.4 13.6 2.8-6.8h5"/></svg>`,
};

export const TOKEN_DB_ICON: PluginSvgIcon = {
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v6.2c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V5.5"/><path d="M4.5 11.7v6.2c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-6.2"/></svg>`,
};

const ringSvgCache = new Map<string, PluginSvgIcon>();
const miniVialSvgCache = new Map<string, PluginSvgIcon>();

export function clearIconSvgCaches(): void {
  ringSvgCache.clear();
  miniVialSvgCache.clear();
}

const MINI_VIAL_COLORS: Record<
  VialTone,
  { deep: string; shallow: string; meniscus: string; rim: string }
> = {
  low: { deep: "#0284C7", shallow: "#38BDF8", meniscus: "#BAE6FD", rim: "#38BDF8" },
  mid: { deep: "#2563EB", shallow: "#60A5FA", meniscus: "#BFDBFE", rim: "#60A5FA" },
  warn: { deep: "#D97706", shallow: "#FBBF24", meniscus: "#FEF3C7", rim: "#F59E0B" },
  crit: { deep: "#DC2626", shallow: "#F87171", meniscus: "#FECDD3", rim: "#F87171" },
  compacted: { deep: "#0E9F6E", shallow: "#34D399", meniscus: "#A7F3D0", rim: "#34D399" },
};

/**
 * Precision 2.1px circular gauge ring for Quota (5h/weekly remaining) and classic Context Window (% used).
 */
export function makeRingSvg(pct: number, strokeHex: string): PluginSvgIcon {
  const rounded = Math.max(0, Math.min(100, Math.round(pct)));
  const cacheKey = `${rounded}:${strokeHex}`;
  const cached = ringSvgCache.get(cacheKey);
  if (cached) return cached;

  const r = 8.4;
  const c = 2 * Math.PI * r;
  const dash = ((rounded / 100) * c).toFixed(2);
  const gap = c.toFixed(2);
  const icon: PluginSvgIcon = {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="${r}" stroke="currentColor" stroke-opacity="0.20" stroke-width="2.1"/><circle cx="12" cy="12" r="${r}" stroke="${strokeHex}" stroke-width="2.1" stroke-linecap="round" stroke-dasharray="${dash} ${gap}" transform="rotate(-90 12 12)"/></svg>`,
  };
  ringSvgCache.set(cacheKey, icon);
  return icon;
}

/**
 * Compute exact SVG path for liquid filling a vertical capsule from ySurface down to the bottom.
 * Inner capsule geometry: x in [7, 17] (cx=12, r=5), straight barrel y in [8, 16], bottom at y=21, top at y=3.
 */
function buildCapsuleFluidPath(ySurface: number): { path: string; halfW: number } {
  const cx = 12;
  const r = 5;
  const yTopCenter = 8;
  const yBotCenter = 16;
  const y = Math.max(3.4, Math.min(20.4, ySurface));

  if (y >= yBotCenter) {
    // Shallow pool inside the bottom semicircle (0–28%)
    const dy = y - yBotCenter;
    const hw = Math.sqrt(Math.max(0.36, r * r - dy * dy));
    const lx = (cx - hw).toFixed(2);
    const rx = (cx + hw).toFixed(2);
    const ys = y.toFixed(2);
    return {
      path: `M${lx},${ys} A${r},${r} 0 0,0 ${rx},${ys} Z`,
      halfW: hw,
    };
  }

  if (y >= yTopCenter) {
    // Middle cylindrical barrel (28–72%)
    const ys = y.toFixed(2);
    return {
      path: `M7,${ys} L7,${yBotCenter} A${r},${r} 0 0,0 17,${yBotCenter} L17,${ys} Z`,
      halfW: r,
    };
  }

  // Upper crown inside the top semicircle (72–100%)
  const dy = yTopCenter - y;
  const hw = Math.sqrt(Math.max(0.36, r * r - dy * dy));
  const lx = (cx - hw).toFixed(2);
  const rx = (cx + hw).toFixed(2);
  const ys = y.toFixed(2);
  return {
    path: `M${lx},${ys} A${r},${r} 0 0,0 7,${yTopCenter} L7,${yBotCenter} A${r},${r} 0 0,0 17,${yBotCenter} L17,${yTopCenter} A${r},${r} 0 0,0 ${rx},${ys} Z`,
    halfW: hw,
  };
}

/**
 * V3 Zero-<defs> Pure-Geometry Miniature Optical Vial (24x24 square viewBox):
 * Uses ZERO <defs>, ZERO <linearGradient>, and ZERO <clipPath> url(#id) references so Chromium's
 * hidden-DOM duplicate-ID bug can NEVER make the liquid disappear when multiple pills coexist.
 * Crisp two-tone optical fluid (deep base + luminous upper shallow band + bright meniscus) pops at 16px!
 */
export function makeMiniVialSvg(pct: number, tone: VialTone): PluginSvgIcon {
  const rounded = Math.max(0, Math.min(100, Math.round(pct)));
  const cacheKey = `${rounded}:${tone}`;
  const cached = miniVialSvgCache.get(cacheKey);
  if (cached) return cached;

  const c = MINI_VIAL_COLORS[tone];
  const innerTop = 3;
  const innerH = 18;
  // Minimum 3.8-unit visible floor so 1–12% still shows a vivid saturated liquid pool at 16px in dark & light themes
  const fillH = rounded <= 0 ? 0 : Math.max(3.8, (rounded / 100) * innerH);
  const yTop = innerTop + innerH - fillH;

  let liquidMarkup = "";
  if (fillH > 0) {
    const outerFluid = buildCapsuleFluidPath(yTop);
    // Lower deeper band starts ~38% below surface for crisp 2-step optical depth without <defs>
    const lowerY = Math.min(20.1, yTop + Math.max(1.8, fillH * 0.38));
    const lowerFluid = fillH >= 3.6 ? buildCapsuleFluidPath(lowerY) : null;
    const menRx = Math.max(1.2, outerFluid.halfW * 0.84).toFixed(2);
    const menY = (yTop + 0.4).toFixed(2);

    liquidMarkup = [
      // Luminous shallow-water upper fill
      `<path d="${outerFluid.path}" fill="${c.shallow}"/>`,
      // Vivid deep optical lower body
      lowerFluid
        ? `<path d="${lowerFluid.path}" fill="${c.deep}"/>`
        : `<path d="${outerFluid.path}" fill="${c.deep}"/>`,
      // Delicate thin meniscus gleam (never masks low-level color into white)
      fillH >= 4.4
        ? `<ellipse cx="12" cy="${menY}" rx="${menRx}" ry="0.72" fill="${c.meniscus}" fill-opacity="0.78"/>`
        : "",
    ].join("");
  }

  const isNeutralRim = tone === "low" || tone === "mid";
  const rimOpacity = isNeutralRim ? "0.68" : tone === "crit" ? "0.92" : "0.86";
  const rimStroke = isNeutralRim ? `stroke="currentColor"` : `stroke="${c.rim}"`;

  const icon: PluginSvgIcon = {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><rect x="5.8" y="1.8" width="12.4" height="20.4" rx="6.2" fill="currentColor" fill-opacity="0.18"/>${liquidMarkup}<rect x="5.8" y="1.8" width="12.4" height="20.4" rx="6.2" ${rimStroke} stroke-opacity="${rimOpacity}" stroke-width="1.6"/><line x1="8.4" y1="5.0" x2="8.4" y2="18.0" stroke="#FFFFFF" stroke-opacity="0.52" stroke-width="1.15" stroke-linecap="round"/></svg>`,
  };
  miniVialSvgCache.set(cacheKey, icon);
  return icon;
}
