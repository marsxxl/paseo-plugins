import { settingsRpc } from "@getpaseo/plugin";
import type {
  PluginButtonRegistration,
  PluginClientContext,
  PluginSubscriptionHandle,
  PluginSvgIcon,
} from "@getpaseo/plugin/client";
import type { ContextTrendPoint, SessionTelemetry } from "../shared/contracts.js";
import { syncAgentSnapshotRpc, watchAgentTelemetrySub } from "../shared/contracts.js";
import {
  DEFAULT_DASHBOARD_SETTINGS,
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
  clearAgentTelemetry,
  notifyPreferenceChanges,
  publishAgentTelemetry,
  setAgentControllerWatched,
  subscribeAnyAgentTelemetry,
  subscribePreferenceChanges,
} from "./use-telemetry.js";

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
  status: string;
  lastActivityMs: number;
  speedReg: PluginButtonRegistration | null;
  tokenReg: PluginButtonRegistration | null;
  quotaReg: PluginButtonRegistration | null;
  contextReg: PluginButtonRegistration | null;
  unifiedReg: PluginButtonRegistration | null;
  sub: PluginSubscriptionHandle | null;
  latest: SessionTelemetry | null;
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
  if (data.quota.available && data.quota.fiveHourRemainingPct !== null) {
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

export function startPillController(
  client: PluginClientContext,
  openGlobalDashboard: GlobalDashboardOpener,
  openSettings: () => void,
): () => void {
  let disposed = false;
  let currentPrefs: DashboardSettings = DEFAULT_DASHBOARD_SETTINGS;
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
      const initialQuotaVis = Boolean(bundle.latest?.quota.available);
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
    const prev = bundle.applied;
    const isSeparate = currentPrefs.pillLayout === "separate";
    const isMerged = currentPrefs.pillLayout === "merged";

    if (bundle.speedReg) {
      const speedVal = d ? (d.speed.liveTokPerSec ?? d.speed.lastTurnTokPerSec ?? d.speed.avgTokPerSec) : null;
      const speedLabel = speedVal !== null ? `${formatSpeed(speedVal)}/s${d?.speed.estimated ? "≈" : ""}` : "--";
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
      const tokenLabel = formatTokenPillLabel(d, currentPrefs);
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
    if (bundle.quotaReg) {
      const quotaVisible = isSeparate && currentPrefs.showQuotaPill && Boolean(d?.quota.available);
      if (prev.quotaVisible || quotaVisible) {
        const quotaRem = d?.quota.available ? d.quota.fiveHourRemainingPct : null;
        const quotaLabel = formatQuotaPillLabel(d, currentPrefs);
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
        computedCtxIcon = makeContextIcon(
          d?.context.usedPct ?? 0,
          d?.context.trend ?? [],
          currentPrefs.contextIconStyle,
        );
      }
      return computedCtxIcon;
    };

    if (bundle.contextReg) {
      const ctxPct = d?.context.usedPct ?? 0;
      const ctxLabel = !d ? "--" : `${Math.round(ctxPct)}%`;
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
      const unifiedLabel = formatUnifiedPillLabel(d);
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
  const MAX_ACTIVE_LIVE_SUBS = 12;
  const IMMEDIATE_SUB_LIMIT = 4;
  const STAGGER_BATCH_SIZE = 3;
  const STAGGER_DELAY_MS = 80;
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
  const clearSnapshotSync = (agentId: string) => {
    const t = snapshotSyncTimers.get(agentId);
    if (t) {
      clearTimeout(t);
      snapshotSyncTimers.delete(agentId);
    }
    snapshotSyncLastSig.delete(agentId);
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
    const handle = client.subscribe(
      watchAgentTelemetrySub,
      { agentId },
      (event) => {
        if (disposed) return;
        reconnectAttempts.delete(agentId);
        bundle.latest = event;
        if (event.status) bundle.status = event.status;
        publishAgentTelemetry(agentId, event);
        applyBundlePresentation(bundle);
      },
      {
        onClosed: () => {
          if (bundle.sub === handle) {
            bundle.sub = null;
          }
          setAgentControllerWatched(agentId, false);
          if (disposed || !bundles.has(agentId) || !isAnyPillEnabled() || !desiredLiveSubIds.has(agentId)) {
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
        },
      },
    );
    bundle.sub = handle;
    void handle.ready.catch(() => {
      if (bundle.sub === handle) {
        bundle.sub = null;
      }
      setAgentControllerWatched(agentId, false);
    });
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
      if (b && !b.sub && !pendingSubSet.has(id)) {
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
    meta: { status?: string | null; lastActivityMs?: number },
    reconcileNow = true,
  ) => {
    if (disposed) return;
    const existing = bundles.get(agentId);
    if (existing) {
      if (typeof meta.status === "string" && meta.status) {
        existing.status = meta.status;
      }
      if (typeof meta.lastActivityMs === "number" && meta.lastActivityMs > existing.lastActivityMs) {
        existing.lastActivityMs = meta.lastActivityMs;
      }
      if (reconcileNow) {
        reconcileSubscriptions();
      }
      return;
    }

    const initialRing = makeRingSvg(0, "#2563EB");
    const initialCtxIcon = makeContextIcon(0, [], currentPrefs.contextIconStyle);
    const safeAgentId = sanitizeButtonIdPart(agentId);

    const bundle: AgentPillBundle = {
      agentId,
      safeAgentId,
      workspaceId,
      status: typeof meta.status === "string" && meta.status ? meta.status : "idle",
      lastActivityMs: meta.lastActivityMs ?? 0,
      speedReg: null,
      tokenReg: null,
      quotaReg: null,
      contextReg: null,
      unifiedReg: null,
      sub: null,
      latest: null,
      applied: {
        speedLabel: "--",
        speedVisible: false,
        tokenLabel: "--",
        tokenVisible: false,
        tokenIcon: TOKEN_DB_ICON,
        tokenTitle: "Token · 缓存",
        quotaLabel: "--",
        quotaVisible: false,
        quotaIcon: initialRing,
        ctxLabel: "--",
        ctxVisible: false,
        ctxIcon: initialCtxIcon,
        ctxTitle: "上下文窗口",
        unifiedLabel: "--",
        unifiedVisible: false,
        unifiedIcon: initialCtxIcon,
        unifiedTitle: "用量与上下文",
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
        notifyPreferenceChanges(parsed.data);
      }
    })
    .catch(() => {
      // keep defaults
    });

  const unsubPrefs = subscribePreferenceChanges((next) => {
    currentPrefs = next;
    for (const b of bundles.values()) applyBundlePresentation(b);
    reconcileSubscriptions();
    reconcileWorkspaceHeaderButtons();
  });

  // Subscribe to agents list on this host
  let listSubCleanup: (() => void) | null = null;
  type RawAgentEntry = {
    id?: string;
    workspaceId?: string | null;
    provider?: string | null;
    model?: string | null;
    thinkingOptionId?: string | null;
    title?: string | null;
    cwd?: string | null;
    status?: string | null;
    archivedAt?: string | null;
    background?: boolean;
    lastActivityAt?: string | null;
    updatedAt?: string | null;
    createdAt?: string | null;
    lastUsage?: Record<string, unknown> | null;
    persistence?: Record<string, unknown> | null;
    runtimeInfo?: Record<string, unknown> | null;
  };
  const scheduleWatchedSnapshotSync = (agent: RawAgentEntry) => {
    const id = agent.id;
    if (disposed || !id) return;
    const bundle = bundles.get(id);
    if (!bundle || !bundle.sub) return;
    const patch: Record<string, unknown> = { id };
    if (agent.workspaceId !== undefined) patch.workspaceId = agent.workspaceId;
    if (agent.provider !== undefined) patch.provider = agent.provider;
    if (agent.model !== undefined) patch.model = agent.model;
    if (agent.thinkingOptionId !== undefined) patch.thinkingOptionId = agent.thinkingOptionId;
    if (agent.title !== undefined) patch.title = agent.title;
    if (agent.cwd !== undefined) patch.cwd = agent.cwd;
    if (agent.status !== undefined) patch.status = agent.status;
    if (agent.updatedAt !== undefined) patch.updatedAt = agent.updatedAt;
    if (agent.createdAt !== undefined) patch.createdAt = agent.createdAt;
    if (agent.lastUsage !== undefined) patch.lastUsage = agent.lastUsage;
    if (agent.persistence !== undefined) patch.persistence = agent.persistence;
    if (agent.runtimeInfo !== undefined) patch.runtimeInfo = agent.runtimeInfo;

    const lu = agent.lastUsage as Record<string, unknown> | null | undefined;
    const sig = JSON.stringify([
      agent.provider ?? null,
      agent.model ?? null,
      agent.thinkingOptionId ?? null,
      agent.status ?? null,
      agent.title ?? null,
      lu?.inputTokens ?? null,
      lu?.cachedInputTokens ?? null,
      lu?.outputTokens ?? null,
      lu?.contextWindowUsedTokens ?? null,
      lu?.contextWindowMaxTokens ?? null,
      lu?.totalCostUsd ?? null,
      agent.persistence?.sessionId ?? null,
      agent.persistence?.nativeHandle ?? null,
      agent.runtimeInfo?.sessionId ?? null,
    ]);
    if (snapshotSyncLastSig.get(id) === sig) return;
    snapshotSyncLastSig.set(id, sig);

    const prevTimer = snapshotSyncTimers.get(id);
    if (prevTimer) clearTimeout(prevTimer);
    const timer = setTimeout(() => {
      snapshotSyncTimers.delete(id);
      if (disposed || !bundles.get(id)?.sub) return;
      void client.rpc(syncAgentSnapshotRpc, { agentId: id, snapshot: patch }).catch(() => {});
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
      if (!a.id || !a.workspaceId || a.archivedAt || a.background || a.status === "closed") continue;
      liveIds.add(a.id);
      attachOrUpdateAgent(
        a.id,
        a.workspaceId,
        { status: a.status, lastActivityMs: parseActivityMs(a) },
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
    .list({ subscribe: {} })
    .then((result) => {
      if (disposed) {
        void result.subscription?.release().catch(() => {});
        return;
      }
      syncAgents(result.entries as unknown as Parameters<typeof syncAgents>[0]);
      if (result.subscription) {
        const sub = result.subscription;
        listSubCleanup = () => {
          void sub.release().catch(() => {});
        };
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
        detachAgent(agent.id);
      } else {
        const existing = bundles.get(agent.id);
        if (existing && existing.workspaceId !== agent.workspaceId) {
          detachAgent(agent.id, false);
        }
        const activityMs = parseActivityMs(agent) || Date.now();
        attachOrUpdateAgent(
          agent.id,
          agent.workspaceId,
          { status: agent.status, lastActivityMs: activityMs },
          true,
        );
        scheduleWatchedSnapshotSync(agent);
      }
    } else if (raw.kind === "remove" && raw.agentId) {
      const hadSub = Boolean(bundles.get(raw.agentId)?.sub);
      detachAgent(raw.agentId);
      if (hadSub) {
        void client.rpc(syncAgentSnapshotRpc, { agentId: raw.agentId, removed: true }).catch(() => {});
      }
    }
  });

  return () => {
    disposed = true;
    for (const t of reconnectTimers.values()) clearTimeout(t);
    reconnectTimers.clear();
    for (const t of snapshotSyncTimers.values()) clearTimeout(t);
    snapshotSyncTimers.clear();
    snapshotSyncLastSig.clear();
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
  };
}
