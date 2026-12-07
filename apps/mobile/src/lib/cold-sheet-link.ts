import type { NavigationState, PartialState } from "@react-navigation/native";

type LinkState = PartialState<NavigationState> | NavigationState | undefined;

function linkedRouteName(state: LinkState): string | undefined {
  let current = state;
  let name: string | undefined;
  while (current && current.routes.length > 0) {
    const route = current.routes[current.index ?? current.routes.length - 1];
    name = route?.name;
    current = route?.state as LinkState;
  }
  return name;
}

/** Root routes an Android formSheet presents. */
export function androidFormSheetRoutes(
  screens: Readonly<Record<string, unknown>>,
): ReadonlySet<string> {
  return new Set(
    Object.entries(screens).flatMap(([name, screen]) => {
      const options = (screen as { readonly options?: unknown }).options;
      return options &&
        typeof options === "object" &&
        (options as { readonly presentation?: unknown }).presentation === "formSheet"
        ? [name]
        : [];
    }),
  );
}

/**
 * Android lays out a formSheet that arrives with a cold launch's first stack before the window is
 * measured, leaving it parked under the bottom edge with its content collapsed. The same link to a
 * running app presents normally, so a launch link to a sheet opens once the navigator is up and the
 * launch itself lands on the default state. Returns whether the link was deferred.
 */
export function deferColdSheetLink(
  path: string,
  state: LinkState,
  input: {
    readonly ready: boolean;
    readonly sheetRoutes: ReadonlySet<string>;
    readonly open: (href: string) => void;
  },
): boolean {
  if (input.ready || input.sheetRoutes.size === 0) return false;
  const name = linkedRouteName(state);
  if (name === undefined || !input.sheetRoutes.has(name)) return false;
  input.open(`/${path.replace(/^\/+/, "")}`);
  return true;
}
