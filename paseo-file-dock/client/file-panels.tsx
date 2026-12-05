import {
  useFileText,
  useFileUrl,
  type PluginFilePanelProps,
} from "@getpaseo/plugin/client";
import { DocumentFrame, Icon, Loading } from "@getpaseo/plugin/client/ui";
import { useEffect, useId, useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import type { FileDockStore } from "./dock-store";
import type { DockStrings } from "./i18n";
import { CodeViewer, CsvTableViewer } from "./preview-panel";
import { mountEmbeddedPreviewInSlot } from "./web";

function HtmlSourceViewer({
  file,
  theme,
  strings,
}: {
  file: PluginFilePanelProps["file"];
  theme: PluginFilePanelProps["theme"];
  strings: DockStrings;
}) {
  const textState = useFileText(file);
  if (textState.status === "ready") {
    return (
      <CodeViewer
        text={textState.text}
        language="html"
        truncated={false}
        theme={theme}
        strings={strings}
      />
    );
  }
  if (textState.status === "error") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
        <Text style={{ color: theme.colors.statusDanger }}>{textState.error.message}</Text>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Loading />
    </View>
  );
}

export function createHtmlFilePanel(store: FileDockStore) {
  return function HtmlFilePanel({ file, theme, workspaceId }: PluginFilePanelProps) {
    const [mode, setMode] = useState<"preview" | "source">("preview");
    const urlState = useFileUrl(file);
    const strings = store.getStrings();
    const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "_");
    const slotId = useMemo(
      () => `pfd-file-html-${instanceId}-${file.path.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
      [instanceId, file.path],
    );
    const readyUrl = urlState.status === "ready" ? urlState.url : null;

    useEffect(() => {
      if (Platform.OS !== "web" || mode !== "preview" || !readyUrl) return;
      return mountEmbeddedPreviewInSlot(slotId, readyUrl, "html", file.name);
    }, [slotId, mode, readyUrl, file.name]);

    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
          }}
        >
          <View style={{ flexDirection: "row", gap: 4 }}>
            {(["preview", "source"] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => setMode(m)}
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: mode === m ? theme.colors.surface0 : "transparent",
                  borderWidth: 1,
                  borderColor: mode === m ? theme.colors.border : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: mode === m ? "600" : "400",
                    color: mode === m ? theme.colors.foreground : theme.colors.foregroundMuted,
                  }}
                >
                  {m === "preview" ? strings.modePreview : strings.modeSource}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              onPress={() => void store.addFileToComposer(file.path, { workspaceId })}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, padding: 4 }}
            >
              <Icon name="Paperclip" size={14} color={theme.colors.accent} />
            </Pressable>
            <Pressable
              onPress={() => void store.revealInFinder(file.path, { workspaceId })}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, padding: 4 }}
            >
              <Icon name="FolderOpen" size={14} color={theme.colors.foregroundMuted} />
            </Pressable>
            <Pressable
              onPress={() => void store.openExternal(file.path, { workspaceId })}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, padding: 4 }}
            >
              <Icon name="ExternalLink" size={14} color={theme.colors.foregroundMuted} />
            </Pressable>
          </View>
        </View>

        {mode === "preview" ? (
          urlState.status === "loading" ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Loading />
            </View>
          ) : urlState.status === "error" ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
              <Text style={{ color: theme.colors.statusDanger }}>{urlState.error.message}</Text>
            </View>
          ) : Platform.OS === "web" ? (
            <View testID={slotId} style={{ flex: 1 }} />
          ) : (
            <DocumentFrame url={urlState.url} testID={slotId} />
          )
        ) : (
          <HtmlSourceViewer file={file} theme={theme} strings={strings} />
        )}
      </View>
    );
  };
}

export function createCsvFilePanel(store: FileDockStore) {
  return function CsvFilePanel({ file, theme, workspaceId }: PluginFilePanelProps) {
    const textState = useFileText(file);
    const strings = store.getStrings();

    if (textState.status === "loading") {
      return (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface0 }}>
          <Loading />
        </View>
      );
    }

    if (textState.status === "error") {
      return (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: theme.colors.surface0 }}>
          <Text style={{ color: theme.colors.statusDanger }}>
            {textState.error.message || strings.fileMissingTitle}
          </Text>
        </View>
      );
    }

    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 12,
            paddingVertical: 7,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
          }}
        >
          <Text numberOfLines={1} style={{ flex: 1, color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>
            {file.name}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable
              onPress={() => void store.addFileToComposer(file.path, { workspaceId })}
              style={{ padding: 4 }}
            >
              <Icon name="Paperclip" size={14} color={theme.colors.accent} />
            </Pressable>
            <Pressable
              onPress={() => void store.revealInFinder(file.path, { workspaceId })}
              style={{ padding: 4 }}
            >
              <Icon name="FolderOpen" size={14} color={theme.colors.foregroundMuted} />
            </Pressable>
          </View>
        </View>
        <CsvTableViewer
          text={textState.text}
          isTsv={file.extension === "tsv"}
          theme={theme}
          strings={strings}
        />
      </View>
    );
  };
}
