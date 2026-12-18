import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  clearDeleteServiceCaches,
  flushDeletedWorkspacesOnDaemonShutdown,
  handleDeleteAgent,
  handleDeleteWorkspace,
  handleListDeletedWorkspaces,
  handlePurgeDeletedWorkspaces,
  initDeleteServiceLifecycle,
} from "./server/delete-service";
import {
  deleteAgentRpc,
  deleteWorkspaceRpc,
  listDeletedWorkspacesRpc,
  purgeDeletedWorkspacesRpc,
} from "./shared/contracts";

export default function contribute(server: PluginServerContext) {
  initDeleteServiceLifecycle();
  server.handle(deleteWorkspaceRpc, handleDeleteWorkspace);
  server.handle(deleteAgentRpc, handleDeleteAgent);
  server.handle(listDeletedWorkspacesRpc, handleListDeletedWorkspaces);
  server.handle(purgeDeletedWorkspacesRpc, handlePurgeDeletedWorkspaces);
  return () => {
    flushDeletedWorkspacesOnDaemonShutdown();
    clearDeleteServiceCaches();
  };
}
