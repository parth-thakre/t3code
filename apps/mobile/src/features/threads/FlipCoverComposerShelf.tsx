/* oxlint-disable t3code/no-untranslated-copy -- Fork-only Flip cover UI stays English. */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useState, type ReactNode, type RefObject } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";

import type { ComposerEditorHandle } from "../../components/ComposerEditor";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Toast } from "../../components/ui/Toast";
import { useNowMinuteMs } from "../../lib/clock";
import { cn } from "../../lib/cn";
import { FLIP_COVER_SHELF_WIDTH, useFlipCoverScreen } from "../../native/flip-cover-screen";
import { steadyNavigationThreadShellsAtom } from "../../state/threads";
import { useSoftKeyboardShowing } from "../keyboard/useSoftKeyboardShowing";
import { ShelfIconButton } from "../layout/workspace/FlipCoverWorkspaceShelf";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import type { useVoiceInputController } from "../voice-input/useVoiceInputController";
import {
  flipCoverEntryKey,
  flipCoverInbox,
  flipCoverLap,
  nextFlipCoverEntry,
} from "./flip-cover-needs-you";
import {
  dismissFlipCoverSendReceipt,
  showFlipCoverSendReceipt,
  useFlipCoverSendReceipt,
} from "./flip-cover-send-receipt";

type VoiceInput = ReturnType<typeof useVoiceInputController>;

/**
 * The composer on the Flip7 cover. In the full panel, while the keyboard is down, Talk,
 * Type/Send and Stop sit in the strip left of the cameras and the prompt shows only once there is
 * a draft or the user chose to type.
 */
export function useFlipCoverComposer(input: {
  readonly hasContent: boolean;
  readonly editingQueued: boolean;
  readonly voice: VoiceInput;
  readonly editorRef: RefObject<ComposerEditorHandle | null>;
  readonly threadTitle: string;
  readonly environmentLabel: string | null;
}) {
  const { cover, cameraShelf } = useFlipCoverScreen();
  // Keyed on the keyboard, not focus: Back closes the keyboard while the editor keeps focus.
  const keyboardShowing = useSoftKeyboardShowing();
  const [typing, setTyping] = useState(false);
  const [lastKeyboardShowing, setLastKeyboardShowing] = useState(keyboardShowing);
  if (lastKeyboardShowing !== keyboardShowing) {
    setLastKeyboardShowing(keyboardShowing);
    if (!keyboardShowing) setTyping(false);
  }
  const shelfVisible = cameraShelf && !keyboardShowing && !input.editingQueued;
  // On the cover the thread is a few lines tall, so say where the message went.
  const target = input.environmentLabel
    ? `${input.threadTitle} · ${input.environmentLabel}`
    : input.threadTitle;
  return {
    cover,
    shelfVisible,
    showBody: !shelfVisible || input.hasContent || typing || input.voice.state.phase === "error",
    startTyping: () => {
      setTyping(true);
      // The editor mounts with this state; Android ignores a focus request before it attaches.
      setTimeout(() => input.editorRef.current?.focus(), 80);
    },
    receipt: (sent: boolean) => {
      if (!cover) return;
      // A send is accepted, not yet delivered: the outbox may still be holding it.
      showFlipCoverSendReceipt(
        sent
          ? { tone: "success", message: "Queued", description: `for ${target}` }
          : {
              tone: "danger",
              message: "Not sent",
              description: `${target}. Your message is still here.`,
            },
      );
    },
  };
}

/** One wrapper in every state, so folding or focusing never remounts the composer. */
export function FlipCoverComposerFrame(props: {
  readonly composer: ReturnType<typeof useFlipCoverComposer>;
  readonly children: ReactNode;
  readonly onHeightChange?: (height: number) => void;
  readonly shelfHeight: number;
  readonly backgroundColor: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly voice: VoiceInput;
  readonly canSend: boolean;
  readonly canStop: boolean;
  readonly onSend: () => void;
  readonly onStop: () => void;
}) {
  const { composer } = props;
  const receipt = useFlipCoverSendReceipt();
  const { width } = useWindowDimensions();
  return (
    <View onLayout={(event) => props.onHeightChange?.(event.nativeEvent.layout.height)}>
      {receipt && composer.cover ? (
        <View
          style={{ position: "absolute", bottom: "100%", left: 12, right: 12, marginBottom: 8 }}
        >
          <Toast
            tone={receipt.tone}
            message={receipt.message}
            description={receipt.description}
            dismissMode="swipe"
            onDismiss={dismissFlipCoverSendReceipt}
          />
        </View>
      ) : null}
      {composer.showBody ? props.children : null}
      {composer.shelfVisible ? (
        <FlipCoverComposerShelf
          height={props.shelfHeight}
          width={Math.floor(width * FLIP_COVER_SHELF_WIDTH)}
          backgroundColor={props.backgroundColor}
          environmentId={props.environmentId}
          threadId={props.threadId}
          voice={props.voice}
          canSend={props.canSend}
          canStop={props.canStop}
          onType={composer.startTyping}
          onSend={props.onSend}
          onStop={props.onStop}
        />
      ) : null}
    </View>
  );
}

/**
 * Talk starts dictation through the app's own voice input and becomes Stop; the transcript lands
 * in the prompt above, and the second button turns from Type into Send. Next opens the following
 * thread on the cover's home list.
 */
function FlipCoverComposerShelf(props: {
  readonly height: number;
  readonly width: number;
  readonly backgroundColor: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly voice: VoiceInput;
  readonly canSend: boolean;
  readonly canStop: boolean;
  readonly onType: () => void;
  readonly onSend: () => void;
  readonly onStop: () => void;
}) {
  const { voice } = props;
  const phase = voice.state.phase;
  const recording = phase === "recording" || phase === "preparing";
  const transcribing = phase === "transcribing" || phase === "post-processing";
  const label = !voice.isAvailable
    ? "No mic"
    : transcribing
      ? "…"
      : recording
        ? `Stop · ${voice.elapsedSeconds}s`
        : "Talk";

  return (
    <View style={{ height: props.height, backgroundColor: props.backgroundColor }}>
      <View
        style={{
          width: props.width,
          height: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 12,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={recording ? "Stop dictating" : "Dictate"}
          disabled={!voice.isAvailable || transcribing}
          // stop() ignores a microphone that is still starting, so that is a cancel.
          onPress={
            phase === "preparing" ? voice.cancel : recording ? () => void voice.stop() : voice.start
          }
          className={cn(
            "h-12 flex-1 flex-row items-center justify-center gap-1.5 rounded-[14px] active:opacity-80",
            recording ? "bg-danger" : "bg-foreground",
          )}
          style={{ opacity: voice.isAvailable ? 1 : 0.5 }}
        >
          <SymbolView
            name={recording ? "stop.fill" : "mic"}
            size={recording ? 14 : 18}
            tintColorClassName={recording ? "accent-danger-foreground" : "accent-screen"}
          />
          <Text
            className={cn(
              "font-t3-medium text-sm",
              recording ? "text-danger-foreground" : "text-screen",
            )}
            numberOfLines={1}
          >
            {label}
          </Text>
        </Pressable>
        {recording ? null : props.canSend ? (
          <ShelfIconButton label="Send message" icon="arrow.up" emphasized onPress={props.onSend} />
        ) : (
          <ShelfIconButton label="Type a message" icon="keyboard" onPress={props.onType} />
        )}
        {recording || props.canStop || props.canSend ? null : (
          <NextThreadButton environmentId={props.environmentId} threadId={props.threadId} />
        )}
        {props.canStop && !props.canSend && !recording ? (
          <ShelfIconButton label="Stop agent" icon="stop.fill" onPress={props.onStop} />
        ) : null}
      </View>
    </View>
  );
}

// The order Next walks, captured when a walk starts; shared across the per-thread composers.
let nextLap: readonly string[] = [];

/** Opening a thread from the cover's home starts a fresh walk. */
export function resetFlipCoverNext() {
  nextLap = [];
}

function NextThreadButton(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const threads = useAtomValue(steadyNavigationThreadShellsAtom);
  const selectDetail = useSelectWorkspaceDetail();
  const nowMs = useNowMinuteMs();
  const inbox = flipCoverInbox(threads, { now: new Date(nowMs).toISOString(), readLimit: 0 });
  const current = { environmentId: props.environmentId, threadId: props.threadId };
  const next = nextFlipCoverEntry(inbox, current, nextLap);
  if (next === null) return null;
  const goNext = () => {
    const currentKey = flipCoverEntryKey({
      environmentId: current.environmentId,
      id: current.threadId,
    });
    if (!nextLap.includes(currentKey)) nextLap = flipCoverLap(inbox, current);
    selectDetail({
      name: "Thread",
      params: {
        environmentId: String(next.thread.environmentId),
        threadId: String(next.thread.id),
      },
    });
  };
  return (
    <ShelfIconButton label={`Next: ${next.thread.title}`} icon="chevron.up" onPress={goNext} />
  );
}
