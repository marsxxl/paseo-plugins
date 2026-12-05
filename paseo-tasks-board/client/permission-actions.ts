import type { PluginClientContext } from "@getpaseo/plugin/client";

type ClientPaseoApi = PluginClientContext["paseo"];
type ClientAgentListResult = Awaited<ReturnType<ClientPaseoApi["agents"]["list"]>>;
type ClientAgent = ClientAgentListResult["entries"][number]["agent"];

export type AgentPermissionRequest = ClientAgent["pendingPermissions"][number];
export type AgentPermissionResponse = Parameters<
  ReturnType<ClientPaseoApi["agents"]["ref"]>["respondToPermission"]
>[0]["response"];
type AgentPermissionAction = NonNullable<AgentPermissionRequest["actions"]>[number];

export type PermissionQuickChoice = "once" | "session" | "deny";

export interface ResolvedPermissionOption {
  readonly keycap: "1" | "2" | "3";
  readonly choice: PermissionQuickChoice;
  readonly label: string;
  readonly response: AgentPermissionResponse;
}

export interface ResolvedPermissionChoices {
  readonly once: ResolvedPermissionOption;
  readonly session: ResolvedPermissionOption | null;
  readonly deny: ResolvedPermissionOption;
  readonly hasNativeSessionOption: boolean;
}

const SESSION_ACTION_SEMANTICS_RE =
  /\b(always|session|for[_\s-]?session|allow[_\s-]?always|allow[_\s-]?session|remember|trust|auto[_\s-]?approve)\b|始终|总是|本会话|本次会话|记住/i;

function isExplicitSessionAllowAction(action: AgentPermissionAction): boolean {
  if (action.behavior !== "allow") return false;
  if (
    action.intent === "implement" ||
    action.intent === "implement_resume" ||
    action.intent === "dismiss"
  ) {
    return false;
  }
  return (
    SESSION_ACTION_SEMANTICS_RE.test(action.id) ||
    SESSION_ACTION_SEMANTICS_RE.test(action.label)
  );
}

export function isQuickApprovablePermission(
  perm: AgentPermissionRequest | null | undefined,
): boolean {
  if (!perm) return false;
  if (perm.kind === "question") return false;
  const actions = perm.actions ?? [];
  const hasAllowAction = actions.some((a) => a.behavior === "allow");
  if (perm.kind === "tool" || perm.kind === "other") {
    // When explicit actions are provided, never fabricate an allow button if none has behavior "allow".
    return actions.length === 0 || hasAllowAction;
  }
  if (perm.kind === "mode" || perm.kind === "plan") {
    return hasAllowAction;
  }
  return false;
}

export function resolvePermissionChoices(
  perm: AgentPermissionRequest,
  labels: {
    allowOnce: string;
    allowSession: string;
    deny: string;
  },
): ResolvedPermissionChoices | null {
  if (!isQuickApprovablePermission(perm)) return null;

  const actions = perm.actions ?? [];
  const allowActions = actions.filter((a) => a.behavior === "allow");
  const denyActions = actions.filter((a) => a.behavior === "deny");
  if (actions.length > 0 && allowActions.length === 0) {
    return null;
  }

  const suggestions =
    perm.suggestions && perm.suggestions.length > 0 ? perm.suggestions : undefined;
  const canMapSession = perm.kind === "tool" || perm.kind === "other";

  const onceAllow =
    allowActions.find((a) => !isExplicitSessionAllowAction(a)) ?? allowActions[0];
  const firstDeny = denyActions[0];

  const once: ResolvedPermissionOption = {
    keycap: "1",
    choice: "once",
    label: onceAllow?.label?.trim() || labels.allowOnce,
    response: {
      behavior: "allow",
      ...(onceAllow ? { selectedActionId: onceAllow.id } : {}),
    },
  };

  let session: ResolvedPermissionOption | null = null;
  let hasNativeSessionOption = false;

  // Only map "session" for tool/other permissions with explicit session semantics or suggestions.
  // Never force a second allow action on plan/mode prompts (e.g. implement_resume) into "Always Allow".
  if (canMapSession) {
    const explicitSessionAction = allowActions.find(
      (a) => a !== onceAllow && isExplicitSessionAllowAction(a),
    );
    if (explicitSessionAction) {
      hasNativeSessionOption = true;
      session = {
        keycap: "2",
        choice: "session",
        label: explicitSessionAction.label.trim() || labels.allowSession,
        response: {
          behavior: "allow",
          selectedActionId: explicitSessionAction.id,
          ...(suggestions ? { updatedPermissions: suggestions } : {}),
        },
      };
    } else if (suggestions) {
      hasNativeSessionOption = true;
      session = {
        keycap: "2",
        choice: "session",
        label: labels.allowSession,
        response: {
          behavior: "allow",
          ...(onceAllow ? { selectedActionId: onceAllow.id } : {}),
          updatedPermissions: suggestions,
        },
      };
    }
  }

  const deny: ResolvedPermissionOption = {
    keycap: "3",
    choice: "deny",
    label: firstDeny?.label?.trim() || labels.deny,
    response: {
      behavior: "deny",
      ...(firstDeny ? { selectedActionId: firstDeny.id } : {}),
      message: "Denied from Tasks Board",
    },
  };

  return { once, session, deny, hasNativeSessionOption };
}
