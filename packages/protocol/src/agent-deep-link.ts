import { buildInternalLink, buildInternalLinkRoute, parseInternalLink } from "./internal-link.js";

export interface AgentDeepLinkTarget {
  serverId: string;
  agentId: string;
}

export function buildAgentDeepLinkRoute(
  target: AgentDeepLinkTarget,
): `/h/${string}/agent/${string}` {
  return buildInternalLinkRoute({
    kind: "agent",
    serverId: target.serverId,
    agentId: target.agentId,
  }) as `/h/${string}/agent/${string}`;
}

export function buildAgentDeepLink(target: AgentDeepLinkTarget): string {
  return buildInternalLink({
    kind: "agent",
    serverId: target.serverId,
    agentId: target.agentId,
  });
}

export function parseAgentDeepLink(input: string): AgentDeepLinkTarget | null {
  const normalizedInput = input.replace(/^pavra:/i, "paseo:");
  const target = parseInternalLink(normalizedInput);
  if (!target || target.kind !== "agent") {
    return null;
  }
  return { serverId: target.serverId, agentId: target.agentId };
}
