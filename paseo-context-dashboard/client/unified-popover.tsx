import type { PluginButtonContentProps } from "@getpaseo/plugin/client";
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
  theme: PluginButtonContentProps["theme"];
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

  const innerContent = (
    <View style={{ gap: ty.gap + 1 }}>
      {/* Unified V3 Quiet Header + Sub-Tab Switcher */}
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

      {activeTab === "speed" ? (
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
      )}
    </View>
  );

  if (inModal) {
    return innerContent;
  }

  return (
    <ScrollView
      style={{
        width: compact ? undefined : Math.min(358, ty.popoverWidth + 10),
        maxHeight: compact ? 490 : 540,
        backgroundColor: theme.colors.surface0,
      }}
      contentContainerStyle={{ padding: ty.pad + 1 }}
    >
      {innerContent}
    </ScrollView>
  );
}

export function createUnifiedPopover(
  openSettings: () => void,
  openGlobalDashboard: GlobalDashboardOpener,
) {
  return function UnifiedPopover(props: PluginButtonContentProps) {
    if (props.context !== "agent") return null;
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
