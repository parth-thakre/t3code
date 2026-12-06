import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadShellFixture } from "../../test-fixtures";
import {
  flipCoverInbox,
  flipCoverLastMessage,
  lastOpenedThread,
  flipCoverLap,
  nextFlipCoverEntry,
} from "./flip-cover-needs-you";

const pc = EnvironmentId.make("pc");
const kmac = EnvironmentId.make("kmac");
const now = "2026-10-26T12:00:00.000Z";

function thread(
  id: string,
  environmentId: EnvironmentId,
  overrides: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell {
  return makeThreadShellFixture({
    id: ThreadId.make(id),
    title: id,
    environmentId,
    archivedAt: null,
    updatedAt: "2026-10-26T10:00:00.000Z",
    ...overrides,
  });
}

function finished(
  id: string,
  completedAt: string,
  lastVisitedAt: string,
  overrides: Partial<EnvironmentThreadShell> = {},
) {
  return thread(id, pc, {
    latestRun: {
      runId: RunId.make(`run-${id}`),
      status: "completed",
      requestedAt: null,
      startedAt: null,
      completedAt,
      assistantMessageId: null,
    } as EnvironmentThreadShell["latestRun"],
    lastVisitedAt,
    ...overrides,
  });
}

const running = {
  status: "running" as const,
  activeRunId: RunId.make("run"),
  providerInstanceId: ProviderInstanceId.make("codex"),
  providerName: "Codex",
  lastError: null,
  updatedAt: "2026-10-26T10:00:00.000Z",
};

const titles = (entries: readonly { readonly thread: EnvironmentThreadShell }[]) =>
  entries.map((entry) => entry.thread.title);

describe("flipCoverInbox", () => {
  it("puts what waits on the user first, longest wait first, then unread finishes, newest first", () => {
    const inbox = flipCoverInbox(
      [
        finished("old-finish", "2026-10-26T09:00:00Z", "2026-10-26T08:00:00Z"),
        thread("recent-question", pc, {
          hasPendingUserInput: true,
          updatedAt: "2026-10-26T10:05:00Z",
        }),
        finished("new-finish", "2026-10-26T11:00:00Z", "2026-10-26T08:00:00Z"),
        thread("old-question", kmac, {
          hasPendingUserInput: true,
          updatedAt: "2026-10-26T09:55:00Z",
        }),
        thread("working", pc, { runtime: running }),
      ],
      { now, readLimit: 3 },
    );
    expect(titles(inbox.entries)).toEqual([
      "old-question",
      "recent-question",
      "new-finish",
      "old-finish",
    ]);
    expect(inbox.entries[0]?.kind).toBe("question");
    expect(inbox.running).toBe(1);
  });

  it("lists read finishes apart and drops settled, snoozed, and archived ones", () => {
    const inbox = flipCoverInbox(
      [
        finished("read", "2026-10-26T09:00:00Z", "2026-10-26T09:30:00Z"),
        finished("settled", "2026-10-26T09:00:00Z", "2026-10-26T09:30:00Z", {
          settledOverride: "settled",
        }),
        finished("snoozed", "2026-10-26T09:00:00Z", "2026-10-26T08:00:00Z", {
          snoozedUntil: "2026-10-26T13:00:00Z",
        }),
        finished("archived", "2026-10-26T09:00:00Z", "2026-10-26T08:00:00Z", {
          archivedAt: "2026-10-26T09:10:00Z",
        }),
      ],
      { now, readLimit: 3 },
    );
    expect(inbox.entries).toEqual([]);
    expect(inbox.read.map((shell) => shell.title)).toEqual(["read"]);
  });
  it("marks a failed or usage-limited finish as failed", () => {
    const failed = (id: string, lastErrorClass: "usage_limit" | null) =>
      finished(id, "2026-10-26T11:00:00Z", "2026-10-26T08:00:00Z", {
        runtime: { ...running, status: "failed", lastError: "boom", lastErrorClass },
      } as Partial<EnvironmentThreadShell>);
    const inbox = flipCoverInbox([failed("failed", null), failed("limited", "usage_limit")], {
      now,
      readLimit: 0,
    });
    expect(inbox.entries.map((entry) => entry.kind)).toEqual(["failed", "failed"]);
  });
  it("hides a snoozed question until a new request wakes it", () => {
    const snoozed = {
      hasPendingUserInput: true,
      snoozedAt: "2026-10-26T10:00:00Z",
      snoozedUntil: "2026-10-26T13:00:00Z",
    };
    const inbox = flipCoverInbox(
      [
        thread("asked-before", pc, { ...snoozed, pendingUserInputAt: "2026-10-26T09:00:00Z" }),
        thread("asked-after", pc, { ...snoozed, pendingUserInputAt: "2026-10-26T11:00:00Z" }),
      ],
      { now, readLimit: 0 },
    );
    expect(titles(inbox.entries)).toEqual(["asked-after"]);
  });

  it("shows a failure on a thread the user never opened", () => {
    const inbox = flipCoverInbox(
      [
        finished("never-opened", "2026-10-26T11:00:00Z", "", {
          lastVisitedAt: null,
          latestRun: {
            runId: RunId.make("run-never-opened"),
            status: "failed",
            requestedAt: null,
            startedAt: null,
            completedAt: "2026-10-26T11:00:00Z",
            assistantMessageId: null,
          } as EnvironmentThreadShell["latestRun"],
        }),
      ],
      { now, readLimit: 0 },
    );
    expect(inbox.entries.map((entry) => entry.kind)).toEqual(["failed"]);
  });

  it("lists a thread waiting on user action under needs you", () => {
    const inbox = flipCoverInbox(
      [
        thread("login", pc, {
          hasPendingUserInput: true,
          pendingBackgroundTasks: [
            { taskId: "login", kind: "command", awaited: true, needsUserAction: true },
          ],
        }),
      ],
      { now, readLimit: 0 },
    );
    expect(titles(inbox.entries)).toEqual(["login"]);
    expect(inbox.entries[0]?.kind).toBe("action");
    expect(inbox.running).toBe(0);
  });
});

describe("nextFlipCoverEntry", () => {
  it("skips the thread already open", () => {
    const inbox = flipCoverInbox(
      [
        thread("question", pc, { hasPendingUserInput: true }),
        finished("finish", "2026-10-26T11:00:00Z", "2026-10-26T08:00:00Z"),
      ],
      { now, readLimit: 0 },
    );
    expect(
      nextFlipCoverEntry(inbox, { environmentId: "pc", threadId: "question" })?.thread.title,
    ).toBe("finish");
    expect(nextFlipCoverEntry(inbox, null)?.thread.title).toBe("question");
  });

  it("walks on from the open thread and wraps instead of bouncing back", () => {
    const inbox = flipCoverInbox(
      [
        thread("a", pc, { hasPendingUserInput: true, updatedAt: "2026-10-26T09:00:00Z" }),
        thread("b", pc, { hasPendingUserInput: true, updatedAt: "2026-10-26T10:00:00Z" }),
        thread("c", pc, { hasPendingUserInput: true, updatedAt: "2026-10-26T11:00:00Z" }),
      ],
      { now, readLimit: 0 },
    );
    const next = (threadId: string) =>
      nextFlipCoverEntry(inbox, { environmentId: "pc", threadId })?.thread.title;
    expect([next("a"), next("b"), next("c"), next("gone")]).toEqual(["b", "c", "a", "a"]);
  });

  it("keeps the lap's order when an opened finished thread is read off the list", () => {
    const q1 = thread("q1", pc, { hasPendingUserInput: true, updatedAt: "2026-10-26T09:00:00Z" });
    const q2 = thread("q2", pc, { hasPendingUserInput: true, updatedAt: "2026-10-26T10:00:00Z" });
    const done1 = finished("done1", "2026-10-26T11:30:00Z", "2026-10-26T08:00:00Z");
    const done2 = finished("done2", "2026-10-26T11:00:00Z", "2026-10-26T08:00:00Z");
    const read = { lastVisitedAt: "2026-10-26T11:45:00Z" };
    const at = (threadId: string) => ({ environmentId: "pc", threadId });
    const before = flipCoverInbox([q1, q2, done1, done2], { now, readLimit: 0 });
    // The walk starts partway down the list, at q2.
    const lap = flipCoverLap(before, at("q2"));
    expect(nextFlipCoverEntry(before, at("q2"), lap)?.thread.title).toBe("done1");
    const afterDone1 = flipCoverInbox([q1, q2, { ...done1, ...read }, done2], {
      now,
      readLimit: 0,
    });
    expect(nextFlipCoverEntry(afterDone1, at("done1"), lap)?.thread.title).toBe("done2");
    const afterDone2 = flipCoverInbox([q1, q2, { ...done1, ...read }, { ...done2, ...read }], {
      now,
      readLimit: 0,
    });
    expect(nextFlipCoverEntry(afterDone2, at("done2"), lap)?.thread.title).toBe("q1");
    expect(nextFlipCoverEntry(afterDone2, at("q1"), lap)?.thread.title).toBe("q2");
  });
});

describe("lastOpenedThread", () => {
  it("is the most recently visited thread", () => {
    expect(
      lastOpenedThread([
        thread("earlier", pc, { lastVisitedAt: "2026-10-26T09:00:00Z" }),
        thread("later", kmac, { lastVisitedAt: "2026-10-26T11:00:00Z" }),
        thread("never", pc, { lastVisitedAt: null }),
      ])?.title,
    ).toBe("later");
  });
});

describe("flipCoverLastMessage", () => {
  const messages = [
    { id: "answer", role: "assistant", text: "Final answer." },
    { id: "follow-up", role: "user", text: "Thanks" },
    { id: "aside", role: "assistant", text: "Later aside." },
  ];

  it("is the last run's final answer when the run names one", () => {
    expect(flipCoverLastMessage(messages, "answer")).toBe("Final answer.");
  });

  it("falls back to the last assistant message", () => {
    expect(flipCoverLastMessage(messages, null)).toBe("Later aside.");
    expect(flipCoverLastMessage(messages, "missing")).toBe("Later aside.");
  });
});
