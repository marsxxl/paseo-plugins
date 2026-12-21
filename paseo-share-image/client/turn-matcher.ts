import type { ShareMessage } from "../shared/contracts";

export interface TurnTargetHint {
  /** Closest `[data-turn-id]` on the clicked turn container, if present. */
  readonly turnId?: string | null;
  /** Closest `[data-message-id]` on the last assistant message of the clicked turn, if present. */
  readonly assistantMessageId?: string | null;
  /** Closest `[data-message-id]` on the user message of the clicked turn, if present. */
  readonly userMessageId?: string | null;
  /** Normalized opening text snippet of the turn's first assistant message (when multi-block). */
  readonly firstAssistantHeadSnippet?: string | null;
  /** Normalized opening text snippet of the turn's last assistant message. */
  readonly assistantHeadSnippet?: string | null;
  /** Normalized closing text snippet of the turn's last assistant message. */
  readonly assistantTailSnippet?: string | null;
  /** Normalized text snippet of the turn's user prompt. */
  readonly userSnippet?: string | null;
  /** Optional HH:MM clock string observed on the clicked turn's user message. */
  readonly userTimeHint?: string | null;
  /** Neighboring previous mounted turn's assistant tail snippet (for virtualized disambiguation). */
  readonly prevTurnAssistantSnippet?: string | null;
  /** Neighboring previous mounted turn's user prompt snippet. */
  readonly prevTurnUserSnippet?: string | null;
  /** Neighboring next mounted turn's assistant head snippet. */
  readonly nextTurnAssistantSnippet?: string | null;
  /** Neighboring next mounted turn's user prompt snippet. */
  readonly nextTurnUserSnippet?: string | null;
  /** True only when the chat scroll viewport is at/near the bottom of the conversation. */
  readonly isAtBottom?: boolean | null;
  /** Approximate vertical scroll ratio (0 = top, 1 = bottom) when scrolled up in a virtualized list. */
  readonly scrollRatio?: number | null;
  /** 0 = bottom-most completed turn footer currently mounted (reliable only when `isAtBottom` is true). */
  readonly turnIndexFromEnd?: number | null;
  /** Total completed turn footers currently mounted in the chat scroll container. */
  readonly mountedFooterCount?: number | null;
}

export interface TurnMatchResult {
  readonly turnIndex: number;
  readonly turnKey: string;
  readonly confidence: "exact" | "snippet" | "position";
  readonly score?: number;
  readonly ambiguous?: boolean;
  readonly neighborMatched?: boolean;
  readonly neighborMismatch?: boolean;
  readonly prevBoundaryTruncated?: boolean;
}

export function getMessageTurnKey(msg: Pick<ShareMessage, "turnKey" | "turnIndex">): string {
  return msg.turnKey || `idx:${msg.turnIndex}`;
}

/**
 * Strips lightweight Markdown & HTML syntax and normalizes whitespace/case so raw
 * timeline Markdown matches structured DOM text consistently across paragraphs,
 * headings, lists, code blocks, and tables.
 */
export function normalizeTextForMatch(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/^\s{0,3}(?:`{3,}|~{3,})[^\n]*$/gm, " ")
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/gm, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, " $1 ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, " $1 ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "")
    .replace(/<\/?[a-zA-Z][^>]*>/g, " ")
    .replace(/\|/g, " ")
    .replace(/(\*\*|__|~~|\*|_)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const COMPACT_STRIP_RE =
  /[\s$"'`.,;:!?()[\]{}<>|/\\—…，。！？；：（）【】《》“”‘’、·-]+/g;

function compactForFallback(norm: string): string {
  return norm.replace(COMPACT_STRIP_RE, "");
}

type SnippetMatchStrength = 0 | 1 | 2 | 3;

/**
 * Ranks snippet match fidelity:
 * - `3`: full containment (exact or compact)
 * - `2`: both prefix and suffix probes matched in order (e.g. minor inline DOM difference in the middle)
 * - `1`: only a single 48-char prefix OR suffix probe matched (weak fallback)
 * - `0`: no match
 * This keeps boilerplate headings/closings from scoring identically to full snippet matches.
 */
function snippetMatchStrength(
  haystack: string,
  needle: string,
  minLen: number,
): SnippetMatchStrength {
  if (!haystack || !needle) return 0;
  if (haystack === needle) return 3;
  if (needle.length >= minLen && haystack.includes(needle)) {
    return 3;
  }
  if (haystack.length >= minLen && needle.includes(haystack)) {
    return 3;
  }

  let best: SnippetMatchStrength = 0;

  // Handle partial prefix/suffix overlap when DOM includes minor chrome or truncation.
  const probeLen = Math.min(48, needle.length);
  if (probeLen >= Math.max(minLen, 10) && needle.length > probeLen) {
    const prefix = needle.slice(0, probeLen);
    const suffix = needle.slice(-probeLen);
    const prefixIdx = haystack.indexOf(prefix);
    const suffixIdx = haystack.lastIndexOf(suffix);
    if (prefixIdx !== -1 && suffixIdx >= prefixIdx) {
      best = 2;
    } else if (prefixIdx !== -1 || suffixIdx !== -1) {
      best = 1;
    }
  }

  // Secondary compact check (ignores minor whitespace/punctuation differences between DOM & Markdown).
  const compactMin = Math.max(minLen + 6, 14);
  const compactNeedle = compactForFallback(needle);
  if (compactNeedle.length >= compactMin) {
    const compactHay = compactForFallback(haystack);
    if (
      compactHay.includes(compactNeedle) ||
      (compactHay.length >= compactMin && compactNeedle.includes(compactHay))
    ) {
      return 3;
    }
    const compactProbe = Math.min(36, compactNeedle.length);
    if (compactProbe >= 14 && compactNeedle.length > compactProbe) {
      const prefixIdx = compactHay.indexOf(compactNeedle.slice(0, compactProbe));
      const suffixIdx = compactHay.lastIndexOf(compactNeedle.slice(-compactProbe));
      if (prefixIdx !== -1 && suffixIdx >= prefixIdx && best < 2) {
        best = 2;
      } else if ((prefixIdx !== -1 || suffixIdx !== -1) && best < 1) {
        best = 1;
      }
    }
  }
  return best;
}

function bestSnippetStrength(
  primaryHaystack: string,
  fallbackHaystack: string,
  needle: string,
  minLen: number,
): SnippetMatchStrength {
  const first = snippetMatchStrength(primaryHaystack, needle, minLen);
  if (first === 3) return 3;
  const second = snippetMatchStrength(fallbackHaystack, needle, minLen);
  return second > first ? second : first;
}

function weightedSnippetScore(
  strength: SnippetMatchStrength,
  fullWeight: number,
  dualEdgeWeight: number,
  singleEdgeWeight: number,
): number {
  if (strength === 3) return fullWeight;
  if (strength === 2) return dualEdgeWeight;
  if (strength === 1) return singleEdgeWeight;
  return 0;
}

function matchesClockHint(iso: string | undefined, hint: string): boolean {
  if (!iso || !hint) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const hh = d.getHours();
  const mm = String(d.getMinutes()).padStart(2, "0");
  const hh24 = String(hh).padStart(2, "0");
  const hh12 = String(hh % 12 || 12);
  const hh12Pad = hh12.padStart(2, "0");
  const cleanHint = hint.trim();
  return (
    cleanHint === `${hh24}:${mm}` ||
    cleanHint === `${hh}:${mm}` ||
    cleanHint === `${hh12}:${mm}` ||
    cleanHint === `${hh12Pad}:${mm}`
  );
}

interface TurnBucket {
  readonly turnIndex: number;
  readonly turnKey: string;
  readonly turnId?: string;
  readonly users: ShareMessage[];
  readonly assistants: ShareMessage[];
  readonly all: ShareMessage[];
}

function groupChatTurns(messages: readonly ShareMessage[]): TurnBucket[] {
  const byKey = new Map<string, TurnBucket>();
  for (const msg of messages) {
    const key = getMessageTurnKey(msg);
    let bucket = byKey.get(key);
    if (!bucket) {
      bucket = {
        turnIndex: msg.turnIndex,
        turnKey: key,
        turnId: msg.turnId,
        users: [],
        assistants: [],
        all: [],
      };
      byKey.set(key, bucket);
    }
    bucket.all.push(msg);
    if (msg.role === "user") bucket.users.push(msg);
    else if (msg.role === "assistant") bucket.assistants.push(msg);
  }
  return [...byKey.values()]
    .filter((b) => b.users.length > 0 || b.assistants.length > 0)
    .sort((a, b) => a.turnIndex - b.turnIndex);
}

/**
 * Determines whether older timeline pages should be fetched before committing
 * to a turn match (e.g. when the user clicked a scrolled-up virtualized turn).
 */
export function shouldLoadOlderHistoryForTarget(
  match: TurnMatchResult | null,
  target: TurnTargetHint,
  hasOlder: boolean,
): boolean {
  if (!hasOlder) return false;
  if (!match) return true;
  if (match.confidence === "exact") return false;
  if (match.confidence === "position") return true;
  if (match.ambiguous || match.neighborMismatch) return true;
  if (match.prevBoundaryTruncated) {
    // When the clicked turn is simply the oldest loaded turn in the initial tail window
    // (common for long tool-heavy latest turns), accept a strong content match immediately
    // instead of paging backward through up to 10 pages of older history.
    const confirmedBottomTurn =
      target.isAtBottom === true &&
      typeof target.turnIndexFromEnd === "number" &&
      target.turnIndexFromEnd === 0 &&
      (match.score ?? 0) >= 6;
    if (confirmedBottomTurn) {
      return false;
    }
    if (target.isAtBottom !== false && (match.score ?? 0) >= 7) {
      return false;
    }
    return true;
  }
  // When the user scrolled up in a virtualized list, require neighbor confirmation
  // (or exact ID match) before accepting a match from only the latest tail page.
  if (target.isAtBottom === false) {
    const hasNeighborHints = Boolean(
      target.prevTurnAssistantSnippet ||
        target.prevTurnUserSnippet ||
        target.nextTurnAssistantSnippet ||
        target.nextTurnUserSnippet,
    );
    if (hasNeighborHints && !match.neighborMatched) {
      return true;
    }
    if ((match.score ?? 0) < 10) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves a clicked DOM turn footer hint to the matching turn (`turnKey` + `turnIndex`).
 * Priority: exact turnId/messageId > content + neighbor anchor scoring > position fallback.
 * Never blindly trusts virtualized DOM ordinal offsets when the chat list is scrolled up.
 */
export function resolveTargetTurnIndex(
  messages: readonly ShareMessage[],
  target: TurnTargetHint,
  options: { hasOlder?: boolean } = {},
): TurnMatchResult | null {
  const turns = groupChatTurns(messages);
  if (turns.length === 0) return null;
  const hasOlder = options.hasOlder === true;

  const targetTurnId = target.turnId?.trim() || null;
  if (targetTurnId) {
    const exactTurnKey = `turn:${targetTurnId}`;
    const hit = turns.find((b) => b.turnId === targetTurnId || b.turnKey === exactTurnKey);
    if (hit) {
      return { turnIndex: hit.turnIndex, turnKey: hit.turnKey, confidence: "exact", score: 100 };
    }
  }

  const assistantMsgId = target.assistantMessageId?.trim() || null;
  if (assistantMsgId) {
    const exactId = `assistant-${assistantMsgId}`;
    const hit = messages.find(
      (m) =>
        m.id === exactId ||
        m.id === assistantMsgId ||
        (m.role === "assistant" && m.messageId === assistantMsgId),
    );
    if (hit) {
      return {
        turnIndex: hit.turnIndex,
        turnKey: getMessageTurnKey(hit),
        confidence: "exact",
        score: 100,
      };
    }
  }

  const userMsgId = target.userMessageId?.trim() || null;
  if (userMsgId) {
    const exactId = `user-${userMsgId}`;
    const hit = messages.find(
      (m) =>
        m.id === exactId ||
        m.id === userMsgId ||
        (m.role === "user" &&
          (m.clientMessageId === userMsgId || m.messageId === userMsgId)),
    );
    if (hit) {
      return {
        turnIndex: hit.turnIndex,
        turnKey: getMessageTurnKey(hit),
        confidence: "exact",
        score: 100,
      };
    }
  }

  const normFirstHead = target.firstAssistantHeadSnippet
    ? normalizeTextForMatch(target.firstAssistantHeadSnippet)
    : "";
  const normHead = target.assistantHeadSnippet
    ? normalizeTextForMatch(target.assistantHeadSnippet)
    : "";
  const normTail = target.assistantTailSnippet
    ? normalizeTextForMatch(target.assistantTailSnippet)
    : "";
  const normUser = target.userSnippet ? normalizeTextForMatch(target.userSnippet) : "";
  const timeHint = target.userTimeHint?.trim() || "";

  const normPrevAssistant = target.prevTurnAssistantSnippet
    ? normalizeTextForMatch(target.prevTurnAssistantSnippet)
    : "";
  const normPrevUser = target.prevTurnUserSnippet
    ? normalizeTextForMatch(target.prevTurnUserSnippet)
    : "";
  const normNextAssistant = target.nextTurnAssistantSnippet
    ? normalizeTextForMatch(target.nextTurnAssistantSnippet)
    : "";
  const normNextUser = target.nextTurnUserSnippet
    ? normalizeTextForMatch(target.nextTurnUserSnippet)
    : "";

  // DOM turnIndexFromEnd is only trustworthy when the chat scroll container is confirmed near the bottom.
  const canTrustEndOffset = target.isAtBottom === true;
  const expectedFromEnd =
    canTrustEndOffset &&
    typeof target.turnIndexFromEnd === "number" &&
    target.turnIndexFromEnd >= 0
      ? target.turnIndexFromEnd
      : null;
  const scrollRatio =
    typeof target.scrollRatio === "number" && Number.isFinite(target.scrollRatio)
      ? Math.max(0, Math.min(1, target.scrollRatio))
      : null;

  const preparedTurns = turns.map((bucket) => ({
    bucket,
    assistantNorm: normalizeTextForMatch(bucket.assistants.map((m) => m.text).join(" ")),
    firstAssistantNorm:
      bucket.assistants.length > 0 ? normalizeTextForMatch(bucket.assistants[0].text) : "",
    lastAssistantNorm:
      bucket.assistants.length > 0
        ? normalizeTextForMatch(bucket.assistants[bucket.assistants.length - 1].text)
        : "",
    userNorm: normalizeTextForMatch(bucket.users.map((m) => m.text).join(" ")),
  }));

  if (normHead || normTail || normFirstHead || normUser) {
    let bestTurn: TurnBucket | null = null;
    let bestScore = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    let bestNeighborMatched = false;
    let bestNeighborMismatch = false;
    let bestPrevBoundaryTruncated = false;
    let tiedAtBest = 0;

    for (let i = 0; i < preparedTurns.length; i += 1) {
      const cur = preparedTurns[i];
      const posFromEnd = preparedTurns.length - 1 - i;

      let score = 0;
      let primaryMatch = false;

      if (normTail) {
        const strength = bestSnippetStrength(cur.lastAssistantNorm, cur.assistantNorm, normTail, 6);
        if (strength > 0) {
          score += weightedSnippetScore(strength, 4, 3, 1);
          primaryMatch = true;
        }
      }
      if (normHead) {
        const strength = bestSnippetStrength(cur.lastAssistantNorm, cur.assistantNorm, normHead, 6);
        if (strength > 0) {
          score += weightedSnippetScore(strength, 3, 2, 1);
          primaryMatch = true;
        }
      }
      if (normFirstHead && normFirstHead !== normHead) {
        const strength = bestSnippetStrength(
          cur.firstAssistantNorm,
          cur.assistantNorm,
          normFirstHead,
          6,
        );
        if (strength > 0) {
          score += weightedSnippetScore(strength, 2, 1, 1);
          primaryMatch = true;
        }
      }
      if (normUser) {
        const strength = snippetMatchStrength(cur.userNorm, normUser, 3);
        if (strength > 0) {
          score += weightedSnippetScore(strength, 4, 3, 1);
          primaryMatch = true;
        }
      }

      if (!primaryMatch) continue;

      if (timeHint && cur.bucket.users.some((u) => matchesClockHint(u.timestamp, timeHint))) {
        score += 2;
      }

      // Neighboring turn context strongly disambiguates repeated short replies in virtualized lists.
      let neighborMatched = false;
      let neighborMismatch = false;
      let prevBoundaryTruncated = false;

      if (normPrevAssistant || normPrevUser) {
        if (i > 0) {
          const prev = preparedTurns[i - 1];
          let prevHit = false;
          if (normPrevAssistant) {
            const strength = bestSnippetStrength(
              prev.lastAssistantNorm,
              prev.assistantNorm,
              normPrevAssistant,
              6,
            );
            if (strength > 0) {
              score += weightedSnippetScore(strength, 3, 2, 1);
              prevHit = true;
            }
          }
          if (normPrevUser) {
            const strength = snippetMatchStrength(prev.userNorm, normPrevUser, 4);
            if (strength > 0) {
              score += weightedSnippetScore(strength, 2, 1, 1);
              prevHit = true;
            }
          }
          if (prevHit) neighborMatched = true;
          else neighborMismatch = true;
        } else if (hasOlder) {
          // Turn `i === 0` is merely at the older boundary of the currently fetched tail window.
          prevBoundaryTruncated = true;
        } else {
          neighborMismatch = true;
        }
      }

      if (normNextAssistant || normNextUser) {
        if (i + 1 < preparedTurns.length) {
          const next = preparedTurns[i + 1];
          let nextHit = false;
          if (normNextAssistant) {
            const strength = bestSnippetStrength(
              next.firstAssistantNorm,
              next.assistantNorm,
              normNextAssistant,
              6,
            );
            if (strength > 0) {
              score += weightedSnippetScore(strength, 3, 2, 1);
              nextHit = true;
            }
          }
          if (normNextUser) {
            const strength = snippetMatchStrength(next.userNorm, normNextUser, 4);
            if (strength > 0) {
              score += weightedSnippetScore(strength, 2, 1, 1);
              nextHit = true;
            }
          }
          if (nextHit) neighborMatched = true;
          else neighborMismatch = true;
        } else {
          // A turn that has another mounted turn below it cannot be the very last turn.
          neighborMismatch = true;
        }
      }

      if (score >= 3) {
        let dist: number;
        if (expectedFromEnd !== null) {
          dist = Math.abs(posFromEnd - expectedFromEnd);
        } else if (scrollRatio !== null && preparedTurns.length > 1) {
          const expectedIdx = scrollRatio * (preparedTurns.length - 1);
          dist = Math.abs(i - expectedIdx);
        } else {
          dist = posFromEnd;
        }

        if (score > bestScore) {
          bestScore = score;
          bestDist = dist;
          bestTurn = cur.bucket;
          bestNeighborMatched = neighborMatched;
          bestNeighborMismatch = neighborMismatch;
          bestPrevBoundaryTruncated = prevBoundaryTruncated;
          tiedAtBest = 1;
        } else if (score === bestScore) {
          tiedAtBest += 1;
          if (dist < bestDist) {
            bestDist = dist;
            bestTurn = cur.bucket;
            bestNeighborMatched = neighborMatched;
            bestNeighborMismatch = neighborMismatch;
            bestPrevBoundaryTruncated = prevBoundaryTruncated;
          }
        }
      }
    }

    if (bestTurn) {
      return {
        turnIndex: bestTurn.turnIndex,
        turnKey: bestTurn.turnKey,
        confidence: "snippet",
        score: bestScore,
        ambiguous: tiedAtBest > 1,
        neighborMatched: bestNeighborMatched,
        neighborMismatch: bestNeighborMismatch,
        prevBoundaryTruncated: bestPrevBoundaryTruncated,
      };
    }
  }

  if (expectedFromEnd !== null) {
    const idx = Math.max(0, Math.min(turns.length - 1, turns.length - 1 - expectedFromEnd));
    return {
      turnIndex: turns[idx].turnIndex,
      turnKey: turns[idx].turnKey,
      confidence: "position",
      score: 0,
    };
  }

  if (scrollRatio !== null && turns.length > 1) {
    const idx = Math.max(
      0,
      Math.min(turns.length - 1, Math.round(scrollRatio * (turns.length - 1))),
    );
    return {
      turnIndex: turns[idx].turnIndex,
      turnKey: turns[idx].turnKey,
      confidence: "position",
      score: 0,
    };
  }

  const last = turns[turns.length - 1];
  return {
    turnIndex: last.turnIndex,
    turnKey: last.turnKey,
    confidence: "position",
    score: 0,
  };
}

export function selectMessageIdsForTurn(
  messages: readonly ShareMessage[],
  turnIndex: number,
  includeReasoning: boolean,
  includeTools: boolean,
): Set<string> {
  const matched = messages.filter((m) => {
    if (m.turnIndex !== turnIndex) return false;
    if (m.role === "reasoning" && !includeReasoning) return false;
    if (m.role === "tool" && !includeTools) return false;
    return true;
  });
  return new Set(matched.map((m) => m.id));
}

export function selectMessageIdsForTurnKey(
  messages: readonly ShareMessage[],
  turnKey: string,
  includeReasoning: boolean,
  includeTools: boolean,
): Set<string> {
  const matched = messages.filter((m) => {
    if (getMessageTurnKey(m) !== turnKey) return false;
    if (m.role === "reasoning" && !includeReasoning) return false;
    if (m.role === "tool" && !includeTools) return false;
    return true;
  });
  return new Set(matched.map((m) => m.id));
}

export function getMaxChatTurnIndex(messages: readonly ShareMessage[]): number {
  let maxTurn = 0;
  for (const m of messages) {
    if ((m.role === "user" || m.role === "assistant") && m.turnIndex > maxTurn) {
      maxTurn = m.turnIndex;
    }
  }
  return maxTurn;
}

export function getLatestChatTurnKey(messages: readonly ShareMessage[]): string | null {
  let latest: ShareMessage | null = null;
  for (const m of messages) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    if (!latest || m.turnIndex >= latest.turnIndex) {
      latest = m;
    }
  }
  return latest ? getMessageTurnKey(latest) : null;
}
