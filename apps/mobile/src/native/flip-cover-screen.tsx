import { type ComponentProps, type ReactNode, use, useSyncExternalStore } from "react";
import { requireOptionalNativeModule } from "expo";
import { AppState, Dimensions, Platform } from "react-native";
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { deriveFlipCoverScreen, NO_FLIP_COVER } from "../lib/flip-cover-layout";

const FoldPosture =
  Platform.OS === "android"
    ? requireOptionalNativeModule<{ isOnCoverDisplay(): boolean | null }>("T3FoldPosture")
    : null;
const SAMSUNG =
  Platform.OS === "android" && String(Platform.constants.Manufacturer).toLowerCase() === "samsung";
// Off Samsung only the emulator may judge the cover by window shape; any phone's split-screen
// or freeform window can have the cover's shape.
const EMULATOR =
  Platform.OS === "android" &&
  /sdk_gphone|Android SDK built for/i.test(String(Platform.constants.Model));
// Moving to the other display changes the window metrics; coming back to the app may too.
const subscribeDisplayChanges = (onChange: () => void) => {
  const dimensions = Dimensions.addEventListener("change", onChange);
  const appState = AppState.addEventListener("change", onChange);
  return () => {
    dimensions.remove();
    appState.remove();
  };
};
// Unknown (no activity, e.g. while backgrounded) keeps the last answer instead of flipping.
let lastCoverDisplay: boolean | null = null;
const readCoverDisplay = () => {
  const answer = SAMSUNG && FoldPosture ? FoldPosture.isOnCoverDisplay() : null;
  if (answer !== null) lastCoverDisplay = answer;
  return lastCoverDisplay;
};

/** Share of the cover's width left of the lenses that the camera-band strip can use. */
export const FLIP_COVER_SHELF_WIDTH = 0.47;

export function useFlipCoverScreen() {
  // The root view's frame, not the window: when One UI scales an app on the cover it reports
  // the whole panel as the window but keeps the camera strip out of the app's bounds.
  // Moving between the cover and main displays always changes this size.
  const frame = use(SafeAreaFrameContext);
  const coverDisplay = useSyncExternalStore(subscribeDisplayChanges, readCoverDisplay);
  if (Platform.OS !== "android" || !frame || frame.width === 0 || frame.height === 0) {
    return NO_FLIP_COVER;
  }
  return deriveFlipCoverScreen(frame, coverDisplay, EMULATOR);
}

/**
 * One UI reports no inset for the Flip7's cover cameras when an app fills the cover panel, so
 * raise the bottom safe area over them. Everything that already respects the bottom inset (the
 * composer, the home FAB, list padding) then stays clear of the lenses. Always mounted, so
 * folding never remounts the app below it.
 */
function FlipCoverSafeArea(props: { readonly children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { cameraBandHeight } = useFlipCoverScreen();
  const value = cameraBandHeight > insets.bottom ? { ...insets, bottom: cameraBandHeight } : insets;
  return <SafeAreaInsetsContext value={value}>{props.children}</SafeAreaInsetsContext>;
}

export function FlipCoverSafeAreaProvider(props: ComponentProps<typeof SafeAreaProvider>) {
  const { children, ...rest } = props;
  return (
    <SafeAreaProvider {...rest}>
      <FlipCoverSafeArea>{children}</FlipCoverSafeArea>
    </SafeAreaProvider>
  );
}
