import type { PluginComposerPillPopoverProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { isAntigravityProvider } from "../shared/contracts.js";
import { SegmentedControl } from "./charts.js";
import { ContextPopoverView } from "./context-popover.js";
import { ACCENT, getTypeScale, ProviderDotLabel, TintedPill } from "./design.js";
import { getStrings } from "./i18n.js";
import { QuotaPopoverView } from "./quota-popover.js";
import { SpeedPopoverView, type GlobalDashboardOpener } from "./speed-popover.js";
import { TokenPopoverView } from "./token-popover.js";
import { useAgentTelemetry, useDashboardPreferences } from "./use-telemetry.js";

export type UnifiedTab = "speed" | "token" | "quota" | "context";

export function UnifiedPopoverBody({
  agentId,
  workspaceId,
  theme,
  compact,
  close,
  openSettings,
  openGlobalDashboard,
  inModal = false,
  initialTab = "context",
}: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openSettings: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  inModal?: boolean;
  initialTab?: UnifiedTab;
}) {
  const { data, loading, refresh, refreshQuota, refreshTotals } = useAgentTelemetry(agentId, {
    allowInitialQuotaFetch: initialTab === "quota",
    includeTotalsSummary: initialTab === "token",
  });
  const { values: prefs, update } = useDashboardPreferences();
  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);

  // Quota tab appears ONLY for providers with native quota (Claude / Codex);
  // Antigravity intentionally omits quota completely.
  const provLow = (data?.provider ?? "").toLowerCase();
  const isAntigravity = isAntigravityProvider(data?.provider);
  const hasQuota =
    !isAntigravity &&
    (Boolean(data?.quota.available) || provLow === "claude" || provLow === "codex");
  const [rawTab, setRawTab] = useState<UnifiedTab>(initialTab);
  const activeTab: UnifiedTab = rawTab === "quota" && !hasQuota ? "context" : rawTab;

  const handleTabChange = useCallback(
    (next: UnifiedTab) => {
      setRawTab(next);
      if (next === "quota" && !isAntigravity) {
        void refreshQuota().catch(() => {});
      } else if (next === "token") {
        void refreshTotals().catch(() => {});
      }
    },
    [isAntigravity, refreshQuota, refreshTotals],
  );

  const tabOptions: Array<{ value: UnifiedTab; label: string }> = [
    { value: "speed", label: t.pillTabSpeed },
    { value: "token", label: t.pillTabToken },
    ...(hasQuota ? [{ value: "quota" as const, label: t.pillTabQuota }] : []),
    { value: "context", label: t.pillTabContext },
  ];

  const sp = data?.speed;

  const pad = ty.pad + 1;

  const headerControls = (
    <View style={{ gap: 7 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        {data?.provider ? (
          <ProviderDotLabel
            provider={data.provider}
            suffix={data.modelLabel}
            theme={theme}
            fontSize={ty.sub}
          />
        ) : (
          <View />
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          {sp?.isStreaming ? (
            <TintedPill
              label="LIVE"
              color={ACCENT.emerald}
              backgroundColor={ACCENT.emeraldSoft}
              fontSize={ty.micro}
              dot
            />
          ) : data?.status === "running" ? (
            <TintedPill
              label={t.runningBusy}
              color={ACCENT.amber}
              backgroundColor={ACCENT.amberSoft}
              fontSize={ty.micro}
              dot
            />
          ) : null}
        </View>
      </View>

      <SegmentedControl
        options={tabOptions}
        value={activeTab}
        onChange={handleTabChange}
        theme={theme}
        compact
      />
    </View>
  );

  const activeTabView =
    activeTab === "speed" ? (
      <SpeedPopoverView
        agentId={agentId}
        workspaceId={workspaceId}
        theme={theme}
        compact={compact}
        close={close}
        openGlobalDashboard={openGlobalDashboard}
        embedded
        data={data}
        prefs={prefs}
      />
    ) : activeTab === "token" ? (
      <TokenPopoverView
        agentId={agentId}
        workspaceId={workspaceId}
        theme={theme}
        compact={compact}
        close={close}
        openGlobalDashboard={openGlobalDashboard}
        embedded
        data={data}
        loading={loading}
        prefs={prefs}
        update={update}
      />
    ) : activeTab === "quota" && hasQuota ? (
      <QuotaPopoverView
        agentId={agentId}
        workspaceId={workspaceId}
        theme={theme}
        compact={compact}
        close={close}
        openGlobalDashboard={openGlobalDashboard}
        embedded
        data={data}
        refresh={refresh}
        prefs={prefs}
      />
    ) : (
      <ContextPopoverView
        agentId={agentId}
        workspaceId={workspaceId}
        theme={theme}
        compact={compact}
        close={close}
        openSettings={openSettings}
        openGlobalDashboard={openGlobalDashboard}
        embedded
        data={data}
        loading={loading}
        refresh={refresh}
        prefs={prefs}
        update={update}
      />
    );

  if (inModal) {
    return (
      <View style={{ gap: ty.gap + 1 }}>
        {headerControls}
        {activeTabView}
      </View>
    );
  }

  return (
    <View
      style={{
        width: compact ? "100%" : Math.min(358, ty.popoverWidth + 10),
        maxWidth: "100%",
        ...(compact
          ? { flex: 1, minHeight: 0 }
          : { maxHeight: 438, overflow: "hidden" as const }),
        backgroundColor: theme.colors.surface0,
      }}
    >
      <View
        style={{
          flexShrink: 0,
          paddingHorizontal: pad,
          paddingTop: pad,
          paddingBottom: 8,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
        }}
      >
        {headerControls}
      </View>
      <ScrollView
        style={{ flexShrink: 1, minHeight: 0 }}
        contentContainerStyle={{
          paddingHorizontal: pad,
          paddingTop: Math.max(8, ty.gap),
          paddingBottom: pad,
        }}
      >
        {activeTabView}
      </ScrollView>
    </View>
  );
}

export function createUnifiedPopover(
  openSettings: () => void,
  openGlobalDashboard: GlobalDashboardOpener,
) {
  return function UnifiedPopover(props: PluginComposerPillPopoverProps) {
    return (
      <UnifiedPopoverBody
        agentId={props.agentId}
        workspaceId={props.workspaceId}
        theme={props.theme}
        compact={props.layout.compact}
        close={props.close}
        openSettings={openSettings}
        openGlobalDashboard={openGlobalDashboard}
      />
    );
  };
}
