import type { PluginComposerPillPopoverProps } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text, View } from "react-native";
import { isAntigravityProvider, type SessionTelemetry } from "../shared/contracts.js";
import type { DashboardSettings } from "../shared/settings.js";
import { SegmentedBar } from "./charts.js";
import { ACCENT, getTypeScale, ProviderDotLabel, TABULAR_NUMS, TactileButton } from "./design.js";
import { formatCountdown, formatPct } from "./format.js";
import { getStrings } from "./i18n.js";
import type { GlobalDashboardOpener } from "./speed-popover.js";
import { useAgentTelemetry, useDashboardPreferences } from "./use-telemetry.js";

function quotaBarColor(tone: "default" | "ok" | "warning" | "danger", idx: number): string {
  if (tone === "danger") return ACCENT.red;
  if (tone === "warning") return ACCENT.amber;
  if (tone === "ok") return ACCENT.emerald;
  return idx === 0 ? ACCENT.blue : ACCENT.slate;
}

export function QuotaPopoverBody(props: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  embedded?: boolean;
}) {
  // Explicitly opened Quota popover: allow foreground quota fetch for non-Antigravity agents
  const { data, refresh } = useAgentTelemetry(props.agentId, { allowInitialQuotaFetch: true });
  const { values: prefs } = useDashboardPreferences();
  return <QuotaPopoverView {...props} data={data} refresh={refresh} prefs={prefs} />;
}

export function QuotaPopoverView({
  agentId,
  workspaceId,
  theme,
  compact,
  close,
  openGlobalDashboard,
  embedded = false,
  data,
  refresh,
  prefs,
}: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  embedded?: boolean;
  data: SessionTelemetry | null;
  refresh: () => Promise<void>;
  prefs: DashboardSettings;
}) {
  const [refreshing, setRefreshing] = useState(false);

  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);
  const quota = data?.quota;

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refresh();
    } catch {
      // ignore transient refresh error
    } finally {
      setRefreshing(false);
    }
  };

  const bodyGap = ty.gap + 1;
  const pad = ty.pad + 1;

  const headerRow = (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5.5 }}>
        <Icon name="Clock" size={13.5} color={ACCENT.blue} />
        <Text style={{ fontSize: ty.section, fontWeight: "600", color: theme.colors.foreground }}>
          {t.quotaTitle}
        </Text>
      </View>
      {data?.provider ? (
        <ProviderDotLabel
          provider={data.provider}
          suffix={quota?.planLabel}
          theme={theme}
          fontSize={ty.sub}
        />
      ) : null}
    </View>
  );

  const bodySections = (
    <>

      {/* Unified V3 Hairline Quota Card */}
      {!quota?.available || quota.windows.length === 0 ? (
        <View
          style={{
            padding: ty.cardPad + 2,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Text style={{ fontSize: ty.body, color: theme.colors.foregroundMuted }}>
            {isAntigravityProvider(data?.provider) ? t.quotaDisabledAgy : t.quotaUnavailable}
          </Text>
        </View>
      ) : (
        <View
          style={{
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            overflow: "hidden",
          }}
        >
          {quota.windows.map((w, idx) => {
            const rem = w.remainingPct ?? (w.usedPct !== null ? Math.max(0, 100 - w.usedPct) : null);
            const used = w.usedPct ?? (rem !== null ? Math.max(0, 100 - rem) : null);
            const countdown = formatCountdown(w.resetsAt);
            const barColor = quotaBarColor(w.tone, idx);
            const numColor =
              w.tone === "danger"
                ? ACCENT.red
                : w.tone === "warning"
                  ? ACCENT.amber
                  : idx === 0
                    ? ACCENT.blue
                    : theme.colors.foreground;
            return (
              <View
                key={w.id}
                style={{
                  paddingHorizontal: ty.cardPad + 2,
                  paddingVertical: ty.cardPad + 1,
                  borderTopWidth: idx === 0 ? 0 : 1,
                  borderTopColor: theme.colors.border,
                  gap: 6,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={{ fontSize: ty.body + 0.5, fontWeight: "600", color: theme.colors.foreground }}>
                      {w.label}
                    </Text>
                    {countdown ? (
                      <View
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 1.5,
                          borderRadius: 999,
                          backgroundColor: theme.colors.surface2,
                        }}
                      >
                        <Text style={[{ fontSize: ty.micro, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                          {t.resetsIn(countdown)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[{ fontSize: ty.section + 4, fontWeight: "700", color: numColor }, TABULAR_NUMS]}>
                    {formatPct(rem, 0)}
                  </Text>
                </View>

                <SegmentedBar
                  height={5.5}
                  total={100}
                  trackColor={theme.colors.surface2}
                  segments={[{ key: w.id, value: rem ?? 0, color: barColor }]}
                />

                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={[{ fontSize: ty.micro, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                    {t.usedLabel} {formatPct(used, 0)}
                  </Text>
                  <Text style={[{ fontSize: ty.micro, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                    {t.remaining} {formatPct(rem, 0)}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      <Text style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted, lineHeight: 15 }}>
        {t.quotaScopeNote}
      </Text>
    </>
  );

  const footerRow = (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
      <Text numberOfLines={1} style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted, flex: 1 }}>
        {data?.modelLabel ?? "--"}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <TactileButton
          onPress={() => void handleRefresh()}
          disabled={refreshing}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 3.5,
            paddingHorizontal: 7.5,
            paddingVertical: 4,
            borderRadius: 6.5,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Icon name="RefreshCw" size={11} color={theme.colors.foreground} />
          <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foreground }}>
            {t.refresh}
          </Text>
        </TactileButton>
        <TactileButton
          onPress={() => {
            close();
            openGlobalDashboard(workspaceId, agentId, "global");
          }}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6.5,
            backgroundColor: ACCENT.blueSoft,
          }}
        >
          <Text style={{ fontSize: ty.sub, fontWeight: "600", color: ACCENT.blue }}>
            {t.viewDashboard}
          </Text>
        </TactileButton>
      </View>
    </View>
  );

  if (embedded) {
    return (
      <View style={{ backgroundColor: theme.colors.surface0, gap: bodyGap }}>
        {bodySections}
        <View style={{ height: 1, backgroundColor: theme.colors.border }} />
        {footerRow}
      </View>
    );
  }

  return (
    <View
      style={{
        width: compact ? "100%" : Math.min(358, ty.speedPopoverWidth + 14),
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
          paddingBottom: Math.max(7, bodyGap - 1),
        }}
      >
        {headerRow}
      </View>
      <ScrollView
        style={{ flexShrink: 1, minHeight: 0 }}
        contentContainerStyle={{
          paddingHorizontal: pad,
          paddingBottom: Math.max(8, bodyGap),
          gap: bodyGap,
        }}
      >
        {bodySections}
      </ScrollView>
      <View
        style={{
          flexShrink: 0,
          paddingHorizontal: pad,
          paddingTop: 8,
          paddingBottom: pad,
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
        }}
      >
        {footerRow}
      </View>
    </View>
  );
}

export function createQuotaPopover(openGlobalDashboard: GlobalDashboardOpener) {
  return function QuotaPopover(props: PluginComposerPillPopoverProps) {
    return (
      <QuotaPopoverBody
        agentId={props.agentId}
        workspaceId={props.workspaceId}
        theme={props.theme}
        compact={props.layout.compact}
        close={props.close}
        openGlobalDashboard={openGlobalDashboard}
      />
    );
  };
}
