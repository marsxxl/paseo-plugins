import type { PluginClientContext } from "@getpaseo/plugin/client";

type PaseoApi = PluginClientContext["paseo"];

export type PaseoAgentListResult = Awaited<ReturnType<PaseoApi["agents"]["list"]>>;
export type OwnedAgentListSubscription = NonNullable<PaseoAgentListResult["subscription"]>;
export type PaseoAgent = PaseoAgentListResult["entries"][number]["agent"];
export type PaseoAgentUpdate = Parameters<Parameters<PaseoApi["agents"]["subscribe"]>[0]>[0];

type PaseoAgentHandle = ReturnType<PaseoApi["agents"]["ref"]>;

export type PaseoAgentTimelineSubscription = ReturnType<
  PaseoAgentHandle["timeline"]["subscribe"]
>;
export type PaseoAgentTimelineEvent = Parameters<
  Parameters<PaseoAgentHandle["timeline"]["subscribe"]>[0]
>[0];
export type PaseoAgentTimelinePayload = Awaited<
  ReturnType<PaseoAgentHandle["timeline"]["refetch"]>
>;
export type PaseoAgentTimelineEntry = PaseoAgentTimelinePayload["entries"][number];
export type AgentTimelineItem = PaseoAgentTimelineEntry["item"];
export type ToolCallTimelineItem = Extract<AgentTimelineItem, { type: "tool_call" }>;
export type TodoTimelineItem = Extract<AgentTimelineItem, { type: "todo" }>;
export type AgentTaskItem = TodoTimelineItem["items"][number];
