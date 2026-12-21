import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  tasksAgentDetailRpc,
  tasksBoardSettings,
  tasksListMarksRpc,
  tasksSetMarkRpc,
  tasksStopAgentRpc,
  tasksUnarchiveAgentRpc,
} from "./shared/contracts";
import { clearCliHelperCaches, stopAgentSafe, unarchiveAgentSafe } from "./server/cli-helper";
import { AgentDetailService } from "./server/detail-service";
import { MarksStore } from "./server/marks-store";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(tasksBoardSettings);
  const marksStore = new MarksStore();
  const detailService = new AgentDetailService();

  server.handle(tasksStopAgentRpc, async ({ agentId }, { paseo }) => {
    return await stopAgentSafe(paseo, agentId);
  });

  server.handle(tasksUnarchiveAgentRpc, async ({ agentId }, { paseo }) => {
    return await unarchiveAgentSafe(paseo, agentId);
  });

  server.handle(tasksListMarksRpc, async () => {
    const marks = await marksStore.list();
    return { marks };
  });

  server.handle(tasksSetMarkRpc, async ({ agentId, kind, activityAt }) => {
    return await marksStore.setMark(agentId, kind, activityAt);
  });

  server.handle(tasksAgentDetailRpc, async ({ agentId, activityKey }, { paseo }) => {
    return await detailService.getDetail(paseo, agentId, activityKey);
  });

  return () => {
    clearCliHelperCaches();
    detailService.clear();
  };
}
