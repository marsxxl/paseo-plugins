import type { PluginSvgIcon } from "@getpaseo/plugin/client";
import type { TrackedProvider } from "../shared/contracts.js";
import type { VialTone } from "./design.js";

/**
 * V5 Zero-<defs> Geometric Vendor Vector Paths (Plan A: crisp at 12px–24px, immune to Chromium duplicate-ID SVG bugs).
 */
const VENDOR_VECTOR_PATHS: Record<TrackedProvider, string> = {
  claude:
    "M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z",
  antigravity:
    "M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z",
  codex:
    "M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z",
};

const vendorSvgCache = new Map<string, PluginSvgIcon>();

export function makeVendorSvg(provider: TrackedProvider, fillColor: string): PluginSvgIcon {
  const key = `${provider}:${fillColor}`;
  const cached = vendorSvgCache.get(key);
  if (cached) return cached;
  const icon: PluginSvgIcon = {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path fill="${fillColor}" fill-rule="evenodd" d="${VENDOR_VECTOR_PATHS[provider]}"/></svg>`,
  };
  vendorSvgCache.set(key, icon);
  return icon;
}

export const VENDOR_MONO_SVGS: Record<TrackedProvider, PluginSvgIcon> = {
  antigravity: makeVendorSvg("antigravity", "#18181B"),
  claude: makeVendorSvg("claude", "#18181B"),
  codex: makeVendorSvg("codex", "#18181B"),
};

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
  vendorSvgCache.clear();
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
