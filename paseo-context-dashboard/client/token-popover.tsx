import type { PluginComposerPillPopoverProps } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import type { SessionTelemetry } from "../shared/contracts.js";
import type { CacheDisplayMode, DashboardSettings } from "../shared/settings.js";
import { SegmentedBar, SegmentedControl } from "./charts.js";
import {
  ACCENT,
  cacheHitTone,
  getTypeScale,
  ProviderDotLabel,
  TABULAR_NUMS,
  TactileButton,
  TintedPill,
} from "./design.js";
import { formatCompactTokens, formatMoney, formatPct } from "./format.js";
import { getStrings } from "./i18n.js";
import { TOKEN_DB_ICON } from "./icons.js";
import type { GlobalDashboardOpener } from "./speed-popover.js";
import { useAgentTelemetry, useDashboardPreferences } from "./use-telemetry.js";

export function TokenPopoverBody(props: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  embedded?: boolean;
}) {
  const { data, loading } = useAgentTelemetry(props.agentId, { includeTotalsSummary: true });
  const { values: prefs, update } = useDashboardPreferences();
  return <TokenPopoverView {...props} data={data} loading={loading} prefs={prefs} update={update} />;
}

export function TokenPopoverView({
  agentId,
  workspaceId,
  theme,
  compact,
  close,
  openGlobalDashboard,
  embedded = false,
  data,
  loading,
  prefs,
  update,
}: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  embedded?: boolean;
  data: SessionTelemetry | null;
  loading: boolean;
  prefs: DashboardSettings;
  update: (patch: Partial<DashboardSettings>) => Promise<void>;
}) {
  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);
  const isEn = prefs.language === "en";
  const isTw = prefs.language === "zh-TW";

  const tokens = data?.tokens;
  const ctx = data?.context;
  const total = tokens?.totalTokens ?? 0;
  const cacheRead = tokens?.cacheReadTokens ?? 0;
  const uncached = tokens?.uncachedInputTokens ?? 0;
  const cacheWrite = tokens?.cacheWriteTokens ?? 0;
  const output = tokens?.outputTokens ?? 0;
  const thinking = tokens?.thinkingTokens ?? 0;
  const hitRate = tokens?.cacheHitRatePct ?? null;
  const hitTone = cacheHitTone(hitRate);
  const savedUsd = tokens?.cacheSavingsUsd ?? null;
  const costUsd = tokens?.estimatedCostUsd ?? null;
  const requests = ctx?.requests ?? 0;
  const turns = Math.max(1, ctx?.turns ?? 1);
  const avgPerReq = requests > 0 ? Math.round(total / requests) : 0;
  const avgUncachedPerReq = requests > 0 ? Math.round(uncached / requests) : 0;
  const effPer1M =
    total > 0 && costUsd !== null && costUsd > 0 ? costUsd / (total / 1_000_000) : null;
  const costPerTurn = costUsd !== null && costUsd > 0 ? costUsd / turns : null;

  const grossUsd =
    costUsd !== null && savedUsd !== null && savedUsd > 0 ? costUsd + savedUsd : null;
  const savedPct =
    grossUsd && grossUsd > 0 && savedUsd !== null ? Math.round((savedUsd / grossUsd) * 100) : null;

  // Derive 4-way semantic attribution straight from existing context categories (0 extra RPC!)
  const cats = ctx?.categories ?? [];
  const catSum = cats.reduce((acc, c) => acc + c.tokens, 0);
  const toolTok = cats.find((c) => c.key === "tool_io")?.tokens ?? 0;
  const asstTok =
    (cats.find((c) => c.key === "assistant")?.tokens ?? 0) +
    (cats.find((c) => c.key === "messages")?.tokens ?? 0);
  const userTok = cats.find((c) => c.key === "user")?.tokens ?? 0;
  const fixedTok = Math.max(0, catSum - toolTok - asstTok - userTok);
  const hasAttr = catSum > 0 && (toolTok > 0 || asstTok > 0 || userTok > 0);
  const attrPct = (v: number) => (catSum > 0 ? Math.round((v / catSum) * 100) : 0);

  const pctOfTotal = (val: number) =>
    total > 0 ? `${Math.round((val / total) * 100)}%` : "0%";

  const modeOptions: Array<{ value: CacheDisplayMode; label: string }> = [
    { value: "total_only", label: t.modeTotalOnly },
    { value: "total_and_hit", label: t.modeTotalAndHit },
    { value: "hit_only", label: t.modeHitOnly },
  ];

  const bodyGap = Math.max(7.5, ty.gap - 0.5);

  const headerRow = (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5.5, flexShrink: 0 }}>
        <Icon icon={TOKEN_DB_ICON} size={13.5} color={ACCENT.blue} />
        <Text style={{ fontSize: ty.section, fontWeight: "600", color: theme.colors.foreground }}>
          {t.tokenCacheTitle}
        </Text>
      </View>
      {data?.provider ? (
        <ProviderDotLabel
          provider={data.provider}
          suffix={data.modelLabel}
          theme={theme}
          fontSize={ty.sub}
        />
      ) : null}
    </View>
  );

  const bodySections = (
    <>

      {/* Clean Full-Width Token & Cache Savings Hero */}
      <View
        style={{
          borderRadius: 11,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
          paddingHorizontal: 11,
          paddingVertical: 9.5,
          gap: 6,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5, flexShrink: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3 }}>
              <Text
                style={[
                  {
                    fontSize: ty.hero + 4,
                    fontWeight: "700",
                    letterSpacing: -0.8,
                    color: theme.colors.foreground,
                  },
                  TABULAR_NUMS,
                ]}
              >
                {loading && !data ? "--" : formatCompactTokens(total)}
              </Text>
              <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foregroundMuted }}>
                toks
              </Text>
            </View>
            {costUsd !== null ? (
              <Text
                style={[
                  { fontSize: ty.body + 1.5, fontWeight: "600", color: theme.colors.foregroundMuted },
                  TABULAR_NUMS,
                ]}
              >
                {formatMoney(costUsd, prefs.currency)}
              </Text>
            ) : null}
          </View>

          <TintedPill
            label={
              hitRate !== null
                ? `${isEn ? "Hit" : isTw ? "命中" : "命中"} ${formatPct(hitRate)}`
                : "--"
            }
            color={hitTone.fg}
            backgroundColor={hitTone.bg}
            fontSize={ty.micro + 0.5}
          />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <Text
            numberOfLines={1}
            style={[{ fontSize: ty.micro + 0.5, fontWeight: "600", color: ACCENT.emerald, flexShrink: 1 }, TABULAR_NUMS]}
          >
            {savedUsd !== null && savedUsd > 0
              ? `${t.cacheSaved} ~${formatMoney(savedUsd, prefs.currency)}${savedPct !== null && savedPct > 0 ? ` (${isEn ? `-${savedPct}%` : `省 ${savedPct}%`})` : ""}`
              : t.requestsCount(requests)}
          </Text>
          <Text
            numberOfLines={1}
            style={[{ fontSize: ty.micro + 0.3, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}
          >
            {effPer1M !== null ? `${formatMoney(effPer1M, prefs.currency)}/1M` : ""}
            {costPerTurn !== null ? `${effPer1M !== null ? " · " : ""}${formatMoney(costPerTurn, prefs.currency)}/${t.turnsSuffix}` : ""}
          </Text>
        </View>

        {/* Cost Paid vs List Price Savings Bar */}
        {grossUsd !== null && costUsd !== null ? (
          <View style={{ gap: 2.5 }}>
            <SegmentedBar
              height={4.5}
              trackColor={theme.colors.surface2}
              segments={[
                { key: "paid", value: Math.max(0.0001, costUsd), color: ACCENT.blue },
                { key: "saved", value: Math.max(0.0001, savedUsd ?? 0), color: ACCENT.emeraldSoft },
              ]}
            />
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={[{ fontSize: 9.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                {isEn ? "Net" : isTw ? "實付" : "实付"} {formatMoney(costUsd, prefs.currency)}
              </Text>
              <Text style={[{ fontSize: 9.5, color: ACCENT.emerald }, TABULAR_NUMS]}>
                {isEn ? "List" : "原价"} {formatMoney(grossUsd, prefs.currency)}
              </Text>
            </View>
          </View>
        ) : (
          <SegmentedBar
            height={4.5}
            trackColor={theme.colors.surface2}
            segments={[
              { key: "cache", value: cacheRead, color: ACCENT.blue },
              { key: "uncached", value: uncached, color: ACCENT.slateMid },
              { key: "output", value: output, color: ACCENT.emerald },
            ]}
          />
        )}
      </View>

      {/* Unified 3-Column Hairline Breakdown Card */}
      <View
        style={{
          borderRadius: 10,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
          flexDirection: "row",
          overflow: "hidden",
        }}
      >
        <TokenColumn
          dotColor={ACCENT.blue}
          label={t.cacheRead}
          value={formatCompactTokens(cacheRead)}
          sub={pctOfTotal(cacheRead)}
          subSize={ty.micro}
          valSize={ty.body + 1.5}
          pad={ty.cardPad}
          rightBorder
          theme={theme}
        />
        <TokenColumn
          dotColor={ACCENT.slateMid}
          label={t.uncachedInput}
          value={formatCompactTokens(uncached)}
          sub={
            cacheWrite > 0
              ? `+${formatCompactTokens(cacheWrite)}`
              : `${pctOfTotal(uncached)}${avgUncachedPerReq > 0 ? ` · ${formatCompactTokens(avgUncachedPerReq)}/次` : ""}`
          }
          subSize={ty.micro}
          valSize={ty.body + 1.5}
          pad={ty.cardPad}
          rightBorder
          theme={theme}
        />
        <TokenColumn
          dotColor={ACCENT.emerald}
          label={t.output}
          value={formatCompactTokens(output)}
          sub={thinking > 0 ? `${t.thinkingShort} ${formatCompactTokens(thinking)}` : pctOfTotal(output)}
          subSize={ty.micro}
          valSize={ty.body + 1.5}
          pad={ty.cardPad}
          theme={theme}
        />
      </View>

      {/* Semantic Token Attribution Strip (0 extra RPC!) */}
      {hasAttr ? (
        <View
          style={{
            borderRadius: 9.5,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            paddingHorizontal: 10,
            paddingVertical: 7.5,
            gap: 5,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foreground }}>
              {isEn ? "Where tokens went" : isTw ? "消耗去向歸因" : "消耗去向归因"}
            </Text>
            <Text style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              {t.requestsCount(requests)} · {t.avgPerRequest} {formatCompactTokens(avgPerReq)}
            </Text>
          </View>
          <SegmentedBar
            height={5}
            trackColor={theme.colors.surface2}
            segments={[
              { key: "tool", value: toolTok, color: ACCENT.teal },
              { key: "assistant", value: asstTok, color: ACCENT.blue },
              { key: "user", value: userTok, color: ACCENT.emerald },
              { key: "fixed", value: fixedTok, color: ACCENT.amber },
            ]}
          />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
            {[
              { lbl: `${isEn ? "Tools" : "工具"} ${attrPct(toolTok)}%`, col: ACCENT.teal },
              { lbl: `${isEn ? "Asst" : "助手"} ${attrPct(asstTok)}%`, col: ACCENT.blue },
              { lbl: `${isEn ? "User" : "用户"} ${attrPct(userTok)}%`, col: ACCENT.emerald },
              { lbl: `${isEn ? "Fixed" : "固定"} ${attrPct(fixedTok)}%`, col: ACCENT.amber },
            ].map((item) => (
              <View key={item.lbl} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <View style={{ width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: item.col }} />
                <Text numberOfLines={1} style={[{ fontSize: 9.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {item.lbl}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Compact Pill Display Mode Selector */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.pillFormatLabel}</Text>
        <SegmentedControl
          options={modeOptions}
          value={prefs.cacheDisplayMode}
          onChange={(next) => {
            void update({ cacheDisplayMode: next });
          }}
          theme={theme}
          compact
        />
      </View>
    </>
  );

  const footerRow = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ gap: 1 }}>
          <Text style={{ fontSize: ty.micro, color: theme.colors.foregroundMuted }}>{t.todayUsage}</Text>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3.5 }}>
            <Text style={[{ fontSize: ty.body + 0.5, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
              {formatCompactTokens(tokens?.todayTotalTokens ?? 0)}
            </Text>
            {(tokens?.todayEstimatedCostUsd ?? 0) > 0 ? (
              <Text style={[{ fontSize: ty.micro, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                {formatMoney(tokens?.todayEstimatedCostUsd ?? 0, prefs.currency)}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={{ gap: 1 }}>
          <Text style={{ fontSize: ty.micro, color: theme.colors.foregroundMuted }}>{t.monthUsage}</Text>
          <Text style={[{ fontSize: ty.body + 0.5, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
            {formatCompactTokens(tokens?.monthTotalTokens ?? 0)}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <TactileButton
          onPress={() => {
            close();
            openGlobalDashboard(workspaceId, agentId, "share");
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 3.5,
            paddingHorizontal: 7.5,
            paddingVertical: 4.5,
            borderRadius: 6.5,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Icon name="Receipt" size={11} color={theme.colors.foreground} />
          <Text style={{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foreground }}>
            {isEn ? "Receipt" : isTw ? "帳單" : "账单"}
          </Text>
        </TactileButton>
        <TactileButton
          onPress={() => {
            close();
            openGlobalDashboard(workspaceId, agentId, "global");
          }}
          style={{
            paddingHorizontal: 8.5,
            paddingVertical: 4.5,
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
        <View style={{ paddingTop: 7, borderTopWidth: 1, borderTopColor: theme.colors.border }}>
          {footerRow}
        </View>
      </View>
    );
  }

  return (
    <View
      style={{
        width: compact ? "100%" : Math.min(358, ty.popoverWidth + 12),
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
          paddingHorizontal: ty.pad,
          paddingTop: ty.pad,
          paddingBottom: Math.max(6, bodyGap - 0.5),
        }}
      >
        {headerRow}
      </View>
      <ScrollView
        style={{ flexShrink: 1, minHeight: 0 }}
        contentContainerStyle={{
          paddingHorizontal: ty.pad,
          paddingBottom: Math.max(8, bodyGap),
          gap: bodyGap,
        }}
      >
        {bodySections}
      </ScrollView>
      <View
        style={{
          flexShrink: 0,
          paddingHorizontal: ty.pad,
          paddingTop: 7.5,
          paddingBottom: ty.pad,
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

function TokenColumn({
  dotColor,
  label,
  value,
  sub,
  subSize,
  valSize,
  pad,
  rightBorder = false,
  theme,
}: {
  dotColor: string;
  label: string;
  value: string;
  sub: string;
  subSize: number;
  valSize: number;
  pad: number;
  rightBorder?: boolean;
  theme: PluginComposerPillPopoverProps["theme"];
}) {
  return (
    <View
      style={{
        flex: 1,
        paddingHorizontal: pad - 0.5,
        paddingVertical: pad - 1.5,
        borderRightWidth: rightBorder ? 1 : 0,
        borderRightColor: theme.colors.border,
        gap: 2,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <View style={{ width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: dotColor }} />
        <Text numberOfLines={1} style={{ fontSize: subSize, color: theme.colors.foregroundMuted, flex: 1 }}>
          {label}
        </Text>
      </View>
      <Text numberOfLines={1} style={[{ fontSize: valSize, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
        {value}
      </Text>
      <Text numberOfLines={1} style={[{ fontSize: subSize, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
        {sub}
      </Text>
    </View>
  );
}

export function createTokenPopover(openGlobalDashboard: GlobalDashboardOpener) {
  return function TokenPopover(props: PluginComposerPillPopoverProps) {
    return (
      <TokenPopoverBody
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
