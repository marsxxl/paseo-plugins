import {
  useFileText,
  useFileUrl,
  type PluginFilePanelProps,
} from "@getpaseo/plugin/client";
import { DocumentFrame, HtmlFrame, Icon, Loading } from "@getpaseo/plugin/client/ui";
import { useEffect, useId, useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useDockSnapshot, type FileDockStore } from "./dock-store";
import type { DockStrings } from "./i18n";
import { CodeViewer, CsvTableViewer } from "./preview-panel";
import { mountEmbeddedPreviewInSlot } from "./web";

const HAS_HTML_FRAME =
  typeof HtmlFrame === "function" || (typeof HtmlFrame === "object" && HtmlFrame !== null);

function NativeHtmlPreview({
  file,
  urlState,
  slotId,
  theme,
}: {
  file: PluginFilePanelProps["file"];
  urlState: ReturnType<typeof useFileUrl>;
  slotId: string;
  theme: PluginFilePanelProps["theme"];
}) {
  const textState = useFileText(file);

  if (HAS_HTML_FRAME) {
    if (textState.status === "ready") {
      return <HtmlFrame html={textState.text} fill testID={slotId} />;
    }
    if (textState.status === "loading") {
      return (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Loading />
        </View>
      );
    }
    if (urlState.status === "ready") {
      return <DocumentFrame url={urlState.url} testID={slotId} />;
    }
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
        <Text style={{ color: theme.colors.statusDanger }}>{textState.error.message}</Text>
      </View>
    );
  }

  if (urlState.status === "loading") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Loading />
      </View>
    );
  }
  if (urlState.status === "error") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
        <Text style={{ color: theme.colors.statusDanger }}>{urlState.error.message}</Text>
      </View>
    );
  }
  return <DocumentFrame url={urlState.url} testID={slotId} />;
}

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
    useDockSnapshot(store);
    const [mode, setMode] = useState<"preview" | "source">("preview");
    const urlState = useFileUrl(file);
    const strings = store.getStrings();
    const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "_");
    const slotId = useMemo(
      () => `pfd-file-html-${instanceId}-${file.path.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
      [instanceId, file.path],
    );
    const readyUrl = urlState.status === "ready" ? urlState.url : null;

    useEffect(
      () =>
        store.registerFilePanelSource({
          path: file.path,
          extension: file.extension,
          viewMode: mode,
        }),
      [file.path, file.extension, mode],
    );

    useEffect(() => {
      if (Platform.OS !== "web" || mode !== "preview" || !readyUrl) return;
      return mountEmbeddedPreviewInSlot(slotId, readyUrl, "html", file.name);
    }, [slotId, mode, readyUrl, file.name]);

    return (
      <View testID="pfd-preview-body" style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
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
          Platform.OS !== "web" ? (
            <NativeHtmlPreview file={file} urlState={urlState} slotId={slotId} theme={theme} />
          ) : urlState.status === "loading" ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Loading />
            </View>
          ) : urlState.status === "error" ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
              <Text style={{ color: theme.colors.statusDanger }}>{urlState.error.message}</Text>
            </View>
          ) : (
            <View testID={slotId} style={{ flex: 1 }} />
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
    useDockSnapshot(store);
    const textState = useFileText(file);
    const strings = store.getStrings();

    useEffect(
      () =>
        store.registerFilePanelSource({
          path: file.path,
          extension: file.extension,
          viewMode: "preview",
        }),
      [file.path, file.extension],
    );

    if (textState.status === "loading") {
      return (
        <View
          testID="pfd-preview-body"
          style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface0 }}
        >
          <Loading />
        </View>
      );
    }

    if (textState.status === "error") {
      return (
        <View
          testID="pfd-preview-body"
          style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: theme.colors.surface0 }}
        >
          <Text style={{ color: theme.colors.statusDanger }}>
            {textState.error.message || strings.fileMissingTitle}
          </Text>
        </View>
      );
    }

    return (
      <View testID="pfd-preview-body" style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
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

const HAS_DOCUMENT_FRAME =
  typeof DocumentFrame === "function" || (typeof DocumentFrame === "object" && DocumentFrame !== null);

export function createPdfFilePanel(store: FileDockStore) {
  return function PdfFilePanel({ file, theme, workspaceId }: PluginFilePanelProps) {
    useDockSnapshot(store);
    const urlState = useFileUrl(file);
    const strings = store.getStrings();

    useEffect(
      () =>
        store.registerFilePanelSource({
          path: file.path,
          extension: file.extension,
          viewMode: "preview",
        }),
      [file.path, file.extension],
    );

    if (!HAS_DOCUMENT_FRAME) {
      return (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
            {strings.binarySubtitle}
          </Text>
        </View>
      );
    }

    return (
      <View testID="pfd-preview-body" style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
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
            <Pressable
              onPress={() => void store.openExternal(file.path, { workspaceId })}
              style={{ padding: 4 }}
            >
              <Icon name="ExternalLink" size={14} color={theme.colors.foregroundMuted} />
            </Pressable>
          </View>
        </View>
        {urlState.status === "loading" ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Loading />
          </View>
        ) : urlState.status === "error" ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
            <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>
              {urlState.error.message}
            </Text>
          </View>
        ) : (
          <View style={{ flex: 1, minHeight: 0 }}>
            <DocumentFrame url={urlState.url} testID="pfd-pdf-document-frame" />
          </View>
        )}
      </View>
    );
  };
}
