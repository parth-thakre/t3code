/* oxlint-disable t3code/no-untranslated-copy -- Fork-only Flip cover UI stays English. */
import type { AppBarAction, AppBarMenu, AppBarMenuItem } from "../../components/ui/AppBar.types";

function menuItem(action: AppBarAction, id: string): AppBarMenuItem {
  return {
    id,
    title: action.accessibilityLabel,
    icon: typeof action.icon === "string" ? action.icon : action.icon.android,
    subtitle: action.subtitle,
    disabled: action.disabled,
    selected: action.selected,
    destructive: action.destructive,
    onPress: action.onPress,
  };
}

/**
 * The 361dp Flip cover fits a readable thread title beside two icons, not three. There Files and
 * any overflow actions join the Terminal menu as More; Git keeps its own menu.
 */
export function flipCoverHeaderTools(input: {
  readonly cover: boolean;
  readonly actions: ReadonlyArray<AppBarAction>;
  readonly terminalMenu: AppBarMenu | null;
}): { readonly actions: ReadonlyArray<AppBarAction>; readonly terminalMenu: AppBarMenu | null } {
  const files = input.actions.find((action) => action.icon === "folder" && !action.overflowOnly);
  if (!input.cover || files === undefined || input.terminalMenu === null) return input;
  const moved = input.actions.filter((action) => action === files || action.overflowOnly);
  return {
    actions: input.actions.filter((action) => !moved.includes(action)),
    terminalMenu: {
      title: "More",
      icon: "ellipsis",
      separateBackground: false,
      items: [
        ...moved.map((action, index) => menuItem(action, `flip-cover-${index}`)),
        {
          id: "flip-cover-terminal",
          title: input.terminalMenu.title,
          icon: "terminal",
          items: input.terminalMenu.items,
        },
      ],
    },
  };
}
