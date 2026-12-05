import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const deleteWorkspaceRpc = defineRpc({
  name: "cindy.workspace.delete",
  input: z.object({
    workspaceId: z.string().min(1),
    hostId: z.string().min(1).optional(),
  }),
  output: z.object({
    ok: z.boolean(),
    deletedAgentCount: z.number().int().nonnegative(),
    archivedWorkspace: z.boolean(),
    error: z.string().nullable(),
    partialError: z.string().nullable().optional(),
  }),
});

export const deleteAgentRpc = defineRpc({
  name: "cindy.agent.delete",
  input: z.object({
    agentId: z.string().min(1),
    hostId: z.string().min(1).optional(),
    archivedOnly: z.boolean().default(true),
  }),
  output: z.object({
    ok: z.boolean(),
    deletedAgentCount: z.number().int().nonnegative(),
    error: z.string().nullable(),
  }),
});
