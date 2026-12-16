import { useTimber } from "@/lib/store";

export type ShortcutAction =
  | "toggle-ui"
  | "escape"
  | "toggle-build"
  | "reset-camera";

/** Map a KeyboardEvent.key to its shortcut action, or null when unbound. */
export function shortcutForKey(key: string): ShortcutAction | null {
  switch (key) {
    case "h":
    case "H":
      return "toggle-ui";
    case "Escape":
      return "escape";
    case " ":
    case "Spacebar":
      return "toggle-build";
    case "r":
    case "R":
      return "reset-camera";
    default:
      return null;
  }
}

const NON_TYPING_INPUT_TYPES = new Set([
  "range",
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "file",
  "color",
  "image",
  "hidden",
]);

/** True when focus is in a text field, so shortcuts must stay quiet. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (tag === "INPUT") {
    const type = (target as HTMLInputElement).type.toLowerCase();
    return !NON_TYPING_INPUT_TYPES.has(type);
  }
  return (
    target.isContentEditable === true ||
    target.getAttribute("contenteditable") === "true"
  );
}

/**
 * Apply a shortcut to the single TimberStore. Returns true when the shortcut
 * was handled. Space only acts in the build mode.
 */
export function runShortcut(action: ShortcutAction): boolean {
  const state = useTimber.getState();
  switch (action) {
    case "toggle-ui":
      state.toggleUiHidden();
      return true;
    case "escape":
      state.selectPart(null);
      state.setPartsDrawerOpen(false);
      state.setInfoOpen(false);
      return true;
    case "toggle-build":
      if (state.mode !== "build") {
        return false;
      }
      state.toggleBuildPlaying();
      return true;
    case "reset-camera":
      state.resetCamera();
      return true;
  }
}

/** Handle a raw keydown key; ignores modifiers and typing targets. */
export function handleKey(
  key: string,
  options: {
    typing?: boolean;
    metaKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
  } = {},
): boolean {
  if (options.typing || options.metaKey || options.ctrlKey || options.altKey) {
    return false;
  }
  const action = shortcutForKey(key);
  if (action === null) {
    return false;
  }
  return runShortcut(action);
}
