/**
 * Undo for the hand builders (From tiles and Winning tiles): each change saves a copy of the hand
 * first, and Undo puts the last copy back, so a mis-tap or a tile removed by mistake is one big
 * tap to fix instead of hunting for a small tile in the hand.
 */
import { t } from "./i18n";
import { create } from "./ui";

/** Changes remembered; far more than anyone undoes in a row. */
const MAX_STEPS = 100;

export interface UndoHistory {
  /** Call just before changing the hand. */
  remember: () => void;
  /** Puts back the hand as it was before the last change; false if there was nothing to undo. */
  undo: () => boolean;
  canUndo: () => boolean;
}

/** `read` returns the state to save (it's copied), and `restore` puts a saved copy back. */
export function undoHistory<T>(read: () => T, restore: (saved: T) => void): UndoHistory {
  const steps: string[] = [];
  return {
    remember: () => {
      steps.push(JSON.stringify(read()));
      if (steps.length > MAX_STEPS) steps.shift();
    },
    undo: () => {
      const last = steps.pop();
      if (last === undefined) return false;
      restore(JSON.parse(last) as T);
      return true;
    },
    canUndo: () => steps.length > 0,
  };
}

/** The big Undo button shown in the hand display. */
export function undoButton(history: UndoHistory, onUndo: () => void): HTMLButtonElement {
  const button = create("button", "felt-undo", t("↩ Undo"));
  button.type = "button";
  button.setAttribute("aria-label", t("Undo the last change to the hand"));
  button.disabled = !history.canUndo();
  button.addEventListener("click", () => {
    if (history.undo()) onUndo();
  });
  return button;
}
