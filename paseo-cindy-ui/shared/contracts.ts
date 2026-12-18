import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const ArchivedEmptyWorkspaceSchema = z.object({
  workspaceId: z.string(),
  displayName: z.string(),
  title: z.string().nullable(),
  cwd: z.string().nullable(),
  branch: z.string().nullable(),
  archivedAt: z.string(),
});

export type ArchivedEmptyWorkspaceSummary = z.infer<typeof ArchivedEmptyWorkspaceSchema>;

export const deleteWorkspaceRpc = defineRpc({
  name: "cindy.workspace.delete",
  input: z.object({
    workspaceId: z.string().min(1),
    hostId: z.string().min(1),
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
    hostId: z.string().min(1),
    archivedOnly: z.boolean().default(true),
  }),
  output: z.object({
    ok: z.boolean(),
    deletedAgentCount: z.number().int().nonnegative(),
    autoTombstonedWorkspaceId: z.string().nullable().optional(),
    error: z.string().nullable(),
  }),
});

export const listDeletedWorkspacesRpc = defineRpc({
  name: "cindy.workspace.deleted-list",
  input: z.object({
    includeOrphans: z.boolean().optional(),
  }),
  output: z.object({
    workspaceIds: z.array(z.string()),
    purgeableCount: z.number().int().nonnegative(),
    orphanEmptyWorkspaces: z.array(ArchivedEmptyWorkspaceSchema).default([]),
  }),
});

export const purgeDeletedWorkspacesRpc = defineRpc({
  name: "cindy.workspace.purge-deleted",
  input: z.object({
    hostId: z.string().min(1).optional(),
    includeOrphanEmpty: z.boolean().optional(),
  }),
  output: z.object({
    ok: z.boolean(),
    purgedWorkspaceCount: z.number().int().nonnegative(),
    deletedAgentCount: z.number().int().nonnegative(),
    restartingDaemon: z.boolean(),
    errorCode: z
      .enum(["running_agents", "cli_unavailable", "host_mismatch"])
      .nullable()
      .optional(),
    error: z.string().nullable(),
  }),
});
