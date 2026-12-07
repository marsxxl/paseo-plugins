import { settingsRpc } from "@getpaseo/plugin";
import type {
  PluginButtonRegistration,
  PluginClientContext,
  PluginSubscriptionHandle,
  PluginSvgIcon,
} from "@getpaseo/plugin/client";
import type { ContextTrendPoint, SessionTelemetry } from "../shared/contracts.js";
import {
  isAntigravityProvider,
  syncAgentSnapshotRpc,
  watchAgentTelemetrySub,
} from "../shared/contracts.js";
import {
  DashboardSettingsSchema,
  type ContextIconStyle,
  type DashboardSettings,
} from "../shared/settings.js";
import { createContextPopover } from "./context-popover.js";
import { isRecentlyCompacted, resolveVialTone, type VialTone } from "./design.js";
import { formatCompactTokens, formatPct, formatSpeed } from "./format.js";
import { getStrings } from "./i18n.js";
import { makeMiniVialSvg, makeRingSvg, SPEED_ICON, TOKEN_DB_ICON } from "./icons.js";
import { createQuotaPopover } from "./quota-popover.js";
import { createSpeedPopover, type GlobalDashboardOpener } from "./speed-popover.js";
import { createTokenPopover } from "./token-popover.js";
import { createUnifiedPopover } from "./unified-popover.js";
import {
  buildClientAgentSnapshotPayload,
  clearAgentTelemetry,
  getInitialDashboardPrefs,
  notifyPreferenceChanges,
  publishAgentTelemetry,
  setAgentControllerWatched,
  subscribeAnyAgentTelemetry,
  subscribePreferenceChanges,
  type RawClientAgentSnapshot,
} from "./use-telemetry.js";
import {
  type CachedPillSummary,
  readCachedPillSummaries,
  writeCachedDashboardPrefs,
  writeCachedPillSummaries,
} from "./web.js";

interface AppliedPillState {
  speedLabel: string;
  speedVisible: boolean;
  tokenLabel: string;
  tokenVisible: boolean;
  tokenIcon: PluginSvgIcon;
  tokenTitle: string;
  quotaLabel: string;
  quotaVisible: boolean;
  quotaIcon: PluginSvgIcon;
  ctxLabel: string;
  ctxVisible: boolean;
  ctxIcon: PluginSvgIcon;
  ctxTitle: string;
  unifiedLabel: string;
  unifiedVisible: boolean;
  unifiedIcon: PluginSvgIcon;
  unifiedTitle: string;
}

interface AgentPillBundle {
  agentId: string;
  safeAgentId: string;
  workspaceId: string;
  provider: string;
  status: string;
  lastActivityMs: number;
  rawSnapshot: Record<string, unknown> | null;
  rawSnapshotSig: string | null;
  speedReg: PluginButtonRegistration | null;
  tokenReg: PluginButtonRegistration | null;
  quotaReg: PluginButtonRegistration | null;
  contextReg: PluginButtonRegistration | null;
  unifiedReg: PluginButtonRegistration | null;
  sub: PluginSubscriptionHandle | null;
  latest: SessionTelemetry | null;
  cachedSummary: CachedPillSummary | null;
  applied: AppliedPillState;
}

export function formatTokenPillLabel(data: SessionTelemetry | null, prefs: DashboardSettings): string {
  if (!data || (data.tokens.totalTokens === 0 && data.dataSource === "empty")) {
    return "--";
  }
  const totalStr = formatCompactTokens(data.tokens.totalTokens);
  const hitStr = data.tokens.cacheHitRatePct !== null ? formatPct(data.tokens.cacheHitRatePct) : null;
  if (prefs.cacheDisplayMode === "total_only") return totalStr;
  if (prefs.cacheDisplayMode === "hit_only") return hitStr ?? totalStr;
  return hitStr ? `${totalStr} · ${hitStr}` : totalStr;
}

export function formatQuotaPillLabel(data: SessionTelemetry | null, prefs: DashboardSettings): string {
  const q = data?.quota;
  if (!q?.available) return "--";
  const parts: string[] = [];
  if (q.fiveHourRemainingPct !== null) {
    parts.push(`5h ${Math.round(q.fiveHourRemainingPct)}%`);
  }
  if (q.weeklyRemainingPct !== null) {
    const wkLabel = prefs.language === "en" ? "wk" : "周";
    parts.push(`${wkLabel} ${Math.round(q.weeklyRemainingPct)}%`);
  }
  return parts.length > 0 ? parts.join(" · ") : "--";
}

function formatUnifiedPillLabel(data: SessionTelemetry | null): string {
  if (!data) return "--";
  const parts: string[] = [`${Math.round(data.context.usedPct)}%`];
  if (data.tokens.totalTokens > 0) {
    parts.push(formatCompactTokens(data.tokens.totalTokens));
  }
  if (
    !isAntigravityProvider(data.provider) &&
    data.quota.available &&
    data.quota.fiveHourRemainingPct !== null
  ) {
    parts.push(`5h ${Math.round(data.quota.fiveHourRemainingPct)}%`);
  }
  const speedVal = data.speed.liveTokPerSec ?? data.speed.lastTurnTokPerSec ?? data.speed.avgTokPerSec;
  if (speedVal !== null) {
    parts.push(`${Math.round(speedVal)}/s`);
  }
  return parts.join(" · ");
}

function ringColorForTone(tone: VialTone): string {
  if (tone === "crit") return "#DC2626";
  if (tone === "warn") return "#D97706";
  if (tone === "compacted") return "#0E9F6E";
  if (tone === "mid") return "#2563EB";
  return "#0EA5E9";
}

export function makeContextIcon(
  usedPct: number,
  trend: readonly ContextTrendPoint[],
  iconStyle: ContextIconStyle,
): PluginSvgIcon {
  const recentlyCompacted = isRecentlyCompacted(trend, usedPct);
  const tone = resolveVialTone(usedPct, recentlyCompacted);
  if (iconStyle === "ring") {
    return makeRingSvg(usedPct, ringColorForTone(tone));
  }
  return makeMiniVialSvg(usedPct, tone);
}

export function ringColorForRemainingPct(remPct: number | null): string {
  if (remPct === null) return "#6B7280";
  if (remPct <= 15) return "#DC2626";
  if (remPct <= 30) return "#D97706";
  return "#2563EB";
}

/**
 * Paseo plugin button IDs must match lowercase kebab-case (`/^[a-z0-9]+(?:-[a-z0-9]+)*$/`).
 * Workspace IDs (`wks_...`) contain underscores that throw `Invalid plugin button id` if left raw.
 */
function sanitizeButtonIdPart(raw: string): string {
  const lower = raw.toLowerCase();
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lower)) {
    return lower;
  }
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = lower.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "id";
  return `${slug}-${(hash >>> 0).toString(36)}`;
}

function formatTokenSummaryLabel(
  totalTokens: number,
  cacheHitRatePct: number | null,
  prefs: DashboardSettings,
): string {
  if (totalTokens <= 0) return "--";
  const totalStr = formatCompactTokens(totalTokens);
  const hitStr = cacheHitRatePct !== null ? formatPct(cacheHitRatePct) : null;
  if (prefs.cacheDisplayMode === "total_only") return totalStr;
  if (prefs.cacheDisplayMode === "hit_only") return hitStr ?? totalStr;
  return hitStr ? `${totalStr} · ${hitStr}` : totalStr;
}

function formatQuotaSummaryLabel(
  quotaAvailable: boolean,
  fiveHourRemainingPct: number | null,
  weeklyRemainingPct: number | null,
  prefs: DashboardSettings,
): string {
  if (!quotaAvailable) return "--";
  const parts: string[] = [];
  if (fiveHourRemainingPct !== null) {
    parts.push(`5h ${Math.round(fiveHourRemainingPct)}%`);
  }
  if (weeklyRemainingPct !== null) {
    const wkLabel = prefs.language === "en" ? "wk" : "周";
    parts.push(`${wkLabel} ${Math.round(weeklyRemainingPct)}%`);
  }
  return parts.length > 0 ? parts.join(" · ") : "--";
}

function formatUnifiedSummaryLabel(summary: CachedPillSummary): string {
  const parts: string[] = [`${Math.round(summary.ctxUsedPct)}%`];
  if (summary.totalTokens > 0) {
    parts.push(formatCompactTokens(summary.totalTokens));
  }
  if (summary.quotaAvailable && summary.quotaFiveRem !== null) {
    parts.push(`5h ${Math.round(summary.quotaFiveRem)}%`);
  }
  if (summary.speedVal !== null) {
    parts.push(`${Math.round(summary.speedVal)}/s`);
  }
  return parts.join(" · ");
}

function makeContextIconFromFlag(
  usedPct: number,
  recentlyCompacted: boolean,
  iconStyle: ContextIconStyle,
): PluginSvgIcon {
  const tone = resolveVialTone(usedPct, recentlyCompacted);
  if (iconStyle === "ring") {
    return makeRingSvg(usedPct, ringColorForTone(tone));
  }
  return makeMiniVialSvg(usedPct, tone);
}

function buildSummaryFromTelemetry(data: SessionTelemetry): CachedPillSummary | null {
  if (data.dataSource === "empty" && data.tokens.totalTokens === 0 && data.context.usedTokens === 0) {
    return null;
  }
  const speedVal = data.speed.liveTokPerSec ?? data.speed.lastTurnTokPerSec ?? data.speed.avgTokPerSec;
  const allowQuota = !isAntigravityProvider(data.provider) && Boolean(data.quota.available);
  return {
    speedVal: typeof speedVal === "number" && Number.isFinite(speedVal) ? speedVal : null,
    speedEstimated: Boolean(data.speed.estimated),
    totalTokens: data.tokens.totalTokens,
    cacheHitRatePct: data.tokens.cacheHitRatePct,
    ctxUsedPct: data.context.usedPct,
    ctxCompacted: isRecentlyCompacted(data.context.trend, data.context.usedPct),
    quotaAvailable: allowQuota,
    quotaFiveRem: allowQuota ? data.quota.fiveHourRemainingPct : null,
    quotaWeekRem: allowQuota ? data.quota.weeklyRemainingPct : null,
    savedAtMs: Date.now(),
  };
}

function buildFallbackSummaryFromLastUsage(
  lastUsage: Record<string, unknown> | null | undefined,
): CachedPillSummary | null {
  if (!lastUsage || typeof lastUsage !== "object") return null;
  const inTok = typeof lastUsage.inputTokens === "number" && Number.isFinite(lastUsage.inputTokens) ? lastUsage.inputTokens : 0;
  const cachedTok =
    typeof lastUsage.cachedInputTokens === "number" && Number.isFinite(lastUsage.cachedInputTokens)
      ? lastUsage.cachedInputTokens
      : 0;
  const outTok = typeof lastUsage.outputTokens === "number" && Number.isFinite(lastUsage.outputTokens) ? lastUsage.outputTokens : 0;
  const usedRaw =
    typeof lastUsage.contextWindowUsedTokens === "number" && Number.isFinite(lastUsage.contextWindowUsedTokens)
      ? lastUsage.contextWindowUsedTokens
      : inTok > 0
        ? inTok + outTok
        : 0;
  const maxRaw =
    typeof lastUsage.contextWindowMaxTokens === "number" && Number.isFinite(lastUsage.contextWindowMaxTokens)
      ? lastUsage.contextWindowMaxTokens
      : 0;
  const uncachedIn = Math.max(0, inTok - cachedTok);
  const totalTokens = cachedTok + uncachedIn + outTok;
  if (totalTokens <= 0 && usedRaw <= 0) return null;
  const ctxUsedPct = maxRaw > 0 ? Math.min(100, Math.round((usedRaw / maxRaw) * 1000) / 10) : 0;
  const cacheDenom = cachedTok + uncachedIn;
  const cacheHitRatePct =
    cacheDenom > 0 && cachedTok > 0 ? Math.round((cachedTok / cacheDenom) * 1000) / 10 : null;
  return {
    speedVal: null,
    speedEstimated: false,
    totalTokens,
    cacheHitRatePct,
    ctxUsedPct,
    ctxCompacted: false,
    quotaAvailable: false,
    quotaFiveRem: null,
    quotaWeekRem: null,
    savedAtMs: Date.now(),
  };
}

export function startPillController(
  client: PluginClientContext,
  openGlobalDashboard: GlobalDashboardOpener,
  openSettings: () => void,
): () => void {
  let disposed = false;
  let currentPrefs: DashboardSettings = getInitialDashboardPrefs();
  const cachedPillSummaries = readCachedPillSummaries();
  const MAX_CACHED_SUMMARIES = 60;
  let pillCacheTimer: ReturnType<typeof setTimeout> | null = null;
  let pillCacheDirty = false;
  const flushPillSummaryCache = () => {
    if (!pillCacheDirty) return;
    pillCacheDirty = false;
    writeCachedPillSummaries(cachedPillSummaries);
  };
  const schedulePillSummaryCacheFlush = () => {
    if (disposed) return;
    pillCacheDirty = true;
    if (pillCacheTimer !== null) return;
    pillCacheTimer = setTimeout(() => {
      pillCacheTimer = null;
      flushPillSummaryCache();
    }, 800);
  };
  const rememberPillSummary = (agentId: string, data: SessionTelemetry) => {
    const summary = buildSummaryFromTelemetry(data);
    if (!summary) return;
    const bundle = bundles.get(agentId);
    if (bundle) bundle.cachedSummary = summary;
    const prev = cachedPillSummaries.get(agentId);
    if (
      prev &&
      prev.speedVal === summary.speedVal &&
      prev.speedEstimated === summary.speedEstimated &&
      prev.totalTokens === summary.totalTokens &&
      prev.cacheHitRatePct === summary.cacheHitRatePct &&
      prev.ctxUsedPct === summary.ctxUsedPct &&
      prev.ctxCompacted === summary.ctxCompacted &&
      prev.quotaAvailable === summary.quotaAvailable &&
      prev.quotaFiveRem === summary.quotaFiveRem &&
      prev.quotaWeekRem === summary.quotaWeekRem
    ) {
      return;
    }
    if (cachedPillSummaries.has(agentId)) {
      cachedPillSummaries.delete(agentId);
    }
    while (cachedPillSummaries.size >= MAX_CACHED_SUMMARIES) {
      let oldestKey: string | undefined;
      let oldestSavedAt = Number.POSITIVE_INFINITY;
      for (const [key, entry] of cachedPillSummaries.entries()) {
        if (entry.savedAtMs < oldestSavedAt) {
          oldestSavedAt = entry.savedAtMs;
          oldestKey = key;
        }
      }
      if (oldestKey === undefined) break;
      cachedPillSummaries.delete(oldestKey);
    }
    cachedPillSummaries.set(agentId, summary);
    schedulePillSummaryCacheFlush();
  };
  const bundles = new Map<string, AgentPillBundle>();
  const workspaceHeaderButtons = new Map<string, { reg: PluginButtonRegistration; title: string }>();

  const SpeedPopover = createSpeedPopover(openGlobalDashboard);
  const TokenPopover = createTokenPopover(openGlobalDashboard);
  const QuotaPopover = createQuotaPopover(openGlobalDashboard);
  const ContextPopover = createContextPopover(openSettings, openGlobalDashboard);
  const UnifiedPopover = createUnifiedPopover(openSettings, openGlobalDashboard);

  const reconcileWorkspaceHeaderButtons = () => {
    if (disposed || currentPrefs.entryPlacement !== "workspace_header") {
      for (const entry of workspaceHeaderButtons.values()) entry.reg.remove();
      workspaceHeaderButtons.clear();
      return;
    }

    const activeWorkspaces = new Set<string>();
    for (const b of bundles.values()) activeWorkspaces.add(b.workspaceId);

    for (const [wsId, entry] of [...workspaceHeaderButtons.entries()]) {
      if (!activeWorkspaces.has(wsId)) {
        entry.reg.remove();
        workspaceHeaderButtons.delete(wsId);
      }
    }

    const title = currentPrefs.language === "en" ? "Usage Dashboard" : "用量看板";
    for (const wsId of activeWorkspaces) {
      const existing = workspaceHeaderButtons.get(wsId);
      if (!existing) {
        const reg = client.addHeaderButton({
          id: `ctx-dash-header-${sanitizeButtonIdPart(wsId)}`,
          workspaceId: wsId,
          button: {
            title,
            icon: SPEED_ICON,
            visible: true,
            behavior: {
              kind: "action",
              onPress: () => openGlobalDashboard(wsId, "", "global"),
            },
          },
        });
        workspaceHeaderButtons.set(wsId, { reg, title });
      } else if (existing.title !== title) {
        existing.title = title;
        existing.reg.update({ title });
      }
    }
  };

  const ensureBundleRegistrations = (bundle: AgentPillBundle) => {
    const isSeparate = currentPrefs.pillLayout === "separate";
    const isMerged = currentPrefs.pillLayout === "merged";
    const { agentId, workspaceId, safeAgentId } = bundle;

    const wantSpeed = isSeparate && currentPrefs.showSpeedPill;
    const wantToken = isSeparate && currentPrefs.showTokenPill;
    const wantQuota = isSeparate && currentPrefs.showQuotaPill;
    const wantContext = isSeparate && currentPrefs.showContextPill;
    const wantUnified = isMerged;

    // Release inactive layout registrations first
    if (!wantSpeed && bundle.speedReg) {
      bundle.speedReg.remove();
      bundle.speedReg = null;
      bundle.applied.speedVisible = false;
    }
    if (!wantToken && bundle.tokenReg) {
      bundle.tokenReg.remove();
      bundle.tokenReg = null;
      bundle.applied.tokenVisible = false;
    }
    if (!wantQuota && bundle.quotaReg) {
      bundle.quotaReg.remove();
      bundle.quotaReg = null;
      bundle.applied.quotaVisible = false;
    }
    if (!wantContext && bundle.contextReg) {
      bundle.contextReg.remove();
      bundle.contextReg = null;
      bundle.applied.ctxVisible = false;
    }
    if (!wantUnified && bundle.unifiedReg) {
      bundle.unifiedReg.remove();
      bundle.unifiedReg = null;
      bundle.applied.unifiedVisible = false;
    }

    // If any separate pill needs to be added while later pills already exist, recreate separate group in deterministic order
    const needSeparateRebuild =
      isSeparate &&
      ((wantSpeed && !bundle.speedReg && (bundle.tokenReg || bundle.quotaReg || bundle.contextReg)) ||
        (wantToken && !bundle.tokenReg && (bundle.quotaReg || bundle.contextReg)) ||
        (wantQuota && !bundle.quotaReg && bundle.contextReg));

    if (needSeparateRebuild) {
      bundle.speedReg?.remove();
      bundle.speedReg = null;
      bundle.tokenReg?.remove();
      bundle.tokenReg = null;
      bundle.quotaReg?.remove();
      bundle.quotaReg = null;
      bundle.contextReg?.remove();
      bundle.contextReg = null;
    }

    if (wantSpeed && !bundle.speedReg) {
      bundle.speedReg = client.addComposerPill({
        id: `ctx-dash-speed-${safeAgentId}`,
        workspaceId,
        agentId,
        button: {
          title: "输出速度 (tok/s)",
          label: bundle.applied.speedLabel,
          icon: SPEED_ICON,
          visible: true,
          behavior: { kind: "popover", Content: SpeedPopover },
        },
      });
      bundle.applied.speedVisible = true;
    }

    if (wantToken && !bundle.tokenReg) {
      bundle.tokenReg = client.addComposerPill({
        id: `ctx-dash-token-${safeAgentId}`,
        workspaceId,
        agentId,
        button: {
          title: bundle.applied.tokenTitle,
          label: bundle.applied.tokenLabel,
          icon: bundle.applied.tokenIcon,
          visible: true,
          behavior: { kind: "popover", Content: TokenPopover },
        },
      });
      bundle.applied.tokenVisible = true;
    }

    if (wantQuota && !bundle.quotaReg) {
      const initialQuotaVis =
        !isAntigravityProvider(bundle.provider) &&
        Boolean(bundle.latest ? bundle.latest.quota.available : bundle.cachedSummary?.quotaAvailable);
      bundle.quotaReg = client.addComposerPill({
        id: `ctx-dash-quota-${safeAgentId}`,
        workspaceId,
        agentId,
        button: {
          title: "5h / 周额度",
          label: bundle.applied.quotaLabel,
          icon: bundle.applied.quotaIcon,
          visible: initialQuotaVis,
          behavior: { kind: "popover", Content: QuotaPopover },
        },
      });
      bundle.applied.quotaVisible = initialQuotaVis;
    }

    if (wantContext && !bundle.contextReg) {
      bundle.contextReg = client.addComposerPill({
        id: `ctx-dash-context-${safeAgentId}`,
        workspaceId,
        agentId,
        button: {
          title: bundle.applied.ctxTitle,
          label: bundle.applied.ctxLabel,
          icon: bundle.applied.ctxIcon,
          visible: true,
          behavior: { kind: "popover", Content: ContextPopover },
        },
      });
      bundle.applied.ctxVisible = true;
    }

    if (wantUnified && !bundle.unifiedReg) {
      bundle.unifiedReg = client.addComposerPill({
        id: `ctx-dash-unified-${safeAgentId}`,
        workspaceId,
        agentId,
        button: {
          title: bundle.applied.unifiedTitle,
          label: bundle.applied.unifiedLabel,
          icon: bundle.applied.unifiedIcon,
          visible: true,
          behavior: { kind: "popover", Content: UnifiedPopover },
        },
      });
      bundle.applied.unifiedVisible = true;
    }
  };

  const applyBundlePresentation = (bundle: AgentPillBundle) => {
    ensureBundleRegistrations(bundle);
    const d = bundle.latest;
    const c = d ? null : bundle.cachedSummary;
    const prev = bundle.applied;
    const isSeparate = currentPrefs.pillLayout === "separate";
    const isMerged = currentPrefs.pillLayout === "merged";

    if (bundle.speedReg) {
      const speedVal = d
        ? (d.speed.liveTokPerSec ?? d.speed.lastTurnTokPerSec ?? d.speed.avgTokPerSec)
        : (c?.speedVal ?? null);
      const speedEst = d ? d.speed.estimated : Boolean(c?.speedEstimated);
      const speedLabel = speedVal !== null ? `${formatSpeed(speedVal)}/s${speedEst ? "≈" : ""}` : "--";
      const speedVisible = isSeparate && currentPrefs.showSpeedPill;
      if (
        (prev.speedVisible || speedVisible) &&
        (speedLabel !== prev.speedLabel || speedVisible !== prev.speedVisible)
      ) {
        prev.speedLabel = speedLabel;
        prev.speedVisible = speedVisible;
        bundle.speedReg.update({ label: speedLabel, visible: speedVisible });
      }
    }

    const t = getStrings(currentPrefs.language);

    if (bundle.tokenReg) {
      const tokenLabel = d
        ? formatTokenPillLabel(d, currentPrefs)
        : c
          ? formatTokenSummaryLabel(c.totalTokens, c.cacheHitRatePct, currentPrefs)
          : "--";
      const tokenVisible = isSeparate && currentPrefs.showTokenPill;
      const tokenIcon = TOKEN_DB_ICON;
      const tokenTitle = t.tokenCacheTitle;
      if (
        (prev.tokenVisible || tokenVisible) &&
        (tokenLabel !== prev.tokenLabel ||
          tokenVisible !== prev.tokenVisible ||
          tokenIcon !== prev.tokenIcon ||
          tokenTitle !== prev.tokenTitle)
      ) {
        prev.tokenLabel = tokenLabel;
        prev.tokenVisible = tokenVisible;
        prev.tokenIcon = tokenIcon;
        prev.tokenTitle = tokenTitle;
        bundle.tokenReg.update({
          label: tokenLabel,
          icon: tokenIcon,
          title: tokenTitle,
          visible: tokenVisible,
        });
      }
    }

    // Quota pill ONLY appears when provider supplies native quota (Claude / Codex); never for Antigravity
    const allowQuotaForBundle =
      !isAntigravityProvider(bundle.provider) && !isAntigravityProvider(d?.provider);
    if (bundle.quotaReg) {
      const hasQuota = allowQuotaForBundle && Boolean(d ? d.quota.available : c?.quotaAvailable);
      const quotaVisible = isSeparate && currentPrefs.showQuotaPill && hasQuota;
      if (prev.quotaVisible || quotaVisible) {
        const quotaRem = hasQuota ? (d ? d.quota.fiveHourRemainingPct : (c?.quotaFiveRem ?? null)) : null;
        const quotaLabel = !hasQuota
          ? "--"
          : d
            ? formatQuotaPillLabel(d, currentPrefs)
            : c
              ? formatQuotaSummaryLabel(hasQuota, c.quotaFiveRem, c.quotaWeekRem, currentPrefs)
              : "--";
        const quotaIcon = makeRingSvg(quotaRem ?? 0, ringColorForRemainingPct(quotaRem));
        if (
          quotaLabel !== prev.quotaLabel ||
          quotaVisible !== prev.quotaVisible ||
          quotaIcon !== prev.quotaIcon
        ) {
          prev.quotaLabel = quotaLabel;
          prev.quotaVisible = quotaVisible;
          prev.quotaIcon = quotaIcon;
          bundle.quotaReg.update({ label: quotaLabel, icon: quotaIcon, visible: quotaVisible });
        }
      }
    }

    let computedCtxIcon: PluginSvgIcon | null = null;
    const getCtxIcon = () => {
      if (!computedCtxIcon) {
        computedCtxIcon = d
          ? makeContextIcon(d.context.usedPct, d.context.trend, currentPrefs.contextIconStyle)
          : makeContextIconFromFlag(
              c?.ctxUsedPct ?? 0,
              Boolean(c?.ctxCompacted),
              currentPrefs.contextIconStyle,
            );
      }
      return computedCtxIcon;
    };

    if (bundle.contextReg) {
      const ctxPct = d ? d.context.usedPct : (c?.ctxUsedPct ?? 0);
      const ctxLabel = !d && !c ? "--" : `${Math.round(ctxPct)}%`;
      const ctxVisible = isSeparate && currentPrefs.showContextPill;
      const ctxIcon = getCtxIcon();
      const ctxTitle = t.contextWindowTitle;
      if (
        (prev.ctxVisible || ctxVisible) &&
        (ctxLabel !== prev.ctxLabel ||
          ctxVisible !== prev.ctxVisible ||
          ctxIcon !== prev.ctxIcon ||
          ctxTitle !== prev.ctxTitle)
      ) {
        prev.ctxLabel = ctxLabel;
        prev.ctxVisible = ctxVisible;
        prev.ctxIcon = ctxIcon;
        prev.ctxTitle = ctxTitle;
        bundle.contextReg.update({
          label: ctxLabel,
          icon: ctxIcon,
          title: ctxTitle,
          visible: ctxVisible,
        });
      }
    }

    if (bundle.unifiedReg) {
      const unifiedLabel = d
        ? formatUnifiedPillLabel(
            allowQuotaForBundle
              ? d
              : {
                  ...d,
                  quota: {
                    ...d.quota,
                    available: false,
                    fiveHourRemainingPct: null,
                    weeklyRemainingPct: null,
                  },
                },
          )
        : c
          ? formatUnifiedSummaryLabel(
              allowQuotaForBundle
                ? c
                : { ...c, quotaAvailable: false, quotaFiveRem: null, quotaWeekRem: null },
            )
          : "--";
      const unifiedVisible = isMerged;
      const unifiedIcon = getCtxIcon();
      const unifiedTitle = currentPrefs.language === "en" ? "Usage & Context" : "用量与上下文";
      if (
        (prev.unifiedVisible || unifiedVisible) &&
        (unifiedLabel !== prev.unifiedLabel ||
          unifiedVisible !== prev.unifiedVisible ||
          unifiedIcon !== prev.unifiedIcon ||
          unifiedTitle !== prev.unifiedTitle)
      ) {
        prev.unifiedLabel = unifiedLabel;
        prev.unifiedVisible = unifiedVisible;
        prev.unifiedIcon = unifiedIcon;
        prev.unifiedTitle = unifiedTitle;
        bundle.unifiedReg.update({
          label: unifiedLabel,
          icon: unifiedIcon,
          title: unifiedTitle,
          visible: unifiedVisible,
        });
      }
    }
  };

  // Cap simultaneous live telemetry subscriptions (prioritizing running + most recently active agents)
  // so opening Paseo with 50 workspaces never bursts 50 simultaneous full JSONL reads at startup.
  // Older idle agents keep their pills and fetch on-demand when opened or auto-promote when active.
  const pendingSubQueue: string[] = [];
  const pendingSubSet = new Set<string>();
  const desiredLiveSubIds = new Set<string>();
  const reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const reconnectAttempts = new Map<string, number>();
  let staggerTimer: ReturnType<typeof setTimeout> | null = null;
  const MAX_ACTIVE_LIVE_SUBS = 16;
  const IMMEDIATE_SUB_LIMIT = 6;
  const STAGGER_BATCH_SIZE = 4;
  const STAGGER_DELAY_MS = 35;
  const MAX_RECONNECT_ATTEMPTS = 4;

  const isAnyPillEnabled = (): boolean => {
    if (currentPrefs.pillLayout === "merged") return true;
    return (
      currentPrefs.showSpeedPill ||
      currentPrefs.showTokenPill ||
      currentPrefs.showQuotaPill ||
      currentPrefs.showContextPill
    );
  };

  const clearReconnectTimer = (agentId: string) => {
    const t = reconnectTimers.get(agentId);
    if (t) {
      clearTimeout(t);
      reconnectTimers.delete(agentId);
    }
  };

  const removeFromPendingQueue = (agentId: string) => {
    if (!pendingSubSet.delete(agentId)) return;
    const idx = pendingSubQueue.indexOf(agentId);
    if (idx >= 0) pendingSubQueue.splice(idx, 1);
  };

  const snapshotSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const snapshotSyncLastSig = new Map<string, string>();
  const snapshotSyncPendingSig = new Map<string, string>();
  const clearSnapshotSync = (agentId: string) => {
    const t = snapshotSyncTimers.get(agentId);
    if (t) {
      clearTimeout(t);
      snapshotSyncTimers.delete(agentId);
    }
    snapshotSyncLastSig.delete(agentId);
    snapshotSyncPendingSig.delete(agentId);
  };

  const scheduleReconnect = (agentId: string) => {
    if (
      disposed ||
      !bundles.has(agentId) ||
      !isAnyPillEnabled() ||
      !desiredLiveSubIds.has(agentId) ||
      reconnectTimers.has(agentId)
    ) {
      return;
    }
    const attempt = (reconnectAttempts.get(agentId) ?? 0) + 1;
    if (attempt > MAX_RECONNECT_ATTEMPTS) return;
    reconnectAttempts.set(agentId, attempt);
    const delayMs = Math.min(30_000, 1_500 * 2 ** (attempt - 1));
    const timer = setTimeout(() => {
      reconnectTimers.delete(agentId);
      if (!disposed && bundles.has(agentId) && isAnyPillEnabled() && desiredLiveSubIds.has(agentId)) {
        startBundleSubscription(agentId);
      }
    }, delayMs);
    reconnectTimers.set(agentId, timer);
  };

  const stopBundleSubscription = (bundle: AgentPillBundle) => {
    clearReconnectTimer(bundle.agentId);
    clearSnapshotSync(bundle.agentId);
    reconnectAttempts.delete(bundle.agentId);
    removeFromPendingQueue(bundle.agentId);
    setAgentControllerWatched(bundle.agentId, false);
    if (bundle.sub) {
      const fn = bundle.sub;
      bundle.sub = null;
      try {
        fn();
      } catch {
        // ignore
      }
    }
  };

  const startBundleSubscription = (agentId: string) => {
    if (disposed || !isAnyPillEnabled() || !desiredLiveSubIds.has(agentId)) return;
    const bundle = bundles.get(agentId);
    if (!bundle || bundle.sub) return;
    clearReconnectTimer(agentId);
    setAgentControllerWatched(agentId, true);
    const liveCurrent = client.paseo.agents
      .ref(agentId)
      .current() as unknown as RawClientAgentSnapshot | null;
    if (liveCurrent && liveCurrent.id === agentId && !liveCurrent.archivedAt) {
      const liveBuilt = buildClientAgentSnapshotPayload(liveCurrent);
      if (liveBuilt) {
        const curUpdatedMs =
          typeof bundle.rawSnapshot?.updatedAt === "string"
            ? Date.parse(bundle.rawSnapshot.updatedAt)
            : 0;
        const liveUpdatedMs =
          typeof liveCurrent.updatedAt === "string" ? Date.parse(liveCurrent.updatedAt) : 0;
        if (
          !bundle.rawSnapshot ||
          (Number.isFinite(liveUpdatedMs) &&
            (!Number.isFinite(curUpdatedMs) || liveUpdatedMs >= curUpdatedMs))
        ) {
          bundle.rawSnapshot = liveBuilt.patch;
          bundle.rawSnapshotSig = liveBuilt.sig;
        }
      }
    }
    const sentSnapshotSig = bundle.rawSnapshotSig;
    const handle = client.subscribe(
      watchAgentTelemetrySub,
      bundle.rawSnapshot ? { agentId, initialSnapshot: bundle.rawSnapshot } : { agentId },
      (event) => {
        if (disposed) return;
        reconnectAttempts.delete(agentId);
        bundle.latest = event;
        if (event.provider) bundle.provider = event.provider;
        if (event.status) bundle.status = event.status;
        rememberPillSummary(agentId, event);
        publishAgentTelemetry(agentId, event);
        applyBundlePresentation(bundle);
      },
      {
        onClosed: () => {
          if (bundle.sub === handle) {
            bundle.sub = null;
          }
          setAgentControllerWatched(agentId, false);
          scheduleReconnect(agentId);
        },
      },
    );
    bundle.sub = handle;
    void handle.ready.then(
      () => {
        if (
          !disposed &&
          bundle.sub === handle &&
          sentSnapshotSig &&
          !snapshotSyncLastSig.has(agentId)
        ) {
          snapshotSyncLastSig.set(agentId, sentSnapshotSig);
        }
      },
      () => {
        if (bundle.sub === handle) {
          bundle.sub = null;
        }
        setAgentControllerWatched(agentId, false);
        scheduleReconnect(agentId);
      },
    );
  };

  const computeDesiredLiveSubIds = (): Set<string> => {
    const next = new Set<string>();
    if (disposed || !isAnyPillEnabled()) return next;

    const ranked = [...bundles.values()].sort((a, b) => {
      const aRun = a.status === "running" ? 1 : 0;
      const bRun = b.status === "running" ? 1 : 0;
      if (aRun !== bRun) return bRun - aRun;
      return b.lastActivityMs - a.lastActivityMs;
    });

    for (const b of ranked) {
      if (b.status === "running" || next.size < MAX_ACTIVE_LIVE_SUBS) {
        next.add(b.agentId);
      }
    }
    return next;
  };

  const reconcileSubscriptions = () => {
    if (disposed) return;
    desiredLiveSubIds.clear();
    if (!isAnyPillEnabled()) {
      pendingSubQueue.length = 0;
      pendingSubSet.clear();
      if (staggerTimer) {
        clearTimeout(staggerTimer);
        staggerTimer = null;
      }
      for (const b of bundles.values()) {
        stopBundleSubscription(b);
      }
      return;
    }

    const nextDesired = computeDesiredLiveSubIds();
    for (const id of nextDesired) desiredLiveSubIds.add(id);

    // Release live subscriptions for older idle agents outside the active cap
    for (const b of bundles.values()) {
      if (!desiredLiveSubIds.has(b.agentId) && (b.sub || pendingSubSet.has(b.agentId) || reconnectTimers.has(b.agentId))) {
        stopBundleSubscription(b);
      }
    }

    let immediate = 0;
    for (const id of desiredLiveSubIds) {
      const b = bundles.get(id);
      if (b && !b.sub && !pendingSubSet.has(id) && !reconnectTimers.has(id)) {
        enqueueSubscription(id, immediate < IMMEDIATE_SUB_LIMIT);
        immediate += 1;
      }
    }
  };

  const pumpPendingSubscriptions = () => {
    staggerTimer = null;
    if (disposed) {
      pendingSubQueue.length = 0;
      pendingSubSet.clear();
      return;
    }
    let started = 0;
    while (pendingSubQueue.length > 0 && started < STAGGER_BATCH_SIZE) {
      const nextId = pendingSubQueue.shift()!;
      pendingSubSet.delete(nextId);
      if (bundles.has(nextId) && desiredLiveSubIds.has(nextId)) {
        startBundleSubscription(nextId);
        started += 1;
      }
    }
    if (pendingSubQueue.length > 0) {
      staggerTimer = setTimeout(pumpPendingSubscriptions, STAGGER_DELAY_MS);
    }
  };

  const enqueueSubscription = (agentId: string, immediate: boolean) => {
    if (!desiredLiveSubIds.has(agentId)) return;
    if (immediate) {
      startBundleSubscription(agentId);
      return;
    }
    if (pendingSubSet.has(agentId)) return;
    pendingSubSet.add(agentId);
    pendingSubQueue.push(agentId);
    if (!staggerTimer) {
      staggerTimer = setTimeout(pumpPendingSubscriptions, STAGGER_DELAY_MS);
    }
  };

  const parseActivityMs = (raw: {
    lastActivityAt?: string | null;
    updatedAt?: string | null;
    createdAt?: string | null;
  }): number => {
    const candidates = [raw.lastActivityAt, raw.updatedAt, raw.createdAt];
    for (const c of candidates) {
      if (typeof c === "string" && c) {
        const ms = Date.parse(c);
        if (Number.isFinite(ms)) return ms;
      }
    }
    return 0;
  };

  const attachOrUpdateAgent = (
    agentId: string,
    workspaceId: string,
    meta: {
      provider?: string | null;
      status?: string | null;
      lastActivityMs?: number;
      rawSnapshot?: Record<string, unknown> | null;
      rawSnapshotSig?: string | null;
      lastUsage?: Record<string, unknown> | null;
    },
    reconcileNow = true,
  ) => {
    if (disposed) return;
    const existing = bundles.get(agentId);
    if (existing) {
      let needsPresentationUpdate = false;
      if (typeof meta.provider === "string" && meta.provider) {
        const providerChanged = meta.provider !== existing.provider;
        existing.provider = meta.provider;
        if (providerChanged && isAntigravityProvider(meta.provider)) {
          if (existing.cachedSummary?.quotaAvailable) {
            existing.cachedSummary = {
              ...existing.cachedSummary,
              quotaAvailable: false,
              quotaFiveRem: null,
              quotaWeekRem: null,
            };
          }
          const persisted = cachedPillSummaries.get(agentId);
          if (persisted?.quotaAvailable) {
            cachedPillSummaries.set(agentId, {
              ...persisted,
              quotaAvailable: false,
              quotaFiveRem: null,
              quotaWeekRem: null,
            });
            schedulePillSummaryCacheFlush();
          }
          if (existing.latest?.quota.available) {
            existing.latest = {
              ...existing.latest,
              quota: {
                ...existing.latest.quota,
                available: false,
                fiveHourRemainingPct: null,
                weeklyRemainingPct: null,
              },
            };
          }
          needsPresentationUpdate = true;
        }
      }
      if (typeof meta.status === "string" && meta.status) {
        existing.status = meta.status;
      }
      if (typeof meta.lastActivityMs === "number" && meta.lastActivityMs > existing.lastActivityMs) {
        existing.lastActivityMs = meta.lastActivityMs;
      }
      if (meta.rawSnapshot) {
        existing.rawSnapshot = meta.rawSnapshot;
        existing.rawSnapshotSig = meta.rawSnapshotSig ?? null;
      }
      if (!existing.latest && !existing.cachedSummary && meta.lastUsage) {
        const fallback = buildFallbackSummaryFromLastUsage(meta.lastUsage);
        if (fallback) {
          existing.cachedSummary = fallback;
          needsPresentationUpdate = true;
        }
      }
      if (needsPresentationUpdate) {
        applyBundlePresentation(existing);
      }
      if (reconcileNow) {
        reconcileSubscriptions();
      }
      return;
    }

    const provider = typeof meta.provider === "string" && meta.provider ? meta.provider : "";
    const persistedSummary = cachedPillSummaries.get(agentId) ?? null;
    const initialSummary = persistedSummary
      ? isAntigravityProvider(provider) && persistedSummary.quotaAvailable
        ? { ...persistedSummary, quotaAvailable: false, quotaFiveRem: null, quotaWeekRem: null }
        : persistedSummary
      : buildFallbackSummaryFromLastUsage(meta.lastUsage);

    const t = getStrings(currentPrefs.language);
    const allowQuota = !isAntigravityProvider(provider) && Boolean(initialSummary?.quotaAvailable);
    const initialQuotaRem = allowQuota ? (initialSummary?.quotaFiveRem ?? null) : null;
    const initialRing = makeRingSvg(
      initialQuotaRem ?? 0,
      allowQuota ? ringColorForRemainingPct(initialQuotaRem) : "#2563EB",
    );
    const initialCtxPct = initialSummary?.ctxUsedPct ?? 0;
    const initialCtxIcon = makeContextIconFromFlag(
      initialCtxPct,
      Boolean(initialSummary?.ctxCompacted),
      currentPrefs.contextIconStyle,
    );
    const initialSpeedLabel =
      initialSummary?.speedVal !== null && initialSummary?.speedVal !== undefined
        ? `${formatSpeed(initialSummary.speedVal)}/s${initialSummary.speedEstimated ? "≈" : ""}`
        : "--";
    const initialTokenLabel = initialSummary
      ? formatTokenSummaryLabel(initialSummary.totalTokens, initialSummary.cacheHitRatePct, currentPrefs)
      : "--";
    const initialQuotaLabel = initialSummary
      ? formatQuotaSummaryLabel(
          allowQuota,
          initialSummary.quotaFiveRem,
          initialSummary.quotaWeekRem,
          currentPrefs,
        )
      : "--";
    const initialCtxLabel = initialSummary ? `${Math.round(initialCtxPct)}%` : "--";
    const initialUnifiedLabel = initialSummary
      ? formatUnifiedSummaryLabel(
          allowQuota ? initialSummary : { ...initialSummary, quotaAvailable: false },
        )
      : "--";
    const safeAgentId = sanitizeButtonIdPart(agentId);

    const bundle: AgentPillBundle = {
      agentId,
      safeAgentId,
      workspaceId,
      provider,
      status: typeof meta.status === "string" && meta.status ? meta.status : "idle",
      lastActivityMs: meta.lastActivityMs ?? 0,
      rawSnapshot: meta.rawSnapshot ?? null,
      rawSnapshotSig: meta.rawSnapshotSig ?? null,
      speedReg: null,
      tokenReg: null,
      quotaReg: null,
      contextReg: null,
      unifiedReg: null,
      sub: null,
      latest: null,
      cachedSummary: initialSummary,
      applied: {
        speedLabel: initialSpeedLabel,
        speedVisible: false,
        tokenLabel: initialTokenLabel,
        tokenVisible: false,
        tokenIcon: TOKEN_DB_ICON,
        tokenTitle: t.tokenCacheTitle,
        quotaLabel: initialQuotaLabel,
        quotaVisible: false,
        quotaIcon: initialRing,
        ctxLabel: initialCtxLabel,
        ctxVisible: false,
        ctxIcon: initialCtxIcon,
        ctxTitle: t.contextWindowTitle,
        unifiedLabel: initialUnifiedLabel,
        unifiedVisible: false,
        unifiedIcon: initialCtxIcon,
        unifiedTitle: currentPrefs.language === "en" ? "Usage & Context" : "用量与上下文",
      },
    };

    bundles.set(agentId, bundle);
    ensureBundleRegistrations(bundle);
    if (reconcileNow) {
      reconcileSubscriptions();
      reconcileWorkspaceHeaderButtons();
    }
  };

  const detachAgent = (agentId: string, reconcileNow = true) => {
    const bundle = bundles.get(agentId);
    if (!bundle) return;
    bundles.delete(agentId);
    desiredLiveSubIds.delete(agentId);
    stopBundleSubscription(bundle);
    clearAgentTelemetry(agentId);
    bundle.speedReg?.remove();
    bundle.tokenReg?.remove();
    bundle.quotaReg?.remove();
    bundle.contextReg?.remove();
    bundle.unifiedReg?.remove();
    if (reconcileNow) {
      reconcileSubscriptions();
      reconcileWorkspaceHeaderButtons();
    }
  };

  // Reflect on-demand popover telemetry fetches onto pills of unwatched older idle agents too
  const unsubTelemetrySync = subscribeAnyAgentTelemetry((agentId, data) => {
    if (disposed) return;
    const bundle = bundles.get(agentId);
    if (!bundle || bundle.latest === data) return;
    bundle.latest = data;
    if (data.provider) bundle.provider = data.provider;
    rememberPillSummary(agentId, data);
    applyBundlePresentation(bundle);
  });

  // Load persisted preferences on startup
  void client
    .rpc(settingsRpc("preferences").read, {})
    .then((res) => {
      if (disposed || res.status !== "ready") return;
      const parsed = DashboardSettingsSchema.safeParse(res.values);
      if (parsed.success) {
        currentPrefs = parsed.data;
        writeCachedDashboardPrefs(parsed.data);
        notifyPreferenceChanges(parsed.data);
      }
    })
    .catch(() => {
      // keep defaults
    });

  const unsubPrefs = subscribePreferenceChanges((next) => {
    currentPrefs = next;
    writeCachedDashboardPrefs(next);
    for (const b of bundles.values()) applyBundlePresentation(b);
    reconcileSubscriptions();
    reconcileWorkspaceHeaderButtons();
  });

  // Subscribe to agents list on this host
  let listSubCleanup: (() => void) | null = null;
  type RawAgentEntry = RawClientAgentSnapshot;
  const scheduleWatchedSnapshotSync = (
    agent: RawAgentEntry,
    precomputed?: { patch: Record<string, unknown>; sig: string } | null,
    allowUnwatched = false,
  ) => {
    const id = agent.id;
    if (disposed || !id) return;
    const bundle = bundles.get(id);
    if (!bundle || (!allowUnwatched && !bundle.sub)) return;
    const built = precomputed ?? buildClientAgentSnapshotPayload(agent);
    if (!built) return;
    const { patch, sig } = built;
    if (snapshotSyncLastSig.get(id) === sig && !snapshotSyncTimers.has(id)) return;
    if (snapshotSyncPendingSig.get(id) === sig) return;

    const prevTimer = snapshotSyncTimers.get(id);
    if (prevTimer) clearTimeout(prevTimer);
    snapshotSyncPendingSig.set(id, sig);
    const timer = setTimeout(() => {
      snapshotSyncTimers.delete(id);
      const curBundle = bundles.get(id);
      if (disposed || !curBundle || (!allowUnwatched && !curBundle.sub)) {
        if (snapshotSyncPendingSig.get(id) === sig) {
          snapshotSyncPendingSig.delete(id);
        }
        return;
      }
      void client
        .rpc(syncAgentSnapshotRpc, { agentId: id, snapshot: patch })
        .then((res) => {
          if (disposed) return;
          const pending = snapshotSyncPendingSig.get(id);
          if (res?.ok !== false && (pending === undefined || pending === sig)) {
            snapshotSyncLastSig.set(id, sig);
          }
        })
        .catch(() => {
          // Leave snapshotSyncLastSig uncommitted so subsequent updates retry cleanly.
        })
        .finally(() => {
          if (snapshotSyncPendingSig.get(id) === sig) {
            snapshotSyncPendingSig.delete(id);
          }
        });
    }, 120);
    snapshotSyncTimers.set(id, timer);
  };
  const syncAgents = (
    entries: Array<RawAgentEntry & { agent?: RawAgentEntry }>,
  ) => {
    if (disposed) return;
    const liveIds = new Set<string>();
    for (const entry of entries) {
      const a = entry.agent ?? entry;
      if (a.id && a.archivedAt && cachedPillSummaries.delete(a.id)) {
        schedulePillSummaryCacheFlush();
      }
      if (!a.id || !a.workspaceId || a.archivedAt || a.background || a.status === "closed") continue;
      liveIds.add(a.id);
      const snap = buildClientAgentSnapshotPayload(a);
      attachOrUpdateAgent(
        a.id,
        a.workspaceId,
        {
          provider: a.provider,
          status: a.status,
          lastActivityMs: parseActivityMs(a),
          rawSnapshot: snap?.patch ?? null,
          rawSnapshotSig: snap?.sig ?? null,
          lastUsage: a.lastUsage,
        },
        false,
      );
    }
    for (const id of [...bundles.keys()]) {
      if (!liveIds.has(id)) detachAgent(id, false);
    }
    reconcileSubscriptions();
    reconcileWorkspaceHeaderButtons();
  };

  void client.paseo.agents
    .list({
      scope: "active",
      includeBackground: false,
      sort: [{ key: "updated_at", direction: "desc" }],
      page: { limit: 100 },
      subscribe: {},
    })
    .then((result) => {
      if (disposed) {
        void result.subscription?.release().catch(() => {});
        return;
      }
      if (result.subscription) {
        const sub = result.subscription;
        let syncedFromSub = false;
        let unsubObserver: (() => void) | null = null;
        if (typeof sub.subscribe === "function") {
          unsubObserver = sub.subscribe({
            snapshot: (snap) => {
              if (disposed) return;
              syncedFromSub = true;
              reconnectAttempts.clear();
              syncAgents(snap.entries as unknown as Parameters<typeof syncAgents>[0]);
            },
            update: () => {},
          });
        }
        if (!syncedFromSub) {
          syncAgents(result.entries as unknown as Parameters<typeof syncAgents>[0]);
        }
        listSubCleanup = () => {
          try {
            unsubObserver?.();
          } catch {
            // ignore
          }
          void sub.release().catch(() => {});
        };
      } else {
        syncAgents(result.entries as unknown as Parameters<typeof syncAgents>[0]);
      }
    })
    .catch(() => {
      // ignore initial list failure
    });

  const unsubAgentUpdates = client.paseo.agents.subscribe((update) => {
    if (disposed) return;
    const raw = update as unknown as {
      kind?: string;
      agent?: RawAgentEntry;
      agentId?: string;
    };
    const agent = raw.agent;
    if (agent?.id) {
      if (agent.archivedAt || agent.background || !agent.workspaceId || agent.status === "closed") {
        if (agent.archivedAt && cachedPillSummaries.delete(agent.id)) {
          schedulePillSummaryCacheFlush();
        }
        detachAgent(agent.id);
      } else {
        const existing = bundles.get(agent.id);
        const prevSig = existing?.rawSnapshotSig ?? null;
        if (existing && existing.workspaceId !== agent.workspaceId) {
          detachAgent(agent.id, false);
        }
        const activityMs = parseActivityMs(agent) || Date.now();
        const snap = buildClientAgentSnapshotPayload(agent);
        const unwatchedDrifted =
          Boolean(existing) &&
          !existing?.sub &&
          snap !== null &&
          prevSig !== null &&
          snap.sig !== prevSig;
        attachOrUpdateAgent(
          agent.id,
          agent.workspaceId,
          {
            provider: agent.provider,
            status: agent.status,
            lastActivityMs: activityMs,
            rawSnapshot: snap?.patch ?? null,
            rawSnapshotSig: snap?.sig ?? null,
            lastUsage: agent.lastUsage,
          },
          true,
        );
        scheduleWatchedSnapshotSync(agent, snap, unwatchedDrifted);
      }
    } else if (raw.kind === "remove" && raw.agentId) {
      const hadSynced =
        Boolean(bundles.get(raw.agentId)?.sub) || snapshotSyncLastSig.has(raw.agentId);
      if (cachedPillSummaries.delete(raw.agentId)) {
        schedulePillSummaryCacheFlush();
      }
      detachAgent(raw.agentId);
      if (hadSynced) {
        void client.rpc(syncAgentSnapshotRpc, { agentId: raw.agentId, removed: true }).catch(() => {});
      }
    }
  });

  return () => {
    if (pillCacheTimer !== null) {
      clearTimeout(pillCacheTimer);
      pillCacheTimer = null;
    }
    flushPillSummaryCache();
    disposed = true;
    for (const t of reconnectTimers.values()) clearTimeout(t);
    reconnectTimers.clear();
    for (const t of snapshotSyncTimers.values()) clearTimeout(t);
    snapshotSyncTimers.clear();
    snapshotSyncLastSig.clear();
    snapshotSyncPendingSig.clear();
    reconnectAttempts.clear();
    desiredLiveSubIds.clear();
    if (staggerTimer) {
      clearTimeout(staggerTimer);
      staggerTimer = null;
    }
    pendingSubQueue.length = 0;
    pendingSubSet.clear();
    unsubTelemetrySync();
    unsubPrefs();
    unsubAgentUpdates();
    listSubCleanup?.();
    for (const entry of workspaceHeaderButtons.values()) entry.reg.remove();
    workspaceHeaderButtons.clear();
    for (const id of [...bundles.keys()]) {
      detachAgent(id, false);
    }
    cachedPillSummaries.clear();
  };
}
