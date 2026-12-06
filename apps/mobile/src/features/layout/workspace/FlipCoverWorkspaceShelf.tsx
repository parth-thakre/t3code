/* oxlint-disable t3code/no-untranslated-copy -- Fork-only Flip cover UI stays English. */
import { Pressable, View } from "react-native";

import { SymbolView, type AppSymbolName } from "../../../components/ui/AppSymbol";
import { AppText as Text } from "../../../components/ui/AppText";
import { cn } from "../../../lib/cn";
import { useSelectWorkspaceTab } from "./useSelectWorkspaceTab";

/**
 * The Galaxy Z Flip7 cover screen's strip left of the cameras on workspace screens. Tabs and
 * settings wait for the main screen; the cover gets New thread, or a way back to Threads when
 * another tab was open at the fold.
 */
export function FlipCoverWorkspaceShelf(props: {
  readonly width: number;
  readonly height: number;
  readonly backgroundColor: string;
  readonly newEnabled: boolean;
  readonly onThreadsTab: boolean;
  readonly onNewThread: () => void;
}) {
  const selectTab = useSelectWorkspaceTab();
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
        {props.onThreadsTab ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New thread"
            disabled={!props.newEnabled}
            onPress={props.onNewThread}
            className="h-12 flex-1 flex-row items-center justify-center gap-1.5 rounded-[14px] bg-foreground active:opacity-80"
            style={{ opacity: props.newEnabled ? 1 : 0.5 }}
          >
            <SymbolView name="square.and.pencil" size={18} tintColorClassName="accent-screen" />
            <Text className="font-t3-medium text-sm text-screen" numberOfLines={1}>
              New
            </Text>
          </Pressable>
        ) : (
          <ShelfIconButton
            label="Threads"
            icon="bubble.left.and.bubble.right"
            onPress={() => selectTab("threads")}
          />
        )}
      </View>
    </View>
  );
}

/** A 44dp square button in the cover strip. */
export function ShelfIconButton(props: {
  readonly label: string;
  readonly icon: AppSymbolName;
  readonly emphasized?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      className={cn(
        "size-11 items-center justify-center rounded-[14px] active:opacity-70",
        props.emphasized
          ? "bg-prominent-action"
          : "border border-adaptive-neutral-200-white-a8 bg-composer-surface",
      )}
      style={{ opacity: props.disabled ? 0.5 : 1 }}
    >
      <SymbolView
        name={props.icon}
        size={props.icon === "stop.fill" ? 16 : 20}
        tintColorClassName={props.emphasized ? "accent-prominent-action-foreground" : "accent-icon"}
      />
    </Pressable>
  );
}
