import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  clearDeleteServiceCaches,
  handleDeleteAgent,
  handleDeleteWorkspace,
} from "./server/delete-service";
import { deleteAgentRpc, deleteWorkspaceRpc } from "./shared/contracts";

export default function contribute(server: PluginServerContext) {
  server.handle(deleteWorkspaceRpc, handleDeleteWorkspace);
  server.handle(deleteAgentRpc, handleDeleteAgent);
  return () => {
    clearDeleteServiceCaches();
  };
}
