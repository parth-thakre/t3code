/* oxlint-disable t3code/no-untranslated-copy -- Fork-only Flip cover UI stays English. */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { resolveSnoozePreset } from "@t3tools/client-runtime/state/thread-settled";
import * as Option from "effect/Option";
import { mSource } from "gt-react-native";
import { use, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import ReanimatedSwipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { useToolbarLayout } from "../../components/ui/useToolbarLayout";
import { useHardwareBack } from "../../lib/backHandler";
import { cn } from "../../lib/cn";
import { useNowMinuteMs } from "../../lib/clock";
import { useFlipCoverScreen } from "../../native/flip-cover-screen";
import { environmentThreadDetails, steadyNavigationThreadShellsAtom } from "../../state/threads";
import {
  flipCoverInbox,
  flipCoverLastMessage,
  flipCoverPlain,
  type FlipCoverInboxEntry,
} from "../threads/flip-cover-needs-you";
import { FabTopContext } from "./FabScrollContext";
import { resetFlipCoverNext } from "../threads/FlipCoverComposerShelf";

// Each preview subscribes to its thread's whole detail, so only the rows on screen get one.
// Read rows are capped by the inbox's readLimit and show only when nothing else does.
const PREVIEW_ROWS = 4;
const FOOTER_HEIGHT = 56;

const VERB: Record<FlipCoverInboxEntry["kind"], string> = {
  approval: "Wants approval.",
  question: "Asks",
  action: "Needs you.",
  guest: "Guest message.",
  failed: "Failed.",
  done: "Done.",
};

/**
 * On the Flip cover, in every window One UI gives it, home is what needs the user and what
 * finished since they looked; the full list is one tap away and Back returns from it.
 */
export function useFlipCoverHome(hasConnections: boolean, clearSearch: () => void) {
  const { cover } = useFlipCoverScreen();
  const home = cover && hasConnections;
  const [allThreads, setAllThreads] = useState(false);
  // Leaving the cover resets it, so a search typed on the main screen can't come back hidden.
  if (!home && allThreads) setAllThreads(false);
  useHardwareBack(home && allThreads, () => {
    setAllThreads(false);
    return true;
  });
  return {
    inbox: home && !allThreads,
    allThreads: home && allThreads,
    // The cover's list header covers the search field, so a query left over would be stuck.
    showAllThreads: () => {
      clearSearch();
      setAllThreads(true);
    },
    showInbox: () => setAllThreads(false),
  };
}

/**
 * The Galaxy Z Flip7 cover screen's home: what waits on the user, then what finished since they
 * last looked, each with the line it ended on. Running threads are only a count.
 */
export function FlipCoverInbox(props: {
  readonly environments: ReadonlyArray<{ readonly environmentId: string; readonly label: string }>;
  readonly onOpenThread: (thread: EnvironmentThreadShell) => void;
  readonly onSettleThread: (thread: EnvironmentThreadShell) => Promise<boolean>;
  readonly onSnoozeThread: (
    thread: EnvironmentThreadShell,
    snoozedUntil: string,
  ) => Promise<boolean>;
  readonly onShowAllThreads: () => void;
  readonly onOpenSettings: () => void;
  /** The undo / machine-load notice, kept above the footer's buttons. */
  readonly notice: ReactNode;
  readonly noticeClearance: number;
}) {
  const insets = useSafeAreaInsets();
  // The New thread FAB sits over the bottom row's end outside the camera-band window.
  const fabTop = use(FabTopContext);
  const fabVisible = fabTop !== undefined;
  // Rows name their machine only when there is more than one.
  const machineLabel = (thread: EnvironmentThreadShell) =>
    props.environments.length > 1
      ? (props.environments.find(
          (environment) => environment.environmentId === thread.environmentId,
        )?.label ?? null)
      : null;
  // The steady list, never search results: a query left on the main screen must not filter it.
  const threads = useAtomValue(steadyNavigationThreadShellsAtom);
  const nowMs = useNowMinuteMs();
  const openThread = (thread: EnvironmentThreadShell) => {
    resetFlipCoverNext();
    props.onOpenThread(thread);
  };
  const { entries, read, running } = useMemo(
    () => flipCoverInbox(threads, { now: new Date(nowMs).toISOString(), readLimit: 3 }),
    [threads, nowMs],
  );
  return (
    <View className="flex-1 bg-screen">
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          gap: 14,
          paddingTop: insets.top + 8,
          paddingHorizontal: 18,
          paddingBottom: 8 + Math.max(0, props.noticeClearance - FOOTER_HEIGHT),
        }}
      >
        {entries.length === 0 ? (
          <View style={{ paddingTop: 8, paddingBottom: 18 }}>
            <Text className="font-t3-bold text-[32px] leading-[36px] text-foreground">
              All caught up.
            </Text>
            {running > 0 ? (
              <Text className="mt-2 text-base text-foreground-muted">{running} running.</Text>
            ) : null}
          </View>
        ) : null}
        {entries.map((entry, index) => {
          const row = (
            <InboxRow
              entry={entry}
              preview={index < PREVIEW_ROWS}
              machineLabel={machineLabel(entry.thread)}
              onPress={() => openThread(entry.thread)}
            />
          );
          const key = `${entry.thread.environmentId}:${entry.thread.id}`;
          // A thread that asks needs an answer, and the server refuses to snooze it.
          return entry.kind === "done" || entry.kind === "failed" ? (
            <SwipeToPutAway
              key={key}
              onSettle={() => props.onSettleThread(entry.thread)}
              onSnooze={() => snoozeForAnHour(props.onSnoozeThread, entry.thread)}
            >
              {row}
            </SwipeToPutAway>
          ) : (
            <View key={key}>{row}</View>
          );
        })}
        {entries.length === 0
          ? read.map((thread) => (
              <SwipeToPutAway
                key={`${thread.environmentId}:${thread.id}`}
                onSettle={() => props.onSettleThread(thread)}
                onSnooze={() => snoozeForAnHour(props.onSnoozeThread, thread)}
              >
                <ReadRow
                  thread={thread}
                  machineLabel={machineLabel(thread)}
                  onPress={() => openThread(thread)}
                />
              </SwipeToPutAway>
            ))
          : null}
      </ScrollView>
      <View
        className="flex-row items-center gap-2"
        style={{ paddingLeft: 12, paddingRight: fabVisible ? 88 : 12, height: FOOTER_HEIGHT }}
      >
        <Pressable
          accessibilityRole="button"
          onPress={props.onShowAllThreads}
          className="h-12 flex-row items-center gap-2 rounded-full bg-subtle-strong px-4 active:opacity-70"
        >
          <SymbolView name="line.3.horizontal" size={18} tintColorClassName="accent-icon" />
          <Text className="font-t3-medium text-base text-foreground">All threads</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={props.onOpenSettings}
          className="h-12 w-12 items-center justify-center rounded-full bg-subtle-strong active:opacity-70"
        >
          <SymbolView name="gearshape" size={18} tintColorClassName="accent-icon" />
        </Pressable>
        {entries.length > 0 && running > 0 ? (
          <Text className="ml-auto pr-2 text-sm text-foreground-muted">{running} running</Text>
        ) : null}
      </View>
      <FabTopContext value={Math.max(fabTop ?? 0, FOOTER_HEIGHT)}>{props.notice}</FabTopContext>
    </View>
  );
}

function snoozeForAnHour(
  snooze: (thread: EnvironmentThreadShell, snoozedUntil: string) => Promise<boolean>,
  thread: EnvironmentThreadShell,
) {
  const hour = resolveSnoozePreset({ kind: "after", minutes: 60 }, new Date());
  return hour ? snooze(thread, hour.snoozedUntil) : Promise.resolve(false);
}

/** Swipe left to settle, right to snooze for an hour. A refused action springs the row back. */
function SwipeToPutAway(props: {
  readonly children: ReactNode;
  readonly onSettle: () => Promise<boolean>;
  readonly onSnooze: () => Promise<boolean>;
}) {
  const ref = useRef<SwipeableMethods | null>(null);
  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={1.4}
      leftThreshold={90}
      rightThreshold={90}
      overshootFriction={8}
      renderLeftActions={() => <SwipeLabel icon="clock" label="1 hr" align="left" />}
      renderRightActions={() => <SwipeLabel icon="checkmark" label="Settle" align="right" />}
      onSwipeableOpen={(direction) => {
        const put = direction === SwipeDirection.LEFT ? props.onSettle : props.onSnooze;
        void put().then((done) => {
          if (!done) ref.current?.close();
        });
      }}
    >
      <View className="bg-screen">{props.children}</View>
    </ReanimatedSwipeable>
  );
}

function SwipeLabel(props: {
  readonly icon: "clock" | "checkmark";
  readonly label: string;
  readonly align: "left" | "right";
}) {
  return (
    <View
      className="flex-row items-center gap-1.5"
      style={{ width: 110, justifyContent: props.align === "left" ? "flex-start" : "flex-end" }}
    >
      <SymbolView name={props.icon} size={18} tintColorClassName="accent-icon" />
      <Text className="font-t3-medium text-base text-foreground-secondary">{props.label}</Text>
    </View>
  );
}

function RowTop(props: {
  readonly title: string;
  readonly meta: string;
  readonly muted?: boolean;
}) {
  return (
    <View className="flex-row items-baseline gap-2">
      <Text
        className={cn(
          "flex-1",
          props.muted
            ? "font-t3-medium text-[17px] text-foreground-muted"
            : "font-t3-bold text-[19px] leading-6 text-foreground",
        )}
        numberOfLines={1}
      >
        {props.title}
      </Text>
      <Text className="text-[13px] text-foreground-muted" numberOfLines={1}>
        {props.meta}
      </Text>
    </View>
  );
}

function meta(machineLabel: string | null, at: string) {
  const time = formatCompactRelativeTime(at, mSource);
  return machineLabel && time ? `${machineLabel}, ${time}` : (machineLabel ?? time);
}

function InboxRow(props: {
  readonly entry: FlipCoverInboxEntry;
  readonly preview: boolean;
  readonly machineLabel: string | null;
  readonly onPress: () => void;
}) {
  const { entry } = props;
  const at = entry.thread.latestRun?.completedAt ?? entry.thread.updatedAt;
  return (
    <Pressable accessibilityRole="button" onPress={props.onPress} className="active:opacity-60">
      <RowTop title={entry.thread.title} meta={meta(props.machineLabel, at)} />
      <Text className="mt-0.5 text-base leading-[21px] text-foreground-secondary" numberOfLines={2}>
        <Text
          className={cn(
            "font-t3-medium",
            entry.kind === "failed"
              ? "text-danger-foreground"
              : entry.kind === "done"
                ? "text-foreground"
                : "text-warning-foreground",
          )}
        >
          {VERB[entry.kind]}
        </Text>{" "}
        {entry.kind === "failed" && entry.thread.runtime?.lastError ? (
          flipCoverPlain(entry.thread.runtime.lastError)
        ) : !props.preview ? null : entry.kind === "question" ? (
          <QuestionText thread={entry.thread} />
        ) : (
          <LastMessage thread={entry.thread} />
        )}
      </Text>
    </Pressable>
  );
}

// The shell carries no message bodies; the few rows on the cover's home load their thread.
function QuestionText(props: { readonly thread: EnvironmentThreadShell }) {
  const requests = useAtomValue(
    environmentThreadDetails.pendingRequestsAtom(
      scopeThreadRef(props.thread.environmentId, props.thread.id),
    ),
  );
  const question = requests?.userInputs[0]?.questions[0]?.question;
  return question ?? <LastMessage thread={props.thread} />;
}

function LastMessage(props: { readonly thread: EnvironmentThreadShell }) {
  const state = useAtomValue(
    environmentThreadDetails.stateAtom(scopeThreadRef(props.thread.environmentId, props.thread.id)),
  );
  const messages = Option.getOrNull(state.data)?.messages ?? [];
  return (
    flipCoverPlain(
      flipCoverLastMessage(messages, props.thread.latestRun?.assistantMessageId ?? null),
    ) ?? ""
  );
}

function ReadRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly machineLabel: string | null;
  readonly onPress: () => void;
}) {
  const at = props.thread.latestRun?.completedAt ?? props.thread.updatedAt;
  return (
    <Pressable accessibilityRole="button" onPress={props.onPress} className="active:opacity-60">
      <RowTop title={props.thread.title} meta={meta(props.machineLabel, at)} muted />
      <Text className="mt-0.5 text-sm text-foreground-muted opacity-70" numberOfLines={1}>
        <LastMessage thread={props.thread} />
      </Text>
    </Pressable>
  );
}

/**
 * Heads the full thread list on the cover; Back returns to the home. It covers the list's own
 * bar in place, so the home screen keeps that bar's markup untouched.
 */
export function FlipCoverListHeader(props: { readonly onBack: () => void }) {
  const { height, paddingTop, paddingBottom } = useToolbarLayout();
  return (
    <View
      className="absolute inset-x-0 top-0 flex-row items-center gap-1 bg-header px-2"
      style={{ paddingTop, paddingBottom, height: paddingTop + height + paddingBottom }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={props.onBack}
        className="items-center justify-center rounded-full active:opacity-60"
        style={{ width: 48, height: 48 }}
      >
        <SymbolView name="chevron.left" size={22} tintColorClassName="accent-icon" />
      </Pressable>
      <Text className="font-t3-bold text-xl text-header-foreground">All threads</Text>
    </View>
  );
}
