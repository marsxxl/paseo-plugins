import type {
  PluginHandlerContext,
  PluginHookAgent,
  PluginSettings,
} from "@getpaseo/plugin/server";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import {
  retitleWorkspaceRpc,
  titleStyleSettings,
  type TitleStyleSettings,
} from "../shared/contracts";
import {
  resolvePresetPrompt,
  type StylePresetId,
  type TitleDetailId,
} from "../shared/title-presets";

type PaseoApi = PluginHandlerContext["paseo"];
type TitleStyleSettingsStore = PluginSettings<typeof titleStyleSettings.schema>;

const MAX_TITLE_CHARS = 80;
const PROMPT_SOURCE_MAX_CHARS = 600;
const GENERATE_TIMEOUT_MS = 30_000;
// A title change during the first 60 seconds after creation is Paseo's built-in
// English generator finishing rather than a manual rename by the user.
const BUILTIN_WINDOW_MS = 60_000;
const OUR_AGENT_TITLE = "会话标题生成";
const MAX_TRACKED_WORKSPACES = 500;
const MAX_CONCURRENT_BACKGROUND_NAMING = 2;
const MAX_MODEL_CANDIDATES = 5;
const MAX_HEAD_WALK_PAGES = 8;

const processed = new Set<string>();
const inFlight = new Set<string>();
const ourTitles = new Map<string, string>();
const activeBackgroundRuns = new Set<symbol>();
const activeBackgroundHandles = new Set<{ archive: () => Promise<unknown> }>();
let generationSeq = 0;
let namerDisposed = false;

interface PartialModel {
  provider: string;
  model?: string;
  thinkingOptionId?: string;
}

interface ResolvedModel {
  provider: string;
  model: string;
  thinkingOptionId?: string;
}

function markProcessed(workspaceId: string): void {
  processed.delete(workspaceId);
  processed.add(workspaceId);
  while (processed.size > MAX_TRACKED_WORKSPACES) {
    const oldest = processed.values().next().value;
    if (!oldest) break;
    processed.delete(oldest);
  }
}

function rememberOurTitle(workspaceId: string, title: string): void {
  ourTitles.delete(workspaceId);
  ourTitles.set(workspaceId, title);
  while (ourTitles.size > MAX_TRACKED_WORKSPACES) {
    const oldest = ourTitles.keys().next().value;
    if (!oldest) break;
    ourTitles.delete(oldest);
  }
}

export function activateTitleNamer(): void {
  namerDisposed = false;
  generationSeq += 1;
}

export function pruneArchivedWorkspace(workspaceId: string): void {
  const id = workspaceId.trim();
  if (!id) return;
  processed.delete(id);
  ourTitles.delete(id);
}

export function resetTitleNamerState(): void {
  namerDisposed = true;
  generationSeq += 1;
  processed.clear();
  inFlight.clear();
  ourTitles.clear();
  activeBackgroundRuns.clear();
  for (const handle of activeBackgroundHandles) {
    void handle.archive().catch(() => undefined);
  }
  activeBackgroundHandles.clear();
}

async function readCurrentSettings(
  settingsStore: TitleStyleSettingsStore,
): Promise<TitleStyleSettings> {
  try {
    const state = await settingsStore.read();
    if (state.status === "ready") {
      return state.values;
    }
    console.log(`[file-dock:title] invalid settings (${state.error}), falling back to defaults`);
  } catch (error) {
    console.log(`[file-dock:title] failed reading settings: ${String(error)}`);
  }
  return titleStyleSettings.schema.parse({});
}

function parseProviderModel(value: string): PartialModel | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const slashIndex = trimmed.indexOf("/");
  if (slashIndex === -1) {
    return { provider: trimmed };
  }
  const provider = trimmed.slice(0, slashIndex).trim();
  const model = trimmed.slice(slashIndex + 1).trim();
  if (!provider) return null;
  return { provider, model: model || undefined };
}

const FAST_TITLE_MODEL_RE = /(?:haiku|mini|flash|fast|nano|small|lite)/i;
const MEDIUM_TITLE_MODEL_RE = /(?:sonnet|4o(?!-mini)|gpt-5(?:\.\d+)?(?:-codex)?$)/i;
const ANTIGRAVITY_RE = /antigravity|(?:^|[^a-z0-9])agy\d*(?:$|[^a-z0-9])/i;

function pickFastestSafeModel(
  models: ReadonlyArray<{
    id: string;
    label?: string;
    description?: string;
    isDefault?: boolean;
    isSelectable?: boolean;
  }>,
  provider: string,
): { id: string } | null {
  const safe = models.filter(
    (m) =>
      m.id.trim().length > 0 &&
      !isAntigravityProvider(provider, m.id, m.label, m.description),
  );
  const selectable = safe.filter((m) => m.isSelectable !== false);
  const pool = selectable.length > 0 ? selectable : safe;
  return (
    pool.find((m) => FAST_TITLE_MODEL_RE.test(m.id)) ??
    pool.find((m) => MEDIUM_TITLE_MODEL_RE.test(m.id)) ??
    pool.find((m) => m.isDefault) ??
    pool[0] ??
    null
  );
}

async function resolveDefaultModelForProvider(
  paseo: PaseoApi,
  provider: string,
): Promise<string | null> {
  try {
    const res = await paseo.providers.listModels(provider);
    const models = res.models ?? [];
    const picked = pickFastestSafeModel(models, provider);
    return picked?.id.trim() || null;
  } catch (error) {
    console.log(`[file-dock:title] listModels(${provider}) failed: ${String(error)}`);
    return null;
  }
}

function isAntigravityProvider(
  provider: string | null | undefined,
  model?: string | null,
  ...extraFields: ReadonlyArray<string | null | undefined>
): boolean {
  const p = (provider ?? "").trim();
  const m = (model ?? "").trim();
  if (p && ANTIGRAVITY_RE.test(p)) {
    return true;
  }
  if (m && ANTIGRAVITY_RE.test(m)) {
    return true;
  }
  for (const field of extraFields) {
    const cleaned = (field ?? "").trim();
    if (cleaned && ANTIGRAVITY_RE.test(cleaned)) {
      return true;
    }
  }
  return false;
}

type ProviderSnapshotEntry = Awaited<
  ReturnType<PaseoApi["providers"]["snapshot"]>
>["entries"][number];

function isAntigravitySnapshotEntry(
  entry: ProviderSnapshotEntry | null | undefined,
  model?: string | null,
): boolean {
  if (!entry) return false;
  return isAntigravityProvider(entry.provider, model, entry.label, entry.description);
}

function readWorkspaceTitle(
  ws: { title?: string | null; name?: string | null } | null | undefined,
): string | null {
  const explicit = ws?.title?.trim();
  if (explicit) return explicit;
  const fallback = ws?.name?.trim();
  return fallback || null;
}

function isPlaceholderTitle(title: string | null): boolean {
  if (!title) return true;
  const normalized = title.trim().toLowerCase();
  return normalized === "" || normalized === "new workspace" || normalized === "untitled";
}

function findProviderEntry(
  entries: readonly ProviderSnapshotEntry[],
  provider: string,
): ProviderSnapshotEntry | undefined {
  const exact = entries.find((e) => e.provider === provider);
  if (exact) return exact;
  const lower = provider.toLowerCase();
  return entries.find((e) => e.provider.toLowerCase() === lower);
}

async function completeModel(
  paseo: PaseoApi,
  candidate: PartialModel | null,
  snapshotEntries: readonly ProviderSnapshotEntry[] | null,
): Promise<ResolvedModel | null> {
  const rawProvider = candidate?.provider?.trim();
  if (!rawProvider || isAntigravityProvider(rawProvider, candidate?.model)) return null;

  let provider = rawProvider;
  let snapshotEntry: ProviderSnapshotEntry | undefined;
  if (snapshotEntries && snapshotEntries.length > 0) {
    snapshotEntry = findProviderEntry(snapshotEntries, rawProvider);
    if (!snapshotEntry || !snapshotEntry.enabled || snapshotEntry.status !== "ready") {
      console.log(
        `[file-dock:title] skipping unavailable provider "${rawProvider}" (enabled=${String(snapshotEntry?.enabled ?? false)}, status=${String(snapshotEntry?.status ?? "missing")})`,
      );
      return null;
    }
    provider = snapshotEntry.provider;
    if (isAntigravitySnapshotEntry(snapshotEntry, candidate?.model)) return null;
  }

  const rawExplicitModel = candidate?.model?.trim();
  let explicitModel = rawExplicitModel;
  let explicitRejected = false;
  const availableModels = snapshotEntry?.models ?? [];
  if (explicitModel && availableModels.length > 0) {
    const matched =
      availableModels.find((m) => m.id.trim() === explicitModel) ??
      availableModels.find((m) => m.id.trim().toLowerCase() === explicitModel!.toLowerCase());
    if (
      matched &&
      matched.isSelectable !== false &&
      !isAntigravityProvider(provider, matched.id, matched.label, matched.description)
    ) {
      explicitModel = matched.id.trim();
    } else {
      console.warn(
        `[file-dock:title] configured model "${provider}/${explicitModel}" is ${
          matched ? "not selectable" : "not found in provider snapshot"
        }; falling back to preferred model`,
      );
      explicitModel = undefined;
      explicitRejected = true;
    }
  }
  const model =
    explicitModel ||
    pickFastestSafeModel(availableModels, provider)?.id.trim() ||
    (await resolveDefaultModelForProvider(paseo, provider));
  if (
    !model ||
    isAntigravityProvider(provider, model) ||
    isAntigravitySnapshotEntry(snapshotEntry, model)
  ) {
    return null;
  }
  return {
    provider,
    model,
    ...(!explicitRejected && candidate?.thinkingOptionId
      ? { thinkingOptionId: candidate.thinkingOptionId }
      : {}),
  };
}

function getFallbackProviderPriority(provider: string): number {
  const normalized = provider.trim().toLowerCase();
  if (
    normalized === "claude" ||
    normalized.startsWith("claude-") ||
    normalized.startsWith("anthropic")
  ) {
    return 0;
  }
  if (
    normalized === "codex" ||
    normalized.startsWith("codex-") ||
    normalized === "openai"
  ) {
    return 1;
  }
  if (
    normalized === "muse" ||
    normalized === "hoplite" ||
    normalized === "hermes" ||
    normalized === "fx" ||
    normalized === "goose"
  ) {
    return 2;
  }
  return 3;
}

async function resolveSafeNonAntigravityFallbacks(
  paseo: PaseoApi,
  preloadedEntries?: readonly ProviderSnapshotEntry[] | null,
): Promise<ResolvedModel[]> {
  try {
    const entries = preloadedEntries ?? (await paseo.providers.snapshot()).entries;
    // Only pick enabled AND ready non-Antigravity providers for background auto-titling.
    // Prefer lightweight Claude/Codex fast models before other non-Antigravity builtin providers.
    const eligibleEntries = entries
      .filter(
        (entry) =>
          entry.enabled &&
          entry.status === "ready" &&
          !isAntigravitySnapshotEntry(entry) &&
          (entry.models?.length ?? 0) > 0,
      )
      .sort(
        (a, b) =>
          getFallbackProviderPriority(a.provider) - getFallbackProviderPriority(b.provider),
      );
    const results: ResolvedModel[] = [];
    for (const entry of eligibleEntries) {
      const picked = pickFastestSafeModel(entry.models ?? [], entry.provider);
      if (picked?.id && !isAntigravitySnapshotEntry(entry, picked.id)) {
        results.push({ provider: entry.provider, model: picked.id });
      }
    }
    return results;
  } catch {
    return [];
  }
}

async function resolveModelCandidates(
  paseo: PaseoApi,
  override: string,
  fallbackProvider?: string | null,
  fallbackModel?: string | null,
): Promise<ResolvedModel[]> {
  // Antigravity Safety Guard (Rule #1): NEVER spawn hidden background Antigravity sessions for auto-titling.
  const snapshotEntries = await paseo.providers
    .snapshot()
    .then((snap) => snap.entries)
    .catch(() => null);

  const candidates: ResolvedModel[] = [];
  const seen = new Set<string>();
  const pushCandidate = (resolved: ResolvedModel | null) => {
    if (!resolved || candidates.length >= MAX_MODEL_CANDIDATES) return;
    if (isAntigravityProvider(resolved.provider, resolved.model)) return;
    const key = `${resolved.provider.toLowerCase()}/${resolved.model.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(resolved);
  };

  const fromOverride = parseProviderModel(override);
  if (fromOverride && !isAntigravityProvider(fromOverride.provider, fromOverride.model)) {
    pushCandidate(await completeModel(paseo, fromOverride, snapshotEntries));
    if (fromOverride.model) {
      pushCandidate(
        await completeModel(paseo, { provider: fromOverride.provider }, snapshotEntries),
      );
    }
  }

  try {
    const { config } = await paseo.config.get();
    const raw = config as {
      metadataGeneration?: { providers?: PartialModel[] };
      agents?: { metadataGeneration?: { providers?: PartialModel[] } };
    };
    const configuredList =
      raw.metadataGeneration?.providers ?? raw.agents?.metadataGeneration?.providers ?? [];
    for (const entry of configuredList) {
      if (candidates.length >= MAX_MODEL_CANDIDATES) break;
      if (!entry?.provider || isAntigravityProvider(entry.provider, entry.model)) continue;
      pushCandidate(await completeModel(paseo, entry, snapshotEntries));
    }
  } catch (error) {
    console.log(`[file-dock:title] failed reading daemon config: ${String(error)}`);
  }

  if (
    candidates.length < MAX_MODEL_CANDIDATES &&
    fallbackProvider &&
    !isAntigravityProvider(fallbackProvider, fallbackModel)
  ) {
    pushCandidate(
      await completeModel(
        paseo,
        {
          provider: fallbackProvider,
          model: fallbackModel ?? undefined,
        },
        snapshotEntries,
      ),
    );
  }

  if (candidates.length < MAX_MODEL_CANDIDATES) {
    const safeFallbacks = await resolveSafeNonAntigravityFallbacks(paseo, snapshotEntries);
    for (const fb of safeFallbacks) {
      pushCandidate(fb);
    }
  }

  return candidates;
}

function extractFirstUserMessageFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as {
    entries?: Array<{ item?: { type?: string; text?: string } }>;
    items?: Array<{ type?: string; text?: string }>;
  };
  if (Array.isArray(record.entries)) {
    for (const entry of record.entries) {
      const item = entry?.item;
      if (item?.type === "user_message" && typeof item.text === "string" && item.text.trim()) {
        return item.text.trim().slice(0, PROMPT_SOURCE_MAX_CHARS);
      }
    }
  }
  if (Array.isArray(record.items)) {
    for (const item of record.items) {
      if (item?.type === "user_message" && typeof item.text === "string" && item.text.trim()) {
        return item.text.trim().slice(0, PROMPT_SOURCE_MAX_CHARS);
      }
    }
  }
  return null;
}

async function fetchFirstUserMessage(
  paseo: PaseoApi,
  agentId: string,
): Promise<string | null> {
  try {
    const timeline = paseo.agents.ref(agentId).timeline;
    const tail = await timeline.refetch({ direction: "tail", limit: 50 });

    if (tail.hasOlder && tail.epoch) {
      // Request strictly from the head (seq 0, non-negative integer cursor) rather than tail.window.minSeq - 1.
      try {
        const head = await timeline.refetch({
          direction: "after",
          cursor: { epoch: tail.epoch, seq: 0 },
          limit: 50,
        });
        if (!head.staleCursor && !head.gap && !head.error) {
          // Handle 0-based sequences where seq 0 precedes the exclusive "after" cursor { seq: 0 }.
          if (head.hasOlder && head.startCursor && head.startCursor.seq <= 1) {
            try {
              const earliest = await timeline.refetch({
                direction: "before",
                cursor: head.startCursor,
                limit: 10,
              });
              const fromZero = extractFirstUserMessageFromPayload(earliest);
              if (fromZero) return fromZero;
            } catch {
              // Ignore and check head entries below.
            }
          }
          const fromHead = extractFirstUserMessageFromPayload(head);
          if (fromHead && (!head.hasOlder || (head.startCursor?.seq ?? 0) <= 1)) {
            return fromHead;
          }
        }
      } catch {
        // Fall through to bounded backward walk from tail.startCursor.
      }

      // Bounded backward pagination fallback if forward head cursor was unavailable or compacted.
      let cursor = tail.startCursor;
      let earliestMessage: string | null = null;
      for (let pageIdx = 0; cursor && pageIdx < MAX_HEAD_WALK_PAGES; pageIdx += 1) {
        try {
          const older = await timeline.refetch({
            direction: "before",
            cursor,
            limit: 100,
          });
          if (older.staleCursor || older.error) break;
          const found = extractFirstUserMessageFromPayload(older);
          if (found) earliestMessage = found;
          if (!older.hasOlder || !older.startCursor || older.startCursor.seq >= cursor.seq) {
            break;
          }
          cursor = older.startCursor;
        } catch {
          break;
        }
      }
      if (earliestMessage) return earliestMessage;
    }

    return extractFirstUserMessageFromPayload(tail);
  } catch {
    // Timeline may not be populated immediately at agent creation time.
  }
  return null;
}

async function findPrimaryAgentInWorkspace(
  paseo: PaseoApi,
  workspaceId: string,
): Promise<{ id: string; provider: string; model: string | null; title: string | null } | null> {
  try {
    const result = await paseo.agents.list({
      scope: "active",
      includeBackground: false,
      filter: { workspaceId },
      page: { limit: 100 },
    });
    const candidates = result.entries
      .map((entry) => entry.agent)
      .filter(
        (agent) =>
          agent.workspaceId === workspaceId &&
          !agent.background &&
          !agent.labels?.["paseo.parent-agent-id"] &&
          agent.title !== OUR_AGENT_TITLE,
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const primary = candidates[0];
    if (!primary) return null;
    return {
      id: primary.id,
      provider: primary.provider,
      model: primary.model ?? primary.runtimeInfo?.model ?? null,
      title: primary.title ?? null,
    };
  } catch {
    return null;
  }
}

async function hasEarlierAgentInWorkspace(
  paseo: PaseoApi,
  workspaceId: string,
  currentAgentId: string,
): Promise<boolean> {
  try {
    const result = await paseo.agents.list({
      scope: "active",
      includeBackground: false,
      filter: { workspaceId },
      page: { limit: 100 },
    });
    const wsAgents = result.entries
      .map((entry) => entry.agent)
      .filter(
        (agent) =>
          agent.workspaceId === workspaceId &&
          !agent.background &&
          !agent.labels?.["paseo.parent-agent-id"] &&
          agent.title !== OUR_AGENT_TITLE,
      );
    const current = wsAgents.find((a) => a.id === currentAgentId);
    const others = wsAgents.filter((a) => a.id !== currentAgentId);
    if (others.length === 0) return false;
    if (!current) return true;
    return others.some((a) => a.createdAt < current.createdAt);
  } catch {
    return false;
  }
}

function extractTitle(text: string | null): string | null {
  if (!text) return null;
  const cleaned = text.trim();
  const unfenced = cleaned.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim();

  try {
    const parsed = JSON.parse(unfenced) as { title?: unknown };
    if (typeof parsed.title === "string" && parsed.title.trim()) {
      return parsed.title.trim();
    }
  } catch {
    // Not strict JSON; try regex and plain-line fallback below.
  }

  const jsonMatch = unfenced.match(/"title"\s*:\s*"([^"]+)"/);
  if (jsonMatch?.[1]) {
    return jsonMatch[1].trim();
  }

  const line = unfenced
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .find(Boolean);
  return line ? line.replace(/^["'“”‘’`\s]+|["'“”‘’`\s]+$/g, "") || null : null;
}

function sanitizeTitle(title: string): string | null {
  const oneLine = title
    .replace(/\s+/g, " ")
    .replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "")
    .trim()
    .slice(0, MAX_TITLE_CHARS)
    .trim();
  return oneLine || null;
}

type GenerateTitleAttempt =
  | { readonly kind: "done"; readonly title: string | null }
  | { readonly kind: "create_failed"; readonly error: unknown }
  | { readonly kind: "turn_failed"; readonly error: unknown }
  | { readonly kind: "aborted" };

async function generateTitle(
  paseo: PaseoApi,
  workspaceId: string,
  model: ResolvedModel,
  sourcePrompt: string,
  instructions: string,
  runSeq: number,
  extraHint?: string,
): Promise<GenerateTitleAttempt> {
  // Final hard assertion guard (Antigravity Safety Rule #1):
  // NEVER spawn hidden background Antigravity/agy sessions under any circumstances.
  if (isAntigravityProvider(model.provider, model.model)) {
    console.log(
      `[file-dock:title] BLOCKED background title generation on Antigravity target: ${model.provider}/${model.model}`,
    );
    return { kind: "done", title: null };
  }

  if (namerDisposed || runSeq !== generationSeq) {
    return { kind: "aborted" };
  }

  if (activeBackgroundRuns.size >= MAX_CONCURRENT_BACKGROUND_NAMING) {
    console.log(
      `[file-dock:title] skipping background naming: concurrency limit (${MAX_CONCURRENT_BACKGROUND_NAMING}) reached`,
    );
    return { kind: "aborted" };
  }

  const promptLines = [
    "Generate a clear, distinct workspace title for the user request below.",
    "Always obey the exact language, length, and formatting specified in the naming rules below, independent of any host or client UI locale.",
    "",
    "Naming rules:",
    instructions,
  ];
  if (extraHint?.trim()) {
    promptLines.push("", `Additional preference: ${extraHint.trim()}`);
  }
  promptLines.push(
    "",
    "User request:",
    '"""',
    sourcePrompt.slice(0, PROMPT_SOURCE_MAX_CHARS),
    '"""',
    "",
    '只返回 JSON，格式：{"title": "…"}，不要输出任何其他文字。',
  );

  const runToken = Symbol("title-gen");
  activeBackgroundRuns.add(runToken);
  let lastMessage: string | null = null;
  let handle: Awaited<ReturnType<ReturnType<PaseoApi["workspaces"]["ref"]>["agents"]["create"]>> | null = null;
  try {
    if (namerDisposed || runSeq !== generationSeq) {
      return { kind: "aborted" };
    }
    const providerSpec = `${model.provider}/${model.model}`;
    if (isAntigravityProvider(providerSpec, model.model)) {
      console.log(`[file-dock:title] BLOCKED Antigravity provider spec: ${providerSpec}`);
      return { kind: "done", title: null };
    }

    try {
      handle = await paseo.workspaces.ref(workspaceId).agents.create({
        config: {
          provider: providerSpec,
          ...(model.thinkingOptionId ? { thinkingOptionId: model.thinkingOptionId } : {}),
        },
        title: OUR_AGENT_TITLE,
        prompt: promptLines.join("\n"),
        background: true,
      });
    } catch (error) {
      return { kind: "create_failed", error };
    }

    // Guard dispose/reload race that occurred while agents.create() was awaiting:
    // skip waitForFinish(30_000) and let finally archive the newly created handle immediately.
    if (namerDisposed || runSeq !== generationSeq) {
      return { kind: "aborted" };
    }
    activeBackgroundHandles.add(handle);

    let result: Awaited<ReturnType<typeof handle.waitForFinish>>;
    try {
      result = await handle.waitForFinish(GENERATE_TIMEOUT_MS);
    } catch (error) {
      return { kind: "turn_failed", error };
    }
    lastMessage = result.lastMessage;
    if (result.status !== "idle") {
      const detail = `status ${result.status}${result.error ? `: ${result.error}` : ""}`;
      console.log(`[file-dock:title] generation ended with ${detail}`);
      return { kind: "turn_failed", error: new Error(detail) };
    }
  } finally {
    activeBackgroundRuns.delete(runToken);
    if (handle) {
      activeBackgroundHandles.delete(handle);
      await handle.archive().catch((error) => {
        console.log(`[file-dock:title] archiving generator failed: ${String(error)}`);
      });
    }
  }

  if (namerDisposed || runSeq !== generationSeq) {
    return { kind: "aborted" };
  }

  return { kind: "done", title: sanitizeTitle(extractTitle(lastMessage) ?? "") };
}

function isWorkspaceUnavailableForNaming(
  snapshot: Awaited<ReturnType<ReturnType<PaseoApi["workspaces"]["ref"]>["refresh"]>>,
): boolean {
  if (!snapshot) return true;
  if (snapshot.archivingAt) return true;
  if ("archivedAt" in snapshot && Boolean((snapshot as { archivedAt?: string | null }).archivedAt)) {
    return true;
  }
  return false;
}

async function generateTitleWithFallback(
  paseo: PaseoApi,
  workspaceId: string,
  candidates: readonly ResolvedModel[],
  sourcePrompt: string,
  instructions: string,
  runSeq: number,
  logPrefix: string,
  extraHint?: string,
): Promise<string | null> {
  let lastCreateError: unknown = null;
  let hadRuntimeAttempt = false;
  for (const model of candidates) {
    if (namerDisposed || runSeq !== generationSeq) return null;
    // Antigravity Safety Guard (Rule #1): never attempt background naming on Antigravity.
    if (isAntigravityProvider(model.provider, model.model)) continue;
    // Re-check workspace liveness before spawning each candidate so archiving/deleting a workspace
    // mid-fallback never creates an orphan background naming agent inside an archived workspace.
    const liveWs = await paseo.workspaces.ref(workspaceId).refresh().catch(() => null);
    if (namerDisposed || runSeq !== generationSeq) return null;
    if (isWorkspaceUnavailableForNaming(liveWs)) {
      console.log(
        `[file-dock:title] aborting ${workspaceId}: workspace became archived/unavailable before ${model.provider}/${model.model}`,
      );
      return null;
    }
    console.log(`${logPrefix} model=${model.provider}/${model.model}`);
    const attempt = await generateTitle(
      paseo,
      workspaceId,
      model,
      sourcePrompt,
      instructions,
      runSeq,
      extraHint,
    );
    if (attempt.kind === "aborted") return null;
    if (attempt.kind === "done" && attempt.title) return attempt.title;
    if (attempt.kind === "done") {
      hadRuntimeAttempt = true;
      console.log(
        `[file-dock:title] empty title from ${model.provider}/${model.model}, trying next candidate`,
      );
      continue;
    }
    if (attempt.kind === "turn_failed") {
      hadRuntimeAttempt = true;
      console.log(
        `[file-dock:title] turn failed for ${model.provider}/${model.model}, trying next candidate: ${
          attempt.error instanceof Error ? attempt.error.message : String(attempt.error)
        }`,
      );
      continue;
    }
    lastCreateError = attempt.error;
    console.log(
      `[file-dock:title] agents.create failed for ${model.provider}/${model.model}, trying next candidate: ${
        attempt.error instanceof Error ? attempt.error.message : String(attempt.error)
      }`,
    );
  }
  if (lastCreateError !== null && !hadRuntimeAttempt) {
    throw lastCreateError;
  }
  return null;
}

export async function nameWorkspace(
  paseo: PaseoApi,
  settingsStore: TitleStyleSettingsStore,
  agent: PluginHookAgent,
  createdAt: number,
): Promise<void> {
  const workspaceId = agent.workspaceId;
  if (
    namerDisposed ||
    !workspaceId ||
    agent.background ||
    agent.parentAgentId ||
    agent.title === OUR_AGENT_TITLE
  ) {
    return;
  }
  if (processed.has(workspaceId) || inFlight.has(workspaceId)) {
    return;
  }

  const runSeq = generationSeq;
  const isStale = () => namerDisposed || runSeq !== generationSeq;

  inFlight.add(workspaceId);
  try {
    const settings = await readCurrentSettings(settingsStore);
    if (isStale() || !settings.enabled) return;

    // Skip auto-naming when adding an agent to an existing workspace (e.g. after daemon restart).
    if (await hasEarlierAgentInWorkspace(paseo, workspaceId, agent.id)) {
      if (!isStale()) markProcessed(workspaceId);
      console.log(`[file-dock:title] skipping ${workspaceId}: existing workspace already has earlier agent`);
      return;
    }
    if (isStale()) return;

    const ws = paseo.workspaces.ref(workspaceId);
    const wsSnapshot = await ws.refresh();
    if (isStale()) return;
    if (isWorkspaceUnavailableForNaming(wsSnapshot)) {
      markProcessed(workspaceId);
      console.log(`[file-dock:title] skipping ${workspaceId}: workspace is archived or unavailable`);
      return;
    }

    const wsCreatedMs = wsSnapshot?.createdAt ? Date.parse(wsSnapshot.createdAt) : Number.NaN;
    const existingExplicitTitle = wsSnapshot?.title?.trim() || null;
    if (
      existingExplicitTitle &&
      !isPlaceholderTitle(existingExplicitTitle) &&
      Number.isFinite(wsCreatedMs) &&
      createdAt - wsCreatedMs >= BUILTIN_WINDOW_MS
    ) {
      markProcessed(workspaceId);
      console.log(
        `[file-dock:title] skipping ${workspaceId}: existing workspace already titled ("${existingExplicitTitle}")`,
      );
      return;
    }

    const refreshed =
      !agent.title || !settings.model.trim()
        ? await paseo.agents.ref(agent.id).refresh().catch(() => null)
        : null;
    if (isStale()) return;

    let provisional = agent.title ?? refreshed?.agent.title ?? null;
    const fallbackModel = refreshed?.agent.model ?? refreshed?.agent.runtimeInfo?.model ?? null;
    let firstMessage = await fetchFirstUserMessage(paseo, agent.id);
    if (isStale()) return;

    // At `agent.create.after`, the initial prompt may still be flushing into the timeline.
    // Wait briefly and retry once when both firstMessage and provisional title are empty.
    if (!firstMessage && !provisional) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      if (isStale()) return;
      firstMessage = await fetchFirstUserMessage(paseo, agent.id);
      if (isStale()) return;
      if (!firstMessage) {
        const retried = await paseo.agents.ref(agent.id).refresh().catch(() => null);
        if (isStale()) return;
        provisional = retried?.agent.title ?? null;
      }
    }

    const sourcePrompt = firstMessage ?? provisional;
    if (!sourcePrompt) {
      console.log(`[file-dock:title] skipping ${workspaceId}: no initial prompt found`);
      return;
    }

    const initialWorkspaceName = wsSnapshot?.name?.trim() || null;
    const titleAtStart = readWorkspaceTitle(wsSnapshot);
    const candidates = await resolveModelCandidates(
      paseo,
      settings.model,
      agent.provider,
      fallbackModel,
    );
    if (isStale()) return;
    if (candidates.length === 0) {
      console.log("[file-dock:title] no model available for title generation");
      return;
    }

    const instructions = resolvePresetPrompt(
      settings.preset,
      settings.detail,
      settings.customInstructions,
    );

    const generated = await generateTitleWithFallback(
      paseo,
      workspaceId,
      candidates,
      sourcePrompt,
      instructions,
      runSeq,
      `[file-dock:title] generating workspace=${workspaceId} preset=${settings.preset} detail=${settings.detail}`,
    );
    if (isStale()) return;
    if (!generated) {
      console.log("[file-dock:title] model returned no usable title");
      return;
    }

    const latestWs = await ws.refresh();
    if (isStale()) return;
    if (isWorkspaceUnavailableForNaming(latestWs)) {
      markProcessed(workspaceId);
      console.log(
        `[file-dock:title] skipping write for ${workspaceId}: workspace was archived during generation`,
      );
      return;
    }
    const currentExplicitTitle = latestWs?.title?.trim() || null;
    const current = readWorkspaceTitle(latestWs);
    if (current === generated) {
      markProcessed(workspaceId);
      return;
    }
    const unchanged =
      currentExplicitTitle === null ||
      current === titleAtStart ||
      current === initialWorkspaceName ||
      current === provisional ||
      current === ourTitles.get(workspaceId);
    // Paseo often pre-populates `workspace.title` with a provisional title (e.g. the raw prompt
    // or default workspace name) before its built-in title generator replaces `workspace.title`
    // (~1-5s later) without updating `agent.title`. Treat any title transition within
    // BUILTIN_WINDOW_MS of agent creation as Paseo's built-in naming landing rather than a
    // manual user rename so our configured Chinese title reliably overrides it.
    const builtInAutoLanded = Date.now() - createdAt < BUILTIN_WINDOW_MS;
    if (!unchanged && !builtInAutoLanded) {
      markProcessed(workspaceId);
      console.log(
        `[file-dock:title] workspace renamed by user (start="${existingExplicitTitle ?? "(null)"}", current="${current}"), skipping`,
      );
      return;
    }

    await ws.setTitle(generated);
    if (!isStale()) {
      rememberOurTitle(workspaceId, generated);
      markProcessed(workspaceId);
    }
    console.log(
      `[file-dock:title] "${current ?? "(untitled)"}" -> "${generated}" (start="${existingExplicitTitle ?? "(null)"}")`,
    );
  } catch (error) {
    console.log(
      `[file-dock:title] failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    if (runSeq === generationSeq) {
      inFlight.delete(workspaceId);
    }
  }
}

export async function retitleWorkspace(
  paseo: PaseoApi,
  settingsStore: TitleStyleSettingsStore,
  input: RpcInput<typeof retitleWorkspaceRpc>,
): Promise<RpcOutput<typeof retitleWorkspaceRpc>> {
  const { workspaceId, agentId, hint } = input;
  if (namerDisposed) {
    throw new Error("标题生成服务已停用，请稍后重试。");
  }
  if (inFlight.has(workspaceId)) {
    throw new Error("该工作区正在生成标题，请稍候再试。");
  }

  const runSeq = generationSeq;
  const isStale = () => namerDisposed || runSeq !== generationSeq;

  inFlight.add(workspaceId);
  try {
    const settings = await readCurrentSettings(settingsStore);
    if (isStale()) {
      throw new Error("插件已重载，本次重命名已取消。");
    }

    const activePreset: StylePresetId = input.preset ?? settings.preset;
    const activeDetail: TitleDetailId = input.detail ?? settings.detail;
    const instructions = resolvePresetPrompt(
      activePreset,
      activeDetail,
      settings.customInstructions,
    );

    const ws = paseo.workspaces.ref(workspaceId);
    const wsSnapshot = await ws.refresh();
    if (isStale()) {
      throw new Error("插件已重载，本次重命名已取消。");
    }
    if (isWorkspaceUnavailableForNaming(wsSnapshot)) {
      throw new Error("该工作区已归档或不可用，无法重命名。");
    }
    const currentTitle = readWorkspaceTitle(wsSnapshot);

    let fallbackProvider: string | null = null;
    let fallbackModel: string | null = null;
    let sourcePrompt: string | null = null;

    if (agentId) {
      sourcePrompt = await fetchFirstUserMessage(paseo, agentId);
      const snapshot = await paseo.agents.ref(agentId).refresh().catch(() => null);
      fallbackProvider = snapshot?.agent.provider ?? null;
      fallbackModel = snapshot?.agent.model ?? snapshot?.agent.runtimeInfo?.model ?? null;
      if (!sourcePrompt) {
        sourcePrompt = snapshot?.agent.title ?? null;
      }
    }

    if (!sourcePrompt || !fallbackProvider) {
      const primary = await findPrimaryAgentInWorkspace(paseo, workspaceId);
      if (primary) {
        if (!fallbackProvider) {
          fallbackProvider = primary.provider;
          fallbackModel = primary.model;
        } else if (!fallbackModel && primary.provider === fallbackProvider) {
          fallbackModel = primary.model;
        }
        if (!sourcePrompt) {
          sourcePrompt = (await fetchFirstUserMessage(paseo, primary.id)) ?? primary.title;
        }
      }
    }
    if (isStale()) {
      throw new Error("插件已重载，本次重命名已取消。");
    }

    sourcePrompt = sourcePrompt ?? currentTitle;
    if (!sourcePrompt) {
      throw new Error("未找到可用于总结标题的对话内容。");
    }

    const candidates = await resolveModelCandidates(
      paseo,
      settings.model,
      fallbackProvider,
      fallbackModel,
    );
    if (isStale()) {
      throw new Error("插件已重载，本次重命名已取消。");
    }
    if (candidates.length === 0) {
      throw new Error("未找到可用的安全命名模型，请在插件设置中填写非 Antigravity 模型。");
    }

    const generated = await generateTitleWithFallback(
      paseo,
      workspaceId,
      candidates,
      sourcePrompt,
      instructions,
      runSeq,
      `[file-dock:title] retitle workspace=${workspaceId} preset=${activePreset} detail=${activeDetail}`,
      hint,
    );
    if (isStale()) {
      throw new Error("插件已重载，本次重命名已取消。");
    }
    if (!generated) {
      throw new Error("模型未返回有效标题（或后台命名并发已满），请重试。");
    }

    const latestWs = await ws.refresh();
    if (isStale()) {
      throw new Error("插件已重载，本次重命名已取消。");
    }
    if (isWorkspaceUnavailableForNaming(latestWs)) {
      throw new Error("该工作区已归档或不可用，已取消写入标题。");
    }

    await ws.setTitle(generated);
    if (!isStale()) {
      rememberOurTitle(workspaceId, generated);
      markProcessed(workspaceId);
    }
    console.log(`[file-dock:title] retitle "${currentTitle ?? "(untitled)"}" -> "${generated}"`);
    return { title: generated, preset: activePreset, detail: activeDetail };
  } finally {
    if (runSeq === generationSeq) {
      inFlight.delete(workspaceId);
    }
  }
}

export interface SafeTitleModelGroup {
  provider: string;
  providerLabel: string;
  groupLabel: string;
  models: Array<{
    id: string;
    label: string;
    value: string;
  }>;
}

/**
 * Lists ready, selectable, non-Antigravity host models honoring Paseo's `modelGroups` when present.
 */
export async function listSafeTitleModelGroups(
  paseo: PaseoApi,
): Promise<{ groups: SafeTitleModelGroup[] }> {
  const groups: SafeTitleModelGroup[] = [];
  try {
    const snap = await paseo.providers.snapshot();
    for (const entry of snap.entries ?? []) {
      if (!entry.enabled || entry.status !== "ready") continue;
      if (isAntigravitySnapshotEntry(entry)) continue;

      const providerLabel = (entry.label ?? entry.provider).trim() || entry.provider;
      const rawModels = (entry.models ?? []).filter(
        (m) =>
          m.id.trim().length > 0 &&
          m.isSelectable !== false &&
          !isAntigravityProvider(entry.provider, m.id, m.label, m.description),
      );
      if (rawModels.length === 0) continue;

      const rawEntry = entry as ProviderSnapshotEntry & {
        shownModels?: readonly string[];
        modelGroups?: ReadonlyArray<{
          label?: string;
          modelIds?: readonly string[];
          models?: ReadonlyArray<{ id?: string; label?: string }>;
        }>;
      };
      const hostGroups = Array.isArray(rawEntry.modelGroups) ? rawEntry.modelGroups : [];
      const shownModels = Array.isArray(rawEntry.shownModels)
        ? rawEntry.shownModels.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        : [];
      const toModelItem = (m: (typeof rawModels)[number]) => ({
        id: m.id.trim(),
        label: (m.label ?? m.id).trim() || m.id.trim(),
        value: `${entry.provider}/${m.id.trim()}`,
      });

      if (hostGroups.length > 0) {
        const modelMap = new Map(rawModels.map((m) => [m.id.trim(), m]));
        const assigned = new Set<string>();
        for (const hg of hostGroups) {
          const groupLabel = (hg.label ?? "").trim() || providerLabel;
          const ids: string[] = [];
          if (Array.isArray(hg.modelIds)) {
            for (const id of hg.modelIds) {
              if (typeof id === "string" && id.trim()) ids.push(id.trim());
            }
          }
          if (Array.isArray(hg.models)) {
            for (const item of hg.models) {
              if (typeof item?.id === "string" && item.id.trim()) ids.push(item.id.trim());
            }
          }
          const items: Array<{ id: string; label: string; value: string }> = [];
          for (const id of ids) {
            if (assigned.has(id)) continue;
            const model = modelMap.get(id);
            if (!model) continue;
            assigned.add(id);
            items.push(toModelItem(model));
          }
          if (items.length > 0) {
            groups.push({
              provider: entry.provider,
              providerLabel,
              groupLabel: groupLabel === providerLabel ? providerLabel : `${providerLabel} · ${groupLabel}`,
              models: items,
            });
          }
        }
        const remaining = rawModels
          .filter((m) => !assigned.has(m.id.trim()))
          .map(toModelItem);
        if (remaining.length > 0) {
          groups.push({
            provider: entry.provider,
            providerLabel,
            groupLabel: `${providerLabel} · More`,
            models: remaining,
          });
        }
      } else if (shownModels.length > 0) {
        const modelMap = new Map(rawModels.map((m) => [m.id.trim(), m]));
        const primary: Array<{ id: string; label: string; value: string }> = [];
        for (const id of shownModels) {
          const trimmed = id.trim();
          const model = modelMap.get(trimmed);
          if (!model) continue;
          primary.push(toModelItem(model));
          modelMap.delete(trimmed);
        }
        if (primary.length > 0) {
          groups.push({
            provider: entry.provider,
            providerLabel,
            groupLabel: providerLabel,
            models: primary,
          });
          const more = Array.from(modelMap.values()).map(toModelItem);
          if (more.length > 0) {
            groups.push({
              provider: entry.provider,
              providerLabel,
              groupLabel: `${providerLabel} · More`,
              models: more,
            });
          }
        } else {
          groups.push({
            provider: entry.provider,
            providerLabel,
            groupLabel: providerLabel,
            models: rawModels.map(toModelItem),
          });
        }
      } else {
        const current = rawModels.filter(
          (m) => !(m as { legacy?: boolean }).legacy,
        );
        const legacy = rawModels.filter((m) => Boolean((m as { legacy?: boolean }).legacy));
        if (current.length > 0 && legacy.length > 0) {
          groups.push({
            provider: entry.provider,
            providerLabel,
            groupLabel: providerLabel,
            models: current.map(toModelItem),
          });
          groups.push({
            provider: entry.provider,
            providerLabel,
            groupLabel: `${providerLabel} · Older`,
            models: legacy.map(toModelItem),
          });
        } else {
          groups.push({
            provider: entry.provider,
            providerLabel,
            groupLabel: providerLabel,
            models: rawModels.map(toModelItem),
          });
        }
      }
    }
  } catch (error) {
    console.log(`[file-dock:title] failed listing safe title model groups: ${String(error)}`);
  }
  return { groups };
}
