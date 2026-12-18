import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { copyText, Icon } from "@getpaseo/plugin/client/ui";
import { memo, useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";
import type { CompactToolCategory, CompactToolData } from "../shared/contracts";
import { getCopy } from "./i18n";
import { useCenterToast, type ChatNavigatorStore } from "./store";

function iconForCategory(category: CompactToolCategory): string {
  switch (category) {
    case "read":
      return "FileText";
    case "search":
      return "Search";
    case "shell":
      return "Terminal";
    case "edit":
    case "write":
      return "Pencil";
    case "fetch":
      return "Globe";
    case "other":
      return "Wrench";
  }
}

export function createCompactToolRenderer(store: ChatNavigatorStore) {
  const CompactToolRow = memo(function CompactToolRow({
    item,
    theme,
  }: PluginTimelineItemProps<CompactToolData>) {
    const data = item.data;
    const toast = useCenterToast(theme);
    const [expanded, setExpanded] = useState(false);

    const subscribeLocale = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getLocale = useCallback(() => store.getLocale(), []);
    const locale = useSyncExternalStore(subscribeLocale, getLocale);
    const copy = useMemo(() => getCopy(locale), [locale]);

    const iconName = useMemo(() => iconForCategory(data.category), [data.category]);
    const hasDetails = Boolean(
      data.inputPreview ||
        data.outputPreview ||
        (data.fullTarget && data.fullTarget !== data.target),
    );

    const handleCopy = (value: string) => {
      void copyText(value)
        .then(() => {
          toast.show(copy.toastCopied, { variant: "success", durationMs: 1600 });
        })
        .catch(() => {
          toast.error(copy.toastCopyFailed);
        });
    };

    const statusColor =
      data.status === "failed"
        ? theme.colors.statusDanger
        : data.status === "canceled"
          ? theme.colors.statusWarning
          : theme.colors.statusSuccess;

    return (
      <View
        style={{
          marginVertical: 1,
          borderRadius: expanded ? 8 : 5,
          borderWidth: expanded ? 1 : 0,
          borderColor: expanded ? theme.colors.border : "transparent",
          backgroundColor: expanded ? theme.colors.surface1 : "transparent",
          overflow: "hidden",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${data.badge} ${data.target}`}
          onPress={() => setExpanded((prev) => !prev)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: expanded ? 8 : 4,
            paddingVertical: expanded ? 4 : 2,
            borderRadius: 5,
            backgroundColor: pressed ? theme.colors.surface2 : "transparent",
          })}
        >
          <Icon name={iconName} size={12} color={theme.colors.foregroundMuted} />

          <Text
            style={{
              fontSize: 10,
              fontWeight: "600",
              letterSpacing: 0.3,
              color: theme.colors.foregroundMuted,
            }}
          >
            {data.badge}
          </Text>

          <Text
            numberOfLines={1}
            ellipsizeMode="middle"
            style={{
              flex: 1,
              fontSize: 12,
              color: theme.colors.foregroundMuted,
            }}
          >
            {data.target}
          </Text>

          {data.metric ? (
            <Text
              numberOfLines={1}
              style={{
                fontSize: 11,
                color: theme.colors.foregroundMuted,
              }}
            >
              {data.metric}
            </Text>
          ) : null}

          <View
            style={{
              width: 5,
              height: 5,
              borderRadius: 3,
              backgroundColor: statusColor,
            }}
          />

          <Icon
            name={expanded ? "ChevronDown" : "ChevronRight"}
            size={12}
            color={theme.colors.foregroundMuted}
          />
        </Pressable>

        {expanded ? (
          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
              paddingHorizontal: 10,
              paddingVertical: 8,
              gap: 8,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text
                selectable
                style={{
                  flex: 1,
                  minWidth: 0,
                  flexShrink: 1,
                  fontSize: 11,
                  fontWeight: "600",
                  color: theme.colors.foreground,
                }}
              >
                {data.toolName} · {data.fullTarget}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copy.compactCopyTarget}
                onPress={() => handleCopy(data.fullTarget)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 6,
                  paddingVertical: 3,
                  borderRadius: 5,
                  backgroundColor: theme.colors.surface2,
                }}
              >
                <Icon name="Copy" size={11} color={theme.colors.foregroundMuted} />
                <Text style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>
                  {copy.compactCopyTarget}
                </Text>
              </Pressable>
            </View>

            {data.inputPreview ? (
              <View style={{ gap: 3 }}>
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "700",
                    color: theme.colors.foregroundMuted,
                  }}
                >
                  {copy.compactInputLabel}
                </Text>
                <View
                  style={{
                    padding: 8,
                    borderRadius: 6,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  }}
                >
                  <Text
                    selectable
                    style={{
                      fontSize: 11,
                      lineHeight: 16,
                      color: theme.colors.foreground,
                    }}
                  >
                    {data.inputPreview}
                  </Text>
                </View>
              </View>
            ) : null}

            {data.outputPreview ? (
              <View style={{ gap: 3 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "700",
                      color: theme.colors.foregroundMuted,
                    }}
                  >
                    {copy.compactOutputLabel}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={copy.compactCopyOutput}
                    onPress={() => handleCopy(data.outputPreview ?? "")}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 5,
                      backgroundColor: theme.colors.surface2,
                    }}
                  >
                    <Icon name="Copy" size={11} color={theme.colors.foregroundMuted} />
                    <Text style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>
                      {copy.compactCopyOutput}
                    </Text>
                  </Pressable>
                </View>
                <View
                  style={{
                    padding: 8,
                    borderRadius: 6,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    maxHeight: 240,
                    overflow: "hidden",
                  }}
                >
                  <Text
                    selectable
                    numberOfLines={16}
                    style={{
                      fontSize: 11,
                      lineHeight: 16,
                      color: theme.colors.foreground,
                    }}
                  >
                    {data.outputPreview}
                  </Text>
                </View>
              </View>
            ) : null}

            {!hasDetails ? (
              <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
                {copy.compactEmptyDetail}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  });

  // Paseo's addTimelineRenderer checks `typeof Component === "function"`,
  // so expose a thin function component wrapping the memoized row.
  return function CompactToolRowRenderer(props: PluginTimelineItemProps<CompactToolData>) {
    return <CompactToolRow {...props} />;
  };
}
