import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  effectiveSnoozed,
  hasUnseenRunFailure,
} from "@t3tools/client-runtime/state/thread-settled";

import {
  resolveThreadListRowStatus,
  resolveThreadListStatus,
  threadHasUnseenCompletion,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-list";

const NEEDS_YOU: ReadonlySet<ThreadListStatus> = new Set([
  "approval",
  "input",
  "action",
  "request",
]);
const RUNNING: ReadonlySet<ThreadListStatus> = new Set(["preparing", "working", "waiting"]);
const FAILED: ReadonlySet<ThreadListStatus> = new Set(["failed", "limited"]);

export type FlipCoverInboxKind = "approval" | "question" | "action" | "guest" | "failed" | "done";

export interface FlipCoverInboxEntry {
  readonly thread: EnvironmentThreadShell;
  readonly kind: FlipCoverInboxKind;
}

export interface FlipCoverInbox {
  /** What waits on the user, longest first, then what finished since they last looked. */
  readonly entries: readonly FlipCoverInboxEntry[];
  readonly running: number;
  /** Finished threads the user has read but not put away, most recently read first. */
  readonly read: readonly EnvironmentThreadShell[];
}

function listed(thread: EnvironmentThreadShell): boolean {
  return thread.archivedAt === null && thread.lineage.relationshipToParent !== "subagent";
}

function waitingKind(status: ThreadListStatus): FlipCoverInboxKind {
  if (status === "approval") return "approval";
  if (status === "input") return "question";
  if (status === "action") return "action";
  return "guest";
}

function completedAt(thread: EnvironmentThreadShell): string {
  return thread.latestRun?.completedAt ?? thread.updatedAt;
}

/**
 * The Flip7 cover's home: threads that wait on the user, then threads that finished or failed
 * since the user last opened them. Settling or snoozing a finished thread takes it off, read or not.
 */
export function flipCoverInbox(
  threads: readonly EnvironmentThreadShell[],
  options: { readonly now: string; readonly readLimit: number },
): FlipCoverInbox {
  const waiting: FlipCoverInboxEntry[] = [];
  const finished: FlipCoverInboxEntry[] = [];
  const read: EnvironmentThreadShell[] = [];
  let running = 0;
  for (const thread of threads) {
    if (!listed(thread)) continue;
    const status = resolveThreadListStatus(thread);
    if (RUNNING.has(status)) {
      running += 1;
      continue;
    }
    // A request that arrives after the snooze wakes the thread; the shared rule decides.
    if (effectiveSnoozed(thread, options)) continue;
    if (NEEDS_YOU.has(status)) {
      waiting.push({ thread, kind: waitingKind(status) });
    } else if (thread.settledOverride !== "settled") {
      // A failure counts even on a thread the user never opened, and a runtime failure
      // without a failed run has nothing to date it, so it stays, as in the thread list.
      const failedRow = resolveThreadListRowStatus(thread) === "failed";
      if (failedRow || hasUnseenRunFailure(thread) || threadHasUnseenCompletion(thread)) {
        const failed = failedRow || FAILED.has(status) || thread.latestRun?.status === "failed";
        finished.push({ thread, kind: failed ? "failed" : "done" });
      } else if (thread.latestRun?.completedAt && thread.lastVisitedAt) {
        read.push(thread);
      }
    }
  }
  waiting.sort((a, b) => a.thread.updatedAt.localeCompare(b.thread.updatedAt));
  finished.sort((a, b) => completedAt(b.thread).localeCompare(completedAt(a.thread)));
  read.sort((a, b) => (b.lastVisitedAt ?? "").localeCompare(a.lastVisitedAt ?? ""));
  return {
    entries: [...waiting, ...finished],
    running,
    read: read.slice(0, options.readLimit),
  };
}

/**
 * The inbox entry to open after `current`, so Next walks the cover's home list in order.
 * Opening a finished thread reads it off the list, so `lap` (the order captured when the walk
 * started) keeps it going forward from where it was instead of falling back to the top.
 */
export function nextFlipCoverEntry(
  inbox: FlipCoverInbox,
  current: { readonly environmentId: string; readonly threadId: string } | null,
  lap: readonly string[] = [],
): FlipCoverInboxEntry | null {
  const currentKey =
    current === null
      ? null
      : flipCoverEntryKey({ environmentId: current.environmentId, id: current.threadId });
  const keys = inbox.entries.map((entry) => flipCoverEntryKey(entry.thread));
  const at = currentKey === null ? -1 : lap.indexOf(currentKey);
  const index = currentKey === null ? -1 : keys.indexOf(currentKey);
  const order =
    at >= 0
      ? [...lap.slice(at + 1), ...keys.filter((key) => !lap.includes(key)), ...lap.slice(0, at)]
      : index >= 0
        ? [...keys.slice(index + 1), ...keys.slice(0, index)]
        : keys;
  const next = order.find((key) => key !== currentKey && keys.includes(key));
  return next === undefined ? null : (inbox.entries[keys.indexOf(next)] ?? null);
}

/** The walk Next follows from `current`: the inbox's order, starting at the open thread. */
export function flipCoverLap(
  inbox: FlipCoverInbox,
  current: { readonly environmentId: string; readonly threadId: string },
): string[] {
  const currentKey = flipCoverEntryKey({
    environmentId: current.environmentId,
    id: current.threadId,
  });
  const keys = inbox.entries.map((entry) => flipCoverEntryKey(entry.thread));
  const index = keys.indexOf(currentKey);
  return index >= 0 ? [...keys.slice(index), ...keys.slice(0, index)] : [currentKey, ...keys];
}

export function flipCoverEntryKey(thread: {
  readonly environmentId: string;
  readonly id: string;
}): string {
  return `${thread.environmentId}:${thread.id}`;
}

/** The thread the user had open most recently, on any device. */
export function lastOpenedThread(
  threads: readonly EnvironmentThreadShell[],
): EnvironmentThreadShell | null {
  let last: EnvironmentThreadShell | null = null;
  for (const thread of threads) {
    if (!listed(thread) || !thread.lastVisitedAt) continue;
    if (last === null || thread.lastVisitedAt > (last.lastVisitedAt ?? "")) last = thread;
  }
  return last;
}

/**
 * The message a thread ended on: its last run's final answer, else its last assistant message.
 * Shells carry no message bodies, so this reads the thread's detail.
 */
export function flipCoverLastMessage(
  messages: readonly { readonly id: string; readonly role: string; readonly text: string }[],
  assistantMessageId: string | null,
): string | null {
  const answer =
    assistantMessageId === null ? undefined : messages.find((m) => m.id === assistantMessageId);
  return (answer ?? messages.findLast((m) => m.role === "assistant"))?.text ?? null;
}

/** One plain line from markdown, for the cover's home. */
export function flipCoverPlain(text: string | null | undefined): string | null {
  if (!text) return null;
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[`*_#>|]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain === "" ? null : plain;
}
