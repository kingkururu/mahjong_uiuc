/**
 * The tile picker: every tile on one screen, a row per suit (Man, Pin, Sou with the red five after the
 * 5, then Honors), so a whole hand can be entered without switching views. Used by From tiles and
 * Winning tiles.
 */
import { t } from "./i18n";
import { PALETTE_ROWS, type TileCode } from "./tiles";
import { create, renderTile } from "./ui";

const ROW_NAMES = [t("Man"), t("Pin"), t("Sou"), t("Honors")];

export interface TilePalette {
  element: HTMLElement;
  /** Every tile button, so a page can disable tiles whose copies are used up. */
  buttons: { code: TileCode; button: HTMLButtonElement }[];
}

export function tilePalette(onPick: (code: TileCode) => void): TilePalette {
  const element = create("div", "tile-picker");
  const buttons: TilePalette["buttons"] = [];
  PALETTE_ROWS.forEach((row, index) => {
    const rowElement = create("div", "tile-picker-row");
    rowElement.setAttribute("role", "group");
    rowElement.setAttribute("aria-label", t("{suit} tiles", { suit: ROW_NAMES[index] }));
    for (const code of row) {
      const button = renderTile(code, () => onPick(code)) as HTMLButtonElement;
      rowElement.append(button);
      buttons.push({ code, button });
    }
    element.append(rowElement);
  });
  return { element, buttons };
}
