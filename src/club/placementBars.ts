/**
 * Average placement in several situations as horizontal bars: a longer bar is a better placement
 * (1st fills it, 4th leaves it empty), colored by whether it beats the player's own average, with
 * a line at that average. Built from plain elements so the PDF export captures it like a table.
 */
import { t } from "../i18n";
import { create } from "../ui";

export interface PlacementBarRow {
  label: string;
  games: number;
  averagePlacement: number;
}

/** How far from the player's own average a situation must be to be colored better or worse. */
const COLOR_GAP = 0.15;

/** Share of the bar for an average placement: 1.00 is full, 4.00 is empty. */
const share = (placement: number) => Math.round(((4 - placement) / 3) * 100);

export function placementBars(rows: PlacementBarRow[], overall: number): HTMLElement {
  const list = create("ul", "pbar-list");
  for (const row of rows) {
    const item = create("li", "pbar-row");
    const head = create("div", "pbar-head");
    head.append(create("span", "pbar-label", row.label), create("span", "pbar-games", t("{count} games", { count: row.games })));
    const track = create("div", "pbar-track");
    const value = create("span", "pbar-value", row.games === 0 ? "—" : row.averagePlacement.toFixed(2));
    if (row.games > 0) {
      if (row.averagePlacement <= overall - COLOR_GAP) item.classList.add("pbar-better");
      else if (row.averagePlacement >= overall + COLOR_GAP) item.classList.add("pbar-worse");
      const fill = create("div", "pbar-fill");
      fill.style.width = `${share(row.averagePlacement)}%`;
      track.append(fill);
    }
    const average = create("div", "pbar-average");
    average.style.left = `${share(overall)}%`;
    track.append(average);
    const bar = create("div", "pbar-bar");
    bar.append(track, value);
    item.setAttribute(
      "aria-label",
      row.games === 0 ? `${row.label}: ${t("No games")}` : t("{situation}: average placement {value} over {games} games, vs {overall} overall.", { situation: row.label, value: row.averagePlacement.toFixed(2), games: row.games, overall: overall.toFixed(2) }),
    );
    item.append(head, bar);
    list.append(item);
  }
  return list;
}
