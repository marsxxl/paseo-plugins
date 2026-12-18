import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text, View } from "react-native";
import type { DashboardLanguage } from "../shared/settings.js";
import { SegmentedControl } from "./charts.js";
import { CurrentSessionV4 } from "./current-session-v4.js";
import { ACCENT, getTypeScale, TactileButton } from "./design.js";
import { getStrings } from "./i18n.js";
import { SPEED_ICON } from "./icons.js";
import { useDashboardPreferences } from "./use-telemetry.js";

const NARROW_PANEL_BREAKPOINT = 680;

export function SessionDashboardContent({
  agentId,
  theme,
  compact,
  showHeader = true,
  onOpenGlobal,
}: {
  agentId: string;
  theme: PluginTheme;
  compact: boolean;
  showHeader?: boolean;
  onOpenGlobal?: () => void;
}) {
  const { values: prefs, update } = useDashboardPreferences();
  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);

  const langOptions: Array<{ value: DashboardLanguage; label: string }> = [
    { value: "en", label: "EN" },
    { value: "zh-CN", label: "简" },
    { value: "zh-TW", label: "繁" },
  ];

  return (
    <View style={{ gap: 14 }}>
      {showHeader ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <Icon icon={SPEED_ICON} size={15} color={ACCENT.blue} />
            <Text style={{ fontSize: ty.pageTitle, fontWeight: "700", color: theme.colors.foreground }}>
              {t.sidebarTitle}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 }}>
            {onOpenGlobal ? (
              <TactileButton
                onPress={onOpenGlobal}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7.5,
                  backgroundColor: ACCENT.blueSoft,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: ACCENT.blue }}>
                  {t.viewDashboard}
                </Text>
              </TactileButton>
            ) : null}
            <SegmentedControl
              options={langOptions}
              value={prefs.language}
              onChange={(next) => void update({ language: next })}
              theme={theme}
              compact
            />
          </View>
        </View>
      ) : null}

      <CurrentSessionV4 key={agentId} agentId={agentId} theme={theme} compact={compact} />
    </View>
  );
}

export function createSessionDashboardPanel(onOpenGlobal: (agentId: string) => void) {
  return function SessionDashboardPanel({ theme, layout, params }: PluginAgentPanelProps) {
    // Default to compact width so Paseo's minWidth: 340 right side panel renders cleanly on first frame,
    // and smoothly expands to the full multi-column V4 workspace when dragged wider (>= 680px).
    const [panelWidth, setPanelWidth] = useState<number>(layout.compact ? 360 : 420);
    const effectiveCompact = layout.compact || panelWidth < NARROW_PANEL_BREAKPOINT;

    return (
      <ScrollView
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 120 && Math.abs(w - panelWidth) >= 8) {
            setPanelWidth(w);
          }
        }}
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        contentContainerStyle={{
          padding: effectiveCompact ? 12 : 20,
          maxWidth: 1080,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <SessionDashboardContent
          agentId={params.agentId}
          theme={theme}
          compact={effectiveCompact}
          showHeader
          onOpenGlobal={() => onOpenGlobal(params.agentId)}
        />
      </ScrollView>
    );
  };
}
